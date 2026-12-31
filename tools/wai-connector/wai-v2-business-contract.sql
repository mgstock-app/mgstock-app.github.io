-- DRAFT: real branch and settings sources, new scoped business ledger. Never installed automatically.
begin;
create table if not exists gestlok_chat_private.wai_v2_contactos(
 sucursal_id uuid not null references gestlok_chat_private.wai_v2_comercial_locales(sucursal_id),
 clave text not null,telefono text not null check(telefono~'^[1-9][0-9]{7,14}$'),
 manual boolean not null default false,pendiente boolean not null default false,
 publicidad_consentimiento_at timestamptz,ultimo_contacto_at timestamptz,bienvenida_at timestamptz,pedido_at timestamptz,
 actualizado_at timestamptz not null default clock_timestamp(),primary key(sucursal_id,clave)
);
create table if not exists gestlok_chat_private.wai_v2_entradas(
 sucursal_id uuid not null,clave text not null,evento text not null check(evento~'^[a-f0-9]{64}$'),
 texto text not null check(length(texto) between 1 and 4096),creado_at timestamptz not null,
 primary key(sucursal_id,evento),foreign key(sucursal_id,clave) references gestlok_chat_private.wai_v2_contactos(sucursal_id,clave)
);
create index if not exists wai_v2_entradas_hilo on gestlok_chat_private.wai_v2_entradas(sucursal_id,clave,creado_at desc,evento);
create index if not exists wai_v2_contactos_bandeja on gestlok_chat_private.wai_v2_contactos(sucursal_id,actualizado_at desc,clave);
create index if not exists wai_v2_contactos_pendientes on gestlok_chat_private.wai_v2_contactos(sucursal_id,actualizado_at desc,clave) where pendiente;
alter table gestlok_chat_private.wai_v2_comercial_trabajos add column if not exists config_version uuid;
alter table gestlok_chat_private.wai_v2_comercial_trabajos add column if not exists media jsonb;
create index if not exists wai_v2_trabajos_hilo on gestlok_chat_private.wai_v2_comercial_trabajos(sucursal_id,destino,creado_at desc,trabajo_id);
alter table gestlok_chat_private.wai_v2_contactos enable row level security;
alter table gestlok_chat_private.wai_v2_entradas enable row level security;
revoke all on gestlok_chat_private.wai_v2_contactos,gestlok_chat_private.wai_v2_entradas from public,anon,authenticated;
-- Scope both tenant and branch; no calls to old motor/queue.
create or replace function gestlok_chat_private.wai_v2_excluido(p_sucursal uuid,p_telefono text)
returns boolean language sql stable set search_path='' as $$
 select coalesce((select exists(select 1 from gestlok_chat_private.whatsapp_excluidos e
 where e.tenant_id=s.tenant_id and e.sucursal_id=s.id and e.clave=gestlok_chat_private.whatsapp_exclusion_key('+'||p_telefono))
 or gestlok_chat_private.whatsapp_exclusion_key('+'||p_telefono) is null
 or gestlok_chat_private.whatsapp_exclusion_key('+'||p_telefono)=gestlok_chat_private.whatsapp_exclusion_key('+'||l.numero_clave)
 from gestlok_chat_private.sucursales s join gestlok_chat_private.wai_v2_comercial_locales l on l.sucursal_id=s.id
 where s.id=p_sucursal and s.activa),true)
