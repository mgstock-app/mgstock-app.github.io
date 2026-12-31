-- Candidate continuation after confirmed physical photo; no automatic activation.
begin;
alter table gestlok_chat_private.wai_v2_comercial_trabajos add column if not exists continuacion_de uuid;
create unique index if not exists wai_v2_foto_nav_unica on gestlok_chat_private.wai_v2_comercial_trabajos(sucursal_id,continuacion_de) where continuacion_de is not null;
create or replace function gestlok_chat_private.wai_v2_foto_nav(t gestlok_chat_private.wai_v2_comercial_trabajos)
returns jsonb language plpgsql volatile set search_path='' as $$
declare cat text; conf jsonb;n int;promos boolean;pedido boolean;txt text:='¿Qué te gustaría hacer ahora?';
begin
 if t.estado not in ('enviado','entregado') or t.tipo<>'texto' or t.media->>'kind' is distinct from 'carta' or t.menu_consulta is null or t.menu_consulta!~'^(categoria|foto) [a-z0-9 ]{1,90}$' or t.vence_at<=clock_timestamp() or not exists(select 1 from gestlok_chat_private.wai_v2_menu_whatsapp_config where sucursal_id=t.sucursal_id and activa and fotos and botones_nativos) then return null;end if;
 cat:=substr(t.menu_consulta,strpos(t.menu_consulta,' ')+1);
 conf:=gestlok_chat_private.wai_v2_menu_responder(t.sucursal_id,t.menu_consulta);
 if conf->'media' is distinct from t.media or conf->>'texto' is distinct from t.texto then return null;end if;
 select count(*),coalesce(bool_or(lower(titulo) like '%promo%'),false) into n,promos from gestlok_chat_private.wai_carta_paginas where sucursal_id=t.sucursal_id and activa and length(titulo) between 1 and 90;
 pedido:=gestlok_chat_private.wai_v2_config_real(t.sucursal_id,'pedido') is not null;
 -- Fallback wording remains usable on a client without poll support.
 txt:=txt||chr(10)||case when n>1 then 'Escribí CARTA para seguir viendo.'||chr(10) else '' end||'Escribí PRECIOS '||cat||' para consultar productos y precios.'||chr(10)||case when pedido then 'Escribí PEDIDO para pedir.'||chr(10) else '' end||'Escribí PERSONA para hablar con nuestro equipo.';
 return jsonb_build_object('texto',txt,'interaccion',jsonb_build_object('consulta','foto_nav','categoria',cat,'otras',n>1,'promos',promos,'pedido',pedido));
end$$;
revoke all on function gestlok_chat_private.wai_v2_foto_nav(gestlok_chat_private.wai_v2_comercial_trabajos) from public,anon,authenticated;
CREATE OR REPLACE FUNCTION gestlok_chat_private.wai_v2_business_operacion(p_sucursal uuid, p_linea uuid, p_equipo uuid, p_instancia uuid, p_generacion uuid, p_token text, p_operacion text, p_datos jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare t gestlok_chat_private.wai_v2_comercial_trabajos%rowtype;c gestlok_chat_private.wai_v2_contactos%rowtype;eg uuid;el uuid;pet uuid;validar boolean;conf jsonb;media_actual jsonb;interaccion_actual jsonb;primario gestlok_chat_private.wai_v2_comercial_trabajos%rowtype;registrado jsonb;nav jsonb;n int;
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
  if t.menu_consulta='foto_nav' then
   select * into primario from gestlok_chat_private.wai_v2_comercial_trabajos where sucursal_id=p_sucursal and trabajo_id=t.continuacion_de;
   nav:=case when found then gestlok_chat_private.wai_v2_foto_nav(primario) else null end;
   validar:=validar and not c.manual and c.ultimo_contacto_at<=primario.creado_at and nav is not null and t.destino=primario.destino and t.epoca_global=primario.epoca_global and t.epoca_local=primario.epoca_local and t.texto=nav->>'texto';
   interaccion_actual:=nav-'texto';
  elsif t.menu_consulta is not null then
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
 if p_operacion='resultado' and p_datos?'media_enviada' then
  if p_datos->'media_enviada'<>'true'::jsonb or p_datos->>'estado'<>'enviado' or p_datos<>jsonb_build_object('trabajo_id',p_datos->>'trabajo_id','reserva',p_datos->>'reserva','estado','enviado','media_enviada',true) then return null;end if;
  -- Underlying exact-scope authorization + result transition holds row and lease locks.
  registrado:=gestlok_chat_private.wai_v2_comercial_operacion(p_sucursal,p_linea,p_equipo,p_instancia,p_generacion,p_token,p_operacion,p_datos-'media_enviada');
  if registrado->>'estado' is distinct from 'registrado' then return registrado;end if;
  select * into t from gestlok_chat_private.wai_v2_comercial_trabajos where sucursal_id=p_sucursal and trabajo_id=(p_datos->>'trabajo_id')::uuid and equipo_id=p_equipo and instancia=p_instancia and generacion=p_generacion and reserva=(p_datos->>'reserva')::uuid;
  if not found then return registrado;end if;
  nav:=gestlok_chat_private.wai_v2_foto_nav(t);if nav is null then return registrado;end if;
  select * into c from gestlok_chat_private.wai_v2_contactos where sucursal_id=p_sucursal and clave=gestlok_chat_private.whatsapp_exclusion_key('+'||t.destino) for share;
  if not found or c.manual or c.ultimo_contacto_at is null or c.ultimo_contacto_at>t.creado_at or gestlok_chat_private.wai_v2_excluido(p_sucursal,t.destino) or t.vence_at<=clock_timestamp() then return registrado;end if;
  insert into gestlok_chat_private.wai_v2_comercial_trabajos(sucursal_id,evento,tipo,destino,texto,epoca_global,epoca_local,vence_at,menu_consulta,continuacion_de)
  values(p_sucursal,encode(sha256(convert_to(t.evento||':foto-nav-v1','UTF8')),'hex'),'texto',t.destino,nav->>'texto',t.epoca_global,t.epoca_local,least(t.vence_at,clock_timestamp()+interval '60 seconds'),'foto_nav',t.trabajo_id) on conflict do nothing;
  get diagnostics n=row_count;
  return registrado||jsonb_build_object('mas',n=1);
 end if;
 return gestlok_chat_private.wai_v2_comercial_operacion(p_sucursal,p_linea,p_equipo,p_instancia,p_generacion,p_token,p_operacion,p_datos);
end$function$;
commit;
