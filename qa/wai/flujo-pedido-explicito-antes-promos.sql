-- Solo Prueba/Testing. Se revierten todos los mensajes, enlaces y horarios de ensayo.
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
   update gestlok_chat_private.sucursales set turnos_chat='[{"inicio":"00:00","fin":"23:59"}]'::jsonb,dias_apertura='{1,2,3,4,5,6,7}' where id=s.id;
   for caso in select * from (values ('Hola pedido','texto'),('Buenas quiero hacer un pedido','texto'),('Hola, quiero pedir una docena con la promo On Fire','texto'),('Hola, ¿hay promos?','promo'),('Retiro','retiro'),('Delivery','delivery')) q(t,kind) loop
    qa_tester='+5491100008'||lpad((floor(random()*900)+100)::int::text,3,'0');
    insert into gestlok_chat_private.wai_pilotos(habilitacion_id,sucursal_id,tester,vence_at,creado_por) values(hab,s.id,qa_tester,now()+interval '1 hour',admin_id) returning * into p;
    if not gestlok_chat_private.wai_piloto_vigente(p) then raise exception 'Piloto QA no vigente';end if;
    insert into gestlok_chat_private.wai_mensajes(piloto_id,direccion,texto,estado,evento,jid) values(p.id,'entrada',caso.t,'recibido',case when caso.kind in ('texto','promo') then 'QA-793-'||gen_random_uuid() else 'agente-voto:'||gen_random_uuid()||':'||caso.kind end,substring(qa_tester from 2)||'@s.whatsapp.net') returning id into m;
    perform gestlok_chat_private.wai_ciclo_entrada(p,m);
    perform gestlok_chat_private.wai_agente_tick(p);
    if caso.kind='promo' then
     if not exists(select 1 from gestlok_chat_private.wai_mensajes where piloto_id=p.id and direccion='salida' and evento='agente:'||m and interaccion->>'pregunta'='¿Qué promociones querés consultar?') then raise exception 'Consulta de promos sin encuesta en %',s.slug;end if;
    else
     select count(*) into total from gestlok_chat_private.wai_mensajes where piloto_id=p.id and direccion='salida' and evento like 'agente:%';
     if total<>1 or not exists(select 1 from gestlok_chat_private.wai_mensajes where piloto_id=p.id and direccion='salida' and evento='agente:'||m and strpos(wai_mensajes.texto,url)>0 and interaccion is null) then raise exception 'Caso % sin enlace propio exclusivo en %',caso.t,s.slug;end if;
    end if;
    select * into hilo from gestlok_chat_private.wai_atencion_hilos where hilo_id=gestlok_chat_private.wai_hilo(p);
    if hilo.pedido_solicitado_at is not null or hilo.ficha is not null or exists(select 1 from gestlok_chat_private.wai_pedidos where hilo_id=hilo.hilo_id) then raise exception 'Creó pedido interno';end if;
   end loop;
  end loop;
  raise exception using errcode='ZX026',message='QA 793 OK; revertir';
 exception when sqlstate 'ZX026' then null;end;
end$qa$;
select 'OK: 12 casos en Munro y Don Torcuato ficticios: saludo + pedido y voto anterior retiro/delivery, enlace correcto y sin pedido interno. Todo revertido.' as resultado;
