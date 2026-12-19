-- Aplica solamente las dos correcciones de #793 a la función vigente, preservando la guardia de visión (#792).
do $patch793$
declare d text;
begin
 select pg_get_functiondef('gestlok_chat_private.wai_agente_tick(gestlok_chat_private.wai_pilotos)'::regprocedure) into d;
 if strpos(d,$new1$pedidos_internos=(gestlok_chat_private.wai_pedidos_internos(s.id) or ((c->>'pedidos')::boolean and (a.ficha is not null or exists(select 1 from gestlok_chat_private.wai_programaciones z where z.ciclo_id=a.ciclo_id and z.estado='aceptado')))) and not (gestlok_chat_private.wai_migusto_enlace(s.id) is not null and gestlok_chat_private.wai_link_pedido_activo(s.id));$new1$)>0 and strpos(d,$new2$and (m.evento like 'agente-voto:%:pedido' or m.evento like 'agente-voto:%:retiro' or m.evento like 'agente-voto:%:delivery' or (m.evento not like 'agente-voto:%' and (
      (gestlok_chat_private.wai_migusto_intencion(m.texto,false) or gestlok_chat_private.wai_normalizar(m.texto) ~ '^(hola+|buenas|buenos dias|buenas tardes|buenas noches|hey) (pedido|pedir|quiero un pedido|quiero hacer un pedido|hacen delivery|hacen envios)$')$new2$)>0 then return; end if;
 if md5(d)<>'1d70e5bc313c0b2a42eb3260bf91f8e1' then raise exception 'WAI: versión inesperada; no se aplica #793'; end if;
 if strpos(d,$old1$pedidos_internos=gestlok_chat_private.wai_pedidos_internos(s.id) or ((c->>'pedidos')::boolean and (a.ficha is not null or exists(select 1 from gestlok_chat_private.wai_programaciones z where z.ciclo_id=a.ciclo_id and z.estado='aceptado')));$old1$)=0 or strpos(d,$old2$and (m.evento like 'agente-voto:%:pedido' or (m.evento not like 'agente-voto:%' and (
      (saludo_tipo_mg is distinct from 'apertura' and gestlok_chat_private.wai_migusto_intencion(m.texto,false))$old2$)=0 or strpos(d,'wai_vision_bloquea')=0 then raise exception 'WAI: anclas de versión no coinciden'; end if;
 d:=replace(replace(d,$old1$pedidos_internos=gestlok_chat_private.wai_pedidos_internos(s.id) or ((c->>'pedidos')::boolean and (a.ficha is not null or exists(select 1 from gestlok_chat_private.wai_programaciones z where z.ciclo_id=a.ciclo_id and z.estado='aceptado')));$old1$,$new1$pedidos_internos=(gestlok_chat_private.wai_pedidos_internos(s.id) or ((c->>'pedidos')::boolean and (a.ficha is not null or exists(select 1 from gestlok_chat_private.wai_programaciones z where z.ciclo_id=a.ciclo_id and z.estado='aceptado')))) and not (gestlok_chat_private.wai_migusto_enlace(s.id) is not null and gestlok_chat_private.wai_link_pedido_activo(s.id));$new1$),$old2$and (m.evento like 'agente-voto:%:pedido' or (m.evento not like 'agente-voto:%' and (
      (saludo_tipo_mg is distinct from 'apertura' and gestlok_chat_private.wai_migusto_intencion(m.texto,false))$old2$,$new2$and (m.evento like 'agente-voto:%:pedido' or m.evento like 'agente-voto:%:retiro' or m.evento like 'agente-voto:%:delivery' or (m.evento not like 'agente-voto:%' and (
      (gestlok_chat_private.wai_migusto_intencion(m.texto,false) or gestlok_chat_private.wai_normalizar(m.texto) ~ '^(hola+|buenas|buenos dias|buenas tardes|buenas noches|hey) (pedido|pedir|quiero un pedido|quiero hacer un pedido|hacen delivery|hacen envios)$')$new2$);
 execute d;
end
$patch793$;
