-- Solo Prueba/Testing. Se revierten todos los mensajes, enlaces y horarios de ensayo.
do $qa$
declare s record; hab uuid; admin_id uuid; p gestlok_chat_private.wai_pilotos; m uuid; respuesta gestlok_chat_private.wai_mensajes; hilo gestlok_chat_private.wai_atencion_hilos; caso record; texto text; aviso text:='¡Por supuesto! 😊 Estamos para ayudarte.'||chr(10)||'En breve, una persona de nuestro equipo te va a asesorar'; url text; qa_tester text; total int; ciclo uuid;
begin
 if (select count(*) from gestlok_chat_private.sucursales ss join gestlok_chat_private.empresas e on e.tenant_id=ss.tenant_id where ss.slug in ('mi-gusto-munro','mi-gusto-torcuato') and lower(e.nombre_publico)='mi gusto (prueba)')<>2 then raise exception 'Solo Prueba/Testing';end if;
 -- Clasificación de ayuda y exclusión de pedidos, agradecimientos y reclamos.
 for caso in select * from (values
  ('Ayuda',true),('No puedo registrarme',true),('No sé cómo pedir',true),('Necesito ayuda con la app',true),
  ('No me llega el código',true),('¿Me pueden ayudar?',true),('Quiero hablar con una persona',true),
  ('¿Cómo me registro?',true),('No puedo hacer un pedido',true),('No me funciona la aplicación',true),
  ('Gracias',false),('No necesito ayuda',false),('Gracias por la ayuda',false),
  ('6 empanadas',false),('Me faltaron 3 empanadas',false),('No me llegó el pedido',false)
 ) a(t,esperado) loop
  if gestlok_chat_private.wai_migusto_pide_ayuda(caso.t) is distinct from caso.esperado then raise exception 'Clasificación incorrecta: %',caso.t;end if;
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
   update gestlok_chat_private.sucursales set turnos_chat='[{"inicio":"00:00","fin":"23:59"}]'::jsonb,dias_apertura='{1,2,3,4,5,6,7}' where id=s.id;
   qa_tester='+5491100009'||lpad((floor(random()*900)+100)::int::text,3,'0');
   insert into gestlok_chat_private.wai_pilotos(habilitacion_id,sucursal_id,tester,vence_at,creado_por) values(hab,s.id,qa_tester,now()+interval '1 hour',admin_id) returning * into p;
   if not gestlok_chat_private.wai_piloto_vigente(p) then raise exception 'Piloto QA no vigente';end if;
   -- Solicitud de ayuda tras un pedido escrito: cancelar enlace aún pendiente.
   insert into gestlok_chat_private.wai_mensajes(piloto_id,direccion,texto,estado,evento,jid) values(p.id,'entrada','6 empanadas','recibido','QA-ayuda-1',substring(qa_tester from 2)||'@s.whatsapp.net') returning id into m;
   perform gestlok_chat_private.wai_ciclo_entrada(p,m);perform gestlok_chat_private.wai_agente_tick(p);
   select * into strict respuesta from gestlok_chat_private.wai_mensajes where piloto_id=p.id and direccion='salida' and evento='agente:'||m;
   if strpos(respuesta.texto,url)=0 then raise exception 'Falta enlace inicial';end if;
   insert into gestlok_chat_private.wai_mensajes(piloto_id,direccion,texto,estado,evento,jid) values(p.id,'entrada','No puedo registrarme','recibido','QA-ayuda-2',substring(qa_tester from 2)||'@s.whatsapp.net') returning id into m;
   perform gestlok_chat_private.wai_ciclo_entrada(p,m);perform gestlok_chat_private.wai_agente_tick(p);
   select * into strict hilo from gestlok_chat_private.wai_atencion_hilos where hilo_id=gestlok_chat_private.wai_hilo(p);
   if not hilo.manual or not hilo.pendiente or hilo.pedido_solicitado_at is not null or hilo.ficha is not null then raise exception 'Derivación incorrecta';end if;
   if not exists(select 1 from gestlok_chat_private.wai_mensajes x where x.piloto_id=p.id and x.evento='agente:'||m and x.texto=aviso and x.cancelada_at is null) then raise exception 'Falta mensaje aprobado';end if;
   if not exists(select 1 from gestlok_chat_private.wai_mensajes x where x.id=respuesta.id and x.cancelada_at is not null) then raise exception 'Enlace anterior no cancelado';end if;
   select count(*) into total from gestlok_chat_private.wai_mensajes where piloto_id=p.id and direccion='salida';
   insert into gestlok_chat_private.wai_mensajes(piloto_id,direccion,texto,estado,evento,jid) values(p.id,'entrada','Me da error al registrarme','recibido','QA-ayuda-3',substring(qa_tester from 2)||'@s.whatsapp.net') returning id into m;
   perform gestlok_chat_private.wai_ciclo_entrada(p,m);perform gestlok_chat_private.wai_agente_tick(p);
   if (select count(*) from gestlok_chat_private.wai_mensajes where piloto_id=p.id and direccion='salida')<>total then raise exception 'El bot interfiere con la atención humana';end if;
   -- Ayuda como primer mensaje, aun estando cerrado.
   update gestlok_chat_private.wai_ciclos set cerrado_at=clock_timestamp(),motivo='manual' where hilo_id=hilo.hilo_id and cerrado_at is null;
   update gestlok_chat_private.sucursales set dias_apertura=array(select d::smallint from generate_series(1,7) d where d<>extract(isodow from clock_timestamp() at time zone 'America/Argentina/Buenos_Aires')) where id=s.id;
   insert into gestlok_chat_private.wai_mensajes(piloto_id,direccion,texto,estado,evento,jid) values(p.id,'entrada','Hola, no sé cómo hacer un pedido','recibido','QA-ayuda-4',substring(qa_tester from 2)||'@s.whatsapp.net') returning id into m;
   perform gestlok_chat_private.wai_ciclo_entrada(p,m);perform gestlok_chat_private.wai_agente_tick(p);
   if not exists(select 1 from gestlok_chat_private.wai_mensajes x where x.piloto_id=p.id and x.evento='agente:'||m and x.texto=aviso and x.cancelada_at is null) then raise exception 'Ayuda fuera de horario no derivada';end if;
   if not exists(select 1 from gestlok_chat_private.wai_atencion_hilos x where x.hilo_id=hilo.hilo_id and x.manual and x.pendiente) then raise exception 'Ayuda fuera de horario sin atención manual';end if;
  end loop;
  raise exception using errcode='ZX027',message='QA ayuda OK; revertir';
 exception when sqlstate 'ZX027' then null;end;
end$qa$;
select 'OK: ambas sucursales, mensaje exacto, ayuda después de enlace, pausa manual, sin duplicados, ayuda fuera de horario y clasificación. Sin datos persistidos.' as resultado;
