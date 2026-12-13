-- Solo Prueba/Testing. Verifica texto personalizado por local, enlace, detección y cierre. Se revierte todo.
do $qa$
declare s record; hab uuid; admin_id uuid; p gestlok_chat_private.wai_pilotos; m uuid; respuesta gestlok_chat_private.wai_mensajes; hilo gestlok_chat_private.wai_atencion_hilos; caso record; texto text; url text; qa_tester text; total int; ciclo uuid;
begin
 if (select count(*) from gestlok_chat_private.sucursales ss join gestlok_chat_private.empresas e on e.tenant_id=ss.tenant_id where ss.slug in ('mi-gusto-munro','mi-gusto-torcuato') and lower(e.nombre_publico)='mi gusto (prueba)')<>2 then raise exception 'Solo Prueba/Testing';end if;
 -- Clasificación por intención, sin clasificar una pregunta o un reclamo como compra.
 for caso in select * from (values
  (E'Hola\nTe puedo pedir\n6 empanadas?\nCalle Ensayo 123\nPago con efectivo\n3 pollo y champiñones\n2 carne cortada cuchillo\n1 carne picante',false,true),
  ('Hola, quisiera una docena',false,true),('3 de jamón y queso, 2 de carne',false,true),
  ('Buenas, ¿me podés mandar 6 empanadas?',false,true),('6 empanadas?',false,true),
  ('Quiero hacer un pedido',false,true),('Pago con efectivo',false,false),('Pago con efectivo',true,true),
  ('Calle Ensayo 123',false,false),('Calle Ensayo 123',true,true),
  ('Hola',false,false),('¿Cuánto salen 6 empanadas?',false,false),
  ('¿Tienen 6 empanadas?',false,false),('No quiero pedir más',false,false),
  ('Me faltaron 3 empanadas',false,false),('¿Dónde está mi pedido de 6 empanadas?',false,false),
  ('No puedo registrar mi cuenta',true,false),('Quiero hablar con una persona',false,false),
  ('¿Aceptan efectivo?',true,false),('Ver carta',false,false),('¿Me mandás la carta?',false,false),('¿Me podés mandar el alias?',false,false),('Me llegaron 6 empanadas',false,false)
 ) a(t,detalle,esperado) loop
  if gestlok_chat_private.wai_migusto_intencion(caso.t,caso.detalle) is distinct from caso.esperado then raise exception 'Clasificación incorrecta: %',caso.t;end if;
 end loop;
 select user_id into strict admin_id from gestlok_platform.admins order by user_id limit 1;
 begin
  for s in select ss.* from gestlok_chat_private.sucursales ss join gestlok_chat_private.empresas e on e.tenant_id=ss.tenant_id where lower(e.nombre_publico)='mi gusto (prueba)' and ss.slug in ('mi-gusto-munro','mi-gusto-torcuato') order by ss.slug loop
   select h.id into hab from gestlok_chat_private.whatsapp_premium_habilitaciones h where h.tenant_id=s.tenant_id and h.local_id=s.local_id and h.habilitada;
   if hab is null then
    insert into gestlok_chat_private.whatsapp_premium_habilitaciones(tenant_id,local_id,numero,habilitada,creada_por,actualizada_por)
    values(s.tenant_id,s.local_id,'+5491100001111',true,admin_id,admin_id) returning id into hab;
   end if;
   url='https://example.com/qa/'||s.slug;
   insert into gestlok_chat_private.wai_enlaces_pedidos(sucursal_id,url,actualizado_por) values(s.id,url,admin_id) on conflict(sucursal_id) do update set url=excluded.url;
   insert into gestlok_chat_private.wai_mensajes_pedido_config(sucursal_id,plantilla,actualizado_por)
   values(s.id,'Pedido en '||s.slug||' 😊'||chr(10)||'{{enlace}}'||chr(10)||'Gracias por elegirnos',admin_id)
   on conflict(sucursal_id) do update set plantilla=excluded.plantilla;
   if gestlok_chat_private.wai_mensaje_pedido_render(s.id,url) is distinct from ('Pedido en '||s.slug||' 😊'||chr(10)||url||chr(10)||'Gracias por elegirnos') then raise exception 'Plantilla incorrecta';end if;
   update gestlok_chat_private.sucursales set turnos_chat='[{"inicio":"00:00","fin":"23:59"}]'::jsonb,dias_apertura='{1,2,3,4,5,6,7}' where id=s.id;
   qa_tester='+5491100009'||lpad((floor(random()*900)+100)::int::text,3,'0');
   insert into gestlok_chat_private.wai_pilotos(habilitacion_id,sucursal_id,tester,vence_at,creado_por) values(hab,s.id,qa_tester,now()+interval '1 hour',admin_id) returning * into p;
   if not gestlok_chat_private.wai_piloto_vigente(p) then raise exception 'Piloto QA no vigente';end if;
   -- Saludo mezclado con una solicitud completa, sin elegir botón.
   texto=E'Hola\nTe puedo pedir\n6 empanadas?\nCalle Ensayo 123\nPago con efectivo\n3 pollo y champiñones\n2 carne cortada cuchillo\n1 carne picante';
   insert into gestlok_chat_private.wai_mensajes(piloto_id,direccion,texto,estado,evento,jid) values(p.id,'entrada',texto,'recibido','QA-intencion-1',substring(qa_tester from 2)||'@s.whatsapp.net') returning id into m;
   perform gestlok_chat_private.wai_ciclo_entrada(p,m);perform gestlok_chat_private.wai_agente_tick(p);
   select * into strict respuesta from gestlok_chat_private.wai_mensajes where piloto_id=p.id and direccion='salida' and evento='agente:'||m;
   if respuesta.texto is distinct from ('Pedido en '||s.slug||' 😊'||chr(10)||url||chr(10)||'Gracias por elegirnos') or respuesta.tipo_enlace_pedido is distinct from 'mi_gusto' then raise exception 'Mensaje personalizado incorrecto: %',respuesta.texto;end if;
   select * into hilo from gestlok_chat_private.wai_atencion_hilos where hilo_id=gestlok_chat_private.wai_hilo(p);
   if hilo.manual or hilo.pendiente or hilo.pedido_solicitado_at is not null or hilo.ficha is not null or exists(select 1 from gestlok_chat_private.wai_pedidos where hilo_id=hilo.hilo_id) then raise exception 'Generó pedido interno o intervención humana';end if;
   ciclo=hilo.ciclo_id;
   -- Si llega en ráfaga, no reiterar el enlace ni crear un pedido.
   select count(*) into total from gestlok_chat_private.wai_mensajes where piloto_id=p.id and direccion='salida';
   foreach texto in array array['3 de jamón y queso','Calle Ensayo 123','Pago con efectivo'] loop
    insert into gestlok_chat_private.wai_mensajes(piloto_id,direccion,texto,estado,evento,jid,creado_at) values(p.id,'entrada',texto,'recibido','QA-intencion-'||gen_random_uuid(),substring(qa_tester from 2)||'@s.whatsapp.net',clock_timestamp()) returning id into m;
    perform gestlok_chat_private.wai_ciclo_entrada(p,m);perform gestlok_chat_private.wai_agente_tick(p);
    if not exists(select 1 from gestlok_chat_private.wai_mensajes where id=m and agente_procesado_at is not null) then raise exception 'Fragmento sin procesar';end if;
   end loop;
   if (select count(*) from gestlok_chat_private.wai_mensajes where piloto_id=p.id and direccion='salida')<>total then raise exception 'Enlace duplicado en ráfaga';end if;
   -- Cierre después de los fragmentos, no antes.
   update gestlok_chat_private.wai_mensajes set estado='aceptado',entregado_at=clock_timestamp()-interval '3 minutes' where id=respuesta.id;
   perform gestlok_chat_private.wai_cierre_tick(p);
   if exists(select 1 from gestlok_chat_private.wai_ciclos where id=ciclo and cerrado_at is not null) then raise exception 'Cerró con fragmento reciente';end if;
   update gestlok_chat_private.wai_mensajes set creado_at=creado_at-interval '3 minutes' where ciclo_id=ciclo;
   perform gestlok_chat_private.wai_cierre_tick(p);
   if not exists(select 1 from gestlok_chat_private.wai_ciclos where id=ciclo and motivo='pedido_enlace' and cerrado_at is not null) then raise exception 'No cerró atención tras envío';end if;
   -- Regreso con nuevo pedido: directo, en vez de obligarlo a tocar un botón.
   insert into gestlok_chat_private.wai_mensajes(piloto_id,direccion,texto,estado,evento,jid) values(p.id,'entrada','Me mandás 4 empanadas?','recibido','QA-intencion-regreso',substring(qa_tester from 2)||'@s.whatsapp.net') returning id into m;
   perform gestlok_chat_private.wai_ciclo_entrada(p,m);perform gestlok_chat_private.wai_agente_tick(p);
   if not exists(select 1 from gestlok_chat_private.wai_mensajes where piloto_id=p.id and direccion='salida' and evento='agente:'||m and strpos(wai_mensajes.texto,url)>0) then raise exception 'Regreso sin enlace';end if;
   -- Una persona a cargo conserva el control; el bot no responde.
   update gestlok_chat_private.wai_atencion_hilos set manual=true,pendiente=true where hilo_id=hilo.hilo_id;
   insert into gestlok_chat_private.wai_mensajes(piloto_id,direccion,texto,estado,evento,jid) values(p.id,'entrada','Quiero 6 empanadas','recibido','QA-intencion-manual',substring(qa_tester from 2)||'@s.whatsapp.net') returning id into m;
   perform gestlok_chat_private.wai_ciclo_entrada(p,m);perform gestlok_chat_private.wai_agente_tick(p);
   if exists(select 1 from gestlok_chat_private.wai_mensajes where piloto_id=p.id and direccion='salida' and evento='agente:'||m) then raise exception 'Interfirió con humano';end if;
   -- Pedido directo fuera del horario: mismo enlace y aviso honesto de cierre.
   update gestlok_chat_private.wai_ciclos set cerrado_at=clock_timestamp(),motivo='manual' where hilo_id=hilo.hilo_id and cerrado_at is null;
   update gestlok_chat_private.sucursales set dias_apertura=array(select d::smallint from generate_series(1,7) d where d<>extract(isodow from clock_timestamp() at time zone 'America/Argentina/Buenos_Aires')) where id=s.id;
   insert into gestlok_chat_private.wai_mensajes(piloto_id,direccion,texto,estado,evento,jid) values(p.id,'entrada','Quiero 6 empanadas','recibido','QA-intencion-cerrado',substring(qa_tester from 2)||'@s.whatsapp.net') returning id into m;
   perform gestlok_chat_private.wai_ciclo_entrada(p,m);perform gestlok_chat_private.wai_agente_tick(p);
   if not exists(select 1 from gestlok_chat_private.wai_mensajes where piloto_id=p.id and direccion='salida' and evento='agente:'||m and strpos(wai_mensajes.texto,url)>0 and wai_mensajes.texto like '%En este momento estamos cerrados.%') then raise exception 'Fuera de horario sin enlace o aviso';end if;
  end loop;
  raise exception using errcode='ZX026',message='QA intención pedido OK; revertir';
 exception when sqlstate 'ZX026' then null;end;
end$qa$;
select 'OK: mensaje personalizado y enlace propio en ambas sucursales; fragmentos sin duplicado, cierre, regreso, atención manual, aviso de cierre. Sin datos persistidos.' as resultado;
