-- Mi Gusto: reconocer pedidos escritos y dirigirlos a su propia aplicación.
-- No cambia enlaces, sesiones, configuración ni conversaciones existentes.
-- Los demás comercios, pedidos internos activos, reclamos y atención manual conservan su flujo.

create or replace function gestlok_chat_private.wai_migusto_enlace(p_sucursal uuid)
returns text language sql stable set search_path='' as $f$
 select l.url from gestlok_chat_private.wai_enlaces_pedidos l
 join gestlok_chat_private.sucursales s on s.id=l.sucursal_id
 where s.id=p_sucursal and s.tenant_id in (
 'cb0dc04a-9a13-434f-a3d0-47f1d8f39670', -- Mi Gusto producción
 'e5de1eed-15be-4409-bd2f-fd83d814811d', -- Mi Gusto Prueba
 '7e570000-0000-4000-8000-00000000000a' -- fixtures de Testing
 )
$f$;

create or replace function gestlok_chat_private.wai_migusto_intencion(p_texto text, p_detalle boolean default false)
returns boolean language plpgsql stable set search_path='' as $f$
declare n text:=gestlok_chat_private.wai_normalizar(p_texto);
begin
 if n='' or gestlok_chat_private.wai_regreso_problema(p_texto)
  or n ~ '\m(persona|gerente|humano|operador|reclamo|problema|queja|cancelar|cancelo|cancelacion|devolver|devolucion|reembolso|no quiero|no puedo|no funciona|no me deja|no me abre|error|ayuda|registrarme|registrar|registro|iniciar sesion|mi cuenta|comprobante|ya pague|ya pedi|ya hice|ya realice|me llegaron|me trajeron|me mandaron|me enviaron|recibi|compre|pedi ayer|pedi hace|mi pedido|el pedido|cuando llega|cuanto tarda|donde esta|cuanto sale|cuanto salen|cuanto cuesta|cuanto cuestan|cuanto es|cuanto seria|cuanto me sale|cuanto me cobran|cuanto valen|cuanto vale|precio|precios|tienen|hay|aceptan|se puede pagar|como pago|horario|horarios|ubicacion|ver carta|ver menu|programar pedido|programar un pedido)\M'
  then return false;end if;
 -- Frases de compra incluso con saludo, signos de pregunta y varias líneas.
 if n ~ '\m(hacer (un |otro )?pedido|te puedo pedir|puedo pedir|podria pedir|quisiera pedir|quiero pedir|queria pedir|quiero comprar|quisiera comprar|quiero encargar|me gustaria pedir|te encargo|les encargo|te pido|les pido|quiero una docena|quiero media docena)\M'
   or n in ('pedido','pedir','otro pedido') then return true;end if;
 -- Cantidades + comida/sabores reconocibles, aunque no estén en el catálogo WAI.
 if n ~ '\m([1-9][0-9]?|un|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|doce|media docena|una docena|docena) (de )?(empanadas?|pizza[s]?|docenas?|carne|pollo|jamon|queso|verdura|humita|caprese|roquefort|champinones|champiñones|cebolla|bondiola|latas?|bebidas?|gaseosas?|salsas?|combos?|packs?)\M'
  or n ~ '\m(quiero|quisiera|queria|necesito|pedimos|encargar) (una? |unas? |unas cuantas |las? |los? )?(empanadas?|pizza[s]?|carne|pollo|humita|caprese|combos?|packs?)\M'
  or n ~ '\m(media docena|una docena|dos docenas|docena de)\M'
  or (n ~ '\m(me podes mandar|me podrias enviar|me podes enviar|me pueden mandar|me podrias mandar|me mandas|me envias|mandame|enviame|me das|me traes|dame)\M'
      and n ~ '\m(empanadas?|pizza[s]?|docenas?|carne|pollo|jamon|queso|verdura|humita|caprese|latas?|bebidas?|gaseosas?|salsas?|combos?|packs?)\M') then return true;end if;
 -- Una dirección o medio de pago aislado NO demuestra intención de compra.
 -- Tras haber enviado el enlace, identificar los fragmentos del mismo pedido.
 return coalesce(p_detalle,false) and (
 n ~ '^(pago (con |en )?(efectivo|transferencia|debito|credito|tarjeta)|pago en efectivo|efectivo|transferencia|debito|credito|retiro|delivery|para retirar|para delivery|envio a domicilio)( |$)'
 or n ~ '^(direccion |domicilio |calle |av |avenida )?[a-zñ]+( [a-zñ0-9]+){0,6} [0-9]{2,6}( (piso|depto|departamento|casa|entre) [a-z0-9ñ ]+)?$'
 );
