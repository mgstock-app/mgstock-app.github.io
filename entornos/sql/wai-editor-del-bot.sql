-- GESTLOK WAI · Editor del bot (30/11/2026).
-- La administradora controla, por local, todos los menús del bot:
--   inicio (bienvenida), continuar (después de cada foto de la carta),
--   regreso (cliente que vuelve) y cerrado (local cerrado),
-- cada botón con una acción del sistema o una respuesta propia (texto y/o foto),
-- y los títulos de los pasos del pedido. «Ver productos y precios» deja de
-- ofrecerse por defecto. Escribir «volver» / «atrás» / «inicio» muestra el menú de inicio.
-- Los pasos del pedido (productos, salsas, entrega, pago) siguen saliendo de la carta.
begin;
create or replace function pg_temp.wai_cambiar(d text, viejo text, nuevo text, veces int) returns text language plpgsql as $f$
begin
 if (length(d)-length(replace(d,viejo,'')))/length(viejo)<>veces then
  raise exception 'WAI editor: se esperaban % aparición(es) de «%»',veces,left(viejo,70);
 end if;
 return replace(d,viejo,nuevo);
end$f$;
do $guard$
declare x record;
begin
 for x in select * from (values
  ('gestlok_chat_private.wai_agente_tick(gestlok_chat_private.wai_pilotos)','fa09894d8f38212ad87553875f799735'),
  ('gestlok_chat_private.wai_encolar_foto(gestlok_chat_private.wai_pilotos,text,jsonb)','4d7c174d9519d801a43890aeada23956'),
  ('gestlok_chat_private.wai_autog_validar(uuid,jsonb)','474d540906f31fb0754c74fee7a75b11'),
  ('gestlok_chat_private.wai_autog_respuesta(gestlok_chat_private.wai_pilotos,gestlok_chat_private.wai_mensajes)','0933ff3f0f138245860a265a7b3af0a4'),
  ('gestlok_chat_private.wai_pedido_guiado(gestlok_chat_private.wai_pilotos,gestlok_chat_private.wai_mensajes)','eed4c98471fdf012bece88f5129eaf67'),
  ('gestlok_chat_private.wai_fuera_horario(gestlok_chat_private.wai_pilotos,gestlok_chat_private.wai_mensajes)','33657130c18c358486115231cda333b7'),
  ('gestlok_chat_private.wai_ficha_avanzar(gestlok_chat_private.wai_pilotos,text,jsonb)','9d1f5ccd4998c9a673859233ff2d247f'),
  ('gestlok_chat_private.wai_carrito_mostrar(gestlok_chat_private.wai_pilotos,text,jsonb,boolean)','7d1275f4ec1220d0c7061789870ecc6c'),
  ('public.gestlok_chat_wai_autogestion(uuid,text,jsonb,integer,integer)','187a995a8bffbe19e74e4c30f6bc8d59'),
  ('public.gestlok_chat_wai_piloto_motor(uuid,text,uuid,text,uuid,text,text,text,uuid,text)','da786c2ed4bc4bbdee30a3e410745850')) v(f,h) loop
  if md5(pg_get_functiondef(x.f::regprocedure))<>x.h then raise exception 'WAI editor: % cambió; revisar antes de migrar',x.f;end if;
 end loop;
end$guard$;

-- Menús predeterminados (sin «Ver productos y precios»).
create or replace function gestlok_chat_private.wai_autog_menu_default(s uuid, menu text)
 returns jsonb language plpgsql stable set search_path to '' as $f$
