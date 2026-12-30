-- DRAFT: use real existing WAI configuration, without copying it or activating a motor.
-- Private only. Caller must establish fenced inbound or authenticated manager action.
begin;
create table if not exists gestlok_chat_private.wai_v2_mensajes_local(
 sucursal_id uuid primary key references gestlok_chat_private.sucursales(id),bienvenida text,aviso_retira text,
 actualizado_por uuid not null,actualizado_at timestamptz not null default now()
);
alter table gestlok_chat_private.wai_v2_mensajes_local enable row level security;
revoke all on gestlok_chat_private.wai_v2_mensajes_local from public,anon,authenticated;
create or replace function public.gestlok_chat_wai_v2_mensajes(p_sucursal uuid,p_accion text default 'obtener',p_bienvenida text default null,p_aviso text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare c gestlok_chat_private.wai_v2_mensajes_local%rowtype;begin
 if auth.uid() is null or coalesce(gestlok_chat_private.wai_portal_nivel(p_sucursal),'')<>'configurar' or p_accion not in ('obtener','guardar') or not exists(select 1 from gestlok_chat_private.sucursales where id=p_sucursal and activa) then return null;end if;
 if p_accion='guardar' then
  if p_bienvenida is not null and(length(btrim(p_bienvenida)) not between 1 and 850 or length(p_bienvenida)-length(replace(p_bienvenida,'{{enlace}}',''))<>length('{{enlace}}') or p_bienvenida~*'https?://') or p_aviso is not null and(length(btrim(p_aviso)) not between 1 and 1000 or p_aviso~*'https?://' or length(p_aviso)-length(replace(p_aviso,'{{resena}}',''))>length('{{resena}}')) then return null;end if;
  insert into gestlok_chat_private.wai_v2_mensajes_local(sucursal_id,bienvenida,aviso_retira,actualizado_por) values(p_sucursal,p_bienvenida,p_aviso,auth.uid()) on conflict(sucursal_id) do update set bienvenida=excluded.bienvenida,aviso_retira=excluded.aviso_retira,actualizado_por=excluded.actualizado_por,actualizado_at=now();
 end if;
 select * into c from gestlok_chat_private.wai_v2_mensajes_local where sucursal_id=p_sucursal;
 return jsonb_build_object('bienvenida',coalesce(c.bienvenida,'¡Hola!  Para consultar nuestra carta, promociones y realizar tu pedido, ingresá a:'||chr(10)||'{{enlace}}'||chr(10)||chr(10)||'Si necesitás atención de una persona, escribinos por acá.'),'aviso_retira',coalesce(c.aviso_retira,public.gestlok_chat_wai_aviso_retira(p_sucursal)),'personalizado_aviso',c.aviso_retira is not null);
end$$;
revoke all on function public.gestlok_chat_wai_v2_mensajes(uuid,text,text,text) from public,anon;
grant execute on function public.gestlok_chat_wai_v2_mensajes(uuid,text,text,text) to authenticated;
create or replace function gestlok_chat_private.wai_v2_config_real(p_sucursal uuid,p_tipo text)
returns jsonb language plpgsql stable set search_path='' as $$
declare s_slug text; u text; plantilla text; texto text; ad record; activo boolean; cantidad int;
begin
 if p_tipo not in ('pedido','enlace_web','aviso_retira','publicidad') then return null;end if;
 -- Scope is checked before touching WAI configuration; no global listings, no catalog reads.
 if gestlok_chat_private.wai_v2_comercial_epoca() is null then return null;end if;
 select s.slug into s_slug from gestlok_chat_private.sucursales s
 join gestlok_chat_private.wai_v2_comercial_locales l on l.sucursal_id=s.id
 where s.id=p_sucursal and s.activa and l.activo and l.hasta>now();
 if not found then return null;end if;
 if p_tipo in ('pedido','enlace_web') then
  -- Existing bot toggle; no legacy agent or queue routines are invoked.
  select c.agente_activo into activo from gestlok_chat_private.wai_atencion_config c where c.sucursal_id=p_sucursal;
  if activo is distinct from true then return null;end if;
  if p_tipo='pedido' then
   select e.url into u from gestlok_chat_private.wai_enlaces_pedidos e where e.sucursal_id=p_sucursal;
   if u is null or length(u)>900 or u!~*'^https://[^/@[:space:]?#]+([/?#][^[:space:]]*)?$' or position(chr(92) in u)>0 then return null;end if;
   plantilla:=gestlok_chat_private.wai_pedido_texto_efectivo(p_sucursal);
   if plantilla is null or length(btrim(plantilla)) not between 1 and 850 or length(plantilla)-length(replace(plantilla,'{{enlace}}',''))<>length('{{enlace}}') or plantilla~*'https?://' then return null;end if;
   texto:=replace(plantilla,'{{enlace}}',u);
  else
   if s_slug is null or s_slug!~'^[a-z0-9]+(-[a-z0-9]+)*$' then return null;end if;
   u:='https://gestlok.com.ar/chat/?s='||s_slug;
   select c.bienvenida into plantilla from gestlok_chat_private.wai_v2_mensajes_local c where c.sucursal_id=p_sucursal;
   texto:=case when plantilla is null then '¡Hola!  Para consultar nuestra carta, promociones y realizar tu pedido, ingresá a:'||chr(10)||u||chr(10)||chr(10)||'Si necesitás atención de una persona, escribinos por acá.' else replace(plantilla,'{{enlace}}',u) end;
  end if;
 else
  -- No authenticated manager means no manual message. Use real branch role.
  if auth.uid() is null or coalesce(gestlok_chat_private.wai_portal_nivel(p_sucursal),'') not in ('gestionar','configurar') then return null;end if;
  if p_tipo='aviso_retira' then
   select c.aviso_retira into plantilla from gestlok_chat_private.wai_v2_mensajes_local c where c.sucursal_id=p_sucursal;
   texto:=case when plantilla is null then public.gestlok_chat_wai_aviso_retira(p_sucursal) else replace(plantilla,'{{resena}}',coalesce(gestlok_chat_private.wai_link_resena_activo(p_sucursal),'')) end;
  else
   select c.texto,c.imagen_url,c.modo,c.version into ad from gestlok_chat_private.wai_publicidad_config c where c.sucursal_id=p_sucursal;
   if not found or ad.modo not in ('publicidad','ambos') then return null;end if;
   if coalesce(ad.imagen_url,'')<>'' then
    if not gestlok_chat_private.wai_publicidad_imagen_valida(p_sucursal,ad.imagen_url) then return null;end if;
    select case when(o.metadata->>'size')~'^[0-9]{1,7}$' then (o.metadata->>'size')::int end into cantidad from storage.objects o where o.bucket_id='gestlok-chat-cartas' and o.name=split_part(ad.imagen_url,'/gestlok-chat-cartas/',2);
    if cantidad is null or cantidad not between 1 and 409600 then return null;end if;
    return jsonb_build_object('texto',case when btrim(ad.texto)='' then 'Publicidad · imagen' else ad.texto end,'version',ad.version,'media',jsonb_build_object('url',ad.imagen_url,'bytes',cantidad,'caption',ad.texto));
   end if;
   texto:=ad.texto;
   if length(btrim(coalesce(texto,''))) not between 1 and 2048 then return null;end if;
   return jsonb_build_object('texto',texto,'version',ad.version);
  end if;
 end if;
 if length(btrim(coalesce(texto,''))) not between 1 and 2048 then return null;end if;
 return jsonb_build_object('texto',texto);
end$$;
revoke all on function gestlok_chat_private.wai_v2_config_real(uuid,text) from public,anon,authenticated;
commit;
