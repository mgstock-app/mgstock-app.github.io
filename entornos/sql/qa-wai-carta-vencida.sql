-- QA 29/11 (U6): cuando vence el acceso a la carta interactiva, la respuesta suma el WhatsApp de la línea
-- del local que envió ese acceso, para que la página muestre «Pedir otra carta por WhatsApp».
-- Solo se informa el número del comercio (que el cliente ya tiene); ningún dato del cliente ni de la conversación.
-- Cambia solo ese «return» de gestlok_chat_wai_menu. Idempotente.
do $migracion$
declare
  d text := case when to_regprocedure('public.gestlok_chat_wai_menu(uuid)') is null then '' else pg_get_functiondef(to_regprocedure('public.gestlok_chat_wai_menu(uuid)')) end;
  viejo text := $q$return jsonb_build_object('ok',false,'error','El acceso venció. Pedí otra carta por WhatsApp.');$q$;
  nuevo text := $q$return jsonb_build_object('ok',false,'error','El acceso venció. Pedí otra carta por WhatsApp.','whatsapp',(select h.numero from gestlok_chat_private.wai_menu_accesos l join gestlok_chat_private.wai_pilotos x on x.id=l.piloto_id join gestlok_chat_private.whatsapp_premium_habilitaciones h on h.id=x.habilitacion_id where l.id=p_token limit 1));$q$;
begin
  if position($q$'El acceso venció. Pedí otra carta por WhatsApp.','whatsapp',$q$ in d) > 0 then
    return;
  end if;
  if (length(d) - length(replace(d, viejo, ''))) / length(viejo) <> 1 then
    raise notice 'gestlok_chat_wai_menu no coincide: no se aplicó (revisar a mano)';
    return;
  end if;
  execute replace(d, viejo, nuevo);
end
$migracion$;
