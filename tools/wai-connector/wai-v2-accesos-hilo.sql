-- BORRADOR separado: requiere organización de contactos y accesos manuales.
-- Sólo añade booleans a la lectura ya existente; no nueva consulta de panel.
begin;
do $patch$
declare d text;anchor constant text:=$a$return jsonb_build_object('mensajes',filas$a$;nuevo text;
begin
 d:=pg_get_functiondef('public.gestlok_chat_wai_v2_hilo_organizado(uuid,text,timestamptz,text)'::regprocedure);
 if strpos(d,'wai_v2_accesos_estado(')=0 then
  if (length(d)-length(replace(d,anchor,'')))/length(anchor)<>1 then raise exception 'Revisar contrato de hilo organizado';end if;
  nuevo:=replace(d,anchor,$a$return jsonb_build_object('accesos',gestlok_chat_private.wai_v2_accesos_estado(p_sucursal,p_clave),'mensajes',filas$a$);
  execute nuevo;
 end if;
end$patch$;
commit;
