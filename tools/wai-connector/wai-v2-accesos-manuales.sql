-- BORRADOR: acciones manuales configuradas, sin activar motor ni enviar en migración.
begin;
alter table gestlok_chat_private.wai_v2_comercial_trabajos
 add column if not exists acceso_tipo text check(acceso_tipo in ('resena','canal','transferencia')),
 add column if not exists acceso_clave text check(acceso_clave~'^(AR:[0-9]{10}|[+][1-9][0-9]{7,14})$'),
 add column if not exists acceso_version text check(acceso_version~'^[a-f0-9]{64}$');
do $integridad$
begin
 if not exists(select 1 from pg_constraint where conrelid='gestlok_chat_private.wai_v2_comercial_trabajos'::regclass and conname='wai_v2_acceso_integridad') then
  alter table gestlok_chat_private.wai_v2_comercial_trabajos add constraint wai_v2_acceso_integridad check(
   (acceso_tipo is null and acceso_clave is null and acceso_version is null)
   or (tipo='texto' and media is null and menu_consulta is null and acceso_tipo is not null and acceso_clave is not null and acceso_version is not null));
 end if;
end$integridad$;
-- Existing queue tipo='texto' is intentional: no new runtime or legacy motor.
create unique index if not exists wai_v2_acceso_canal_unico
 on gestlok_chat_private.wai_v2_comercial_trabajos(sucursal_id,acceso_clave,acceso_version)
 where acceso_tipo='canal';
create index if not exists wai_v2_acceso_reciente
 on gestlok_chat_private.wai_v2_comercial_trabajos(sucursal_id,acceso_clave,acceso_tipo,acceso_version,creado_at desc)
 where acceso_tipo is not null;

-- The original payment configuration is arbitrary text. Only explicitly
-- labelled, format-checked business alias and holder are allowed; no freeform
-- copying of unknown lines, private banking data, credentials, or secrets.
create or replace function gestlok_chat_private.wai_v2_transferencia_publica(s uuid)
returns text language plpgsql stable set search_path='' as $$
declare d text;l text;a text;h text;
begin
 select datos_transferencia into d from gestlok_chat_private.sucursales where id=s and activa;
 if d is null or octet_length(d)>4096 then return null;end if;
 for l in select btrim(x,chr(13)||' ') from regexp_split_to_table(d,chr(10)) x loop
  if l~*'^alias[[:space:]]*:' then
   if a is not null then return null;end if;
   a:=btrim(substring(l from strpos(l,':')+1));
   if a!~'^[A-Za-z0-9.-]{6,20}$' then return null;end if;
  elsif l~*'^titular[[:space:]]*:' then
   if h is not null then return null;end if;
   h:=btrim(substring(l from strpos(l,':')+1));
   if h!~'^[[:alpha:]][[:alpha:] .,''’-]{0,99}$' or h~'[[:cntrl:]]' then return null;end if;
  end if;
 end loop;
 if a is null or h is null then return null;end if;
 return 'Datos para la transferencia:'||chr(10)||'Alias: '||a||chr(10)||'Titular: '||h;
end$$;
revoke all on function gestlok_chat_private.wai_v2_transferencia_publica(uuid) from public,anon,authenticated;
create or replace function gestlok_chat_private.wai_v2_acceso_contenido(s uuid,t text)
returns jsonb language plpgsql stable set search_path='' as $$
declare texto text;u text;m text;
begin
 if not exists(select 1 from gestlok_chat_private.sucursales where id=s and activa) then return null;end if;
 if t='resena' then
  u:=gestlok_chat_private.wai_link_resena_activo(s);
  if u is null or length(u)>400 then return null;end if;
  texto:='¡Gracias por elegirnos! Si querés compartir tu experiencia, podés dejarnos una reseña en Google. Es totalmente opcional: '||u;
 elsif t='canal' then
  if exists(select 1 from gestlok_chat_private.wai_publicidad_config where sucursal_id=s and modo='publicidad') then return null;end if;
  select url,plantilla into u,m from gestlok_chat_private.wai_canal_config where sucursal_id=s;
  if coalesce(u,'')!~'^https://(www[.])?whatsapp[.]com/channel/[A-Za-z0-9_-]+/?$' or length(u)>400
   or m is null or length(m) not between 1 and 850
   or (length(m)-length(replace(m,'{{enlace}}','')))<>length('{{enlace}}') then return null;end if;
  -- A channel invitation can mention promotions, but cannot solicit reviews
  -- alongside rewards. Review invitations live in the neutral action above.
  if lower(m)~'(rese[nñ]a|review|calificaci[oó]n)' and lower(m)~'(descuento|premio|regalo|recompensa|off|beneficio)' then return null;end if;
  texto:=replace(m,'{{enlace}}',u);
 elsif t='transferencia' then texto:=gestlok_chat_private.wai_v2_transferencia_publica(s);
 else return null;end if;
 if texto is null or length(texto) not between 1 and 1000 or octet_length(texto)>4096 then return null;end if;
 return jsonb_build_object('texto',texto,'version',encode(sha256(convert_to(t||chr(10)||texto,'UTF8')),'hex'));
