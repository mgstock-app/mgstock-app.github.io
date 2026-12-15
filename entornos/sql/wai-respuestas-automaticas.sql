begin;
-- WAI multiempresa: catálogo de respuestas automáticas administrables por local.
-- Extiende el editor versionado existente. No amplía permisos ni altera mensajes históricos,
-- sesiones, credenciales, cuotas, confirmación manual de pedidos o los flujos de botones.
create or replace function gestlok_chat_private.wai_respuestas_default()
returns jsonb language sql immutable set search_path='' as $f$
 select $catalog${"elogio":{"grupo":"Atención","titulo":"Comentario positivo","detalle":"Agradece un elogio al equipo, local o productos. No muestra botones de compra.","texto":"¡Muchas gracias por tus lindas palabras! ❤️ Nos alegra mucho saber que tuviste una buena experiencia . ¡Te esperamos pronto!","habilitado":true,"variables":[],"requeridas":[]},"ayuda":{"grupo":"Atención","titulo":"Solicitud de ayuda","detalle":"Confirma que una persona del equipo seguirá la atención. La derivación se mantiene si se desactiva el texto.","texto":"¡Por supuesto! 😊 Estamos para ayudarte.\nEn breve, una persona de nuestro equipo te va a asesorar","habilitado":true,"variables":[],"requeridas":[]},"derivar":{"grupo":"Atención","titulo":"Derivación a una persona","detalle":"Aviso cuando el asistente deriva el chat a atención humana.","texto":"Te paso con una persona del comercio para que pueda ayudarte.","habilitado":true,"variables":[],"requeridas":[]},"consulta":{"grupo":"Atención","titulo":"Consulta no reconocida","detalle":"Respuesta cuando el asistente no puede interpretar la consulta; la atención humana sigue activa.","texto":"Gracias por escribirnos. Una persona del comercio va a revisar tu consulta para responderte correctamente.","habilitado":true,"variables":[],"requeridas":[]},"reciente_humano":{"grupo":"Atención","titulo":"Atención posventa","detalle":"Cuando el cliente de un pedido reciente pide hablar con alguien.","texto":"Claro, te paso con una persona del comercio para ayudarte.","habilitado":true,"variables":[],"requeridas":[]},"reclamo_regreso":{"grupo":"Reclamos","titulo":"Reclamo al volver al chat","detalle":"Pide el detalle del inconveniente y mantiene el reclamo pendiente.","texto":"Lamentamos mucho lo ocurrido 🙏. Contanos qué pasó con tu pedido y en breve una persona del local se va a comunicar con vos.","habilitado":true,"variables":[],"requeridas":[]},"reclamo_pedido":{"grupo":"Reclamos","titulo":"Problema con un pedido","detalle":"Acuse de recibo de un reclamo. Desactivar el texto no resuelve el reclamo.","texto":"Lamentamos mucho el inconveniente. Contanos qué pasó con tu pedido y qué faltó o llegó mal. Una persona del comercio va a ayudarte.","habilitado":true,"variables":[],"requeridas":[]},"local_cerrado":{"grupo":"Horarios y programación","titulo":"Aviso de local cerrado","detalle":"Primer aviso antes de las opciones de programación. {{empresa}} y {{apertura}} se completan con datos del local.","texto":"¡Hola! 👋 Gracias por comunicarte con {{empresa}}.\nEn este momento estamos cerrados. Volvemos a abrir {{apertura}}.","variables":["empresa","apertura"],"requeridas":["apertura"],"habilitado":true},"sin_horario":{"grupo":"Horarios y programación","titulo":"Horario no confirmado","detalle":"Se usa si no hay una próxima apertura disponible; no inventa un horario.","texto":"Ahora estamos cerrados. El comercio todavía no indicó su próxima apertura. Una persona revisará tu mensaje.","habilitado":true,"variables":[],"requeridas":[]},"consulta_abierto":{"grupo":"Horarios y programación","titulo":"Respuesta: estamos atendiendo","detalle":"Confirma que el local está abierto cuando consulta el cliente.","texto":"¡Hola! Sí, estamos atendiendo en este momento. 😊","habilitado":true,"variables":[],"requeridas":[]},"consulta_cerrado":{"grupo":"Horarios y programación","titulo":"Respuesta: estamos cerrados","detalle":"{{proxima}} contiene la próxima apertura si está disponible.","texto":"¡Hola! En este momento estamos cerrados.{{proxima}}","variables":["proxima"],"requeridas":["proxima"],"habilitado":true},"consulta_sin_horario":{"grupo":"Horarios y programación","titulo":"Consulta: horario no configurado","detalle":"Si no hay horario vigente, ofrece consultar a una persona.","texto":"¡Hola! No tenemos un horario actualizado para confirmar si estamos atendiendo. Podés consultar con una persona del local.","habilitado":true,"variables":[],"requeridas":[]},"no_programar":{"grupo":"Horarios y programación","titulo":"Cliente que decide no programar","detalle":"Se despide cuando el cliente elige «No, gracias».","texto":"¡Gracias por escribirnos! Te esperamos cuando abramos.","habilitado":true,"variables":[],"requeridas":[]},"ya_abrio":{"grupo":"Horarios y programación","titulo":"El local abrió durante la consulta","detalle":"Confirma que el local ya abrió.","texto":"¡Ya abrimos! Podés hacer tu pedido.","habilitado":true,"variables":[],"requeridas":[]},"programacion_aceptada":{"grupo":"Horarios y programación","titulo":"Pedido programado","detalle":"{{fecha}} se completa con el horario real. No confirma el pedido en nombre del gerente.","texto":"¡Perfecto! Tu pedido quedará programado para el {{fecha}}. El gerente lo confirmará cuando abra el local.","variables":["fecha"],"requeridas":["fecha"],"habilitado":true},"pedido_pendiente":{"grupo":"Pedidos","titulo":"Pedido pendiente de confirmación","detalle":"Recuerda que el comercio debe confirmar el pedido; no cambia su estado.","texto":"Tu pedido está pendiente de confirmación del comercio. Si necesitás cambiar algo, el gerente revisará tu mensaje.","habilitado":true,"variables":[],"requeridas":[]}}$catalog$::jsonb
