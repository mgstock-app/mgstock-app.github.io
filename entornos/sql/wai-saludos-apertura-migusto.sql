-- Mi Gusto: saludos y consultas informales de apertura. Solo texto completo.
-- No se modifican cantidades, pedidos, atención manual, enlaces, sesiones ni chats guardados.
create or replace function gestlok_chat_private.wai_migusto_saludo_tipo(t text)
returns text language plpgsql immutable set search_path='' as $f$
declare
 n text:=gestlok_chat_private.wai_normalizar(t);
 saludo constant text:='(hol+a+|ola+|holis?|buenas+|buenos? dias?|buenas? tardes?|buenas? noches?|buen dia|hey|hello|hi|saludos)';
 social constant text:='(que tal|que onda|todo bien|todo en orden|como (estas|estan|esta|va|va todo|andas|andan|anda|te va|les va|les va todo|estas hoy|estan hoy))';
 apertura constant text:='((ya |todavia |aun |ahora |hoy )?(esta|estan|sigue|siguen|se encuentra|se encuentran|and(a|an)) (abiert[oa]s?|cerrad[oa]s?|trabajando|atendiendo|operando|disponibles?|en servicio|tomando pedidos|recibiendo pedidos|en horario|despachando)( (hoy|ahora|todavia|aun|en este momento|por ahora))?|(ya |todavia |aun |hoy |ahora )?(abrieron|cerraron|abren|cierran|atienden|trabajan|funcionan|toman pedidos|reciben pedidos)( (hoy|ahora|todavia|aun|en este momento))?|(el local|la tienda|la sucursal|mi gusto) (esta|sigue|se encuentra) (abiert[oa]|cerrad[oa]|trabajando|atendiendo)( (hoy|ahora|todavia))?|hay alguien( (atendiendo|ahi|disponible|en el local))?|hay atencion( (hoy|ahora))?|se puede (pedir|hacer un pedido|comprar)( (hoy|ahora|todavia))?|puedo (pedir|hacer un pedido|comprar)( (hoy|ahora|todavia))|estan|estan ahi|estan por ahi|hay servicio|hay servicio hoy|local abierto|local cerrado|abierto|abiertos|abierta|abiertas|atienden ahora|trabajan hoy|todavia no cerraron|aun no cerraron|ya no atienden|ya no trabajan|siguen tomando pedidos|siguen recibiendo pedidos|esta abierto el local|estan abiertos hoy|esta abierto hoy|esta abierta la tienda|hoy esta abierto|hoy estan abiertos|hoy atienden|hoy trabajan)';
begin
 if n='' or char_length(n)>180 then return null;end if;
 -- Solo frases completas: no captar un saludo seguido de productos, cantidades o reclamos.
 n=regexp_replace(n,'(^| )(q)( |$)','\1que\3','g');
 n=regexp_replace(n,' (por favor|porfa|gracias)$','');
 if n ~ ('^('||saludo||'( '||saludo||')?( '||social||')?|'||social||')$') then return 'saludo';end if;
 n=regexp_replace(n,'^'||saludo||'( '||saludo||')?( '||social||')? ','');
 n=regexp_replace(n,'^(consulta|una consulta|te consulto|les consulto|queria consultar|queria saber|quisiera saber|me decis|me dicen|me podes decir|me pueden decir|sabes si|saben si)( si)? ','');
 if n ~ ('^'||apertura||'$') then return 'apertura';end if;
 return null;
end$f$;
revoke all on function gestlok_chat_private.wai_migusto_saludo_tipo(text) from public,anon,authenticated;

create or replace function gestlok_chat_private.wai_migusto_saludo_estado(s gestlok_chat_private.sucursales)
returns text language plpgsql stable set search_path='' as $f$
declare v jsonb:=gestlok_chat_private.wai_autog_horario(s);
begin
 if not coalesce((v->>'habilitado')::boolean,false) then
  return '¡Hola! No tenemos un horario actualizado para confirmar si estamos atendiendo. Podés consultar con una persona del local.';
 elsif coalesce((v->>'abierto')::boolean,false) then
  return '¡Hola! Sí, estamos atendiendo en este momento. 😊';
 end if;
 return '¡Hola! En este momento estamos cerrados.'||case when nullif(v->>'proximo_texto','') is not null then ' Volvemos a abrir '||(v->>'proximo_texto')||' hs.' else '' end;
