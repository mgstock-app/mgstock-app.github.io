-- WAI: separate the visual card from the interactive order. Keep generic catalog fallback
-- and every existing checkout action. Safe to apply in production and Prueba.
do $patch$
declare d text; original text;
begin
  select pg_get_functiondef('gestlok_chat_private.wai_pedido_guiado(gestlok_chat_private.wai_pilotos,gestlok_chat_private.wai_mensajes)'::regprocedure) into d;
  original=d;
  if strpos(d,$new$or m.evento like 'agente-voto:%:pedido' or (m.evento like 'agente-voto:%:catalogo' and jsonb_array_length(gestlok_chat_private.wai_menu_paginas(p.sucursal_id))=0))$new$)=0 then
    if strpos(d,$old$or m.evento like 'agente-voto:%:pedido' or m.evento like 'agente-voto:%:catalogo')$old$)=0 then raise exception 'WAI: no coincide la versión de wai_pedido_guiado'; end if;
    d=replace(d,$old$or m.evento like 'agente-voto:%:pedido' or m.evento like 'agente-voto:%:catalogo')$old$,$new$or m.evento like 'agente-voto:%:pedido' or (m.evento like 'agente-voto:%:catalogo' and jsonb_array_length(gestlok_chat_private.wai_menu_paginas(p.sucursal_id))=0))$new$);
  end if;
  if d is distinct from original then execute d; end if;
  select pg_get_functiondef('gestlok_chat_private.wai_agente_tick(gestlok_chat_private.wai_pilotos)'::regprocedure) into d;
  original=d;
  if strpos(d,$new$(m.evento like 'agente-voto:%:catalogo' or m.evento like 'agente-voto:%:menu_mas' or t ~$new$)=0 then
    if strpos(d,$old$(m.evento like 'agente-voto:%:menu_mas' or t ~$old$)=0 then raise exception 'WAI: no coincide la versión de wai_agente_tick'; end if;
    d=replace(d,$old$(m.evento like 'agente-voto:%:menu_mas' or t ~$old$,$new$(m.evento like 'agente-voto:%:catalogo' or m.evento like 'agente-voto:%:menu_mas' or t ~$new$);
  end if;
  if strpos(d,$new$opciones=jsonb_build_array(jsonb_build_object('id','catalogo','label',case when n_paginas>0 then 'Ver carta con fotos' else 'Ver productos o servicios' end),jsonb_build_object('id','horario','label','Horarios y ubicación'));$new$)=0 then
    if strpos(d,$old$opciones='[{"id":"catalogo","label":"Ver productos o servicios"},{"id":"horario","label":"Horarios y ubicación"}]'::jsonb;$old$)=0 then raise exception 'WAI: no coincide la versión de wai_agente_tick'; end if;
    d=replace(d,$old$opciones='[{"id":"catalogo","label":"Ver productos o servicios"},{"id":"horario","label":"Horarios y ubicación"}]'::jsonb;$old$,$new$opciones=jsonb_build_array(jsonb_build_object('id','catalogo','label',case when n_paginas>0 then 'Ver carta con fotos' else 'Ver productos o servicios' end),jsonb_build_object('id','horario','label','Horarios y ubicación'));$new$);
  end if;
  if d is distinct from original then execute d; end if;
end $patch$;
