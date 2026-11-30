-- WAI: configuration exception for a single authenticated account and local.
-- No platform admin, tenant/brand-wide actions, or inherited permissions.
begin;
create table if not exists gestlok_chat_private.wai_edicion_local_excepciones (
 user_id uuid primary key references gestlok_chat_private.local_accounts(user_id) on delete cascade,
 sucursal_id uuid not null unique references gestlok_chat_private.sucursales(id) on delete cascade,
 creado_at timestamptz not null default clock_timestamp()
);
alter table gestlok_chat_private.wai_edicion_local_excepciones enable row level security;
revoke all on gestlok_chat_private.wai_edicion_local_excepciones from public,anon,authenticated;

create or replace function gestlok_chat_private.wai_edicion_propia(s uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and exists(
  select 1 from gestlok_chat_private.wai_edicion_local_excepciones x
  join gestlok_chat_private.local_accounts a on a.user_id=x.user_id and a.sucursal_id=x.sucursal_id
  where x.user_id=auth.uid() and x.sucursal_id=s and a.enabled and a.plan='wai'
 ) and gestlok_chat_private.wai_portal_nivel(s) is not distinct from 'configurar'
$$;
create or replace function gestlok_chat_private.wai_configuracion_local_autorizada(s uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select gestlok_chat_private.es_creadora_chat() or gestlok_chat_private.wai_edicion_propia(s)
$$;
revoke all on function gestlok_chat_private.wai_edicion_propia(uuid),gestlok_chat_private.wai_configuracion_local_autorizada(uuid) from public,anon,authenticated;

-- Only these explicitly scoped RPCs accept the exception. Never change the
-- platform-admin helper, portal role, local-account admin, or device controls.
do $patch$
declare sig text; d text; nuevo text; parametro text;
begin
 foreach sig in array array[
  'public.gestlok_chat_wai_autogestion(uuid,text,jsonb,integer,integer)',
  'public.gestlok_chat_wai_estadisticas(uuid,integer)',
  'public.gestlok_chat_wai_atencion_config(uuid,jsonb)',
  'public.gestlok_chat_wai_carta_editor(uuid,jsonb)',
  'public.gestlok_chat_panel_categoria_guardar(uuid,uuid,text,integer,boolean)',
  'public.gestlok_chat_panel_producto_guardar(uuid,jsonb)',
  'public.gestlok_chat_panel_catalogo(uuid)',
  'public.gestlok_chat_panel_config_guardar(uuid,jsonb,integer)',
  'public.gestlok_chat_panel_push_promociones(uuid,boolean,text)',
  'public.gestlok_chat_panel_whatsapp_guardar(uuid,text,integer)'
 ] loop
  d=pg_get_functiondef(sig::regprocedure);
  if strpos(d,'wai_configuracion_local_autorizada(p_sucursal)')=0 then
   nuevo=replace(d,'gestlok_chat_private.es_creadora_chat()','gestlok_chat_private.wai_configuracion_local_autorizada(p_sucursal)');
   if nuevo=d then raise exception 'Revisar permisos de %',sig;end if;
   execute nuevo;
  end if;
 end loop;

 -- Keep the global administrator marker unchanged. An exception has a
 -- separate capability on the local only.
 sig='public.gestlok_chat_panel_config(uuid)';
 d=pg_get_functiondef(sig::regprocedure);
 if strpos(d,'''edicion_local''')=0 then
  nuevo=replace(d,'not gestlok_chat_private.es_creadora_chat()','not gestlok_chat_private.wai_configuracion_local_autorizada(p_sucursal)');
  nuevo=replace(nuevo,$s$'administradora_chat', gestlok_chat_private.es_creadora_chat(),$s$,$s$'administradora_chat', gestlok_chat_private.es_creadora_chat(),
    'edicion_local',gestlok_chat_private.wai_configuracion_local_autorizada(p_sucursal),$s$);
  if strpos(nuevo,'''edicion_local''')=0 or strpos(nuevo,'not gestlok_chat_private.wai_configuracion_local_autorizada(p_sucursal)')=0 then raise exception 'Revisar permisos de configuración';end if;
  execute nuevo;
 end if;

 sig='public.gestlok_chat_wai_portal_inicio(text)';
 d=pg_get_functiondef(sig::regprocedure);
 if strpos(d,'''edicion_local''')=0 then
  nuevo=replace(d,$s$'nivel',gestlok_chat_private.wai_portal_nivel(s.id))$s$,$s$'nivel',gestlok_chat_private.wai_portal_nivel(s.id),'edicion_local',gestlok_chat_private.wai_configuracion_local_autorizada(s.id))$s$);
  if nuevo=d then raise exception 'Revisar permisos de portal';end if;execute nuevo;
 end if;

 sig='public.gestlok_chat_local_contact(uuid,text,text,text)';
 d=pg_get_functiondef(sig::regprocedure);
 if strpos(d,'wai_configuracion_local_autorizada(p_sucursal)')=0 then
  nuevo=replace(d,$s$p_accion='email' and gestlok_chat_private.wai_autog_es_local(p_sucursal) and not gestlok_chat_private.es_creadora_chat()$s$,$s$p_accion='email' and gestlok_chat_private.wai_autog_es_local(p_sucursal) and not gestlok_chat_private.wai_configuracion_local_autorizada(p_sucursal)$s$);
  if nuevo=d then raise exception 'Revisar permisos de contacto';end if;execute nuevo;
 end if;

 -- The operations in the visual Menú modify tenant-scoped catalogue rows.
 -- Allow the exception only while its tenant contains a SINGLE local:
 -- any later additional branch remains protected.
 sig='public.gestlok_chat_wai_menu_ajustes(uuid,text,jsonb)';
 d=pg_get_functiondef(sig::regprocedure);
 if strpos(d,'wai_edicion_propia(p_sucursal)')=0 then
  nuevo=replace(d,$s$adm=gestlok_chat_private.es_creadora_chat();$s$,$s$adm=gestlok_chat_private.es_creadora_chat() or (gestlok_chat_private.wai_edicion_propia(p_sucursal)
    and not exists(select 1 from gestlok_chat_private.sucursales x where x.tenant_id=t and x.id<>p_sucursal));$s$);
  if nuevo=d then raise exception 'Revisar permisos de menú';end if;execute nuevo;
 end if;

 -- Brand-wide pricing can reach separate tenants. Only the creator may
 -- select 'empresa'; the exception must use the local scope on all paths.
 foreach sig in array array['public.gestlok_chat_wai_precios(uuid,text,jsonb)','gestlok_chat_private.wai_precio_catalogo_guardar(uuid,text,jsonb)'] loop
  d=pg_get_functiondef(sig::regprocedure);
  if strpos(d,'wai_configuracion_local_autorizada(')=0 then
   parametro=case when sig like 'public.%' then 'p_sucursal' else 's' end;
   nuevo=replace(d,'not gestlok_chat_private.es_creadora_chat()','not gestlok_chat_private.wai_configuracion_local_autorizada('||parametro||')');
   if nuevo=d then raise exception 'Revisar autorización de precios';end if;
   if parametro='p_sucursal' then
    d=replace(nuevo,$s$ select tenant_id into t from gestlok_chat_private.sucursales where id=p_sucursal;$s$,$s$ if p_accion in ('preparar','guardar') and not gestlok_chat_private.es_creadora_chat() and p_datos->>'alcance' is distinct from 'local' then raise exception 'Solo podés modificar precios de tu local' using errcode='42501';end if;
 select tenant_id into t from gestlok_chat_private.sucursales where id=p_sucursal;$s$);
   else
    d=replace(nuevo,$s$ a=(d->>'id')::uuid;$s$,$s$ if not gestlok_chat_private.es_creadora_chat() and d->>'alcance' is distinct from 'local' then raise exception 'Solo podés modificar precios de tu local' using errcode='42501';end if;
 a=(d->>'id')::uuid;$s$);
   end if;
   if d=nuevo then raise exception 'Revisar alcance de precios';end if;execute d;
  end if;
 end loop;

 -- The public menu-photo storage policy uses this helper. Leave Chat-only
 -- uploads unchanged; WAI configuration photos follow the scoped permission.
 sig='public.gestlok_chat_puede_subir_carta(text)';
 d=pg_get_functiondef(sig::regprocedure);
 if strpos(d,'wai_configuracion_local_autorizada(v_id)')=0 then
  nuevo=replace(d,$s$ return gestlok_chat_private.nivel_config(v_id,'configurar')='configurar';$s$,$s$ if gestlok_chat_private.wai_autog_es_local(v_id) and not gestlok_chat_private.wai_configuracion_local_autorizada(v_id) then return false;end if;
 return gestlok_chat_private.nivel_config(v_id,'configurar')='configurar';$s$);
  if nuevo=d then raise exception 'Revisar permisos de fotos';end if;execute nuevo;
 end if;
end$patch$;
commit;
