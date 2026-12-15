-- Mi Gusto: reconocer comentarios positivos antes del pedido/carta/horario.
-- No cambiar el historial, pedidos, configuraciones ni credenciales.
create or replace function gestlok_chat_private.wai_migusto_elogio(t text)
returns boolean language plpgsql stable set search_path='' as $f$
declare n text:=gestlok_chat_private.wai_normalizar(t);
begin
 if n='' or char_length(n)>500 or t ~ '[¿?]' then return false;end if;
 -- Ante una consulta, queja, contraste o pedido nuevo, conservar el flujo normal.
 if gestlok_chat_private.wai_regreso_problema(t) or gestlok_chat_private.wai_migusto_pide_ayuda(t)
  or n ~ '\m(pero|aunque|sin embargo|lastima|lamentablemente|no|mal|malo|mala|malas|malos|pesim[oa]s?|horrible[s]?|decepcion|decepcionad[oa]s?|desagradable[s]?|frio[s]?|fria[s]?|quemad[oa]s?|crud[oa]s?|faltante[s]?|tardaron|demoraron|reclamo|queja|problema|reembolso|devolucion|cancelar|car[oa]s?|suci[oa]s?|salad[oa]s?|insipid[oa]s?)\M'
  or n ~ '\m(cuanto|cuanta|cuantos|cuantas|donde|a que hora|cual es|cuales son|me pasas|me pasan|me podrias pasar|me podes pasar|me pueden pasar|me mandas|me mandan|me envias|me envian|me das|mandame|enviame|dame|agregame|agrega|sumame|te encargo|les encargo|te pido|les pido|tienen|venden|aceptan|hacen delivery|hacen envios|puedo pedir|se puede pedir|quiero pedir|quisiera pedir|queria pedir|quiero comprar|quisiera comprar|hacer (un |otro |el |mi )?pedido|programar (un )?pedido|ver (la )?(carta|menu)|pasame (la )?(carta|menu)|precio de|precios de|queria consultar|queria saber|me gustaria saber|me interesa comprar|quiero ver|quisiera ver|necesito ver|quiero conocer|quisiera conocer|necesito (la |el |los )?(carta|menu|precios|catalogo)|quiero (la |el |los )?(carta|menu|precios|catalogo)|quisiera (la |el |los )?(carta|menu|precios|catalogo)|paso a buscar|voy a retirar|pedido nuevo|otro pedido|hablar con|necesito (una persona|alguien|ayuda|asistencia)|quiero (hablar|contactar)|quisiera hablar|estado del pedido|cuando llega|cuanto tarda)\M'
  or n ~ '\m(quiero|quisiera|queria|necesito|me gustaria|podria|pedir|encargar|comprar) (mas |otra |otro |otras |otros |las |los |unas |unos |una |un |media |[1-9][0-9]? )?(empanadas?|pizzas?|docenas?|combos?|packs?|salsas?|latas?|bebidas?|gaseosas?|carne|pollo|jamon|queso|humita|caprese|verdura|[1-9][0-9]?|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|doce)( |$)'
  or n ~ '^(hola |buenas )?([1-9][0-9]?|un|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|doce|media docena|una docena|docena) (de )?(empanadas?|pizzas?|docenas?|carne|pollo|jamon|queso|humita|caprese|verdura|latas?|bebidas?|gaseosas?|salsas?|combos?|packs?)\M'
  then return false;end if;
 -- Marcadores explícitos de apreciación; "hola", "buenas", "ok" y "gracias"
 -- aislados no son elogios. No inferir valoración a partir de un producto o nombre.
 return n ~ '^(rico|rica|ricos|ricas|todo bien rico|todo de diez|una maravilla|un lujo)$' or n ~ '\m(felicitaciones|felicito|felicitamos|felicitarlos|felicitarlas|felicitarte|felicitarles|felicitar|felicitame|excelente[s]?|excelentisim[oa]s?|espectacular(es)?|maravillos[oa]s?|increible[s]?|fantastic[oa]s?|impecable[s]?|exquisit[oa]s?|delicios[oa]s?|riquisim[oa]s?|buenisim[oa]s?|genial(es)?|barbar[oa]s?|magnific[oa]s?|simpatia|simpatic[oa]s?|amabilidad|amable[s]?|cordial(es)?|buena onda|buen trato|muy (rico[s]?|rica[s]?|bueno[s]?|buena[s]?|bien|atent[oa]s?|amable[s]?|rapid[oa]s?)|super (rico[s]?|rica[s]?|bueno[s]?|buena[s]?|amable[s]?|atent[oa]s?)|que ric[oa]s?|que buen[oa]s?|que buen trato|que amable[s]?|de diez|de 10|un diez|un 10|10 puntos|atencion de primera|servicio de primera|una genia|un genio|unos genios|unas genias|me encanto|me encantaron|nos encanto|nos encantaron|me encantan|nos encantan|me fascino|nos fascino|me gusto mucho|nos gusto mucho|nos gustaron mucho|me gustaron mucho|las mejores|los mejores|la mejor atencion|el mejor servicio|recomiendo|recomendable[s]?|recomendadisimo|recomendadisima|gracias por (la atencion|atendernos|todo|el trato|la buena onda)|agradecer (la atencion|el trato|la amabilidad)|buena atencion|buen servicio|excelente trato|todo rico|todo bien rico|todo perfecto)\M'
  or n ~ '\m(buen[oa]s? (empanadas?|pizzas?|productos?|atencion|servicio|calidad|experiencia|trato|local|precio[s]?)|empanadas? buen[oa]s?|pizzas? buen[oa]s?|empanadas? ric[oa]s?|pizzas? ric[oa]s?|atencion buen[oa]s?|servicio buen[oa]s?|atendieron (bien|muy bien)|atendio (bien|muy bien))\M';