end$$;
revoke all on function gestlok_chat_private.wai_v2_acceso_contenido(uuid,text) from public,anon,authenticated;

-- To include in an explicitly opened thread: booleans only, no links, alias
-- details or plaintext configuration, and NOT a separate polling call.
create or replace function gestlok_chat_private.wai_v2_accesos_estado(s uuid,k text)
returns jsonb language plpgsql stable set search_path='' as $$
declare c gestlok_chat_private.wai_v2_contactos%rowtype;v jsonb;
begin
 if auth.uid() is null or coalesce(gestlok_chat_private.wai_portal_nivel(s),'') not in ('gestionar','configurar') then return null;end if;
 select * into c from gestlok_chat_private.wai_v2_contactos where sucursal_id=s and clave=k;
 if not found or c.ultimo_contacto_at is null or gestlok_chat_private.whatsapp_exclusion_key('+'||c.telefono) is distinct from k
  or gestlok_chat_private.wai_v2_excluido(s,c.telefono) then return jsonb_build_object('resena',false,'canal',false,'transferencia',false);end if;
 v:=gestlok_chat_private.wai_v2_acceso_contenido(s,'canal');
 return jsonb_build_object('resena',gestlok_chat_private.wai_v2_acceso_contenido(s,'resena') is not null,
  'transferencia',gestlok_chat_private.wai_v2_acceso_contenido(s,'transferencia') is not null,
  'canal',v is not null and c.publicidad_consentimiento_at is not null and not exists(
   select 1 from gestlok_chat_private.wai_v2_comercial_trabajos where sucursal_id=s and acceso_clave=k and acceso_tipo='canal' and acceso_version=v->>'version'));
end$$;
revoke all on function gestlok_chat_private.wai_v2_accesos_estado(uuid,text) from public,anon,authenticated;

-- Only a deliberate, confirmed single-contact request, with existing signal,
-- current epochs, and branch-local canonical recipient. No motor activation.
create or replace function public.gestlok_chat_wai_v2_enviar_acceso(p_sucursal uuid,p_clave text,p_accion text,p_evento text,p_confirma boolean)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare c gestlok_chat_private.wai_v2_contactos%rowtype;cfg jsonb;eg uuid;el uuid;u uuid:=auth.uid();
 ahora timestamptz:=clock_timestamp();old gestlok_chat_private.wai_v2_comercial_trabajos%rowtype;n integer;
