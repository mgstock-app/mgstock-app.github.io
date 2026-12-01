-- QA 29/11 (U5): con el chat en pausa, la respuesta pública suma el horario, el estado de atención
-- (próxima apertura) y el WhatsApp del local, que ya son datos públicos del local cuando el chat está activo.
-- Cambia solo la rama «pausado» de gestlok_chat_srv_sucursal; el resto de la función queda igual.
-- Idempotente: si ya está aplicada, no hace nada.
do $migracion$
declare
  d text := case when to_regprocedure('public.gestlok_chat_srv_sucursal(text)') is null then '' else pg_get_functiondef(to_regprocedure('public.gestlok_chat_srv_sucursal(text)')) end;
  viejo text := $q$'mensaje', coalesce(s.mensajes->>'pausado', ''))$q$;
  nuevo text := $q$'mensaje', coalesce(s.mensajes->>'pausado', ''), 'horario', s.horario, 'whatsapp_local', s.whatsapp_local, 'atencion', gestlok_chat_private.estado_atencion(s))$q$;
  n text;
begin
  if position($q$'whatsapp_local', s.whatsapp_local, 'atencion', gestlok_chat_private.estado_atencion(s))$q$ in d) > 0 then
    return;
  end if;
  if (length(d) - length(replace(d, viejo, ''))) / length(viejo) <> 1 then
    raise notice 'gestlok_chat_srv_sucursal no coincide: no se aplicó (revisar a mano)';
    return;
  end if;
  n := replace(d, viejo, nuevo);
  execute n;
end
$migracion$;