$$;
create or replace function gestlok_chat_private.wai_v2_business_intent(p_texto text)
returns text language sql immutable set search_path='' as $$
 with n as(select btrim(regexp_replace(lower(translate(p_texto,'áéíóúÁÉÍÓÚ','aeiouaeiou')),'[^a-z0-9]+',' ','g')) t)
 select case when t~'\m(humano|persona|gerente|operador|reclamo|problema|queja|ayuda|error|cancelar|devolver|reembolso|no puedo|no funciona|no me deja|ya pague|ya pedi|ya compre|mi pedido|seguimiento|comprobante|cuando llega|cuanto tarda)\M' then 'humano'
 when t~'^(?:(?:hola|buenas|buen dia|buenas tardes|buenas noches)(?: y)? )?(?:el |un |otro )?(pedido|pedir)$'
 or t~'\m((quiero|quisiera|necesito|queria|me gustaria|puedo|podria) (hacer |realizar )?(un |otro )?(pedido|pedir|comprar|encargar)|te pido|les pido|te encargo|les encargo|hacer un pedido|realizar un pedido)\M'
 or(t!~'\m(cuanto (sale|salen|cuesta|cuestan)|que precio|precio de|tienen|hay stock|esta abierto|horario)\M' and(t~'\m([1-9][0-9]?|un|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|doce|media docena|una docena|docena) (de )?(empanadas?|pizzas?|carne|pollo|jamon|queso|verdura|humita|caprese|latas?|bebidas?|gaseosas?|salsas?|combos?|packs?)\M' or t~'\m(quiero|quisiera|queria|necesito|encargar) (un |una |unas |unos )?(empanadas?|pizzas?|combos?|packs?)\M')) then 'pedido'
 when t~'^(?:(?:ho+l+a+|holi+s?|buenas+|buen dia|buenos dias|buenas tardes|buenas noches)(?: (?:buenas+|buen dia|buenos dias|buenas tardes|buenas noches|como estas|como estan|como andas|como andan|como va|como te va|que tal|todo bien))?|como estas|como estan|como andas|como andan|como va|como te va|que tal)$' then 'enlace_web'
 when t~'^(gracias|muchas gracias|ok|dale|perfecto|listo|genial)$' then 'silencio' else 'humano' end from n
$$;
create or replace function gestlok_chat_private.wai_v2_business_recibir(
 p_sucursal uuid,p_linea uuid,p_equipo uuid,p_instancia uuid,p_generacion uuid,p_token text,
 p_evento text,p_contacto text,p_texto text,p_fecha timestamptz)
returns jsonb language plpgsql volatile set search_path='' as $$
declare k text;c gestlok_chat_private.wai_v2_contactos%rowtype;tipo text;conf jsonb;eg uuid;el uuid;n int;ahora timestamptz:=clock_timestamp();
begin
 if p_evento is null or p_evento!~'^[a-f0-9]{64}$' or p_contacto is null or p_contacto!~'^[1-9][0-9]{7,14}$' or p_texto is null or octet_length(p_texto) not between 1 and 4096 or p_fecha is null or p_fecha<ahora-interval '120 seconds' or p_fecha>ahora+interval '10 seconds' then return null;end if;
 if not gestlok_chat_private.wai_v2_comercial_autorizar(p_sucursal,p_linea,p_equipo,p_instancia,p_generacion,p_token) then return null;end if;
 if gestlok_chat_private.wai_v2_excluido(p_sucursal,p_contacto) then return jsonb_build_object('estado','excluido');end if;
 k:=gestlok_chat_private.whatsapp_exclusion_key('+'||p_contacto);
 insert into gestlok_chat_private.wai_v2_comercial_eventos(sucursal_id,tipo,evento,generacion) values(p_sucursal,'entrada',p_evento,p_generacion) on conflict do nothing;
 get diagnostics n=row_count;if n<>1 then return jsonb_build_object('estado','duplicado');end if;
 insert into gestlok_chat_private.wai_v2_contactos(sucursal_id,clave,telefono,ultimo_contacto_at) values(p_sucursal,k,p_contacto,ahora)
 on conflict(sucursal_id,clave) do update set telefono=excluded.telefono,ultimo_contacto_at=excluded.ultimo_contacto_at,actualizado_at=ahora returning * into c;
 insert into gestlok_chat_private.wai_v2_entradas values(p_sucursal,k,p_evento,p_texto,p_fecha);
 tipo:=gestlok_chat_private.wai_v2_business_intent(p_texto);
 if c.manual then
  if tipo<>'silencio' then update gestlok_chat_private.wai_v2_contactos set pendiente=true where sucursal_id=p_sucursal and clave=k;end if;
  return jsonb_build_object('estado','humano');
 end if;
 if tipo='silencio' or(tipo='pedido' and c.pedido_at>ahora-interval '30 seconds') then return jsonb_build_object('estado','sin_respuesta');end if;
 if tipo in ('pedido','enlace_web') then conf:=gestlok_chat_private.wai_v2_config_real(p_sucursal,tipo);end if;
 if conf is null then update gestlok_chat_private.wai_v2_contactos set manual=true,pendiente=true where sucursal_id=p_sucursal and clave=k;return jsonb_build_object('estado','humano');end if;
 select epoca into eg from gestlok_chat_private.wai_v2_comercial_global where id;
 select epoca into el from gestlok_chat_private.wai_v2_comercial_locales where sucursal_id=p_sucursal;
 insert into gestlok_chat_private.wai_v2_comercial_trabajos(sucursal_id,evento,tipo,destino,texto,epoca_global,epoca_local,vence_at) values(p_sucursal,p_evento,tipo,p_contacto,conf->>'texto',eg,el,ahora+interval '5 minutes') on conflict do nothing;
 update gestlok_chat_private.wai_v2_contactos set bienvenida_at=ahora,pedido_at=case when tipo='pedido' then ahora else pedido_at end where sucursal_id=p_sucursal and clave=k;
 return jsonb_build_object('estado','admitido','tipo',tipo);