end$f$;
revoke all on function gestlok_chat_private.wai_migusto_enlace(uuid),gestlok_chat_private.wai_migusto_intencion(text,boolean) from public,anon,authenticated;

-- Guardas contra cambios concurrentes y variaciones conocidas de producción/Testing.
do $patch$
declare d text; origen text; nuevo text;
begin
 d=pg_get_functiondef('gestlok_chat_private.wai_menu_invitar(gestlok_chat_private.wai_pilotos,text,text)'::regprocedure);
 if md5(d) not in ('2986aeef15cc744f941999aacc6b7eaa','52e3a5fca286fc17dbc679aa8d0f3a63') then raise exception 'WAI menu_invitar cambió; revisar antes de aplicar';end if;
 origen=$old$ if exists(select 1 from gestlok_chat_private.wai_enlaces_pedidos where sucursal_id=p.sucursal_id) then
$old$;
 nuevo=$new$ if gestlok_chat_private.wai_migusto_enlace(p.sucursal_id) is not null then
  return gestlok_chat_private.wai_pedido_encolar(p.id,e,
   '¡Hola! 👋 Bienvenido a Mi Gusto ❤️'||chr(10)||chr(10)||
   'Para realizar tu pedido de manera rápida y sencilla, te invitamos a ingresar a nuestra aplicación, donde podrás elegir tus sabores favoritos y conocer nuestras promociones.'||chr(10)||chr(10)||
   '📲 Realizá tu pedido acá:'||chr(10)||gestlok_chat_private.wai_migusto_enlace(p.sucursal_id)||chr(10)||chr(10)||
   'Si necesitás ayuda para registrarte, utilizar la aplicación o tenés alguna duda, ¡estamos para ayudarte! 😊'||
   case when exists(select 1 from gestlok_chat_private.sucursales s cross join lateral (select gestlok_chat_private.wai_autog_horario(s) as v) h where s.id=p.sucursal_id and coalesce((h.v->>'habilitado')::boolean,false) and not coalesce((h.v->>'abierto')::boolean,false))
    then chr(10)||chr(10)||'En este momento estamos cerrados. Consultá la disponibilidad de horarios en la aplicación.' else '' end);
 end if;
$new$||origen;
 if (length(d)-length(replace(d,origen,'')))/length(origen)<>1 then raise exception 'WAI enlace: ancla inesperada';end if;
 execute replace(d,origen,nuevo);

 d=pg_get_functiondef('gestlok_chat_private.wai_agente_tick(gestlok_chat_private.wai_pilotos)'::regprocedure);
 if md5(d)<>'95e95929323c2d8fe19db35f814b0c00' then raise exception 'WAI agente_tick cambió; revisar antes de aplicar';end if;
 origen=$old$  if a.ficha is null and gestlok_chat_private.wai_regreso_enlace(p,a.ciclo_id)