declare pag jsonb:=gestlok_chat_private.wai_menu_paginas(s); ped boolean:=coalesce((gestlok_chat_private.wai_atencion_ajustes(s)->>'pedidos')::boolean,false); o jsonb;
begin
 if menu='inicio' then return gestlok_chat_private.wai_autog_default(s);end if;
 if menu='continuar' then
  o=case when jsonb_array_length(pag)>1 then jsonb_build_array(jsonb_build_object('id','menu_mas','label',case when exists(select 1 from jsonb_array_elements(pag) v where lower(v->>'label') like '%promo%') then 'Ver otras promociones / carta' else 'Ver otras opciones de la carta' end)) else '[]'::jsonb end
   ||case when ped then '[{"id":"pedido","label":"Hacer un pedido"}]'::jsonb else '[]'::jsonb end
   ||'[{"id":"humano","label":"Hablar con una persona"}]'::jsonb;
  if jsonb_array_length(o)<2 then o=o||'[{"id":"inicio","label":"Volver al inicio"}]'::jsonb;end if;
  return jsonb_build_object('pregunta','¿Qué te gustaría hacer ahora?','opciones',o);
 end if;
 if menu='regreso' then
  return '{"pregunta":"¡Hola de nuevo! ¿En qué podemos ayudarte?","opciones":[{"id":"pedido","label":"Hacer otro pedido"},{"id":"reciente_humano","label":"Atención al cliente"},{"id":"reciente_problema","label":"Tuve un problema"}]}'::jsonb;
 end if;
 if menu='cerrado' then
  return '{"pregunta":"¿En qué podemos ayudarte?","opciones":[{"id":"programar_carta","label":"Ver carta"},{"id":"programar_si","label":"Programar pedido"},{"id":"programar_no","label":"No, gracias"}]}'::jsonb;
 end if;
 raise exception 'Menú inválido';
end$f$;

-- Menú vigente de un local: el personalizado (válido hoy) o el predeterminado.
create or replace function gestlok_chat_private.wai_autog_menu(s uuid, menu text)
 returns jsonb language plpgsql stable set search_path to '' as $f$
declare d jsonb; base jsonb; opts jsonb; pag jsonb:=gestlok_chat_private.wai_menu_paginas(s); ped boolean:=coalesce((gestlok_chat_private.wai_atencion_ajustes(s)->>'pedidos')::boolean,false);
begin
 if menu='inicio' then return gestlok_chat_private.wai_autog_inicio(s);end if;
 base=gestlok_chat_private.wai_autog_menu_default(s,menu);
 d=gestlok_chat_private.wai_autog_config(s)->menu;
 if d is null or jsonb_typeof(d)<>'object' or jsonb_typeof(d->'opciones')<>'array' then return base;end if;
 select coalesce(jsonb_agg(v order by ord),'[]') into opts from jsonb_array_elements(d->'opciones') with ordinality o(v,ord)
 where (v->>'id'<>'pedido' or ped)
   and (v->>'id' not like 'carta_%' or exists(select 1 from jsonb_array_elements(pag) x where x->>'id'=v->>'id'))
   and (v->>'id'<>'menu_mas' or jsonb_array_length(pag)>0);
 if jsonb_array_length(opts)<2 then return base;end if;
 return jsonb_build_object('pregunta',coalesce(nullif(btrim(d->>'pregunta'),''),base->>'pregunta'),'opciones',opts);
end$f$;

-- Título de un paso del pedido (vacío = el predeterminado).
create or replace function gestlok_chat_private.wai_autog_titulo(s uuid, k text, base text)
 returns text language sql stable set search_path to '' as $f$
 select coalesce(nullif(btrim(left(gestlok_chat_private.wai_autog_config(s)->'titulos'->>k,120)),''),base)
$f$;

-- Botón propio elegido por el cliente (texto y/o foto), tomado del mismo menú que se le envió.
create or replace function gestlok_chat_private.wai_autog_opcion(p gestlok_chat_private.wai_pilotos, m gestlok_chat_private.wai_mensajes)
 returns jsonb language sql stable set search_path to '' as $f$
 select v from gestlok_chat_private.wai_mensajes o cross join lateral jsonb_array_elements(o.interaccion->'opciones') v
 where o.id::text=split_part(m.evento,':',2) and o.piloto_id=p.id and o.ciclo_id=m.ciclo_id and o.direccion='salida'
 and o.interaccion->>'tipo'='agente' and v->>'id'=split_part(m.evento,':',3) and v->>'id' ~ '^resp_[a-f0-9]{32}$'
 and (length(btrim(coalesce(v->>'respuesta','')))between 1 and 1000 or coalesce(v->>'imagen_url','')<>'')
 limit 1
