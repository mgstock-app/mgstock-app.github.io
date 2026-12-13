-- Mi Gusto: recuperar también los chats en modo manual sin bandera pendiente.
-- Se mantiene cada protección de la migración wai-pendientes-regreso-dia:
-- atención humana reciente, fichas, envíos reservados, programación, pedidos y reclamos.
-- Solo ante una entrada nueva al día siguiente y sin interrumpir conversaciones activas.
do $patch$
declare d text; origen constant text:='and a.manual and a.pendiente and a.ficha is null'; nuevo constant text:='and a.manual and a.ficha is null';
begin
 d:=pg_get_functiondef('gestlok_chat_private.wai_ciclo_entrada(gestlok_chat_private.wai_pilotos,uuid,text)'::regprocedure);
 if position(origen in d)=0 and position(nuevo in d)>0 then return;end if;
 if md5(d)<>'d9cf33bd505b304559e6d3f91dd301a8' then raise exception 'WAI regreso manual: revisar versión de ciclo_entrada';end if;
 if (length(d)-length(replace(d,origen,'')))/length(origen)<>1 then raise exception 'WAI regreso manual: ancla inesperada';end if;
 execute replace(d,origen,nuevo);
end$patch$;