end$f$;
revoke all on function gestlok_chat_private.wai_migusto_elogio(text) from public,anon,authenticated;

do $patch$
declare d text; origen text; nuevo text;
begin
 d:=pg_get_functiondef('gestlok_chat_private.wai_ciclo_entrada(gestlok_chat_private.wai_pilotos,uuid,text)'::regprocedure);
 if position('wai_migusto_elogio' in d)=0 then
  if md5(d)<>'f8ff25cc76cc86b73a9b4378b190d73b' then raise exception 'WAI ciclo_entrada cambió; revisar versión';end if;
  origen:=$old$ if not exists(select 1 from gestlok_chat_private.wai_atencion_hilos where hilo_id=h and ficha is not null) and ((modo='retiro' and s.acepta_retiro) or (modo='delivery' and s.acepta_envio)) then$old$;
  nuevo:=$new$ -- Un elogio no es una modalidad nueva ni un borrador de compra.
 if s.tenant_id in ('cb0dc04a-9a13-434f-a3d0-47f1d8f39670','e5de1eed-15be-4409-bd2f-fd83d814811d','7e570000-0000-4000-8000-00000000000a')
    and gestlok_chat_private.wai_migusto_elogio(t) then return;end if;
$new$||origen;
  if (length(d)-length(replace(d,origen,'')))/length(origen)<>1 then raise exception 'Ancla ciclo no encontrada';end if;
  execute replace(d,origen,nuevo);
 end if;
 d:=pg_get_functiondef('gestlok_chat_private.wai_agente_tick(gestlok_chat_private.wai_pilotos)'::regprocedure);
 if position('wai_migusto_elogio' in d)=0 then
  if md5(d)<>'9b673a55c8184dd4487b03d6769e32d0' then raise exception 'WAI agente_tick cambió; revisar versión';end if;
  origen:=$old$  saludo_tipo_mg:=null;$old$;
  nuevo:=$new$  -- Comentarios positivos: una respuesta de agradecimiento, sin menú, carta,
  -- enlace, programación ni cambios en pedidos activos. Ayuda explícita conserva prioridad.
  if s.tenant_id in ('cb0dc04a-9a13-434f-a3d0-47f1d8f39670','e5de1eed-15be-4409-bd2f-fd83d814811d','7e570000-0000-4000-8000-00000000000a')
     and m.evento not like 'agente-voto:%' and gestlok_chat_private.wai_migusto_elogio(m.texto) then
   if not gestlok_chat_private.wai_pedido_encolar(p.id,'agente:'||m.id||':elogio',
      '¡Muchas gracias por tus lindas palabras! ❤️ Nos alegra mucho saber que tuviste una buena experiencia con Mi Gusto. ¡Te esperamos pronto!') then exit;end if;
   update gestlok_chat_private.wai_mensajes set agente_procesado_at=clock_timestamp() where id=m.id;
   continue;
  end if;
$new$||origen;
  if (length(d)-length(replace(d,origen,'')))/length(origen)<>1 then raise exception 'Ancla elogio no encontrada';end if;
  execute replace(d,origen,nuevo);
 end if;
end$patch$;
