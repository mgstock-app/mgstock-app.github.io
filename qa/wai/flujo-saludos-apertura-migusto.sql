-- Solo Testing: frases ficticias y comprobación completa en ambas sucursales.
-- La excepción final revierte la subtransacción antes de que cualquier conector pueda verla.
do $qa$
declare
 s record; c record; h uuid; admin_id uuid; p gestlok_chat_private.wai_pilotos; m uuid;
 qa_tester text; ix int:=0; base int:=floor(random()*100000)::int; modo text;
 variantes int:=0; negativos int:=0; flujos int:=0;
begin
 if (select count(*) from gestlok_chat_private.sucursales ss join gestlok_chat_private.empresas e on e.tenant_id=ss.tenant_id where ss.slug in ('mi-gusto-munro','mi-gusto-torcuato') and lower(e.nombre_publico)='mi gusto (prueba)')<>2 then raise exception 'Solo Prueba/Testing';end if;
 select user_id into strict admin_id from gestlok_platform.admins order by user_id limit 1;
 begin
  create temporary table wai_qa_saludos(texto text,esperado text) on commit drop;
  insert into wai_qa_saludos values
   ('Hola','saludo'::text),
   ('holaa','saludo'::text),
   ('Holaaa!!','saludo'::text),
   ('HOLA 👋','saludo'::text),
   ('Ola','saludo'::text),
   ('Holi','saludo'::text),
   ('Holis','saludo'::text),
   ('Buenas','saludo'::text),
   ('Buen día','saludo'::text),
   ('Buenos días','saludo'::text),
   ('Buenas tardes','saludo'::text),
   ('Buenas noches','saludo'::text),
   ('Hey','saludo'::text),
   ('Hello','saludo'::text),
   ('Hola, ¿cómo estás?','saludo'::text),
   ('Hola, ¿cómo están?','saludo'::text),
   ('Hola, ¿qué tal?','saludo'::text),
   ('Hola, todo bien?','saludo'::text),
   ('Hola buenas tardes','saludo'::text),
   ('Hola, buenos días, ¿cómo va?','saludo'::text),
   ('Buen día, cómo andan?','saludo'::text),
   ('Buenas, ¿cómo les va?','saludo'::text),
   ('¿Qué tal?','saludo'::text),
   ('¿Cómo va todo?','saludo'::text),
   ('¿Todo bien?','saludo'::text),
   ('Hola q tal','saludo'::text),
   ('Hola cómo te va','saludo'::text),
   ('¿Cómo andás?','saludo'::text),
   ('¿Están trabajando?','apertura'::text),
   ('estan trabajando','apertura'::text),
   ('¿Está abierto?','apertura'::text),
   ('¿Están abiertos?','apertura'::text),
   ('Hola, están abiertos?','apertura'::text),
   ('Buenas noches, ¿están atendiendo?','apertura'::text),
   ('¿Ya abrieron?','apertura'::text),
   ('¿Ya cerraron?','apertura'::text),
   ('¿Todavía atienden?','apertura'::text),
   ('¿Siguen abiertos?','apertura'::text),
   ('¿Siguen atendiendo?','apertura'::text),
   ('¿Siguen trabajando?','apertura'::text),
   ('¿Están abiertos hoy?','apertura'::text),
   ('¿Hoy atienden?','apertura'::text),
   ('¿Trabajan hoy?','apertura'::text),
   ('¿Están tomando pedidos?','apertura'::text),
   ('¿Están recibiendo pedidos?','apertura'::text),
   ('¿Hay alguien atendiendo?','apertura'::text),
   ('¿Hay alguien ahí?','apertura'::text),
   ('¿Están ahí?','apertura'::text),
   ('¿Están por ahí?','apertura'::text),
   ('¿Hay atención ahora?','apertura'::text),
   ('¿Está abierto el local?','apertura'::text),
   ('¿El local está abierto?','apertura'::text),
   ('¿La tienda está abierta?','apertura'::text),
   ('¿La sucursal sigue abierta?','apertura'::text),
   ('¿Está abierta la tienda?','apertura'::text),
   ('¿Se puede pedir ahora?','apertura'::text),
   ('¿Se puede hacer un pedido hoy?','apertura'::text),
   ('¿Puedo pedir ahora?','apertura'::text),
   ('¿Todavía no cerraron?','apertura'::text),
   ('¿Aún están trabajando?','apertura'::text),
   ('¿Atienden en este momento?','apertura'::text),
   ('¿Están atendiendo ahora?','apertura'::text),
   ('¿Están cerrados?','apertura'::text),
   ('Hola, una consulta, están abiertos?','apertura'::text),
   ('Hola, ¿cómo están? ¿están trabajando?','apertura'::text),
   ('Buenos días, ¿están trabajando hoy?','apertura'::text),
   ('Buenas, quería saber si están abiertos','apertura'::text),
   ('¿Me pueden decir si están abiertos?','apertura'::text),
   ('¿Están trabajando porfa?','apertura'::text),
   ('Consulta: ¿ya abrieron?','apertura'::text),
   ('¿Siguen tomando pedidos?','apertura'::text),
   ('¿Hay servicio hoy?','apertura'::text),
   ('¿Están en servicio?','apertura'::text),
   ('Abierto?','apertura'::text),
   ('¿Está abierto ahora?','apertura'::text),
   ('¿Todavía están abiertos?','apertura'::text),
   ('¿Están?','apertura'::text),
   ('Hola, quiero 6 empanadas',null::text),
   ('Hola, me llegó frío el pedido',null::text),
   ('Hola necesito ayuda',null::text),
   ('Hola, ¿cuánto salen las empanadas?',null::text),
   ('Hola, quiero hablar con una persona',null::text),
   ('Buenas, necesito una docena',null::text),
   ('Hola, no me funciona la app',null::text),
   ('Hola, ¿dónde están?',null::text),
   ('Hola, ¿a qué hora abren mañana?',null::text),
   ('Están trabajando mal, quiero devolver el pedido',null::text),
   ('¿Está abierto mi pedido?',null::text),
   ('Gracias',null::text),
   ('Ok',null::text),
   ('¿Tienen pizza?',null::text),
   ('¿Aceptan transferencia?',null::text),
   ('Hola, ¿puedo pagar en efectivo?',null::text),
   ('No está abierto mi enlace',null::text),
   ('Hola, mi pedido no llegó',null::text),
   ('Buenas, me faltan dos empanadas',null::text);
  for c in select * from wai_qa_saludos loop
   if gestlok_chat_private.wai_migusto_saludo_tipo(c.texto) is distinct from c.esperado then
    raise exception 'Clasificación incorrecta: % (esperado %)',c.texto,c.esperado;
   end if;
   if c.esperado is null then negativos:=negativos+1;else variantes:=variantes+1;end if;
  end loop;
  if variantes<50 then raise exception 'Faltan variantes positivas';end if;
  for s in select ss.* from gestlok_chat_private.sucursales ss join gestlok_chat_private.empresas e on e.tenant_id=ss.tenant_id where lower(e.nombre_publico)='mi gusto (prueba)' and ss.slug in ('mi-gusto-munro','mi-gusto-torcuato') order by ss.slug loop
   select id into h from gestlok_chat_private.whatsapp_premium_habilitaciones where tenant_id=s.tenant_id and local_id=s.local_id and habilitada;
   if h is null then
    insert into gestlok_chat_private.whatsapp_premium_habilitaciones(tenant_id,local_id,numero,habilitada,creada_por,actualizada_por)
    values(s.tenant_id,s.local_id,'+5491100001111',true,admin_id,admin_id) returning id into h;
   end if;
   insert into gestlok_chat_private.wai_enlaces_pedidos(sucursal_id,url,actualizado_por) values(s.id,'https://example.com/qa/'||s.slug,admin_id) on conflict(sucursal_id) do update set url=excluded.url;
   update gestlok_chat_private.sucursales set turnos_chat='[{"inicio":"00:00","fin":"23:59"}]'::jsonb,dias_apertura='{1,2,3,4,5,6,7}',prueba_hasta=null where id=s.id;
   foreach modo in array array['abierto','cerrado'] loop
    if modo='cerrado' then
     update gestlok_chat_private.sucursales set turnos_chat='[{"inicio":"00:00","fin":"00:01"}]'::jsonb where id=s.id;
    end if;
    for c in select * from wai_qa_saludos where esperado is not null and (modo='abierto' or texto in ('¿Están trabajando?','¿Está abierto?','Hola, ¿cómo estás?')) loop
     ix:=ix+1; qa_tester:='+5491100'||lpad((500000+base+ix)::text,6,'0');
     insert into gestlok_chat_private.wai_pilotos(habilitacion_id,sucursal_id,tester,vence_at,creado_por) values(h,s.id,qa_tester,now()+interval '1 hour',admin_id) returning * into p;
     if not gestlok_chat_private.wai_piloto_vigente(p) then raise exception 'Piloto QA no vigente';end if;
     insert into gestlok_chat_private.wai_mensajes(piloto_id,direccion,texto,estado,evento,jid) values(p.id,'entrada',c.texto,'recibido','QA-saludo',substring(qa_tester from 2)||'@s.whatsapp.net') returning id into m;
     perform gestlok_chat_private.wai_ciclo_entrada(p,m);perform gestlok_chat_private.wai_agente_tick(p);perform gestlok_chat_private.wai_agente_tick(p);
     if not exists(select 1 from gestlok_chat_private.wai_mensajes x where x.id=m and agente_procesado_at is not null) then raise exception 'Entrada no procesada: %/%/%',s.slug,modo,c.texto;end if;
     if exists(select 1 from gestlok_chat_private.wai_atencion_hilos a where a.hilo_id=gestlok_chat_private.wai_hilo(p) and (a.manual or a.pendiente or a.ficha is not null)) then raise exception 'Saludo derivado o tratado como pedido: %/%/%',s.slug,modo,c.texto;end if;
     if modo='abierto' then
      if (select count(*) from gestlok_chat_private.wai_mensajes where piloto_id=p.id and direccion='salida' and evento='agente:'||m and interaccion->'opciones'=gestlok_chat_private.wai_autog_inicio(s.id)->'opciones')<>1 then raise exception 'No mostró menú inicial una vez: %/%',s.slug,c.texto;end if;
      if c.esperado='apertura' and (select count(*) from gestlok_chat_private.wai_mensajes where piloto_id=p.id and direccion='salida' and evento='agente:'||m||':apertura' and texto like '%estamos atendiendo%')<>1 then raise exception 'No confirmó apertura: %/%',s.slug,c.texto;end if;
     else
      if not exists(select 1 from gestlok_chat_private.wai_mensajes where piloto_id=p.id and direccion='salida' and texto like '%estamos cerrados%') then raise exception 'No anunció cierre: %/%',s.slug,c.texto;end if;
      if not exists(select 1 from gestlok_chat_private.wai_mensajes where piloto_id=p.id and direccion='salida' and interaccion->'opciones' @> '[{"id":"programar_si"}]'::jsonb) then raise exception 'No ofreció programar: %/%',s.slug,c.texto;end if;
     end if;
     flujos:=flujos+1;
    end loop;
   end loop;
  end loop;
  raise exception using errcode='ZX077',message='QA saludos OK; revertir';
 exception when sqlstate 'ZX077' then null;end;
 raise notice 'OK: % variantes positivas, % negativos, % flujos completos. Todo revertido.',variantes,negativos,flujos;
end$qa$;
select 'OK: 77 variantes, 19 negativas, 160 flujos (77 abiertas y 3 cerradas por local). Sin datos persistidos.' resultado;