$f$;

create or replace function gestlok_chat_private.wai_validar_respuestas(d jsonb)
returns void language plpgsql stable set search_path='' as $f$
declare k text; v jsonb; base jsonb; variable text; texto text;
begin
 if jsonb_typeof(d) is distinct from 'object' then raise exception 'Respuestas automáticas inválidas' using errcode='22023';end if;
 for k,v in select key,value from jsonb_each(d) loop
  base=gestlok_chat_private.wai_respuestas_default()->k;
  if base is null or jsonb_typeof(v) is distinct from 'object' or v-ARRAY['habilitado','texto']<>'{}'::jsonb
     or jsonb_typeof(v->'habilitado') is distinct from 'boolean'
     or jsonb_typeof(v->'texto') is distinct from 'string'
     or length(btrim(v->>'texto')) not between 1 and 800 then
   raise exception 'Respuesta automática inválida: %',k using errcode='22023';
  end if;
  texto=v->>'texto';
  for variable in select (m)[1] from regexp_matches(texto,'\{\{([^{}]+)\}\}','g') m loop
   if not (base->'variables' @> jsonb_build_array(variable)) then raise exception 'Variable no admitida en %: %',k,variable using errcode='22023';end if;
  end loop;
  for variable in select jsonb_array_elements_text(base->'requeridas') loop
   if (length(texto)-length(replace(texto,'{{'||variable||'}}','')))/length('{{'||variable||'}}')<>1 then
    raise exception 'Incluí {{%}} una sola vez en %',variable,k using errcode='22023';
   end if;
  end loop;
 end loop;
end$f$;

create or replace function gestlok_chat_private.wai_respuesta_texto(s uuid,k text,datos jsonb default '{}'::jsonb)
returns text language plpgsql stable set search_path='' as $f$
declare base jsonb:=gestlok_chat_private.wai_respuestas_default()->k;
 cfg jsonb:=gestlok_chat_private.wai_autog_config(s)->'respuestas_automaticas'->k;
 texto text; variable text;
