-- Los avisos distinguen la ausencia de consentimiento de un conector sin señal.
-- Idempotente; conserva las reglas de autorización de cada entorno.
do $fix$
declare d text; anterior text; fn regprocedure;
begin
 foreach fn in array array[
 'public.gestlok_chat_wai_conexiones(uuid,text,uuid)'::regprocedure,
 'public.gestlok_chat_wai_admin_comercial(text,uuid,text,text,uuid,boolean,text)'::regprocedure
 ] loop
  d=pg_get_functiondef(fn); anterior=d;
  if position('pendiente_aceptacion' in d)>0 then continue; end if;
  if position('when w.habilitacion_id is null then ''sin_conector''' in d)=0 then
   raise exception 'No se encontró el estado esperado en %',fn;
  end if;
  d=replace(d,'when w.habilitacion_id is null then ''sin_conector''',
   'when s.id is not null and not gestlok_chat_private.wai_riesgo_ok(s.id) then ''pendiente_aceptacion''
    when w.habilitacion_id is null then ''sin_conector''');
  if fn='public.gestlok_chat_wai_conexiones(uuid,text,uuid)'::regprocedure then
   if position('and (p_sucursal is null or s.id=p_sucursal)' in d)=0 or position('and w.estado=''qr'' and w.senal_at' in d)=0 then
    raise exception 'No se encontró el control previo al QR';
   end if;
   d=replace(d,'and (p_sucursal is null or s.id=p_sucursal)','and gestlok_chat_private.wai_riesgo_ok(s.id) and (p_sucursal is null or s.id=p_sucursal)');
   d=replace(d,'and w.estado=''qr'' and w.senal_at','and gestlok_chat_private.wai_riesgo_ok(s.id) and w.estado=''qr'' and w.senal_at');
  end if;
  if d=anterior then raise exception 'No se modificó %',fn;end if;
  execute d;
 end loop;
end $fix$;
