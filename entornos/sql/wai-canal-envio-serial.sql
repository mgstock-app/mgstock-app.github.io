-- WAI: per-line channel invitation claim serialization and cooldown.
CREATE OR REPLACE FUNCTION public.gestlok_chat_wai_piloto_motor(p_id uuid, p_clave text, p_revision uuid, p_accion text, p_piloto uuid DEFAULT NULL::uuid, p_jid text DEFAULT NULL::text, p_evento text DEFAULT NULL::text, p_texto text DEFAULT NULL::text, p_mensaje uuid DEFAULT NULL::uuid, p_estado text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare p gestlok_chat_private.wai_pilotos%rowtype; m gestlok_chat_private.wai_mensajes%rowtype; jid text; entrada uuid; voto jsonb;
begin
 if p_clave is null or p_clave !~ '^[a-f0-9]{64}$' or not exists(
 select 1 from gestlok_chat_private.wai_sesiones w join gestlok_chat_private.whatsapp_premium_habilitaciones h on h.id=w.habilitacion_id
 where w.habilitacion_id=p_id and w.clave_hash=encode(sha256(convert_to(p_clave,'UTF8')),'hex') and w.revision=p_revision and w.estado='conectado' and w.senal_at>=h.actualizada_at and w.senal_at>now()-interval '30 seconds' and w.wa_verificada_at>now()-interval '35 seconds' and h.habilitada) then return null;end if;
 -- Legacy connector must not choose an arbitrary customer if more than one is authorized.
 if p_piloto is null and (select count(*) from gestlok_chat_private.wai_pilotos x where x.habilitacion_id=p_id and gestlok_chat_private.wai_piloto_vigente(x))>1 then return null;end if;
 select x.* into p from gestlok_chat_private.wai_pilotos x where x.habilitacion_id=p_id and (p_piloto is null or x.id=p_piloto) and gestlok_chat_private.wai_piloto_vigente(x) order by x.creado_at desc limit 1 for update;
 if not found then return null;end if;
 if p_accion='control' then
  update gestlok_chat_private.wai_sesiones set opciones_at=case when p_estado in ('opciones_v1','opciones_imagen_v1','opciones_imagen_v2') then now() else null end,imagenes_at=case when p_estado in ('opciones_imagen_v1','opciones_imagen_v2') then now() else null end,salsas_at=case when p_estado='opciones_imagen_v2' then now() else null end where habilitacion_id=p_id;
  perform gestlok_chat_private.wai_pedido_tick(p);
  perform gestlok_chat_private.wai_cierre_tick(p);
  if p_estado in ('opciones_v1','opciones_imagen_v1','opciones_imagen_v2') then perform gestlok_chat_private.wai_atencion_tick(p);perform gestlok_chat_private.wai_agente_tick(p);end if; return jsonb_build_object('id',p.id,'tester',p.tester,'vence_at',p.vence_at,'creado_at',p.creado_at,'hora_servidor',clock_timestamp(),'siguiente_v2',true,'confirmaciones_invitacion_v1',true,'salientes',coalesce((select jsonb_agg(jsonb_build_object('wa_id',coalesce(sm.wa_id,sm.wa_id_previsto),'ruta',coalesce(sm.wa_ruta,sm.wa_ruta_prevista),'accion_id',sm.wa_accion_id,'invitacion_prevista',sm.canal_invitacion and sm.wa_id_previsto is not null)) from gestlok_chat_private.wai_mensajes sm where sm.piloto_id=p.id and sm.direccion='salida' and (sm.wa_id is not null or (sm.canal_invitacion and sm.wa_id_previsto is not null and sm.cancelada_at is null))),'[]'::jsonb));end if;
 if p_piloto is distinct from p.id then return null;end if;
 if p_accion='alerta' then
  if p_estado not in ('voto_no_descifrado','voto_no_registrado','entrada_no_registrada','cola_llena','sincronizacion_pendiente') or p_estado is null then return null;end if;
  update gestlok_chat_private.wai_pilotos set alerta_sync=p_estado,alerta_sync_at=clock_timestamp() where id=p.id;
  return jsonb_build_object('ok',true);
 elsif p_accion='voto' then
  voto=gestlok_chat_private.wai_recibir_voto(p,p_jid,p_evento,p_texto);
  if coalesce((voto->>'ok')::boolean,false) and not coalesce((voto->>'ignorada')::boolean,false) and coalesce((voto->>'completo')::boolean,true) then
   if not exists(select 1 from gestlok_chat_private.wai_mensajes z where z.piloto_id=p.id and z.wa_id=p_evento and z.interaccion->>'tipo' in ('pedido','resena')) then
    perform gestlok_chat_private.wai_atencion_tick(p);
    perform gestlok_chat_private.wai_agente_tick(p);
   end if;
   begin
    perform gestlok_chat_private.wai_pedido_tick(p);
   exception when others then
    update gestlok_chat_private.wai_pilotos set alerta_sync='sincronizacion_pendiente',alerta_sync_at=now() where id=p.id;
   end;
  end if;
  return voto;
 elsif p_accion='agenda' then
  if p_jid is null or p_jid !~ '^[1-9][0-9]{7,14}@s\.whatsapp\.net$' or gestlok_chat_private.whatsapp_exclusion_key('+'||split_part(p_jid,'@',1)) is distinct from gestlok_chat_private.whatsapp_exclusion_key(p.tester)
   or p_texto is null or length(btrim(p_texto)) not between 1 and 100 or p_texto ~ '[[:cntrl:]]' then return null;end if;
  insert into gestlok_chat_private.wai_nombres_agenda(habilitacion_id,numero_clave,nombre,sincronizado_at)
  values(p.habilitacion_id,gestlok_chat_private.whatsapp_exclusion_key(p.tester),btrim(p_texto),now())
  on conflict(habilitacion_id,numero_clave) do update set nombre=excluded.nombre,sincronizado_at=excluded.sincronizado_at;
  return jsonb_build_object('ok',true);
 elsif p_accion='recibir' then
  if p_jid is null or p_jid !~ '^[1-9][0-9]{7,14}@s\.whatsapp\.net$' or gestlok_chat_private.whatsapp_exclusion_key('+'||split_part(p_jid,'@',1)) is distinct from gestlok_chat_private.whatsapp_exclusion_key(p.tester)
   or p_evento is null or length(p_evento) not between 1 and 200 or p_texto is null or length(btrim(p_texto)) not between 1 and 1000 then return null;end if;
  perform gestlok_chat_private.wai_cierre_tick(p);
  insert into gestlok_chat_private.wai_mensajes(piloto_id,direccion,texto,evento,jid,estado) values(p.id,'entrada',p_texto,p_evento,p_jid,'recibido') on conflict(piloto_id,direccion,evento) do nothing returning id into entrada;
  if entrada is not null then
   if gestlok_chat_private.wai_postventa_texto(p,entrada,p_texto) then
    update gestlok_chat_private.wai_mensajes set ciclo_id=(select ciclo_id from gestlok_chat_private.wai_atencion_hilos where hilo_id=gestlok_chat_private.wai_hilo(p)) where id=entrada;
    perform gestlok_chat_private.wai_pedido_tick(p);
    return jsonb_build_object('ok',true);
   end if;
   perform gestlok_chat_private.wai_ciclo_entrada(p,entrada);
   if not (gestlok_chat_private.wai_atencion_ajustes(p.sucursal_id)->>'agente_activo')::boolean or coalesce((select wh.manual from gestlok_chat_private.wai_atencion_hilos wh where wh.hilo_id=gestlok_chat_private.wai_hilo(p)),false) then update gestlok_chat_private.wai_mensajes set agente_procesado_at=clock_timestamp() where id=entrada;end if;
   if exists(select 1 from gestlok_chat_private.wai_sesiones w where w.habilitacion_id=p_id and w.opciones_at>now()-interval '30 seconds' and w.opciones_at>=w.solicitada_at) then
    perform gestlok_chat_private.wai_atencion_tick(p);
    perform gestlok_chat_private.wai_agente_tick(p);
   end if;
   perform gestlok_chat_private.wai_pedido_tick(p);
  end if;
  return jsonb_build_object('ok',true);
 elsif p_accion='recibir_salida' then
  -- Authenticated fromMe event, mirrored from the linked phone; never enqueue a send.
  if p_jid is null or p_jid !~ '^[1-9][0-9]{7,14}@s\.whatsapp\.net$' or gestlok_chat_private.whatsapp_exclusion_key('+'||split_part(p_jid,'@',1)) is distinct from gestlok_chat_private.whatsapp_exclusion_key(p.tester)
   or p_evento is null or p_evento !~ '^[A-Za-z0-9_-]{1,200}$' or p_texto is null or length(btrim(p_texto)) not between 1 and 1000 or p_estado is null or p_estado not in ('enviado','entregado') then return null;end if;
  -- A prepared invitation echo must never create a second history row.
  if exists(select 1 from gestlok_chat_private.wai_mensajes x where x.piloto_id=p.id and x.canal_invitacion and x.wa_id_previsto=p_evento) then
   if p_estado='entregado' then
    update gestlok_chat_private.wai_mensajes x set estado='aceptado',wa_id=x.wa_id_previsto,wa_ruta=x.wa_ruta_prevista,entregado_at=coalesce(x.entregado_at,now())
     where x.piloto_id=p.id and x.canal_invitacion and x.wa_id_previsto=p_evento and x.texto=p_texto and x.cancelada_at is null
       and x.estado in ('reservado','incierto','aceptado') and (x.wa_id is null or x.wa_id=p_evento)
       and not exists(select 1 from gestlok_chat_private.wai_mensajes z where z.piloto_id=p.id and z.id<>x.id and z.wa_id=p_evento);
   end if;
   return jsonb_build_object('ok',true);
  end if;
  insert into gestlok_chat_private.wai_mensajes(piloto_id,direccion,texto,evento,jid,estado,wa_id,wa_ruta,origen,entregado_at)
  values(p.id,'salida',p_texto,p_evento,p_jid,'aceptado',p_evento,p_jid,'telefono',case when p_estado='entregado' then now() end)
  on conflict do nothing;
  return jsonb_build_object('ok',true);
 elsif p_accion='tomar' then
  -- Observe the actual authenticated motor, not just whether Windows is online.
  if p_estado in ('opciones_imagen_v1','opciones_imagen_v2') then
   update gestlok_chat_private.wai_sesiones set motor_fotos=case when p_texto='siguiente_v2' then 'actual' else 'anterior' end,motor_fotos_at=clock_timestamp()
   where habilitacion_id=p_id and (motor_fotos is distinct from case when p_texto='siguiente_v2' then 'actual' else 'anterior' end or motor_fotos_at is null or motor_fotos_at<clock_timestamp()-interval '30 seconds');
  end if;
  -- Same authenticated, row-locked claim; a new connector saves a round trip.
  if p_texto='siguiente_v2' then
   select * into m from gestlok_chat_private.wai_mensajes x where x.piloto_id=p.id and x.direccion='salida' and x.accion_estado='pendiente' and x.interaccion is null and x.wa_id is not null order by x.accion_solicitada_at,x.id limit 1 for update;
   if found then
    if (m.accion_tipo='editar' and m.creado_at<=now()-interval '15 minutes') or m.accion_solicitada_at<=now()-interval '60 seconds' then
     update gestlok_chat_private.wai_mensajes set accion_estado='incierto' where id=m.id;
    else
     update gestlok_chat_private.wai_mensajes set accion_estado='reservado',accion_reservada_at=now() where id=m.id;
     return jsonb_build_object('accion',jsonb_build_object('id',m.id,'wa_id',m.wa_id,'ruta',m.wa_ruta,'tipo',m.accion_tipo,'texto',m.accion_texto));
    end if;
   end if;
  end if;
  perform gestlok_chat_private.wai_pedido_tick(p);
  select x.jid into jid from gestlok_chat_private.wai_mensajes x join gestlok_chat_private.wai_pilotos q on q.id=x.piloto_id where x.direccion='entrada' and x.jid is not null and q.sucursal_id=p.sucursal_id and q.habilitacion_id=p.habilitacion_id and gestlok_chat_private.whatsapp_exclusion_key(q.tester)=gestlok_chat_private.whatsapp_exclusion_key(p.tester) order by x.creado_at desc,x.id desc limit 1;
  if jid is null then return null;end if;
  update gestlok_chat_private.wai_mensajes x set cancelada_at=clock_timestamp() where x.piloto_id=p.id and x.direccion='salida' and x.estado='pendiente' and x.cancelada_at is null and x.interaccion is not null and gestlok_chat_private.wai_votacion_estado(x) not in ('pendiente','abierta');
  select * into m from gestlok_chat_private.wai_mensajes x where x.piloto_id=p.id and x.direccion='salida' and x.estado='pendiente' and x.cancelada_at is null and x.evento not like 'pedido:%:consulta' and (x.interaccion is null or p_estado in ('opciones_v1','opciones_imagen_v1','opciones_imagen_v2')) and (x.imagen_url is null or p_estado in ('opciones_imagen_v1','opciones_imagen_v2')) and (x.interaccion->>'tipo' is distinct from 'salsas' or p_estado='opciones_imagen_v2') order by x.creado_at,x.id limit 1 for update;
  if not found then return null;end if;
  if m.origen='wai' and m.creado_por is null and m.creado_at>clock_timestamp()-interval '4 seconds' then
   if p_texto in ('espera_v1','siguiente_v2') then
    return jsonb_build_object('espera_ms',least(4000,greatest(1,ceil(extract(epoch from (m.creado_at+interval '4 seconds'-clock_timestamp()))*1000)::integer)));
   end if;
   return null;
  end if;
  -- Serialize channel invitations per linked line, without delaying normal replies.
  if m.canal_invitacion then
   if not pg_try_advisory_xact_lock(hashtextextended('wai.canal.envio:'||p.habilitacion_id::text,0)) then
    if p_texto in ('espera_v1','siguiente_v2') then return jsonb_build_object('espera_ms',1000);end if;
    return null;
   end if;
   if exists(select 1 from gestlok_chat_private.wai_mensajes recent
    join gestlok_chat_private.wai_pilotos rp on rp.id=recent.piloto_id
    where rp.habilitacion_id=p.habilitacion_id and recent.canal_invitacion and recent.direccion='salida'
     and recent.id<>m.id and recent.reservado_at is not null
     and (recent.reservado_at>clock_timestamp()-interval '5 seconds'
       or (recent.estado='reservado' and recent.reservado_at>clock_timestamp()-interval '45 seconds'))) then
    if p_texto in ('espera_v1','siguiente_v2') then return jsonb_build_object('espera_ms',4000);end if;
    return null;
   end if;
  end if;
  update gestlok_chat_private.wai_mensajes set estado='reservado',reservado_at=case when m.canal_invitacion then clock_timestamp() else now() end where id=m.id;
  return jsonb_build_object('id',m.id,'jid',jid,'canal_invitacion',m.canal_invitacion,'texto',case when m.imagen_url is not null then '' else m.texto end,'imagen_url',gestlok_chat_private.wai_foto_url_transporte(m.imagen_url,p_texto),'interaccion',case when m.interaccion is null then null else jsonb_build_object('pregunta',m.interaccion->>'pregunta','multiple',coalesce((m.interaccion->>'multiple')::boolean,false),'opciones',(select jsonb_agg(jsonb_build_object('id',v->>'id','label',v->>'label')) from jsonb_array_elements(m.interaccion->'opciones') v)) end);
 elsif p_accion='preparar_invitacion' then
  -- Register the proposed transport key BEFORE sending. This is not confirmation.
  if p_evento is null or p_evento !~ '^[A-Za-z0-9_-]{1,200}$' or p_jid is null
   or not (p_jid ~ '^[1-9][0-9]{7,14}@s\.whatsapp\.net$' or p_jid ~ '^[0-9]{1,20}@lid$')
   or (p_jid like '%@s.whatsapp.net' and gestlok_chat_private.whatsapp_exclusion_key('+'||split_part(p_jid,'@',1)) is distinct from gestlok_chat_private.whatsapp_exclusion_key(p.tester))
  then return jsonb_build_object('ok',false);end if;
  update gestlok_chat_private.wai_mensajes x set wa_id_previsto=p_evento,wa_ruta_prevista=p_jid
   where x.id=p_mensaje and x.piloto_id=p.id and x.direccion='salida' and x.canal_invitacion and x.cancelada_at is null
   and x.estado='reservado' and x.wa_id is null and (x.wa_id_previsto is null or (x.wa_id_previsto=p_evento and x.wa_ruta_prevista=p_jid))
   and not exists(select 1 from gestlok_chat_private.wai_mensajes z where z.piloto_id=p.id and z.id<>x.id and (z.wa_id=p_evento or z.wa_id_previsto=p_evento));
  return jsonb_build_object('ok',found);
 elsif p_accion='confirmar_invitacion' then
  -- Only a result from the exact previously stored transport key can recover a send.
  if p_evento is null or p_jid is null then return jsonb_build_object('ok',false);end if;
  update gestlok_chat_private.wai_mensajes x set estado='aceptado',wa_id=x.wa_id_previsto,wa_ruta=x.wa_ruta_prevista
   where x.id=p_mensaje and x.piloto_id=p.id and x.direccion='salida' and x.canal_invitacion and x.cancelada_at is null
    and x.wa_id_previsto=p_evento and x.wa_ruta_prevista=p_jid and x.estado in ('reservado','incierto','aceptado')
    and (x.wa_id is null or x.wa_id=p_evento)
    and not exists(select 1 from gestlok_chat_private.wai_mensajes z where z.piloto_id=p.id and z.id<>x.id and z.wa_id=p_evento);
  return jsonb_build_object('ok',found);
 elsif p_accion='entrega' then
  -- Delivery receipts for registered invitation keys can recover the original row.
  update gestlok_chat_private.wai_mensajes x set estado='aceptado',wa_id=x.wa_id_previsto,wa_ruta=x.wa_ruta_prevista,entregado_at=coalesce(x.entregado_at,now())
   where x.piloto_id=p.id and x.direccion='salida' and x.canal_invitacion and x.cancelada_at is null and x.wa_id_previsto=p_evento
    and x.estado in ('reservado','incierto') and x.wa_id is null
    and not exists(select 1 from gestlok_chat_private.wai_mensajes z where z.piloto_id=p.id and z.id<>x.id and z.wa_id=p_evento);
  if found then return jsonb_build_object('ok',true);end if;
  if p_evento is null then return null; end if;
  update gestlok_chat_private.wai_mensajes set entregado_at=coalesce(entregado_at,now()) where piloto_id=p.id and direccion='salida' and wa_id=p_evento and estado='aceptado';
  if found then return jsonb_build_object('ok',true); end if;
  update gestlok_chat_private.wai_mensajes set accion_entregada_at=coalesce(accion_entregada_at,now()) where piloto_id=p.id and direccion='salida' and wa_accion_id=p_evento and accion_estado='enviado';
  return jsonb_build_object('ok',found);
 elsif p_accion='tomar_accion' then
  select * into m from gestlok_chat_private.wai_mensajes x where x.piloto_id=p.id and x.direccion='salida' and x.accion_estado='pendiente' and x.interaccion is null and x.wa_id is not null order by x.accion_solicitada_at,x.id limit 1 for update;
  if not found then return null;end if;
  -- No reintentar una corrección vencida ni una acción ya reservada.
  if (m.accion_tipo='editar' and m.creado_at<=now()-interval '15 minutes') or m.accion_solicitada_at<=now()-interval '60 seconds' then
    update gestlok_chat_private.wai_mensajes set accion_estado='incierto' where id=m.id;return null;
  end if;
  update gestlok_chat_private.wai_mensajes set accion_estado='reservado',accion_reservada_at=now() where id=m.id;
  return jsonb_build_object('id',m.id,'wa_id',m.wa_id,'ruta',m.wa_ruta,'tipo',m.accion_tipo,'texto',m.accion_texto);
 elsif p_accion='resultado_accion' then
  if p_estado not in ('aceptado','incierto') or p_estado is null or (p_estado='aceptado' and (p_evento is null or p_evento !~ '^[A-Za-z0-9_-]{1,200}$')) then return null; end if;
  update gestlok_chat_private.wai_mensajes
   set texto=case when p_estado='aceptado' then case when accion_tipo='editar' then accion_texto else 'Mensaje eliminado' end else texto end,
       editado_at=case when p_estado='aceptado' and accion_tipo='editar' then now() else editado_at end,
       eliminado_at=case when p_estado='aceptado' and accion_tipo='eliminar' then now() else eliminado_at end,
       accion_estado=case when p_estado='aceptado' then 'enviado' else 'incierto' end,
       wa_accion_id=case when p_estado='aceptado' then p_evento else null end,accion_texto=null
   where id=p_mensaje and piloto_id=p.id and direccion='salida' and accion_estado='reservado';
  return jsonb_build_object('ok',found);
 elsif p_accion='resultado' then
  if p_estado is null or p_estado not in ('aceptado','incierto') then return null;end if;
  if p_estado='aceptado' and (p_evento is not null or p_jid is not null) then
    if p_evento is null or p_evento !~ '^[A-Za-z0-9_-]{1,200}$' or p_jid is null
      or not (p_jid ~ '^[1-9][0-9]{7,14}@s\.whatsapp\.net$' or p_jid ~ '^[0-9]{1,20}@lid$')
      or (p_jid like '%@s.whatsapp.net' and gestlok_chat_private.whatsapp_exclusion_key('+'||split_part(p_jid,'@',1)) is distinct from gestlok_chat_private.whatsapp_exclusion_key(p.tester))
    then return null;end if;
  end if;
  update gestlok_chat_private.wai_mensajes set estado=p_estado,wa_id=case when p_estado='aceptado' then p_evento end,wa_ruta=case when p_estado='aceptado' then p_jid end where id=p_mensaje and piloto_id=p.id and direccion='salida' and estado='reservado' and (wa_id_previsto is null or p_estado='incierto' or (wa_id_previsto=p_evento and wa_ruta_prevista=p_jid)) returning * into m;
  if not found then return jsonb_build_object('ok',false);end if;
  if p_estado='incierto' and m.imagen_url is not null and p_texto in ('foto_descarga_fallida','foto_transporte_incierto','foto_sesion_no_vigente') then
   update gestlok_chat_private.wai_pilotos set alerta_sync=p_texto,alerta_sync_at=clock_timestamp() where id=p.id;
  end if;
  if (p_estado='aceptado' or p_estado='incierto' and m.imagen_url is not null) and m.continuar_texto is not null and m.ciclo_id is not null and exists(select 1 from gestlok_chat_private.wai_atencion_hilos h join gestlok_chat_private.wai_ciclos ci on ci.id=h.ciclo_id where h.hilo_id=gestlok_chat_private.wai_hilo(p) and ci.id=m.ciclo_id and ci.cerrado_at is null and not h.manual) and not exists(select 1 from gestlok_chat_private.wai_mensajes x where x.piloto_id=p.id and x.ciclo_id=m.ciclo_id and x.direccion='entrada' and x.agente_procesado_at is not null and x.creado_at>m.creado_at) then
   perform gestlok_chat_private.wai_pedido_encolar(p.id,'agente:continuar:'||m.id,m.continuar_texto);
  end if;
  if p_estado='aceptado' and (m.evento like 'pedido:%:listo' or m.evento like 'pedido:%:en_camino') then
   perform gestlok_chat_private.wai_resena_invitar(p,o) from gestlok_chat_private.wai_pedidos o where o.hilo_id=gestlok_chat_private.wai_hilo(p) and m.evento in ('pedido:'||o.id||':listo','pedido:'||o.id||':en_camino') and o.estado in ('listo','en_camino','entregado');
  end if;
  if p_estado='aceptado' and (m.evento like 'pedido:%:listo' or m.evento like 'pedido:%:en_camino' or m.evento like 'pedido:%:resena') then perform gestlok_chat_private.wai_cerrar_tras_resena(p);end if;
  if p_estado='incierto' and m.evento like 'pedido:%:resena' then update gestlok_chat_private.wai_pilotos set alerta_sync='sincronizacion_pendiente',alerta_sync_at=now() where id=p.id;end if;
  -- Failure is not a reason to strand the customer. Never resend the same photo automatically.
  if (p_estado='aceptado' or p_estado='incierto' and m.imagen_url is not null) and m.continuar_carta is not null and m.ciclo_id is not null and exists(select 1 from gestlok_chat_private.wai_atencion_hilos h join gestlok_chat_private.wai_ciclos ci on ci.id=h.ciclo_id where h.hilo_id=gestlok_chat_private.wai_hilo(p) and ci.id=m.ciclo_id and ci.cerrado_at is null and not h.manual) and not exists(select 1 from gestlok_chat_private.wai_mensajes x where x.piloto_id=p.id and x.ciclo_id=m.ciclo_id and x.direccion='entrada' and x.agente_procesado_at is not null and x.creado_at>m.creado_at) then
   perform gestlok_chat_private.wai_agente_poll(p,'agente:continuar:'||m.id,case when p_estado='incierto' then 'No pudimos confirmar el envío de la foto. ¿Qué te gustaría hacer ahora?' else gestlok_chat_private.wai_autog_menu(p.sucursal_id,'continuar')->>'pregunta' end,m.continuar_carta);
  end if;
  return jsonb_build_object('ok',true);
 end if;
 return null;
end$function$;