begin
 if base is null then raise exception 'Respuesta automática desconocida: %',k;end if;
 if cfg->>'habilitado'='false' then return null;end if;
 texto=coalesce(nullif(cfg->>'texto',''),base->>'texto');
 for variable in select jsonb_array_elements_text(base->'variables') loop
  texto=replace(texto,'{{'||variable||'}}',coalesce(datos->>variable,''));
 end loop;
 return left(texto,1000);
end$f$;

-- Omitir un texto desactivado no es un fallo de cola: la acción y sus estados
-- (pedido, reclamo, programación, derivación) continúan normalmente.
create or replace function gestlok_chat_private.wai_encolar_texto_opcional(p_id uuid,e text,t text)
returns boolean language plpgsql set search_path='' as $f$
begin
 if t is null then return true;end if;
 return gestlok_chat_private.wai_pedido_encolar(p_id,e,t);
end$f$;

create or replace function gestlok_chat_private.wai_encolar_respuesta_automatica(p gestlok_chat_private.wai_pilotos,e text,k text,datos jsonb default '{}'::jsonb)
returns boolean language sql set search_path='' as $f$
 select gestlok_chat_private.wai_encolar_texto_opcional(p.id,e,gestlok_chat_private.wai_respuesta_texto(p.sucursal_id,k,datos))
$f$;

-- El vocabulario de elogios es reutilizable. Antes de aplicarlo a otros rubros,
-- excluir solicitudes nuevas de compra, precios, ayuda o cantidades de cualquier producto.
create or replace function gestlok_chat_private.wai_elogio(t text)
returns boolean language plpgsql stable set search_path='' as $f$
declare n text:=gestlok_chat_private.wai_normalizar(t); solicitud text;
begin
 if not gestlok_chat_private.wai_migusto_elogio(t) then return false;end if;
 -- "Quiero felicitar..." y "me gustaría agradecer..." sí son elogios.
 solicitud=regexp_replace(n,'\m(quiero|quisiera|queria|me gustaria) (felicitar([a-zñ]*)?|agradecer([a-zñ]*)?|destacar|decirles que|decirte que)\M','','g');
 if solicitud ~ '\m(quiero|quisiera|queria|necesito|me gustaria|puedo|podria|podrias|podes|pueden|podrian|me interesa|compro|encargo|pedir|comprar|reservar|agrega|sumame|traeme|preparame|vendeme|pedime|envien|enviame|me traes|me vendes|me haces|me reservas|me tomas|me guardas|me preparas|te compro|cuanto|precio de|presupuesto|cotizacion)\M' then return false;end if;
 if n ~ '^(hola |buenas )?([0-9]+|un|una|uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|doce|media docena|una docena|docena) '
  and n !~ '^(un genio|una genia|un lujo|una maravilla|un diez|un 10|10 puntos)\M' then return false;end if;
 return true;
end$f$;

revoke all on function gestlok_chat_private.wai_respuestas_default(),gestlok_chat_private.wai_validar_respuestas(jsonb),gestlok_chat_private.wai_respuesta_texto(uuid,text,jsonb),gestlok_chat_private.wai_encolar_texto_opcional(uuid,text,text),gestlok_chat_private.wai_encolar_respuesta_automatica(gestlok_chat_private.wai_pilotos,text,text,jsonb),gestlok_chat_private.wai_elogio(text) from public,anon,authenticated;

-- Sustituciones con anclas únicas y verificación explícita. Si una versión del
-- motor no coincide, se revierte toda la migración, en vez de sobrescribirla.
create or replace function pg_temp.wai_respuesta_patch(d text,antes text,despues text,n integer default 1)
returns text language plpgsql set search_path='' as $f$
begin
 if position(despues in d)>0 then
  if (length(d)-length(replace(d,despues,'')))/length(despues)<>n then raise exception 'Parche parcial de respuestas automáticas';end if;
  return d;
 end if;
 if (length(d)-length(replace(d,antes,'')))/length(antes)<>n then
  raise exception 'Ancla de respuestas automáticas no encontrada (%): %',n,left(antes,120);
 end if;
 return replace(d,antes,despues);