end$$;
-- Read a bounded page only. Panel role, no automatic query / full inbox from mutations.
create or replace function public.gestlok_chat_wai_v2_bandeja(p_sucursal uuid,p_antes timestamptz default null,p_clave text default null,p_marca text default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare filas jsonb;marca text;senal boolean;
begin
 if auth.uid() is null or coalesce(gestlok_chat_private.wai_portal_nivel(p_sucursal),'') not in ('ver','gestionar','configurar') then return null;end if;
 if gestlok_chat_private.wai_v2_comercial_epoca() is null or not exists(select 1 from gestlok_chat_private.wai_v2_comercial_locales l where l.sucursal_id=p_sucursal and l.activo and l.hasta>now()) then return jsonb_build_object('pausado',true,'chats','[]'::jsonb);end if;
 if (p_antes is null)<>(p_clave is null) or (p_marca is not null and p_marca!~'^[a-f0-9]{64}$') then return null;end if;
 select coalesce(jsonb_agg(to_jsonb(q) order by q.actualizado_at desc,q.clave desc),'[]'::jsonb) into filas from (
 select c.clave,c.telefono,c.manual,c.pendiente,c.actualizado_at from gestlok_chat_private.wai_v2_contactos c where c.sucursal_id=p_sucursal and(p_antes is null or (c.actualizado_at,c.clave)<(p_antes,p_clave)) order by c.actualizado_at desc,c.clave desc limit 25) q;
 select exists(select 1 from gestlok_chat_private.wai_v2_comercial_senales z where z.sucursal_id=p_sucursal and z.verificada_hasta>now()) into senal;
 marca:=encode(sha256(convert_to(jsonb_build_object('chats',filas,'senal',senal)::text,'UTF8')),'hex');
 if marca=p_marca then return jsonb_build_object('pausado',false,'sin_cambios',true,'marca',marca,'senal',senal);end if;
 return jsonb_build_object('pausado',false,'chats',filas,'marca',marca,'senal',senal);
end$$;
-- Manager mutations are single-contact actions, never reload the inbox. The new
-- ledger deliberately does not infer marketing consent from an inbound message.
create or replace function public.gestlok_chat_wai_v2_accion(p_sucursal uuid,p_clave text,p_accion text,p_evento text default null,p_confirma boolean default false,p_version uuid default null)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare c gestlok_chat_private.wai_v2_contactos%rowtype;conf jsonb;eg uuid;el uuid;n int;ahora timestamptz:=clock_timestamp();
begin
 if auth.uid() is null or coalesce(gestlok_chat_private.wai_portal_nivel(p_sucursal),'') not in ('gestionar','configurar') or p_accion not in ('humano','finalizar','consentir_publicidad','revocar_publicidad','aviso_retira','publicidad') then return null;end if;
 eg:=gestlok_chat_private.wai_v2_comercial_epoca();if eg is null then return null;end if;
 select epoca into el from gestlok_chat_private.wai_v2_comercial_locales where sucursal_id=p_sucursal and activo and hasta>ahora for share;if not found then return null;end if;
 select * into c from gestlok_chat_private.wai_v2_contactos where sucursal_id=p_sucursal and clave=p_clave for update;if not found then return null;end if;
 if p_accion in ('humano','finalizar') then
  update gestlok_chat_private.wai_v2_contactos set manual=p_accion='humano',pendiente=false,actualizado_at=ahora where sucursal_id=p_sucursal and clave=p_clave;
  return jsonb_build_object('ok',true);
 elsif p_accion in ('consentir_publicidad','revocar_publicidad') then
  if p_accion='consentir_publicidad' and p_confirma is distinct from true then return null;end if;
  update gestlok_chat_private.wai_v2_contactos set publicidad_consentimiento_at=case when p_accion='consentir_publicidad' then ahora else null end where sucursal_id=p_sucursal and clave=p_clave;
  return jsonb_build_object('ok',true);
 end if;
 if p_confirma is distinct from true or p_evento is null or p_evento!~'^[a-f0-9]{64}$' or gestlok_chat_private.wai_v2_excluido(p_sucursal,c.telefono) then return null;end if;
 conf:=gestlok_chat_private.wai_v2_config_real(p_sucursal,p_accion);if conf is null then return null;end if;
 if p_accion='publicidad' and (c.publicidad_consentimiento_at is null or p_version is null or conf->>'version' is distinct from p_version::text) then return null;end if;
 -- Same click is idempotent; different content/recipient may not reuse an event.
 if exists(select 1 from gestlok_chat_private.wai_v2_comercial_trabajos j where j.sucursal_id=p_sucursal and j.evento=p_evento) then
  return case when exists(select 1 from gestlok_chat_private.wai_v2_comercial_trabajos j where j.sucursal_id=p_sucursal and j.evento=p_evento and j.destino=c.telefono and j.tipo=p_accion and j.texto=conf->>'texto' and j.media is not distinct from conf->'media') then jsonb_build_object('ok',true,'duplicado',true) end;
 end if;
 if exists(select 1 from gestlok_chat_private.wai_v2_comercial_trabajos j where j.sucursal_id=p_sucursal and j.destino=c.telefono and j.tipo=p_accion and j.creado_at>ahora-interval '30 seconds' and j.estado<>'cancelado') then return null;end if;
 insert into gestlok_chat_private.wai_v2_comercial_trabajos(sucursal_id,evento,tipo,destino,texto,epoca_global,epoca_local,vence_at,config_version,media) values(p_sucursal,p_evento,p_accion,c.telefono,conf->>'texto',eg,el,ahora+interval '5 minutes',p_version,conf->'media') on conflict do nothing;
 get diagnostics n=row_count;if n<>1 then return null;end if;
 update gestlok_chat_private.wai_v2_contactos set manual=true,pendiente=false,actualizado_at=ahora where sucursal_id=p_sucursal and clave=p_clave;
 return jsonb_build_object('ok',true);
end$$;
-- Selected thread only. Limit both branches of the UNION using the indexed
-- contact path. Old ledgers remain intact; no global scans or live customer data in QA.
create or replace function public.gestlok_chat_wai_v2_hilo(p_sucursal uuid,p_clave text,p_antes timestamptz default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare c gestlok_chat_private.wai_v2_contactos%rowtype;filas jsonb;promo uuid;
begin
 if auth.uid() is null or coalesce(gestlok_chat_private.wai_portal_nivel(p_sucursal),'') not in ('ver','gestionar','configurar') then return null;end if;
 if gestlok_chat_private.wai_v2_comercial_epoca() is null then return jsonb_build_object('pausado',true,'mensajes','[]'::jsonb);end if;
 select * into c from gestlok_chat_private.wai_v2_contactos where sucursal_id=p_sucursal and clave=p_clave;if not found then return null;end if;
 if not exists(select 1 from gestlok_chat_private.wai_v2_comercial_locales where sucursal_id=p_sucursal and activo and hasta>now()) then return jsonb_build_object('pausado',true,'mensajes','[]'::jsonb);end if;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.creado_at,x.id),'[]'::jsonb) into filas from(
 select * from ((select e.evento id,'entrada' direccion,e.texto,e.creado_at,'recibido' estado from gestlok_chat_private.wai_v2_entradas e where e.sucursal_id=p_sucursal and e.clave=p_clave and(p_antes is null or e.creado_at<p_antes) order by e.creado_at desc,e.evento desc limit 50)
 union all(select j.trabajo_id::text id,'salida' direccion,j.texto,j.creado_at,j.estado from gestlok_chat_private.wai_v2_comercial_trabajos j where j.sucursal_id=p_sucursal and j.destino=c.telefono and(p_antes is null or j.creado_at<p_antes) order by j.creado_at desc,j.trabajo_id desc limit 50)) q order by q.creado_at desc,q.id desc limit 50)x;
 select a.version into promo from gestlok_chat_private.wai_publicidad_config a where a.sucursal_id=p_sucursal and a.modo in ('publicidad','ambos') and(btrim(a.texto)<>'' or a.imagen_url<>'');
 return jsonb_build_object('mensajes',filas,'manual',c.manual,'pendiente',c.pendiente,'publicidad_consentida',c.publicidad_consentimiento_at is not null,'publicidad_version',promo);