begin
 if u is null or coalesce(gestlok_chat_private.wai_portal_nivel(p_sucursal),'') not in ('gestionar','configurar')
  or coalesce(p_accion,'') not in ('resena','canal','transferencia') or p_confirma is distinct from true
  or p_evento is null or p_evento!~'^[a-f0-9]{64}$' or p_clave is null or p_clave!~'^(AR:[0-9]{10}|[+][1-9][0-9]{7,14})$' then return null;end if;
 eg:=gestlok_chat_private.wai_v2_comercial_epoca();if eg is null then return null;end if;
 select epoca into el from gestlok_chat_private.wai_v2_comercial_locales
  where sucursal_id=p_sucursal and activo and desde<=ahora and hasta>ahora for share;if not found then return null;end if;
 if not exists(select 1 from gestlok_chat_private.wai_v2_comercial_senales z where z.sucursal_id=p_sucursal and z.epoca_global=eg and z.epoca_local=el and z.verificada_hasta>ahora) then return null;end if;
 select * into c from gestlok_chat_private.wai_v2_contactos where sucursal_id=p_sucursal and clave=p_clave for update;
 if not found or c.ultimo_contacto_at is null or gestlok_chat_private.whatsapp_exclusion_key('+'||c.telefono) is distinct from p_clave
  or gestlok_chat_private.wai_v2_excluido(p_sucursal,c.telefono) or (p_accion='canal' and c.publicidad_consentimiento_at is null) then return null;end if;
 cfg:=gestlok_chat_private.wai_v2_acceso_contenido(p_sucursal,p_accion);if cfg is null then return null;end if;
 select * into old from gestlok_chat_private.wai_v2_comercial_trabajos where sucursal_id=p_sucursal and evento=p_evento;
 if found then return case when old.acceso_tipo=p_accion and old.acceso_clave=p_clave and old.acceso_version=cfg->>'version' and old.actor=u
  and old.destino=c.telefono and old.tipo='texto' and old.texto=cfg->>'texto' then jsonb_build_object('ok',true,'duplicado',true,'clave',p_clave) end;end if;
 -- Channel invitations are once per contact and content, even if delivery became
 -- uncertain. Repeated review/payment clicks are suppressed for 30 seconds.
 if exists(select 1 from gestlok_chat_private.wai_v2_comercial_trabajos where sucursal_id=p_sucursal and acceso_clave=p_clave
  and acceso_tipo=p_accion and acceso_version=cfg->>'version' and (p_accion='canal' or (estado<>'cancelado' and creado_at>ahora-interval '30 seconds'))) then return null;end if;
 insert into gestlok_chat_private.wai_v2_comercial_trabajos(sucursal_id,evento,tipo,destino,texto,epoca_global,epoca_local,vence_at,actor,acceso_tipo,acceso_clave,acceso_version)
 values(p_sucursal,p_evento,'texto',c.telefono,cfg->>'texto',eg,el,ahora+interval '5 minutes',u,p_accion,p_clave,cfg->>'version') on conflict do nothing;
 get diagnostics n=row_count;if n<>1 then return null;end if;
 -- A manual response takes ownership, exactly like ordinary manual text.
 update gestlok_chat_private.wai_v2_contactos set manual=true,pendiente=false,actualizado_at=ahora where sucursal_id=p_sucursal and clave=p_clave;
 return jsonb_build_object('ok',true,'clave',p_clave);
end$$;
revoke all on function public.gestlok_chat_wai_v2_enviar_acceso(uuid,text,text,text,boolean) from public,anon,authenticated;
grant execute on function public.gestlok_chat_wai_v2_enviar_acceso(uuid,text,text,text,boolean) to authenticated;

-- Preserve the current claim implementation (including menu/picture patches).
-- Add only an independent check immediately before its cancellation/reserve
-- branch. This protects queued invitations after consent/config/exclusion change.
do $patch$
declare d text;anchor constant text:='  if validar is distinct from true then';nuevo text;
begin
 d:=pg_get_functiondef('gestlok_chat_private.wai_v2_business_operacion(uuid,uuid,uuid,uuid,uuid,text,text,jsonb)'::regprocedure);
 if strpos(d,'t.acceso_tipo is not null')=0 then
  if (length(d)-length(replace(d,anchor,'')))/length(anchor)<>1 then raise exception 'Revisar contrato de reserva';end if;
  nuevo:=replace(d,anchor,$new$  if t.acceso_tipo is not null then
   validar:=validar and t.tipo='texto' and t.media is null and t.menu_consulta is null and t.acceso_clave=c.clave and t.destino=c.telefono and c.ultimo_contacto_at is not null
    and (t.acceso_tipo<>'canal' or c.publicidad_consentimiento_at is not null)
    and encode(sha256(convert_to(t.acceso_tipo||chr(10)||t.texto,'UTF8')),'hex')=t.acceso_version
    and (gestlok_chat_private.wai_v2_acceso_contenido(p_sucursal,t.acceso_tipo)->>'version') is not distinct from t.acceso_version;
  end if;
$new$||anchor);
  execute nuevo;
 end if;
end$patch$;
commit;