end$f$;

do $patch$
declare d text; sig text; a text; b text;
begin
 sig='gestlok_chat_private.wai_autog_validar(uuid,jsonb)';
 d=pg_get_functiondef(sig::regprocedure);
 d=pg_temp.wai_respuesta_patch(d,$a$'descuento','promos']<>'{}'::jsonb$a$,$b$'descuento','promos','respuestas_automaticas']<>'{}'::jsonb$b$);
 d=pg_temp.wai_respuesta_patch(d,$a$ return d;$a$,$b$ if d?'respuestas_automaticas' then perform gestlok_chat_private.wai_validar_respuestas(d->'respuestas_automaticas');end if;
 return d;$b$);
 execute d;

 sig='public.gestlok_chat_wai_autogestion(uuid,text,jsonb,integer,integer)';
 d=pg_get_functiondef(sig::regprocedure);
 d=pg_temp.wai_respuesta_patch(d,$a$'inicio_default',gestlok_chat_private.wai_autog_default(p_sucursal),$a$,$b$'inicio_default',gestlok_chat_private.wai_autog_default(p_sucursal),'respuestas_default',gestlok_chat_private.wai_respuestas_default(),$b$);
 execute d;

 -- No crear borrador ni modalidad por un elogio, sin condición de marca.
 sig='gestlok_chat_private.wai_ciclo_entrada(gestlok_chat_private.wai_pilotos,uuid,text)';
 d=pg_get_functiondef(sig::regprocedure);
 d=pg_temp.wai_respuesta_patch(d,$a$ if s.tenant_id in ('cb0dc04a-9a13-434f-a3d0-47f1d8f39670','e5de1eed-15be-4409-bd2f-fd83d814811d','7e570000-0000-4000-8000-00000000000a')
    and gestlok_chat_private.wai_migusto_elogio(t) then return;end if;$a$,$b$ if gestlok_chat_private.wai_elogio(t) then return;end if;$b$);
 execute d;

 sig='gestlok_chat_private.wai_agente_tick(gestlok_chat_private.wai_pilotos)';
 d=pg_get_functiondef(sig::regprocedure);
 -- Compatible con #779 y con la plantilla puntual #780, si se hubiera aplicado.
 if position('wai_encolar_respuesta_automatica(p,''agente:''||m.id||'':elogio'',' in d)=0 then
  a=$a$  if s.tenant_id in ('cb0dc04a-9a13-434f-a3d0-47f1d8f39670','e5de1eed-15be-4409-bd2f-fd83d814811d','7e570000-0000-4000-8000-00000000000a')
     and m.evento not like 'agente-voto:%' and gestlok_chat_private.wai_migusto_elogio(m.texto) then
   if not gestlok_chat_private.wai_pedido_encolar(p.id,'agente:'||m.id||':elogio',
      '¡Muchas gracias por tus lindas palabras! ❤️ Nos alegra mucho saber que tuviste una buena experiencia con Mi Gusto. ¡Te esperamos pronto!') then exit;end if;$a$;
  if position(a in d)=0 then a=replace(a,'experiencia con Mi Gusto.','experiencia .');end if;
  b=$b$  if m.evento not like 'agente-voto:%' and gestlok_chat_private.wai_elogio(m.texto) then
   if not gestlok_chat_private.wai_encolar_respuesta_automatica(p,'agente:'||m.id||':elogio','elogio') then exit;end if;$b$;
  d=pg_temp.wai_respuesta_patch(d,a,b);
 end if;
 d=pg_temp.wai_respuesta_patch(d,$a$gestlok_chat_private.wai_pedido_encolar(p.id,'agente:'||m.id,
    '¡Por supuesto! 😊 Estamos para ayudarte.'||chr(10)||
    'En breve, una persona de nuestro equipo te va a asesorar')$a$,$b$gestlok_chat_private.wai_encolar_respuesta_automatica(p,'agente:'||m.id,'ayuda')$b$);
 d=pg_temp.wai_respuesta_patch(d,$a$gestlok_chat_private.wai_pedido_encolar(p.id,'agente:'||m.id,'Lamentamos mucho lo ocurrido 🙏. Contanos qué pasó con tu pedido y en breve una persona del local se va a comunicar con vos.')$a$,$b$gestlok_chat_private.wai_encolar_respuesta_automatica(p,'agente:'||m.id,'reclamo_regreso')$b$);
 d=pg_temp.wai_respuesta_patch(d,$a$respuesta='Claro, te paso con una persona del comercio para ayudarte.';handoff=true;$a$,$b$respuesta=gestlok_chat_private.wai_respuesta_texto(s.id,'reciente_humano');handoff=true;$b$);
 d=pg_temp.wai_respuesta_patch(d,$a$respuesta='Te paso con una persona del comercio para que pueda ayudarte.';handoff=true;$a$,$b$respuesta=gestlok_chat_private.wai_respuesta_texto(s.id,'derivar');handoff=true;$b$);
 d=pg_temp.wai_respuesta_patch(d,$a$respuesta='Gracias por escribirnos. Una persona del comercio va a revisar tu consulta para responderte correctamente.';handoff=true;$a$,$b$respuesta=gestlok_chat_private.wai_respuesta_texto(s.id,'consulta');handoff=true;$b$);
 d=pg_temp.wai_respuesta_patch(d,$a$else ok=gestlok_chat_private.wai_pedido_encolar(p.id,e,respuesta);end if;$a$,$b$elsif handoff and respuesta is null then ok=true;
  else ok=gestlok_chat_private.wai_pedido_encolar(p.id,e,respuesta);end if;$b$);
 d=pg_temp.wai_respuesta_patch(d,$a$gestlok_chat_private.wai_pedido_encolar(p.id,'agente:'||m.id||':apertura',gestlok_chat_private.wai_migusto_saludo_estado(s))$a$,$b$gestlok_chat_private.wai_encolar_texto_opcional(p.id,'agente:'||m.id||':apertura',gestlok_chat_private.wai_migusto_saludo_estado(s))$b$);
 d=pg_temp.wai_respuesta_patch(d,$a$gestlok_chat_private.wai_pedido_encolar(p.id,e||':apertura',gestlok_chat_private.wai_migusto_saludo_estado(s))$a$,$b$gestlok_chat_private.wai_encolar_texto_opcional(p.id,e||':apertura',gestlok_chat_private.wai_migusto_saludo_estado(s))$b$,2);
 execute d;

 sig='gestlok_chat_private.wai_migusto_saludo_estado(gestlok_chat_private.sucursales)';
 d=pg_get_functiondef(sig::regprocedure);
 d=pg_temp.wai_respuesta_patch(d,$a$return '¡Hola! No tenemos un horario actualizado para confirmar si estamos atendiendo. Podés consultar con una persona del local.';$a$,$b$return gestlok_chat_private.wai_respuesta_texto(s.id,'consulta_sin_horario');$b$);
 d=pg_temp.wai_respuesta_patch(d,$a$return '¡Hola! Sí, estamos atendiendo en este momento. 😊';$a$,$b$return gestlok_chat_private.wai_respuesta_texto(s.id,'consulta_abierto');$b$);
 d=pg_temp.wai_respuesta_patch(d,$a$return '¡Hola! En este momento estamos cerrados.'||case when nullif(v->>'proximo_texto','') is not null then ' Volvemos a abrir '||(v->>'proximo_texto')||' hs.' else '' end;$a$,$b$return gestlok_chat_private.wai_respuesta_texto(s.id,'consulta_cerrado',jsonb_build_object('proxima',case when nullif(v->>'proximo_texto','') is not null then ' Volvemos a abrir '||(v->>'proximo_texto')||' hs.' else '' end));$b$);
 execute d;

 sig='gestlok_chat_private.wai_pedido_tick(gestlok_chat_private.wai_pilotos)';
 d=pg_get_functiondef(sig::regprocedure);
 d=pg_temp.wai_respuesta_patch(d,$a$gestlok_chat_private.wai_pedido_encolar(p.id,'pedido:'||o.id||':respuesta:problema:'||extract(epoch from o.valorado_at)::bigint,'Lamentamos mucho el inconveniente. Contanos qué pasó con tu pedido y qué faltó o llegó mal. Una persona del comercio va a ayudarte.')$a$,$b$gestlok_chat_private.wai_encolar_respuesta_automatica(p,'pedido:'||o.id||':respuesta:problema:'||extract(epoch from o.valorado_at)::bigint,'reclamo_pedido')$b$);
 execute d;
 sig='gestlok_chat_private.wai_pedido_guiado(gestlok_chat_private.wai_pilotos,gestlok_chat_private.wai_mensajes)';
 d=pg_get_functiondef(sig::regprocedure);
 d=pg_temp.wai_respuesta_patch(d,$a$gestlok_chat_private.wai_pedido_encolar(p.id,e,'Tu pedido está pendiente de confirmación del comercio. Si necesitás cambiar algo, el gerente revisará tu mensaje.')$a$,$b$gestlok_chat_private.wai_encolar_respuesta_automatica(p,e,'pedido_pendiente')$b$);
 execute d;

 sig='gestlok_chat_private.wai_fuera_horario(gestlok_chat_private.wai_pilotos,gestlok_chat_private.wai_mensajes)';
 d=pg_get_functiondef(sig::regprocedure);
 d=pg_temp.wai_respuesta_patch(d,$a$gestlok_chat_private.wai_pedido_encolar(p.id,e,'¡Gracias por escribirnos! Te esperamos cuando abramos.')$a$,$b$gestlok_chat_private.wai_encolar_respuesta_automatica(p,e,'no_programar')$b$);
 d=pg_temp.wai_respuesta_patch(d,$a$gestlok_chat_private.wai_pedido_encolar(p.id,e,left('Ahora estamos cerrados. El comercio todavía no indicó su próxima apertura. Una persona revisará tu mensaje.'||coalesce(chr(10)||nullif(gestlok_chat_private.wai_autog_mensaje(s.id,'cerrado',''),''),''),1000))$a$,$b$gestlok_chat_private.wai_encolar_texto_opcional(p.id,e,left(gestlok_chat_private.wai_respuesta_texto(s.id,'sin_horario')||coalesce(chr(10)||nullif(gestlok_chat_private.wai_autog_mensaje(s.id,'cerrado',''),''),''),1000))$b$);
 d=pg_temp.wai_respuesta_patch(d,$a$texto='¡Hola! 👋 Gracias por comunicarte con '||coalesce(empresa,s.nombre,'nosotros')||'.'||chr(10)||'En este momento estamos cerrados. Volvemos a abrir '||cuando||'.';$a$,$b$texto=gestlok_chat_private.wai_respuesta_texto(s.id,'local_cerrado',jsonb_build_object('empresa',coalesce(empresa,s.nombre,'nosotros'),'apertura',cuando));$b$);
 d=pg_temp.wai_respuesta_patch(d,$a$gestlok_chat_private.wai_pedido_encolar(p.id,e||':aviso',texto)$a$,$b$gestlok_chat_private.wai_encolar_texto_opcional(p.id,e||':aviso',texto)$b$);
 d=pg_temp.wai_respuesta_patch(d,$a$gestlok_chat_private.wai_pedido_encolar(p.id,e,case when apertura is null then '¡Ya abrimos! Podés hacer tu pedido.' else '¡Perfecto! Tu pedido quedará programado para el '||gestlok_chat_private.wai_fecha_programada(apertura)||'. El gerente lo confirmará cuando abra el local.' end)$a$,$b$gestlok_chat_private.wai_encolar_respuesta_automatica(p,e,case when apertura is null then 'ya_abrio' else 'programacion_aceptada' end,case when apertura is null then '{}'::jsonb else jsonb_build_object('fecha',gestlok_chat_private.wai_fecha_programada(apertura)) end)$b$);
 execute d;
end$patch$;

commit;