$f$;
create or replace function gestlok_chat_private.wai_autog_respuesta(p gestlok_chat_private.wai_pilotos, m gestlok_chat_private.wai_mensajes)
 returns text language sql stable set search_path to '' as $f$
 select coalesce(gestlok_chat_private.wai_autog_opcion(p,m)->>'respuesta','')
 where gestlok_chat_private.wai_autog_opcion(p,m) is not null
$f$;

-- Envía la respuesta de un botón propio: el texto y después la foto (si el conector puede enviar fotos).
create or replace function gestlok_chat_private.wai_encolar_boton(p gestlok_chat_private.wai_pilotos, e text, o jsonb)
 returns boolean language plpgsql set search_path to '' as $f$
declare u text:=nullif(o->>'imagen_url',''); t text:=btrim(coalesce(o->>'respuesta','')); apto boolean; ef text:=e;
begin
 if u is not null and not gestlok_chat_private.wai_imagen_permitida(p.sucursal_id,u) then u=null;end if;
 apto=u is not null and exists(select 1 from gestlok_chat_private.wai_sesiones w where w.habilitacion_id=p.habilitacion_id and w.imagenes_at>now()-interval '30 seconds' and w.imagenes_at>=w.solicitada_at);
 if t<>'' or not apto then
  if not gestlok_chat_private.wai_pedido_encolar(p.id,e,left(case when t='' then 'La foto no está disponible en este momento.' else t end,1000)) then return false;end if;
  ef=e||':foto';
 end if;
 if apto then
  if not gestlok_chat_private.wai_pedido_encolar(p.id,ef,'Imagen de referencia') then return false;end if;
  update gestlok_chat_private.wai_mensajes set imagen_url=u where piloto_id=p.id and direccion='salida' and evento=ef and estado='pendiente' and imagen_url is null;
 end if;
 return true;
end$f$;

-- Validación de un menú editable.
create or replace function gestlok_chat_private.wai_autog_validar_menu(s uuid, menu text, i jsonb)
 returns jsonb language plpgsql stable set search_path to '' as $f$
declare v jsonb; x jsonb; opt jsonb:='[]'; k text; permitidos text[]; u text;
begin
 permitidos=case menu
  when 'inicio' then array['catalogo','horario','pedido','humano']
  when 'continuar' then array['menu_mas','catalogo','horario','pedido','humano','inicio']
  when 'regreso' then array['pedido','reciente_humano','reciente_problema','catalogo','horario','humano']
  when 'cerrado' then array['programar_carta','programar_si','programar_no','humano'] end;
 if permitidos is null then raise exception 'Menú inválido';end if;
 if jsonb_typeof(i) is distinct from 'object' or jsonb_typeof(i->'opciones') is distinct from 'array' then raise exception 'Completá los botones del menú';end if;
 if i ? 'pregunta' and (jsonb_typeof(i->'pregunta') is distinct from 'string' or length(btrim(i->>'pregunta'))>120) then raise exception 'El título del menú admite hasta 120 caracteres';end if;
 if menu='inicio' and length(btrim(coalesce(i->>'pregunta','')))=0 then raise exception 'Completá la bienvenida y sus opciones';end if;
 if jsonb_array_length(i->'opciones') not between 2 and 6 then raise exception 'Cada menú lleva entre 2 y 6 botones';end if;
 for v in select value from jsonb_array_elements(i->'opciones') loop
  if jsonb_typeof(v) is distinct from 'object' or jsonb_typeof(v->'id') is distinct from 'string' or jsonb_typeof(v->'label') is distinct from 'string' or length(btrim(v->>'label')) not between 1 and 60 then raise exception 'Cada botón necesita un nombre de hasta 60 caracteres';end if;
  k=v->>'id';
  if not (k=any(permitidos)) and k !~ '^resp_[a-f0-9]{32}$' and (menu='cerrado' or not exists(select 1 from jsonb_array_elements(gestlok_chat_private.wai_menu_paginas(s)) p where p->>'id'=k)) then raise exception 'Elegí una acción válida de este local';end if;
  if exists(select 1 from jsonb_array_elements(opt) a where a->>'id'=k or lower(btrim(a->>'label'))=lower(btrim(v->>'label'))) then raise exception 'No repitas acciones ni nombres en un mismo menú';end if;
  x=jsonb_build_object('id',k,'label',btrim(v->>'label'));
  if k ~ '^resp_' then
   u=nullif(btrim(coalesce(v->>'imagen_url','')),'');
   if u is not null and not gestlok_chat_private.wai_imagen_permitida(s,u) then raise exception 'La foto de «%» no pertenece a este local',btrim(v->>'label');end if;
   if (jsonb_typeof(v->'respuesta') is distinct from 'string' or length(btrim(v->>'respuesta'))=0) and u is null then raise exception 'Escribí la respuesta o subí una foto para «%»',btrim(v->>'label');end if;
   if length(btrim(coalesce(v->>'respuesta','')))>1000 then raise exception 'Cada respuesta admite hasta 1000 caracteres';end if;
   x=x||jsonb_build_object('respuesta',btrim(coalesce(v->>'respuesta','')));
   if u is not null then x=x||jsonb_build_object('imagen_url',u);end if;
  end if;
  opt=opt||jsonb_build_array(x);
 end loop;
 return jsonb_build_object('pregunta',btrim(coalesce(i->>'pregunta','')),'opciones',opt);
