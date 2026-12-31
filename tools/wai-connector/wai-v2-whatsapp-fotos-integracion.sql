-- Candidate integration built from exact live pg_proc definitions (read-only checked 2026-12-31); requires wai-v2-whatsapp-fotos.sql first.
-- No flag changes; no public RPC. Do not apply until transport+installer ready.
begin;
CREATE OR REPLACE FUNCTION gestlok_chat_private.wai_v2_menu_consulta(p_texto text, p_base text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
 with n as(select gestlok_chat_private.wai_v2_menu_normalizar(p_texto) t)
 select case when p_base='pedido' or p_base='silencio' or t~'(^| )(humano|persona|gerente|operador|reclamo|problema|queja|ayuda|error|cancelar|devolver|reembolso|no puedo|no funciona|no me deja|ya pague|ya pedi|ya compre|mi pedido|seguimiento|comprobante|cuando llega|cuanto tarda)( |$)' then null
  when t~'^(hola |buenas |buen dia |buenos dias |buenas tardes |buenas noches )?(3|horario|horarios|horarios y ubicacion|horario y ubicacion|ubicacion|direccion|ver horarios|ver ubicacion|donde estan|donde queda|donde quedan|donde se encuentran|cual es la direccion|cuales son los horarios|que horario tienen|a que hora abren|a que hora cierran|estan abiertos|esta abierto|esta abierta|estan trabajando)$' then 'horarios'
  when gestlok_chat_private.wai_v2_menu_fotos_consulta(p_texto,p_base) is not null then gestlok_chat_private.wai_v2_menu_fotos_consulta(p_texto,p_base)
  when p_base='enlace_web' then 'inicio'
  when t~'^(hola )?(1|menu|carta|precios|ver carta|ver menu|ver precios|mostrar carta|mostrar menu)$' then 'carta'
  when t~'^(hola )?(2|promos|promociones|ver promos|ver promociones|que promos tienen|que promociones tienen)$' then 'promos'
  when t~'^(empanadas|pizzas|bebidas|postres|adicionales|pizzas family 8 porciones|pizzas indi|promos individuales|promos para compartir)$' then 'categoria '||t
  when t~'^categoria [a-z0-9 ]{1,90}$' then t else null end from n
$function$;
CREATE OR REPLACE FUNCTION gestlok_chat_private.wai_v2_menu_responder(p_sucursal uuid, p_consulta text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare filas jsonb;txt text;linea text;r record;busqueda text;cant int:=0;nombre_local text;horario_local text;direccion_local text;ubicacion_local text;foto jsonb;
begin
 if not gestlok_chat_private.wai_v2_menu_habilitado(p_sucursal) then return null;end if;
 if p_consulta='inicio' then
  return jsonb_build_object('texto','¡Hola! ¿Cómo podemos ayudarte?'||chr(10)||'1. Ver carta y precios'||chr(10)||'2. Ver promociones'||chr(10)||'3. Horarios y ubicación'||chr(10)||'Escribí PEDIDO para realizar tu pedido o PERSONA para hablar con nuestro equipo.');
 end if;
 if p_consulta='horarios' then
  -- One branch-scoped row; never load catalog/images or generate a guessed location.
  select nullif(btrim(s.horario),''),nullif(btrim(s.direccion),''),nullif(btrim(s.ubicacion_url),'')
  into horario_local,direccion_local,ubicacion_local
  from gestlok_chat_private.sucursales s where s.id=p_sucursal and s.activa;
  if not found then return null;end if;
  -- Only accept configured HTTPS links with a plain host; do not truncate URLs.
  if ubicacion_local!~*'^https://[a-z0-9]([a-z0-9.-]*[a-z0-9])?(:[0-9]{1,5})?([/?#][^[:space:]<>]*)?$' or length(ubicacion_local)>700 then ubicacion_local:=null;end if;
  if horario_local is null and direccion_local is null and ubicacion_local is null then return null;end if;
  txt:='📍 Horarios y ubicación';
  if horario_local is not null then txt:=txt||chr(10)||'Horarios: '||left(horario_local,480);end if;
  if direccion_local is not null then txt:=txt||chr(10)||'Dirección: '||left(direccion_local,480);end if;
  if ubicacion_local is not null then txt:=txt||chr(10)||'Mapa: '||ubicacion_local;end if;
  return jsonb_build_object('texto',txt||chr(10)||chr(10)||'Escribí PERSONA si necesitás ayuda.');
 end if;
 foto:=gestlok_chat_private.wai_v2_menu_fotos_responder(p_sucursal,p_consulta);
 if foto is not null then return foto;end if;
 if p_consulta~'^precios [a-z0-9 ]{1,90}$' then p_consulta:='categoria '||substr(p_consulta,9);end if;
 if p_consulta is null or p_consulta not in ('carta','promos') and p_consulta!~'^categoria [a-z0-9 ]{1,90}$' then return null;end if;
 filas:=gestlok_chat_private.wai_v2_menu_filas_snapshot(p_sucursal);if filas is null then return null;end if;
 if p_consulta='carta' then
  txt:='📋 Carta y precios'||chr(10)||'Elegí una categoría escribiendo CATEGORÍA y su nombre:'||chr(10);
  for r in select x.categoria,min(x.co) co from jsonb_to_recordset(filas) as x(categoria text,co int) group by x.categoria order by co,x.categoria loop
   linea:='• '||r.categoria||chr(10);if length(txt||linea)>1750 then exit;end if;txt:=txt||linea;cant:=cant+1;
  end loop;
 else
  busqueda:=case when p_consulta='promos' then 'promos' else substr(p_consulta,11) end;
  txt:=case when p_consulta='promos' then '🎉 Promociones disponibles' else '📋 '||initcap(busqueda) end||chr(10);
  for r in select x.* from jsonb_to_recordset(filas) as x(categoria text,co int,po int,nombre text,precio numeric,disponible boolean)
   where (busqueda='promos' and gestlok_chat_private.wai_v2_menu_normalizar(x.categoria)~'^promo' and x.disponible)
    or (busqueda<>'promos' and (gestlok_chat_private.wai_v2_menu_normalizar(x.categoria)=busqueda or (busqueda='pizzas' and gestlok_chat_private.wai_v2_menu_normalizar(x.categoria)~'^pizzas ')))
   order by x.co,x.po,x.nombre loop
   linea:='• '||r.nombre||case when not r.disponible then ' · Sin stock' when r.precio is null then ' · Consultar precio' else ' · $'||replace(r.precio::text,'.',',') end||chr(10);
   if length(txt||linea)>1750 then exit;end if;txt:=txt||linea;cant:=cant+1;
  end loop;
 end if;
 if cant=0 then
  txt:=case when p_consulta='promos' then 'No encontramos promociones disponibles en este momento.' else 'No encontramos esa categoría disponible.' end||chr(10);
 end if;
 return jsonb_build_object('texto',txt||chr(10)||'Escribí CARTA para volver o PERSONA si necesitás ayuda.');
end$function$;
CREATE OR REPLACE FUNCTION gestlok_chat_private.wai_v2_business_recibir(p_sucursal uuid, p_linea uuid, p_equipo uuid, p_instancia uuid, p_generacion uuid, p_token text, p_evento text, p_contacto text, p_texto text, p_fecha timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare k text;c gestlok_chat_private.wai_v2_contactos%rowtype;tipo text;consulta text;conf jsonb;eg uuid;el uuid;n int;ahora timestamptz:=clock_timestamp();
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
 consulta:=gestlok_chat_private.wai_v2_menu_consulta(p_texto,tipo);
 if consulta is not null and gestlok_chat_private.wai_v2_menu_habilitado(p_sucursal) then
  conf:=gestlok_chat_private.wai_v2_menu_responder(p_sucursal,consulta);tipo:='texto';
 else
  consulta:=null;if tipo in ('pedido','enlace_web') then conf:=gestlok_chat_private.wai_v2_config_real(p_sucursal,tipo);end if;
 end if;
 if conf is null then update gestlok_chat_private.wai_v2_contactos set manual=true,pendiente=true where sucursal_id=p_sucursal and clave=k;return jsonb_build_object('estado','humano');end if;
 select epoca into eg from gestlok_chat_private.wai_v2_comercial_global where id;
 select epoca into el from gestlok_chat_private.wai_v2_comercial_locales where sucursal_id=p_sucursal;
 insert into gestlok_chat_private.wai_v2_comercial_trabajos(sucursal_id,evento,tipo,destino,texto,epoca_global,epoca_local,vence_at,menu_consulta,media) values(p_sucursal,p_evento,tipo,p_contacto,conf->>'texto',eg,el,ahora+interval '5 minutes',consulta,case when tipo='texto' and consulta is not null and conf->'media'->>'kind'='carta' then conf->'media' else null end) on conflict do nothing;
 update gestlok_chat_private.wai_v2_contactos set bienvenida_at=ahora,pedido_at=case when tipo='pedido' then ahora else pedido_at end where sucursal_id=p_sucursal and clave=k;
 return jsonb_build_object('estado','admitido','tipo',tipo);
end$function$;
CREATE OR REPLACE FUNCTION gestlok_chat_private.wai_v2_business_operacion(p_sucursal uuid, p_linea uuid, p_equipo uuid, p_instancia uuid, p_generacion uuid, p_token text, p_operacion text, p_datos jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare t gestlok_chat_private.wai_v2_comercial_trabajos%rowtype;c gestlok_chat_private.wai_v2_contactos%rowtype;eg uuid;el uuid;pet uuid;validar boolean;conf jsonb;media_actual jsonb;interaccion_actual jsonb;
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
  if t.menu_consulta is not null then
   conf:=gestlok_chat_private.wai_v2_menu_responder(p_sucursal,t.menu_consulta);
   validar:=validar and not c.manual and (conf->>'texto') is not distinct from t.texto;
   -- Never promote a reserved text job to media. A deleted, modified or
   -- newly invalid photo downgrades to the original text, with no extra job.
   media_actual:=case when t.tipo='texto' and t.media->>'kind'='carta' and t.media=conf->'media' then t.media else null end;
   if t.menu_consulta='carta' and exists(select 1 from gestlok_chat_private.wai_v2_menu_whatsapp_config where sucursal_id=p_sucursal and activa and botones_nativos) then
    if conf?'categorias' then interaccion_actual:=jsonb_build_object('interaccion',jsonb_build_object('consulta','carta','categorias',conf->'categorias'));
    -- A configured page list may intentionally omit vote options (too many,
    -- duplicate); use only text and never invent choices from another list.
    elsif gestlok_chat_private.wai_v2_menu_fotos_habilitado(p_sucursal) and exists(select 1 from gestlok_chat_private.wai_carta_paginas where sucursal_id=p_sucursal and activa and length(titulo) between 1 and 90) then interaccion_actual:='{}'::jsonb;
    else interaccion_actual:=gestlok_chat_private.wai_v2_menu_interaccion(p_sucursal,t.menu_consulta);end if;
   end if;
  elsif t.tipo in ('pedido','enlace_web') then validar:=validar and not c.manual and (gestlok_chat_private.wai_v2_config_real(p_sucursal,t.tipo)->>'texto') is not distinct from t.texto;
  elsif t.tipo='publicidad' then validar:=validar and c.publicidad_consentimiento_at is not null and exists(select 1 from gestlok_chat_private.wai_publicidad_config a where a.sucursal_id=p_sucursal and a.version=t.config_version and a.modo in ('publicidad','ambos') and ((t.media is null and a.imagen_url='' and a.texto=t.texto) or (t.media is not null and a.imagen_url=t.media->>'url' and a.texto=t.media->>'caption' and gestlok_chat_private.wai_publicidad_imagen_valida(p_sucursal,a.imagen_url))));end if;
  if validar is distinct from true then
   update gestlok_chat_private.wai_v2_comercial_trabajos set estado='cancelado',equipo_id=p_equipo,instancia=p_instancia,generacion=p_generacion,reserva=gen_random_uuid(),peticion=gen_random_uuid(),resultado_at=clock_timestamp() where sucursal_id=p_sucursal and trabajo_id=t.trabajo_id;
   return jsonb_build_object('estado','sin_trabajo','mas',exists(select 1 from gestlok_chat_private.wai_v2_comercial_trabajos where sucursal_id=p_sucursal and estado='pendiente' and epoca_global=eg and epoca_local=el and vence_at>clock_timestamp()));
  end if;
  -- Claim the exact checked row, not a second queue selection that could race.
  begin
   update gestlok_chat_private.wai_v2_comercial_trabajos set media=case when t.menu_consulta is not null then media_actual else t.media end,estado='reservado',equipo_id=p_equipo,instancia=p_instancia,generacion=p_generacion,reserva=gen_random_uuid(),peticion=pet where sucursal_id=p_sucursal and trabajo_id=t.trabajo_id and estado='pendiente' and vence_at>clock_timestamp() returning * into t;
   if not found then return jsonb_build_object('estado','sin_trabajo');end if;
  exception when unique_violation then return jsonb_build_object('estado','peticion_repetida');end;
  return jsonb_build_object('estado','reservado','trabajo_id',t.trabajo_id,'reserva',t.reserva,'tipo',t.tipo,'destino',t.destino,'texto',t.texto,'media',t.media,'mas',exists(select 1 from gestlok_chat_private.wai_v2_comercial_trabajos where sucursal_id=p_sucursal and estado='pendiente' and epoca_global=eg and epoca_local=el and vence_at>clock_timestamp())) || case when t.tipo='texto' and t.menu_consulta is not null and t.media is null then coalesce(interaccion_actual,gestlok_chat_private.wai_v2_menu_interaccion(p_sucursal,t.menu_consulta),'{}'::jsonb) else '{}'::jsonb end;
 end if;
 if p_operacion not in ('resultado','entrega') then return null;end if;
 return gestlok_chat_private.wai_v2_comercial_operacion(p_sucursal,p_linea,p_equipo,p_instancia,p_generacion,p_token,p_operacion,p_datos);
end$function$;
commit;