$old$;
 nuevo=$new$  -- Antes de la bienvenida genérica, de la carta y de la creación de un pedido interno.
  -- Solo Mi Gusto con enlace configurado; mantener atención humana y postventa.
  if a.ficha is null and not a.pendiente and (c->>'pedidos')::boolean
     and gestlok_chat_private.wai_migusto_enlace(s.id) is not null
     and not exists(select 1 from gestlok_chat_private.wai_programaciones z where z.ciclo_id=a.ciclo_id and z.estado='aceptado')
     and not exists(select 1 from gestlok_chat_private.wai_pedidos o where o.hilo_id=a.hilo_id and o.estado<>'entregado' and o.atencion_finalizada_at is null and o.creado_at>clock_timestamp()-interval '4 hours')
     and (m.evento like 'agente-voto:%:pedido' or (m.evento not like 'agente-voto:%' and (
      gestlok_chat_private.wai_migusto_intencion(m.texto,false)
      or (gestlok_chat_private.wai_migusto_intencion(m.texto,true) and exists(select 1 from gestlok_chat_private.wai_mensajes l where l.ciclo_id=a.ciclo_id and l.direccion='salida' and l.evento like 'agente:%' and l.cancelada_at is null and l.estado in ('pendiente','reservado','aceptado') and l.texto like '¡Hola! 👋 Bienvenido a Mi Gusto ❤️%📲 Realizá tu pedido acá:%' and l.creado_at>=clock_timestamp()-interval '2 minutes'))
     ))) then
   -- Si el cliente envía cantidades, dirección y pago en mensajes separados, no inundarlo de enlaces.
   if m.evento like 'agente-voto:%:pedido' or not exists(select 1 from gestlok_chat_private.wai_mensajes l where l.ciclo_id=a.ciclo_id and l.direccion='salida' and l.evento like 'agente:%' and l.cancelada_at is null and l.estado in ('pendiente','reservado','aceptado') and l.texto like '¡Hola! 👋 Bienvenido a Mi Gusto ❤️%📲 Realizá tu pedido acá:%' and l.creado_at>=clock_timestamp()-interval '2 minutes') then
    if not gestlok_chat_private.wai_menu_invitar(p,'agente:'||m.id) then exit;end if;
   end if;
   update gestlok_chat_private.wai_mensajes set agente_procesado_at=clock_timestamp() where id=m.id;
   update gestlok_chat_private.wai_atencion_hilos set pedido_solicitado_at=null,pedido_texto=null,espera_modalidad=false,actualizado_at=clock_timestamp() where hilo_id=a.hilo_id and ficha is null and not manual;
   continue;
  end if;
$new$||origen;
 if (length(d)-length(replace(d,origen,'')))/length(origen)<>1 then raise exception 'WAI agente: ancla inesperada';end if;
 execute replace(d,origen,nuevo);

 -- Conservar el cierre silencioso de los enlaces antiguos y nuevos. Los fragmentos
 -- procesados del mismo pedido no impiden cerrar; esperar 2 min desde el último.
 d=pg_get_functiondef('gestlok_chat_private.wai_cierre_tick(gestlok_chat_private.wai_pilotos)'::regprocedure);
 if md5(d)<>'bc54f0f47b2529274dcd7eaddc4f611c' then raise exception 'WAI cierre_tick cambió; revisar antes de aplicar';end if;
 origen=$old$and l.texto like 'Realizá tu pedido acá: %' and l.estado='aceptado'$old$;
 nuevo=$new$and (l.texto like 'Realizá tu pedido acá: %' or l.texto like '¡Hola! 👋 Bienvenido a Mi Gusto ❤️%📲 Realizá tu pedido acá:%') and l.estado='aceptado'$new$;
 if (length(d)-length(replace(d,origen,'')))/length(origen)<>1 then raise exception 'WAI cierre: ancla de enlace inesperada';end if;
 d=replace(d,origen,nuevo);
 origen=$old$and not exists(select 1 from gestlok_chat_private.wai_mensajes x where x.ciclo_id=ci.id and x.direccion='entrada' and x.creado_at>l.creado_at)$old$;
 nuevo=$new$and not exists(select 1 from gestlok_chat_private.wai_mensajes x where x.ciclo_id=ci.id and x.direccion='entrada' and x.creado_at>l.creado_at and (
     l.texto not like '¡Hola! 👋 Bienvenido a Mi Gusto ❤️%📲 Realizá tu pedido acá:%'
     or x.agente_procesado_at is null or x.creado_at>clock_timestamp()-interval '2 minutes'
     or x.evento like 'agente-voto:%' or not gestlok_chat_private.wai_migusto_intencion(x.texto,true)))$new$;
 if (length(d)-length(replace(d,origen,'')))/length(origen)<>1 then raise exception 'WAI cierre: ancla de detalle inesperada';end if;
 execute replace(d,origen,nuevo);
end$patch$;
