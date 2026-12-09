-- Reanudar atención de Mi Gusto únicamente al recibir un nuevo mensaje otro día.
-- No tocar chats en reposo, pedidos vigentes, reclamos ni atención humana reciente.
do $patch$
declare d text; origen text; nuevo text;
begin
 d=pg_get_functiondef('gestlok_chat_private.wai_ciclo_entrada(gestlok_chat_private.wai_pilotos,uuid,text)'::regprocedure);
 if md5(d)<>'2c8d1c8f9011b385aaab71060bf83c88' then raise exception 'WAI regreso diario: revisar versión de ciclo_entrada';end if;
 origen=$old$ if c is null then
$old$;
 nuevo=$new$ -- Un pendiente de atención general no debe bloquear un nuevo día.
 -- La fecha es la de Buenos Aires, no UTC; el mensaje nuevo abre otro ciclo.
 if c is not null and gestlok_chat_private.wai_migusto_enlace(p.sucursal_id) is not null
    and (gestlok_chat_private.wai_atencion_ajustes(p.sucursal_id)->>'agente_activo')::boolean
    and not gestlok_chat_private.wai_contacto_humano_reciente(p)
    and exists(select 1 from gestlok_chat_private.wai_mensajes x
     where x.id=m and x.piloto_id=p.id and x.direccion='entrada' and (x.ciclo_id is null or x.ciclo_id=c) and x.agente_procesado_at is null
       and x.jid is not null and x.evento not like 'pedido:%' and x.evento not like 'voto:%' and x.evento not like 'agente-voto:%'
       and (x.creado_at at time zone 'America/Argentina/Buenos_Aires')::date=(clock_timestamp() at time zone 'America/Argentina/Buenos_Aires')::date)
 then
  -- Lock the attention while checking and retiring the old cycle.
  perform 1 from gestlok_chat_private.wai_atencion_hilos a where a.hilo_id=h for update;
  if exists(select 1 from gestlok_chat_private.wai_atencion_hilos a where a.hilo_id=h and a.ciclo_id=c
   and a.manual and a.pendiente and a.ficha is null
   and (a.actualizado_at at time zone 'America/Argentina/Buenos_Aires')::date < (clock_timestamp() at time zone 'America/Argentina/Buenos_Aires')::date
   and not exists(select 1 from gestlok_chat_private.wai_programaciones z where z.ciclo_id=c and z.estado in ('ofrecido','aceptado'))
   and not exists(select 1 from gestlok_chat_private.wai_mensajes x where x.ciclo_id=c and x.direccion='salida' and x.cancelada_at is null
     and (x.estado='reservado' or ((x.creado_por is not null or x.origen='telefono') and (x.estado='pendiente' or (x.creado_at at time zone 'America/Argentina/Buenos_Aires')::date >= (clock_timestamp() at time zone 'America/Argentina/Buenos_Aires')::date))))
   and not exists(select 1 from gestlok_chat_private.wai_pedidos o where o.hilo_id=h and (o.valoracion='problema' and o.resuelto_at is null
      or o.estado<>'entregado' and o.atencion_finalizada_at is null))
   and not coalesce(gestlok_chat_private.wai_postventa_hasta(h,c)>clock_timestamp(),false))
  then
   -- El texto previo queda en el historial; no hay comanda interna activa.
   -- Si cerrar_hilo rechaza el cierre, revertir también las marcas de atención.
   begin
    update gestlok_chat_private.wai_atencion_hilos set pendiente=false,pedido_solicitado_at=null,pedido_texto=null where hilo_id=h and ciclo_id=c;
    if not gestlok_chat_private.wai_cerrar_hilo(h,'inactividad') then
     raise exception using errcode='ZX028',message='Conservar atención pendiente';
    end if;
    c=null;
   exception when sqlstate 'ZX028' then null;end;
  end if;
 end if;
$new$||origen;
 if (length(d)-length(replace(d,origen,'')))/length(origen)<>1 then raise exception 'WAI regreso diario: ancla inesperada';end if;
 execute replace(d,origen,nuevo);
end$patch$;