end$$;
-- Only the actual first eligible queue row is checked; cancellation and claim
-- retain row lock through the same fenced transaction. No unbounded cleanup.
create or replace function gestlok_chat_private.wai_v2_business_operacion(p_sucursal uuid,p_linea uuid,p_equipo uuid,p_instancia uuid,p_generacion uuid,p_token text,p_operacion text,p_datos jsonb)
returns jsonb language plpgsql volatile set search_path='' as $$
declare t gestlok_chat_private.wai_v2_comercial_trabajos%rowtype;c gestlok_chat_private.wai_v2_contactos%rowtype;eg uuid;el uuid;pet uuid;validar boolean;
begin
 if p_operacion='tomar' then
  if coalesce(p_datos->>'peticion','')!~'^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$' or p_datos<>jsonb_build_object('peticion',p_datos->>'peticion') then return null;end if;
  if not gestlok_chat_private.wai_v2_comercial_autorizar(p_sucursal,p_linea,p_equipo,p_instancia,p_generacion,p_token) then return null;end if;
  select epoca into eg from gestlok_chat_private.wai_v2_comercial_global where id;select epoca into el from gestlok_chat_private.wai_v2_comercial_locales where sucursal_id=p_sucursal;
  pet:=(p_datos->>'peticion')::uuid;
  if exists(select 1 from gestlok_chat_private.wai_v2_comercial_trabajos where sucursal_id=p_sucursal and peticion=pet) then return jsonb_build_object('estado','peticion_repetida');end if;
  select * into t from gestlok_chat_private.wai_v2_comercial_trabajos where sucursal_id=p_sucursal and estado='pendiente' and epoca_global=eg and epoca_local=el and vence_at>clock_timestamp() order by creado_at,trabajo_id limit 1 for update skip locked;
  if not found then return jsonb_build_object('estado','sin_trabajo');end if;
  select * into c from gestlok_chat_private.wai_v2_contactos where sucursal_id=p_sucursal and clave=gestlok_chat_private.whatsapp_exclusion_key('+'||t.destino) for share;
  validar:=found and not gestlok_chat_private.wai_v2_excluido(p_sucursal,t.destino);
  if t.tipo in ('pedido','enlace_web') then validar:=validar and not c.manual and (gestlok_chat_private.wai_v2_config_real(p_sucursal,t.tipo)->>'texto') is not distinct from t.texto;
  elsif t.tipo='publicidad' then validar:=validar and c.publicidad_consentimiento_at is not null and exists(select 1 from gestlok_chat_private.wai_publicidad_config a where a.sucursal_id=p_sucursal and a.version=t.config_version and a.modo in ('publicidad','ambos') and ((t.media is null and a.imagen_url='' and a.texto=t.texto) or (t.media is not null and a.imagen_url=t.media->>'url' and a.texto=t.media->>'caption' and gestlok_chat_private.wai_publicidad_imagen_valida(p_sucursal,a.imagen_url))));end if;
  if validar is distinct from true then
   update gestlok_chat_private.wai_v2_comercial_trabajos set estado='cancelado',equipo_id=p_equipo,instancia=p_instancia,generacion=p_generacion,reserva=gen_random_uuid(),peticion=gen_random_uuid(),resultado_at=clock_timestamp() where sucursal_id=p_sucursal and trabajo_id=t.trabajo_id;
   return jsonb_build_object('estado','sin_trabajo','mas',exists(select 1 from gestlok_chat_private.wai_v2_comercial_trabajos where sucursal_id=p_sucursal and estado='pendiente' and epoca_global=eg and epoca_local=el and vence_at>clock_timestamp()));
  end if;
  -- Claim the exact checked row, not a second queue selection that could race.
  begin
   update gestlok_chat_private.wai_v2_comercial_trabajos set estado='reservado',equipo_id=p_equipo,instancia=p_instancia,generacion=p_generacion,reserva=gen_random_uuid(),peticion=pet where sucursal_id=p_sucursal and trabajo_id=t.trabajo_id and estado='pendiente' and vence_at>clock_timestamp() returning * into t;
   if not found then return jsonb_build_object('estado','sin_trabajo');end if;
  exception when unique_violation then return jsonb_build_object('estado','peticion_repetida');end;
  return jsonb_build_object('estado','reservado','trabajo_id',t.trabajo_id,'reserva',t.reserva,'tipo',t.tipo,'destino',t.destino,'texto',t.texto,'media',t.media,'mas',exists(select 1 from gestlok_chat_private.wai_v2_comercial_trabajos where sucursal_id=p_sucursal and estado='pendiente' and epoca_global=eg and epoca_local=el and vence_at>clock_timestamp()));
 end if;
 if p_operacion not in ('resultado','entrega') then return null;end if;
 return gestlok_chat_private.wai_v2_comercial_operacion(p_sucursal,p_linea,p_equipo,p_instancia,p_generacion,p_token,p_operacion,p_datos);
end$$;
revoke all on function gestlok_chat_private.wai_v2_business_operacion(uuid,uuid,uuid,uuid,uuid,text,text,jsonb) from public,anon,authenticated;
revoke all on function public.gestlok_chat_wai_v2_accion(uuid,text,text,text,boolean,uuid),public.gestlok_chat_wai_v2_hilo(uuid,text,timestamptz) from public,anon;
grant execute on function public.gestlok_chat_wai_v2_accion(uuid,text,text,text,boolean,uuid),public.gestlok_chat_wai_v2_hilo(uuid,text,timestamptz) to authenticated;
revoke all on function gestlok_chat_private.wai_v2_excluido(uuid,text),gestlok_chat_private.wai_v2_business_intent(text),gestlok_chat_private.wai_v2_business_recibir(uuid,uuid,uuid,uuid,uuid,text,text,text,text,timestamptz) from public,anon,authenticated;
revoke all on function public.gestlok_chat_wai_v2_bandeja(uuid,timestamptz,text,text) from public,anon;
grant execute on function public.gestlok_chat_wai_v2_bandeja(uuid,timestamptz,text,text) to authenticated;
commit;