end$f$;
revoke all on function gestlok_chat_private.wai_migusto_saludo_estado(gestlok_chat_private.sucursales) from public,anon,authenticated;

-- Guardas de versión: no reemplazar una función modificada por otro despliegue.
do $patch$
declare d text; origen text; nuevo text;
begin
 d:=pg_get_functiondef('gestlok_chat_private.wai_agente_tick(gestlok_chat_private.wai_pilotos)'::regprocedure);
 if position('saludo_tipo_mg' in d)=0 then
  if md5(d)<>'6ce396ce6cbf6fae1e51380d37402e17' then raise exception 'WAI agente_tick cambió; revisar versión';end if;
  origen:='reciente gestlok_chat_private.wai_pedidos%rowtype;';
  nuevo:=origen||' saludo_tipo_mg text;';
  if (length(d)-length(replace(d,origen,'')))/length(origen)<>1 then raise exception 'Ancla de variables no encontrada';end if;
  d:=replace(d,origen,nuevo);

  origen:=$old$  -- Antes de la bienvenida genérica, de la carta y de la creación de un pedido interno.
$old$;
  nuevo:=$new$  saludo_tipo_mg:=null;
  if s.tenant_id in ('cb0dc04a-9a13-434f-a3d0-47f1d8f39670','e5de1eed-15be-4409-bd2f-fd83d814811d','7e570000-0000-4000-8000-00000000000a')
     and m.evento not like 'agente-voto:%' and a.ficha is null and not a.pendiente and a.pedido_solicitado_at is null and not coalesce(a.espera_modalidad,false)
     and not exists(select 1 from gestlok_chat_private.wai_programaciones z where z.ciclo_id=a.ciclo_id and z.estado='aceptado') then
   saludo_tipo_mg:=gestlok_chat_private.wai_migusto_saludo_tipo(m.texto);
  end if;
$new$||origen;
  if (length(d)-length(replace(d,origen,'')))/length(origen)<>1 then raise exception 'Ancla de intención no encontrada';end if;
  d:=replace(d,origen,nuevo);

  -- «¿Podés hacer un pedido?» como pregunta de apertura se mantiene como saludo,
  -- sin alterar la prioridad de pedidos con cantidades o ayuda explícita.
  origen:=$old$gestlok_chat_private.wai_migusto_intencion(m.texto,false)$old$;
  nuevo:=$new$(saludo_tipo_mg is distinct from 'apertura' and gestlok_chat_private.wai_migusto_intencion(m.texto,false))$new$;
  if (length(d)-length(replace(d,origen,'')))/length(origen)<>1 then raise exception 'Ancla de pedido no encontrada';end if;
  d:=replace(d,origen,nuevo);

  -- Si el cliente regresó tras un enlace, conserva el menú especial de regreso.
  origen:=$old$    -- Primer mensaje del regreso: el bot lo reconoce y ofrece el menú de regreso.
$old$;
  nuevo:=origen||$new$     if saludo_tipo_mg='apertura' and not gestlok_chat_private.wai_pedido_encolar(p.id,'agente:'||m.id||':apertura',gestlok_chat_private.wai_migusto_saludo_estado(s)) then exit;end if;