end$f$;

-- Validación completa de la personalización (agrega los menús y los títulos).
create or replace function gestlok_chat_private.wai_autog_validar(s uuid, d jsonb)
 returns jsonb language plpgsql stable set search_path to '' as $f$
declare v jsonb; k text; fecha date; dias jsonb:='[]'; m text; t jsonb:='{}';
begin
 if jsonb_typeof(d) is distinct from 'object' or octet_length(d::text)>60000 or d-ARRAY['inicio','continuar','regreso','cerrado','titulos','cierres','resena','mensajes','descuento','promos']<>'{}'::jsonb then raise exception 'Configuración inválida' using errcode='22023';end if;
 foreach m in array array['inicio','continuar','regreso','cerrado'] loop
  if d ? m and jsonb_typeof(d->m)<>'null' then d=jsonb_set(d,array[m],gestlok_chat_private.wai_autog_validar_menu(s,m,d->m));end if;
 end loop;
 if d ? 'titulos' and jsonb_typeof(d->'titulos')<>'null' then
  if jsonb_typeof(d->'titulos') is distinct from 'object' or (d->'titulos')-ARRAY['producto','algo_mas','entrega','pago','confirmar']<>'{}'::jsonb then raise exception 'Títulos inválidos';end if;
  for k,v in select key,value from jsonb_each(d->'titulos') loop
   if jsonb_typeof(v) is distinct from 'string' or length(v#>>'{}')>120 then raise exception 'Cada título admite hasta 120 caracteres';end if;
   if btrim(v#>>'{}')<>'' then t=t||jsonb_build_object(k,btrim(v#>>'{}'));end if;
  end loop;
  d=jsonb_set(d,'{titulos}',t);
 end if;
 if d?'cierres' then
  if jsonb_typeof(d->'cierres') is distinct from 'array' or jsonb_array_length(d->'cierres')>60 then raise exception 'Hasta 60 días de cierre excepcional';end if;
  for v in select value from jsonb_array_elements(d->'cierres') loop
   if jsonb_typeof(v) is distinct from 'string' or (v#>>'{}') !~ '^20[0-9]{2}-[0-9]{2}-[0-9]{2}$' then raise exception 'Fecha inválida';end if;
   fecha=(v#>>'{}')::date;
   if not dias @> jsonb_build_array(to_char(fecha,'YYYY-MM-DD')) then dias=dias||jsonb_build_array(to_char(fecha,'YYYY-MM-DD'));end if;
  end loop;
  d=jsonb_set(d,'{cierres}',dias);
 end if;
 if d?'resena' and (jsonb_typeof(d->'resena') is distinct from 'string' or d->>'resena' not in ('confirmacion','entrega','desactivada')) then raise exception 'Momento de reseña inválido';end if;
 foreach k in array array['descuento','promos'] loop
  if d?k and jsonb_typeof(d->k) is distinct from 'boolean' then raise exception 'Configuración inválida';end if;
 end loop;
 if d?'mensajes' then
  if jsonb_typeof(d->'mensajes') is distinct from 'object' or (d->'mensajes')-ARRAY['confirmacion','listo','en_camino','entregado','cerrado','despedida','resena']<>'{}'::jsonb then raise exception 'Mensajes inválidos';end if;
  for k,v in select key,value from jsonb_each(d->'mensajes') loop
   if jsonb_typeof(v) is distinct from 'string' or length(v#>>'{}')>320 then raise exception 'Cada mensaje admite hasta 320 caracteres';end if;
  end loop;
 end if;
 return d;
end$f$;

-- Después de cada foto: el menú configurado del local; precios con formato argentino.
create or replace function gestlok_chat_private.wai_encolar_foto(p gestlok_chat_private.wai_pilotos, e text, pagina jsonb)
 returns boolean language plpgsql set search_path to '' as $function$
declare u text; t text; ok boolean; opciones jsonb; precios text;
begin
 u=pagina->>'url';
 if u='' and exists(select 1 from gestlok_chat_private.wai_carta_paginas w
   where w.sucursal_id=p.sucursal_id and w.activa and w.imagen_url='' and 'carta_'||w.clave=pagina->>'id') then
  update gestlok_chat_private.wai_atencion_hilos set ultima_carta=pagina->>'id' where hilo_id=gestlok_chat_private.wai_hilo(p);
  return gestlok_chat_private.wai_agente_poll(p,e,'Productos y precios · '||left(pagina->>'label',60),
   gestlok_chat_private.wai_ficha_opciones(p.sucursal_id,pagina->>'id',null,0));
 end if;
 if not gestlok_chat_private.wai_imagen_permitida(p.sucursal_id,u) then return false;end if;
 update gestlok_chat_private.wai_atencion_hilos set ultima_carta=pagina->>'id' where hilo_id=gestlok_chat_private.wai_hilo(p);
 t=left('Carta: '||(pagina->>'label'),1000);
 opciones=gestlok_chat_private.wai_autog_menu(p.sucursal_id,'continuar')->'opciones';
 if not exists(select 1 from gestlok_chat_private.wai_sesiones w where w.habilitacion_id=p.habilitacion_id and w.imagenes_at>now()-interval '30 seconds' and w.imagenes_at>=w.solicitada_at) then
  select string_agg('• '||o.nombre||' — '||gestlok_chat_private.wai_importe(o.precio),chr(10) order by o.orden,o.nombre) into precios
  from (select * from gestlok_chat_private.wai_ofertas(p.sucursal_id,pagina->>'id') limit 12) o;
  ok=gestlok_chat_private.wai_pedido_encolar(p.id,e,left(t||chr(10)||'La foto no está disponible en este momento.'||coalesce(chr(10)||precios,''),1000));
  if ok then update gestlok_chat_private.wai_mensajes set continuar_carta=opciones where piloto_id=p.id and direccion='salida' and evento=e and estado='pendiente';end if;
  return ok;
 end if;
 ok=gestlok_chat_private.wai_pedido_encolar(p.id,e,t);
 if ok then update gestlok_chat_private.wai_mensajes set imagen_url=u,continuar_carta=opciones where piloto_id=p.id and direccion='salida' and evento=e and estado='pendiente' and imagen_url is null;end if;
 return ok;
end$function$;

do $cambios$
declare d text; tit text;
begin
 -- Motor del agente.
 d=pg_get_functiondef('gestlok_chat_private.wai_agente_tick(gestlok_chat_private.wai_pilotos)'::regprocedure);
 d=pg_temp.wai_cambiar(d,$o$if not gestlok_chat_private.wai_pedido_encolar(p.id,'agente:'||m.id,respuesta) then exit;end if;$o$,
  $n$if not gestlok_chat_private.wai_encolar_boton(p,'agente:'||m.id,gestlok_chat_private.wai_autog_opcion(p,m)) then exit;end if;$n$,1);
 d=pg_temp.wai_cambiar(d,$o$z.interaccion->>'personalizada'='true') then$o$,$n$z.interaccion->>'tipo'='agente') then$n$,1);
 d=pg_temp.wai_cambiar(d,$o$when 'pedido' then 'Hacer un pedido' else m.texto end;$o$,$n$when 'pedido' then 'Hacer un pedido' when 'inicio' then 'hola' else m.texto end;$n$,1);
 d=pg_temp.wai_cambiar(d,$o$pregunta='¡Hola de nuevo! ¿En qué podemos ayudarte?';$o$,$n$pregunta=gestlok_chat_private.wai_autog_menu(s.id,'regreso')->>'pregunta';$n$,2);
 d=pg_temp.wai_cambiar(d,$o$opciones='[{"id":"pedido","label":"Hacer otro pedido"},{"id":"reciente_humano","label":"Atención al cliente"},{"id":"reciente_problema","label":"Tuve un problema"}]'::jsonb;$o$,
  $n$opciones=gestlok_chat_private.wai_autog_menu(s.id,'regreso')->'opciones';$n$,2);
 d=pg_temp.wai_cambiar(d,$o$'^(hola|buen[ao]s? (dias|tardes|noches)|buenas|hey|holaa+)[ !.]*$'$o$,
  $n$'^(hola|buen[ao]s? (dias|tardes|noches)|buenas|hey|holaa+|volver( atras| al inicio)?|atras|ir atras|inicio|volver al principio)[ !.]*$'$n$,2);
 d=pg_temp.wai_cambiar(d,$o$'• '||pr.nombre||' — $'||pr.precio::text$o$,$n$'• '||pr.nombre||' — '||gestlok_chat_private.wai_importe(pr.precio)$n$,1);
 d=pg_temp.wai_cambiar(d,$o$'¿Cómo querés recibir tu pedido?'$o$,$n$gestlok_chat_private.wai_autog_titulo(p.sucursal_id,'entrega','¿Cómo querés recibir tu pedido?')$n$,2);
 execute d;

 -- Pasos del pedido: solo cambian los títulos.
 d=pg_get_functiondef('gestlok_chat_private.wai_pedido_guiado(gestlok_chat_private.wai_pilotos,gestlok_chat_private.wai_mensajes)'::regprocedure);
 d=pg_temp.wai_cambiar(d,$o$'¿Cómo querés recibir tu pedido?'$o$,$n$gestlok_chat_private.wai_autog_titulo(p.sucursal_id,'entrega','¿Cómo querés recibir tu pedido?')$n$,1);
 d=pg_temp.wai_cambiar(d,$o$'¿Cómo vas a abonar?'$o$,$n$gestlok_chat_private.wai_autog_titulo(p.sucursal_id,'pago','¿Cómo vas a abonar?')$n$,1);
 d=pg_temp.wai_cambiar(d,$o$'¿Qué promoción o producto de la imagen te interesó?'$o$,$n$gestlok_chat_private.wai_autog_titulo(p.sucursal_id,'producto','¿Qué promoción o producto de la imagen te interesó?')$n$,2);
 d=pg_temp.wai_cambiar(d,$o$'¿Querés agregar algo más?'$o$,$n$gestlok_chat_private.wai_autog_titulo(p.sucursal_id,'algo_mas','¿Querés agregar algo más?')$n$,1);
 execute d;
 d=pg_get_functiondef('gestlok_chat_private.wai_ficha_avanzar(gestlok_chat_private.wai_pilotos,text,jsonb)'::regprocedure);
 d=pg_temp.wai_cambiar(d,$o$'¿Querés agregar algo más?'$o$,$n$gestlok_chat_private.wai_autog_titulo(p.sucursal_id,'algo_mas','¿Querés agregar algo más?')$n$,1);
 execute d;
 d=pg_get_functiondef('gestlok_chat_private.wai_carrito_mostrar(gestlok_chat_private.wai_pilotos,text,jsonb,boolean)'::regprocedure);
 d=pg_temp.wai_cambiar(d,$o$'¿Confirmás este pedido?'$o$,$n$gestlok_chat_private.wai_autog_titulo(p.sucursal_id,'confirmar','¿Confirmás este pedido?')$n$,1);
 execute d;

 -- Local cerrado: título y botones del local.
 d=pg_get_functiondef('gestlok_chat_private.wai_fuera_horario(gestlok_chat_private.wai_pilotos,gestlok_chat_private.wai_mensajes)'::regprocedure);
 d=pg_temp.wai_cambiar(d,$o$or not gestlok_chat_private.wai_agente_poll(p,e,'¿En qué podemos ayudarte?',
      case when coalesce(jsonb_array_length(opciones),0)>0 then '[{"id":"programar_carta","label":"Ver carta"}]'::jsonb else '[]'::jsonb end
      ||'[{"id":"programar_si","label":"Programar pedido"},{"id":"programar_no","label":"No, gracias"}]'::jsonb)$o$,
  $n$or not gestlok_chat_private.wai_agente_poll(p,e,gestlok_chat_private.wai_autog_menu(s.id,'cerrado')->>'pregunta',
      (select coalesce(jsonb_agg(x order by q),'[]'::jsonb) from jsonb_array_elements(gestlok_chat_private.wai_autog_menu(s.id,'cerrado')->'opciones') with ordinality w(x,q)
       where x->>'id'<>'programar_carta' or coalesce(jsonb_array_length(opciones),0)>0))$n$,1);
 execute d;

 -- Conector: título del menú que sale después de cada foto.
 d=pg_get_functiondef('public.gestlok_chat_wai_piloto_motor(uuid,text,uuid,text,uuid,text,text,text,uuid,text)'::regprocedure);
 d=pg_temp.wai_cambiar(d,$o$else '¿Qué te gustaría hacer ahora?' end,m.continuar_carta)$o$,
  $n$else gestlok_chat_private.wai_autog_menu(p.sucursal_id,'continuar')->>'pregunta' end,m.continuar_carta)$n$,1);
 execute d;

 -- El panel recibe los menús y títulos predeterminados para mostrarlos en el editor.
 d=pg_get_functiondef('public.gestlok_chat_wai_autogestion(uuid,text,jsonb,integer,integer)'::regprocedure);
 tit=$t$'menus_default',jsonb_build_object('continuar',gestlok_chat_private.wai_autog_menu_default(p_sucursal,'continuar'),'regreso',gestlok_chat_private.wai_autog_menu_default(p_sucursal,'regreso'),'cerrado',gestlok_chat_private.wai_autog_menu_default(p_sucursal,'cerrado')),
 'titulos_default',jsonb_build_object('producto','¿Qué promoción o producto de la imagen te interesó?','algo_mas','¿Querés agregar algo más?','entrega','¿Cómo querés recibir tu pedido?','pago','¿Cómo vas a abonar?','confirmar','¿Confirmás este pedido?'),$t$;
 d=pg_temp.wai_cambiar(d,$o$'inicio_default',gestlok_chat_private.wai_autog_default(p_sucursal),$o$,$o$'inicio_default',gestlok_chat_private.wai_autog_default(p_sucursal),$o$||chr(10)||' '||tit,1);
 execute d;
end$cambios$;

revoke all on function gestlok_chat_private.wai_autog_menu_default(uuid,text),gestlok_chat_private.wai_autog_menu(uuid,text),gestlok_chat_private.wai_autog_titulo(uuid,text,text),
 gestlok_chat_private.wai_autog_opcion(gestlok_chat_private.wai_pilotos,gestlok_chat_private.wai_mensajes),gestlok_chat_private.wai_encolar_boton(gestlok_chat_private.wai_pilotos,text,jsonb),
 gestlok_chat_private.wai_autog_validar_menu(uuid,text,jsonb) from public,anon,authenticated;
commit;
