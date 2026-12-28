-- Contrato de bandeja resumida: lectura acotada, sin ticks ni historial completo.
-- No sustituye wai_bandeja ni modifica el panel/funciones dirigidas de #866/#867.
-- No habilita WAI. El cliente debe adoptar este contrato de forma explícita.
begin;
create or replace function public.gestlok_chat_wai_bandeja_resumen(
 p_sucursal uuid,p_vista text default 'activas',p_busqueda text default '',
 p_buscar_mensajes boolean default false,p_limite integer default 25,
 p_snapshot timestamptz default null,p_cursor jsonb default null,
 p_revision_orden text default null,p_etag text default null,p_hilo_activo uuid default null,p_solo_senal boolean default false)
returns jsonb language plpgsql stable security definer set search_path='' as $f$
declare u uuid:=auth.uid(); corte timestamptz:=coalesce(p_snapshot,statement_timestamp());
 termino text:=translate(lower(btrim(coalesce(p_busqueda,''))),'áéíóúüñ','aeiouun');
 digitos text:=''; prioridad_cursor integer; fecha_cursor timestamptz; id_cursor uuid;
 internos boolean; habilitado boolean; rev text; payload jsonb; siguiente jsonb; etiqueta text;conexion jsonb;
begin
 if u is null or coalesce(gestlok_chat_private.wai_portal_nivel(p_sucursal),'')='' then raise exception 'Sin permiso' using errcode='42501';end if;
 -- The same real-turn check as incoming WhatsApp, not mere Node process signal.
 if not coalesce(gestlok_chat_private.wai_piloto_consumo_vigente(),false)
    or not coalesce((select x.habilitado from gestlok_chat_private.wai_piloto_entorno x where x.id),false) then
  return jsonb_build_object('piloto_pausado',true,'conexion','[]'::jsonb);
 end if;
 -- Whitelisted metadata only. No QR, phone, key, session, token, user or turn ID.
 select coalesce(jsonb_agg(jsonb_build_object('id',a.id,'habilitada',true,'recepcion_prueba',true,
  'estado',case when coalesce(gestlok_chat_private.wai_recepcion_activa(a.id),false) then 'conectado'
   when w.habilitacion_id is null then 'sin_conector'
   when w.senal_at is null or w.senal_at<=statement_timestamp()-interval '30 seconds' then 'sin_senal'
   when w.estado='conectado' then 'verificando'
   when w.estado in ('qr','reconectando','verificando','qr_vencido','desconectado') then w.estado else 'sin_senal' end,
  'senal_at',w.senal_at,'wa_verificada_at',w.wa_verificada_at,
  'valida_hasta',least(w.senal_at+interval '30 seconds',w.wa_verificada_at+interval '35 seconds'),
  'vigencia_ms',case when w.senal_at is not null and w.wa_verificada_at is not null then greatest(0,floor(extract(epoch from (least(w.senal_at+interval '30 seconds',w.wa_verificada_at+interval '35 seconds')-statement_timestamp()))*1000))::integer else 0 end)
  order by a.id),'[]'::jsonb) into conexion
 from gestlok_chat_private.wai_central_lineas() a
 left join gestlok_chat_private.wai_sesiones w on w.habilitacion_id=a.id
 where a.sucursal=p_sucursal;
 -- During the guarded pilot a local without an eligible line must stop before
 -- any history/metadata scan. Classic commercial panel is unchanged.
 if conexion='[]'::jsonb then return jsonb_build_object('piloto_pausado',true,'conexion',conexion);end if;
 if p_solo_senal is true then return jsonb_build_object('conexion',conexion,'solo_senal',true);end if;
 if p_solo_senal is null or p_vista is null or p_vista not in ('activas','archivadas','sin_leer','urgentes')
 or p_limite is null or p_limite not between 1 and 30 or length(termino)>120
 or p_buscar_mensajes is null
 or (p_buscar_mensajes and (length(termino)<3 or p_etag is not null))
 or (p_etag is not null and p_etag !~ '^[a-f0-9]{32}$')
 then raise exception 'Consulta inválida' using errcode='22023';end if;
 if corte>statement_timestamp() or corte<statement_timestamp()-interval '15 minutes' then
  return jsonb_build_object('reiniciar',true,'motivo','La página venció. Volvé a consultar las conversaciones.','conexion',conexion);end if;
 if p_cursor is not null then
  if p_snapshot is null or p_revision_orden is null or p_revision_orden !~ '^[a-f0-9]{32}$'
    or jsonb_typeof(p_cursor)<>'object' then raise exception 'Cursor inválido' using errcode='22023';end if;
  begin
   prioridad_cursor:=(p_cursor->>'prioridad')::integer;fecha_cursor:=(p_cursor->>'fecha')::timestamptz;id_cursor:=(p_cursor->>'hilo')::uuid;
  exception when others then raise exception 'Cursor inválido' using errcode='22023';end;
  if prioridad_cursor is null or prioridad_cursor not between 0 and 7 or fecha_cursor is null or fecha_cursor>corte or id_cursor is null
  then raise exception 'Cursor inválido' using errcode='22023';end if;
 elsif p_revision_orden is not null then raise exception 'Cursor inválido' using errcode='22023';end if;
 if termino~'^[0-9[:space:]()+.-]+$' then digitos:=regexp_replace(termino,'[^0-9]','','g');end if;
 internos:=coalesce(gestlok_chat_private.wai_pedidos_internos(p_sucursal),false);
 habilitado:=coalesce((select x.habilitado from gestlok_chat_private.wai_piloto_entorno x where x.id),false);
 -- Index probes: at most the latest message ID/date per historical pilot
 -- for ranking. No JSON history, attachments or message body until page.
 with candidatos as materialized (
  select q.id,q.habilitacion_id,q.tester,gestlok_chat_private.whatsapp_exclusion_key(q.tester) clave,
    q.creado_at,q.vence_at,q.cancelado,q.alerta_sync,q.alerta_sync_at
  from gestlok_chat_private.wai_pilotos q where q.sucursal_id=p_sucursal and q.creado_at<=corte
 ), ultimos as materialized (
  select q.*,m.id ultimo_id,m.creado_at ultimo_at from candidatos q
  left join lateral (select x.id,x.creado_at from gestlok_chat_private.wai_mensajes x
    where x.piloto_id=q.id and x.creado_at<=corte order by x.creado_at desc,x.id desc limit 1) m on true
 ), hilos as materialized (
  select q.habilitacion_id linea,q.clave,
    (array_agg(q.id order by q.creado_at,q.id))[1] id,array_agg(q.id) pilotos,
    (array_agg(q.tester order by q.creado_at desc,q.id desc))[1] cliente,
    coalesce(max(q.ultimo_at),max(q.creado_at)) fecha,
    (array_agg(q.ultimo_id order by q.ultimo_at desc nulls last,q.ultimo_id desc nulls last)
      filter(where q.ultimo_id is not null))[1] ultimo_id,
    (array_agg(q.id order by q.creado_at desc,q.id desc)
      filter(where not q.cancelado and q.vence_at>statement_timestamp()))[1] piloto_activo,
    (array_agg(q.alerta_sync order by q.alerta_sync_at desc nulls last,q.id)
      filter(where q.alerta_sync_at is not null))[1] alerta_sync,max(q.alerta_sync_at) alerta_sync_at
  from ultimos q group by q.habilitacion_id,q.clave
  having bool_or(q.ultimo_id is not null or (habilitado and not q.cancelado and q.vence_at>statement_timestamp()))
 ), metas as materialized (
  select h.*,ac.alias,ag.nombre nombre_agenda,ci.cerrado_at,
   case when v.hilo_id is not null and not exists(
    select 1 from gestlok_chat_private.wai_mensajes m
    where m.piloto_id=any(h.pilotos) and m.direccion='entrada' and m.creado_at>v.hasta and m.creado_at<=corte)
    then v.estado end visibilidad,
   coalesce(wh.pendiente,false) atencion_pendiente,
   coalesce(wh.manual,false) atencion_manual,
   coalesce(wh.pedido_solicitado_at is not null and (internos or wh.ficha is not null or exists(
     select 1 from gestlok_chat_private.wai_programaciones z where z.ciclo_id=wh.ciclo_id and z.estado='aceptado')),false) pedido_pendiente,
   (exists(select 1 from gestlok_chat_private.wai_vision_trabajos j where j.hilo_id=h.id and j.sucursal_id=p_sucursal and j.categoria='reclamo' and j.reclamo_resuelto_at is null)
    or exists(select 1 from gestlok_chat_private.wai_pedidos o where o.hilo_id=h.id and o.valoracion='problema' and o.resuelto_at is null)) reclamo_pendiente
  from hilos h
  left join gestlok_chat_private.wai_alias_contactos ac on ac.sucursal_id=p_sucursal and ac.numero_clave=h.clave
  left join gestlok_chat_private.wai_nombres_agenda ag on ag.habilitacion_id=h.linea and ag.numero_clave=h.clave
  left join gestlok_chat_private.wai_atencion_hilos wh on wh.hilo_id=h.id
  left join gestlok_chat_private.wai_ciclos ci on ci.id=wh.ciclo_id
  left join gestlok_chat_private.wai_conversacion_visibilidad v on v.sucursal_id=p_sucursal and v.hilo_id=h.id
 ), filtrados as materialized (
  select x.*,4*x.reclamo_pendiente::integer+2*x.pedido_pendiente::integer+x.atencion_pendiente::integer prioridad
  from metas x where (
   case p_vista
    when 'archivadas' then x.visibilidad='archivada'
    when 'urgentes' then x.visibilidad is null and (x.reclamo_pendiente or x.pedido_pendiente or x.atencion_pendiente)
    when 'sin_leer' then x.visibilidad is null and exists(
     select 1 from gestlok_chat_private.wai_mensajes m
     where m.piloto_id=any(x.pilotos) and m.direccion='entrada' and m.creado_at<=corte
     and not exists(select 1 from gestlok_chat_private.wai_lecturas r where r.usuario_id=u and r.mensaje_id=m.id))
    else x.visibilidad is null end
  ) and (
   termino='' or strpos(translate(lower(coalesce(x.cliente,'')),'áéíóúüñ','aeiouun'),termino)>0
   or strpos(translate(lower(coalesce(x.alias,'')),'áéíóúüñ','aeiouun'),termino)>0
   or strpos(translate(lower(coalesce(x.nombre_agenda,'')),'áéíóúüñ','aeiouun'),termino)>0
   or (length(digitos)>=3 and (
    strpos(regexp_replace(coalesce(x.cliente,''),'[^0-9]','','g'),digitos)>0
    or strpos(regexp_replace(coalesce(x.cliente,''),'[^0-9]','','g'),regexp_replace(digitos,'^549','54'))>0
    or strpos(regexp_replace(regexp_replace(coalesce(x.cliente,''),'[^0-9]','','g'),'^549','54'),digitos)>0))
   -- Historic text search is deliberately a user-selected operation, never
   -- part of polling. The default lookup touches only names and numbers.
   or case when p_buscar_mensajes then exists(
    select 1 from gestlok_chat_private.wai_mensajes m
    where m.piloto_id=any(x.pilotos) and m.creado_at<=corte
    and strpos(translate(lower(coalesce(m.texto,'')),'áéíóúüñ','aeiouun'),termino)>0)
    else false end
  )
 ), orden as (
  -- A bounded token, computed over keys/order only. If a mutable priority or
  -- visibility changed between pages, do not silently skip/multiply results.
  select md5(jsonb_build_array(p_sucursal,u,p_vista,termino,p_buscar_mensajes)::text||coalesce(string_agg(
   id::text||':'||prioridad::text||':'||extract(epoch from fecha)::text,',' order by prioridad desc,fecha desc,id),'')) revision,
   count(*)::integer total from filtrados
 ), ventana as materialized (
  select x.* from filtrados x cross join orden o
  where (p_cursor is null or o.revision=p_revision_orden)
  and (p_cursor is null or x.prioridad<prioridad_cursor or
    (x.prioridad=prioridad_cursor and (x.fecha<fecha_cursor or (x.fecha=fecha_cursor and x.id>id_cursor))))
  order by x.prioridad desc,x.fecha desc,x.id limit p_limite+1
 ), pagina as materialized (
  select * from ventana order by prioridad desc,fecha desc,id limit p_limite
 ), detalle as (
  select pg.*,coalesce(ur.n,0) sin_leer,cur.vence_at,
   case when cur.id is null then false else coalesce(gestlok_chat_private.wai_piloto_vigente(cur),false) end conexion_activa,
   (pg.reclamo_pendiente or pg.pedido_pendiente or exists(select 1 from gestlok_chat_private.wai_pedidos o where o.hilo_id=pg.id and (o.estado<>'entregado' or (o.valoracion='problema' and o.resuelto_at is null)))) ocupada,
   case when m.id is not null then jsonb_build_object('id',m.id,'direccion',m.direccion,'fecha',m.creado_at,
    'texto',case when m.eliminado_at is not null then 'Mensaje eliminado' else left(coalesce(m.texto,''),240) end,
    'estado',case when m.cancelada_at is not null then 'cancelado' else m.estado end) end ultimo
  from pagina pg
  left join gestlok_chat_private.wai_mensajes m on m.id=pg.ultimo_id
  left join gestlok_chat_private.wai_pilotos cur on cur.id=pg.piloto_activo
  left join lateral (select count(*)::integer n from (
   select 1 from gestlok_chat_private.wai_mensajes x
   where x.piloto_id=any(pg.pilotos) and x.direccion='entrada' and x.creado_at<=corte
   and not exists(select 1 from gestlok_chat_private.wai_lecturas r where r.usuario_id=u and r.mensaje_id=x.id)
   limit 101) unread) ur on true
 ), seleccion as (
  -- An open thread may leave the current page. Return only a compact marker,
  -- not another history; the UI can request #866's canonical hilo on change.
  select jsonb_build_object('hilo',x.id,'ultimo_id',x.ultimo_id,'fecha',x.fecha,'ultimo_estado',m.estado,
   'ultimo_editado_at',m.editado_at,'ultimo_eliminado_at',m.eliminado_at,'ultimo_cancelado_at',m.cancelada_at,
   'ultima_salida_id',sal.id,'ultima_salida_estado',case when sal.cancelada_at is not null then 'cancelado' when sal.estado='reservado' and sal.reservado_at<statement_timestamp()-interval '45 seconds' then 'incierto' else sal.estado end,
   'ultima_salida_entregada_at',sal.entregado_at,'ultima_salida_editada_at',sal.editado_at,'ultima_salida_eliminada_at',sal.eliminado_at,
   'piloto_activo',x.piloto_activo,'conexion_activa',case when cur.id is null then false else coalesce(gestlok_chat_private.wai_piloto_vigente(cur),false) end,
   'visibilidad',x.visibilidad,'cerrado_at',x.cerrado_at,'reclamo_pendiente',x.reclamo_pendiente,'pedido_pendiente',x.pedido_pendiente,
   'atencion_pendiente',x.atencion_pendiente,'atencion_manual',x.atencion_manual) marcador
  from metas x left join gestlok_chat_private.wai_mensajes m on m.id=x.ultimo_id
  left join gestlok_chat_private.wai_pilotos cur on cur.id=x.piloto_activo
  left join lateral (select z.id,z.estado,z.cancelada_at,z.reservado_at,z.entregado_at,z.editado_at,z.eliminado_at
    from gestlok_chat_private.wai_mensajes z where z.piloto_id=any(x.pilotos) and z.direccion='salida' and z.creado_at<=corte
    order by z.creado_at desc,z.id desc limit 1) sal on true
  where x.id=p_hilo_activo
 ), encabezado as (
  select count(*) filter(where visibilidad='archivada')::integer archivadas,
   count(*) filter(where visibilidad is null and reclamo_pendiente)::integer reclamos,
   count(*) filter(where visibilidad is null and pedido_pendiente)::integer pedidos,
   count(*) filter(where visibilidad is null and atencion_pendiente)::integer humanos,
   count(*) filter(where alerta_sync_at is not null)::integer incidencias
  from metas
 ), lista as (
  select coalesce(jsonb_agg(jsonb_build_object('id',d.id,'linea',d.linea,'cliente',d.cliente,'alias',d.alias,'nombre_agenda',d.nombre_agenda,
   'fecha',d.fecha,'prioridad',d.prioridad,'ultimo',d.ultimo,'sin_leer',least(d.sin_leer,100),'sin_leer_mas',d.sin_leer>100,
   'archivado',d.piloto_activo is null,'piloto_activo',d.piloto_activo,'vence_at',d.vence_at,'conexion_activa',d.conexion_activa,
   'visibilidad',d.visibilidad,'cerrado_at',d.cerrado_at,'reclamo_pendiente',d.reclamo_pendiente,'pedido_pendiente',d.pedido_pendiente,
   'atencion_pendiente',d.atencion_pendiente,'atencion_manual',d.atencion_manual,'ocupada',d.ocupada,'alerta_sync',d.alerta_sync,'alerta_sync_at',d.alerta_sync_at,
   'canal_invitacion_estado',gestlok_chat_private.wai_canal_estado(p_sucursal,d.cliente),
   'publicidad',gestlok_chat_private.wai_publicidad_estado(p_sucursal,d.id))
   order by d.prioridad desc,d.fecha desc,d.id),'[]'::jsonb) filas,
   coalesce(sum(least(d.sin_leer,100)),0)::integer sin_leer_pagina,
   coalesce(bool_or(d.sin_leer>100),false) sin_leer_pagina_mas from detalle d
 )
 select o.revision,jsonb_build_object('chats',l.filas,'total_vista',o.total,'sin_leer_pagina',l.sin_leer_pagina,
  'sin_leer_pagina_mas',l.sin_leer_pagina_mas,'sin_leer_alcance','pagina','modo_ligero',gestlok_chat_private.wai_web_ligero(p_sucursal),'listado_pedidos_habilitado',internos,'archivadas',e.archivadas,'seleccion',(select marcador from seleccion),
  'urgencias',jsonb_build_object('reclamos',e.reclamos,'pedidos',e.pedidos,'humanos',e.humanos),
  'incidencias',jsonb_build_object('total',e.incidencias,'ultima',(select jsonb_build_object('hilo',x.id,'estado',x.alerta_sync,'fecha',x.alerta_sync_at)
   from metas x where x.alerta_sync_at is not null order by x.alerta_sync_at desc,x.id limit 1))),
  case when (select count(*) from ventana)>p_limite then (select jsonb_build_object('hilo',p.id,'prioridad',p.prioridad,'fecha',p.fecha) from pagina p order by p.prioridad asc,p.fecha asc,p.id desc limit 1) end
 into rev,payload,siguiente from orden o cross join encabezado e cross join lista l;
 if p_cursor is not null and rev is distinct from p_revision_orden then return jsonb_build_object('reiniciar',true,'motivo','La bandeja cambió. Volvé a empezar para no perder conversaciones.','conexion',conexion);end if;
 etiqueta:=md5(rev||payload::text||coalesce(siguiente::text,''));
 if p_etag=etiqueta then
  return jsonb_build_object('sin_cambios',true,'etag',etiqueta,'revision_orden',rev,'snapshot',corte,'siguiente',siguiente,'conexion',conexion);
 end if;
 return payload||jsonb_build_object('sin_cambios',false,'etag',etiqueta,'revision_orden',rev,'snapshot',corte,'siguiente',siguiente,'conexion',conexion);
end$f$;
revoke all on function public.gestlok_chat_wai_bandeja_resumen(uuid,text,text,boolean,integer,timestamptz,jsonb,text,text,uuid,boolean) from public,anon,authenticated;
grant execute on function public.gestlok_chat_wai_bandeja_resumen(uuid,text,text,boolean,integer,timestamptz,jsonb,text,text,uuid,boolean) to authenticated;
commit;