$new$;
  if (length(d)-length(replace(d,origen,'')))/length(origen)<>1 then raise exception 'Ancla de regreso no encontrada';end if;
  d:=replace(d,origen,nuevo);

  -- Regreso con pedido reciente: mantener acceso a posventa incluso con saludo nuevo.
  origen:=$old$and t ~ '^(hola|buen[ao]s? (dias|tardes|noches)|buenas|hey|holaa+|volver( atras| al inicio)?|atras|ir atras|inicio|volver al principio)[ !.]*$' and not exists$old$;
  nuevo:=$new$and (saludo_tipo_mg is not null or t ~ '^(hola|buen[ao]s? (dias|tardes|noches)|buenas|hey|holaa+|volver( atras| al inicio)?|atras|ir atras|inicio|volver al principio)[ !.]*$') and not exists$new$;
  if (length(d)-length(replace(d,origen,'')))/length(origen)<>1 then raise exception 'Ancla de posventa no encontrada';end if;
  d:=replace(d,origen,nuevo);

  origen:=$old$   pregunta=gestlok_chat_private.wai_autog_menu(s.id,'regreso')->>'pregunta';
   opciones=gestlok_chat_private.wai_autog_menu(s.id,'regreso')->'opciones';
  elsif a.ficha is null and a.ultima_carta is null$old$;
  nuevo:=$new$    if saludo_tipo_mg='apertura' and not gestlok_chat_private.wai_pedido_encolar(p.id,e||':apertura',gestlok_chat_private.wai_migusto_saludo_estado(s)) then exit;end if;
    pregunta=gestlok_chat_private.wai_autog_menu(s.id,'regreso')->>'pregunta';
    opciones=gestlok_chat_private.wai_autog_menu(s.id,'regreso')->'opciones';
   elsif saludo_tipo_mg is not null then
    if saludo_tipo_mg='apertura' and not gestlok_chat_private.wai_pedido_encolar(p.id,e||':apertura',gestlok_chat_private.wai_migusto_saludo_estado(s)) then exit;end if;
    pregunta=gestlok_chat_private.wai_autog_inicio(s.id)->>'pregunta';
    opciones=gestlok_chat_private.wai_autog_inicio(s.id)->'opciones';
   elsif a.ficha is null and a.ultima_carta is null$new$;
  if (length(d)-length(replace(d,origen,'')))/length(origen)<>1 then raise exception 'Ancla de menú no encontrada';end if;
  d:=replace(d,origen,nuevo);
  -- Mantener el texto de estado primero, sin acortar el menú editable.
  origen:=$old$  if not ok then exit;end if;
  update gestlok_chat_private.wai_mensajes set agente_procesado_at=clock_timestamp() where id=m.id;$old$;
  nuevo:=$new$   if not ok then exit;end if;
   if saludo_tipo_mg='apertura' and pregunta is not null then
    update gestlok_chat_private.wai_mensajes set creado_at=greatest(creado_at,now()+interval '1 millisecond') where piloto_id=p.id and evento=e and direccion='salida' and estado='pendiente';
   end if;
   update gestlok_chat_private.wai_mensajes set agente_procesado_at=clock_timestamp() where id=m.id;$new$;
  if (length(d)-length(replace(d,origen,'')))/length(origen)<>1 then raise exception 'Ancla de envío no encontrada';end if;
  execute replace(d,origen,nuevo);
 end if;

 d:=pg_get_functiondef('gestlok_chat_private.wai_fuera_horario(gestlok_chat_private.wai_pilotos,gestlok_chat_private.wai_mensajes)'::regprocedure);
 if position('wai_migusto_saludo_tipo' in d)=0 then
  if md5(d)<>'46ea2c0f72c15eb7166d05ea5045ca26' then raise exception 'WAI fuera_horario cambió; revisar versión';end if;
  origen:=$old$and n ~ '^(hola|buen[ao]s? (dias|tardes|noches)|buenas|hey|holaa+)[ !.]*$' and (gestlok_chat_private.wai_pedido_reciente(p)).id is not null$old$;
  nuevo:=$new$and (n ~ '^(hola|buen[ao]s? (dias|tardes|noches)|buenas|hey|holaa+)[ !.]*$' or
  (exists(select 1 from gestlok_chat_private.sucursales g where g.id=p.sucursal_id and g.tenant_id in ('cb0dc04a-9a13-434f-a3d0-47f1d8f39670','e5de1eed-15be-4409-bd2f-fd83d814811d','7e570000-0000-4000-8000-00000000000a')) and gestlok_chat_private.wai_migusto_saludo_tipo(m.texto) is not null)) and (gestlok_chat_private.wai_pedido_reciente(p)).id is not null$new$;
  if (length(d)-length(replace(d,origen,'')))/length(origen)<>1 then raise exception 'Ancla de horario no encontrada';end if;
  execute replace(d,origen,nuevo);
 end if;
end$patch$;
