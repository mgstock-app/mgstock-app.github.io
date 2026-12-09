-- Solo Prueba/Testing. Pedido por enlace externo (05/12/2026): tras el enlace la atención
-- se cierra sola sin aviso; si el cliente vuelve dentro de 4 h ve el menú de regreso;
-- «Tuve un problema» (botón o texto) pide disculpas, pide el detalle y pasa a una persona;
-- pasadas las 4 h vuelve la bienvenida normal. Todo se revierte (ZX025).
do $qa$
declare suc uuid; hab uuid; admin_id uuid; p gestlok_chat_private.wai_pilotos; m uuid; poll gestlok_chat_private.wai_mensajes; link gestlok_chat_private.wai_mensajes;
 c1 uuid; c2 uuid; a gestlok_chat_private.wai_atencion_hilos; n int; antes_ciclos int; qa_tester text:='+5491100009'||lpad((floor(random()*900)+100)::int::text,3,'0');
begin
 if (select count(*) from gestlok_chat_private.sucursales s join gestlok_chat_private.empresas e on e.tenant_id=s.tenant_id where s.slug in ('mi-gusto-munro','mi-gusto-torcuato') and lower(e.nombre_publico)='mi gusto (prueba)')<>2 then raise exception 'Solo ejecutar en Prueba/Testing';end if;
 select count(*) into antes_ciclos from gestlok_chat_private.wai_ciclos;
 begin
  select s2.id,h.id into strict suc,hab from gestlok_chat_private.sucursales s2 join gestlok_chat_private.whatsapp_premium_habilitaciones h on h.tenant_id=s2.tenant_id and h.local_id=s2.local_id where s2.slug='mi-gusto-torcuato' and h.habilitada;
  select user_id into strict admin_id from gestlok_platform.admins order by user_id limit 1;
  insert into gestlok_chat_private.wai_enlaces_pedidos(sucursal_id,url,actualizado_por) values(suc,'https://tepido.com.ar/pedir?a=QA-Prueba&qr=X',admin_id)
   on conflict(sucursal_id) do update set url=excluded.url;
  -- Local abierto todo el día durante la prueba (se revierte).
  update gestlok_chat_private.sucursales set turnos_chat='[{"inicio":"00:00","fin":"23:59"}]'::jsonb,dias_apertura='{1,2,3,4,5,6,7}' where id=suc;
  insert into gestlok_chat_private.wai_pilotos(habilitacion_id,sucursal_id,tester,vence_at,creado_por) values(hab,suc,qa_tester,now()+interval '1 hour',admin_id) returning * into p;
  if not gestlok_chat_private.wai_piloto_vigente(p) then raise exception 'Piloto de QA no vigente';end if;

  -- 1) Hola → bienvenida; «Hacer un pedido» → enlace.
  insert into gestlok_chat_private.wai_mensajes(piloto_id,direccion,texto,estado,evento,jid) values(p.id,'entrada','hola','recibido','QA-1',qa_tester||'@s.whatsapp.net') returning id into m;
  perform gestlok_chat_private.wai_ciclo_entrada(p,m);perform gestlok_chat_private.wai_agente_tick(p);
  select * into strict poll from gestlok_chat_private.wai_mensajes where piloto_id=p.id and direccion='salida' and evento='agente:'||m;
  update gestlok_chat_private.wai_mensajes set estado='aceptado',entregado_at=now()-interval '4 minutes' where id=poll.id;
  insert into gestlok_chat_private.wai_mensajes(piloto_id,direccion,texto,estado,evento,jid) values(p.id,'entrada','Hacer un pedido','recibido','agente-voto:'||poll.id||':pedido',qa_tester||'@s.whatsapp.net') returning id into m;
  perform gestlok_chat_private.wai_ciclo_entrada(p,m);perform gestlok_chat_private.wai_agente_tick(p);
  select * into link from gestlok_chat_private.wai_mensajes where piloto_id=p.id and direccion='salida' and texto like '¡Hola! 👋 Bienvenido a Mi Gusto ❤️%📲 Realizá tu pedido acá:%https://tepido.com.ar/pedir?a=QA-Prueba%';
  if link.id is null then raise exception 'No se envió el enlace de pedido';end if;
  select ciclo_id into c1 from gestlok_chat_private.wai_atencion_hilos where hilo_id=gestlok_chat_private.wai_hilo(p);

  -- 2) Recién entregado: todavía no se cierra (2 minutos de gracia).
  update gestlok_chat_private.wai_mensajes set estado='aceptado',entregado_at=clock_timestamp() where id=link.id;
  perform gestlok_chat_private.wai_cierre_tick(p);
  if exists(select 1 from gestlok_chat_private.wai_ciclos where id=c1 and cerrado_at is not null) then raise exception 'Se cerró antes de los 2 minutos';end if;
  -- 3) Pasados 2 minutos sin nada nuevo: se cierra sin enviar ningún mensaje.
  select count(*) into n from gestlok_chat_private.wai_mensajes where piloto_id=p.id and direccion='salida';
  update gestlok_chat_private.wai_mensajes set entregado_at=clock_timestamp()-interval '3 minutes' where id=link.id;
  perform gestlok_chat_private.wai_cierre_tick(p);
  if not exists(select 1 from gestlok_chat_private.wai_ciclos where id=c1 and motivo='pedido_enlace' and cerrado_at is not null) then raise exception 'No se cerró tras el enlace';end if;
  if (select count(*) from gestlok_chat_private.wai_mensajes where piloto_id=p.id and direccion='salida' and cancelada_at is null)<>n then raise exception 'El cierre envió un aviso al cliente';end if;

  -- 4) Vuelve dentro de 4 h con «hola» → menú de regreso con las 4 opciones.
  insert into gestlok_chat_private.wai_mensajes(piloto_id,direccion,texto,estado,evento,jid) values(p.id,'entrada','hola','recibido','QA-2',qa_tester||'@s.whatsapp.net') returning id into m;
  perform gestlok_chat_private.wai_ciclo_entrada(p,m);perform gestlok_chat_private.wai_agente_tick(p);
  select ciclo_id into c2 from gestlok_chat_private.wai_atencion_hilos where hilo_id=gestlok_chat_private.wai_hilo(p);
  if c2=c1 then raise exception 'No se abrió una atención nueva';end if;
  select * into poll from gestlok_chat_private.wai_mensajes where piloto_id=p.id and direccion='salida' and evento='agente:'||m;
  if poll.id is null or (select jsonb_agg(v->>'id') from jsonb_array_elements(poll.interaccion->'opciones') v)<>'["catalogo","pedido","reciente_problema","humano"]'::jsonb
   or (select jsonb_agg(v->>'label') from jsonb_array_elements(poll.interaccion->'opciones') v)<>'["Ver carta","Hacer un pedido","Tuve un problema con mi pedido","Hablar con una persona"]'::jsonb
  then raise exception 'Menú de regreso incorrecto: %',poll.interaccion;end if;

  -- 5) «Tuve un problema con mi pedido» → disculpa + pedir detalle + atención humana.
  update gestlok_chat_private.wai_mensajes set estado='aceptado',entregado_at=now() where id=poll.id;
  insert into gestlok_chat_private.wai_mensajes(piloto_id,direccion,texto,estado,evento,jid) values(p.id,'entrada','Tuve un problema con mi pedido','recibido','agente-voto:'||poll.id||':reciente_problema',qa_tester||'@s.whatsapp.net') returning id into m;
  perform gestlok_chat_private.wai_ciclo_entrada(p,m);perform gestlok_chat_private.wai_agente_tick(p);
  if not exists(select 1 from gestlok_chat_private.wai_mensajes where piloto_id=p.id and direccion='salida' and evento='agente:'||m and texto like 'Lamentamos mucho lo ocurrido%Contanos qué pasó con tu pedido%') then raise exception 'Falta la disculpa';end if;
  select * into a from gestlok_chat_private.wai_atencion_hilos where hilo_id=gestlok_chat_private.wai_hilo(p);
  if not a.manual or not a.pendiente then raise exception 'El reclamo no pasó a una persona';end if;

  -- 6) Reclamo escrito como primer mensaje del regreso → disculpa directa, sin menú.
  update gestlok_chat_private.wai_ciclos set cerrado_at=clock_timestamp(),motivo='manual' where id=c2;
  insert into gestlok_chat_private.wai_mensajes(piloto_id,direccion,texto,estado,evento,jid) values(p.id,'entrada','Hola, no me llegó la bebida','recibido','QA-3',qa_tester||'@s.whatsapp.net') returning id into m;
  perform gestlok_chat_private.wai_ciclo_entrada(p,m);perform gestlok_chat_private.wai_agente_tick(p);
  if not exists(select 1 from gestlok_chat_private.wai_mensajes where piloto_id=p.id and direccion='salida' and evento='agente:'||m and texto like 'Lamentamos mucho lo ocurrido%') then raise exception 'El reclamo escrito no recibió la disculpa';end if;
  if not (select manual and pendiente from gestlok_chat_private.wai_atencion_hilos where hilo_id=gestlok_chat_private.wai_hilo(p)) then raise exception 'El reclamo escrito no pasó a una persona';end if;

  -- 7) Pasadas las 4 h: bienvenida normal (no el menú de regreso).
  update gestlok_chat_private.wai_ciclos set cerrado_at=clock_timestamp(),motivo='manual' where hilo_id=gestlok_chat_private.wai_hilo(p) and cerrado_at is null;
  update gestlok_chat_private.wai_ciclos set cerrado_at=clock_timestamp()-interval '5 hours' where id=c1;
  insert into gestlok_chat_private.wai_mensajes(piloto_id,direccion,texto,estado,evento,jid) values(p.id,'entrada','hola','recibido','QA-4',qa_tester||'@s.whatsapp.net') returning id into m;
  perform gestlok_chat_private.wai_ciclo_entrada(p,m);perform gestlok_chat_private.wai_agente_tick(p);
  select * into poll from gestlok_chat_private.wai_mensajes where piloto_id=p.id and direccion='salida' and evento='agente:'||m;
  if poll.id is null or poll.interaccion->>'pregunta' is distinct from gestlok_chat_private.wai_autog_inicio(suc)->>'pregunta' then raise exception 'Después de 4 h no volvió la bienvenida: %',poll.texto;end if;

  raise exception using errcode='ZX025',message='QA enlace de pedido y regreso OK; revertir';
 exception when sqlstate 'ZX025' then null;end;
 if (select count(*) from gestlok_chat_private.wai_ciclos)<>antes_ciclos or exists(select 1 from gestlok_chat_private.wai_pilotos where tester=qa_tester and sucursal_id=suc and creado_at>now()-interval '1 minute') then raise exception 'QA data persisted';end if;
end$qa$;
select 'Enlace de pedido: cierre silencioso a los 2 min, menú de regreso en 4 h, «Tuve un problema» con disculpa y persona, bienvenida normal después de 4 h: OK. Sin datos persistidos.' as resultado;
