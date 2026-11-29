-- SOLO PRUEBA: preservar la revinculación solicitada por el titular cuando cambia el equipo que tiene el turno.
do $fix$
declare d text;
begin
 if to_regclass('public.gestlok_tiendas') is not null or to_regclass('gestlok_chat_private.wai_respaldo_turnos') is null then
  raise exception 'Aplicar únicamente en Prueba';
 end if;
 d=pg_get_functiondef('public.gestlok_chat_wai_respaldo_sync(text,uuid,text)'::regprocedure);
 if position('orden=case when wai_sesiones.orden=''qr_forzado''' in d)>0 then return; end if;
 if position('revision=gen_random_uuid(),orden=''reconectar'',solicitada_at=clock_timestamp(),estado=''sin_senal''' in d)=0 then raise exception 'No se encontró la orden de traslado'; end if;
 execute replace(d,'revision=gen_random_uuid(),orden=''reconectar'',solicitada_at=clock_timestamp(),estado=''sin_senal''','revision=gen_random_uuid(),orden=case when wai_sesiones.orden=''qr_forzado'' then ''qr_forzado'' else ''reconectar'' end,solicitada_at=clock_timestamp(),estado=''sin_senal''');
end $fix$;
