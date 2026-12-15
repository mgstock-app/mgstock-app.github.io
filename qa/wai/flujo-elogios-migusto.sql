-- QA en Testing; todos los datos son ficticios y se revierten antes del commit.
do $qa$
declare
 s record; c record; h uuid; admin_id uuid; p gestlok_chat_private.wai_pilotos; m uuid; ciclo uuid;
 qa_tester text; ix int:=0; base int:=floor(random()*100000)::int; modo text;
 positivos int:=0; negativos int:=0; flujos int:=0; regresiones int:=0;
begin
 if (select count(*) from gestlok_chat_private.sucursales ss where ss.slug in ('mi-gusto-munro','mi-gusto-torcuato') and ss.tenant_id in ('e5de1eed-15be-4409-bd2f-fd83d814811d','7e570000-0000-4000-8000-00000000000a'))<>2
  or exists(select 1 from gestlok_chat_private.sucursales where slug in ('mi-gusto-munro','mi-gusto-torcuato') and tenant_id='cb0dc04a-9a13-434f-a3d0-47f1d8f39670') then raise exception 'Solo Prueba/Testing';end if;
 select user_id into strict admin_id from gestlok_platform.admins order by user_id limit 1;
 begin
  create temporary table wai_qa_elogios(texto text,esperado boolean) on commit drop;
  insert into wai_qa_elogios values
   ('Nos atendió una colaboradora, mucha simpatía y buena onda',true),
   ('Excelente atención de la gerente',true),
   ('Nos atendieron muy bien',true),
   ('La atención de la chica fue impecable',true),
   ('¡Qué amable la encargada!',true),
   ('Quiero felicitarlos por la atención',true),
   ('Felicito a todo el equipo de Mi Gusto',true),
   ('Muchas gracias por la atención',true),
   ('La chica que nos atendió, una genia',true),
   ('Muy buena onda el equipo',true),
   ('La atención de primera',true),
   ('Muy amable el colaborador',true),
   ('El local está impecable',true),
   ('Hermoso local, excelente servicio',true),
   ('Gran experiencia, 10 puntos',true),
   ('Lo recomiendo muchísimo',true),
   ('¡Las empanadas estuvieron riquísimas!',true),
   ('Muy buenas las empanadas',true),
   ('Las pizzas son exquisitas',true),
   ('La de carne es deliciosa',true),
   ('Estuvo espectacular la comida',true),
   ('Nos encantaron las empanadas',true),
   ('Qué ricas las pizzas',true),
   ('Todo perfecto, muchas gracias',true),
   ('Las mejores empanadas',true),
   ('Muy rico el pedido de ayer',true),
   ('Comimos seis empanadas y estaban buenísimas',true),
   ('Compramos una docena de empanadas, estaban riquísimas',true),
   ('Excelente delivery',true),
   ('El servicio es de diez',true),
   ('Barbaras las empanadas',true),
   ('Rico',true),
   ('Hola',false),
   ('Buenas',false),
   ('¿Están abiertos?',false),
   ('Gracias',false),
   ('Ok',false),
   ('Quiero 6 empanadas',false),
   ('6 empanadas ricas',false),
   ('Excelente, quiero hacer un pedido',false),
   ('Riquísimas, mandame otra docena',false),
   ('Muy buena atención, quiero 6 de carne',false),
   ('Buenos días, necesito una docena',false),
   ('Hola, ¿cuánto cuestan las empanadas?',false),
   ('Genial, necesito el menú',false),
   ('Excelentes productos, pasame la carta',false),
   ('Excelente, paso a buscar 6 empanadas',false),
   ('Excelente atención pero faltaron dos empanadas',false),
   ('Muy rico pero llegó frío',false),
   ('Muy buenas, pero no llegó mi pedido',false),
   ('La atención fue pésima',false),
   ('No fueron ricas las empanadas',false),
   ('Quiero hablar con la gerente',false),
   ('Me pueden ayudar por favor, la atención fue buena',false),
   ('La pizza está cruda',false),
   ('Qué buena atención, ¿tienen promociones?',false),
   ('Excelente atención, quiero hacer un reclamo',false),
   ('Carta',false),
   ('Menú',false),
   ('¿Aceptan transferencia?',false),
   ('No funciona la app, excelente atención igual',false),
   ('Quiero que me manden una pizza',false);
  for c in select * from wai_qa_elogios loop
   if gestlok_chat_private.wai_migusto_elogio(c.texto) is distinct from c.esperado then
    raise exception 'Clasificación incorrecta: % esperado %',c.texto,c.esperado;
   end if;
   if c.esperado then positivos:=positivos+1;else negativos:=negativos+1;end if;
  end loop;
  for s in select ss.* from gestlok_chat_private.sucursales ss where ss.tenant_id in ('e5de1eed-15be-4409-bd2f-fd83d814811d','7e570000-0000-4000-8000-00000000000a') and ss.slug in ('mi-gusto-munro','mi-gusto-torcuato') order by slug loop
   select id into h from gestlok_chat_private.whatsapp_premium_habilitaciones where tenant_id=s.tenant_id and local_id=s.local_id and habilitada limit 1;
   if h is null then
    insert into gestlok_chat_private.whatsapp_premium_habilitaciones(tenant_id,local_id,numero,habilitada,creada_por,actualizada_por)
    values(s.tenant_id,s.local_id,'+5491100001111',true,admin_id,admin_id) returning id into h;
   end if;
   insert into gestlok_chat_private.wai_enlaces_pedidos(sucursal_id,url,actualizado_por) values(s.id,'https://example.com/qa/'||s.slug,admin_id) on conflict(sucursal_id) do update set url=excluded.url;
   update gestlok_chat_private.wai_atencion_config set agente_activo=true,pedidos=true where sucursal_id=s.id;
   update gestlok_chat_private.sucursales set dias_apertura='{1,2,3,4,5,6,7}',prueba_hasta=null where id=s.id;
   foreach modo in array array['abierto','cerrado'] loop
    update gestlok_chat_private.sucursales set turnos_chat=case when modo='abierto' then '[{"inicio":"00:00","fin":"23:59"}]'::jsonb else '[{"inicio":"00:00","fin":"00:01"}]'::jsonb end where id=s.id;
    for c in select * from wai_qa_elogios where esperado loop
     ix:=ix+1; qa_tester:='+5491100'||lpad((500000+base+ix)::text,6,'0');
     insert into gestlok_chat_private.wai_pilotos(habilitacion_id,sucursal_id,tester,vence_at,creado_por)
     values(h,s.id,qa_tester,now()+interval '1 hour',admin_id) returning * into p;
     insert into gestlok_chat_private.wai_mensajes(piloto_id,direccion,texto,estado,evento,jid)
     values(p.id,'entrada',c.texto,'recibido','QA-elogio',substring(qa_tester from 2)||'@s.whatsapp.net') returning id into m;
     perform gestlok_chat_private.wai_ciclo_entrada(p,m);
     perform gestlok_chat_private.wai_agente_tick(p);
     perform gestlok_chat_private.wai_agente_tick(p);
     select ciclo_id into ciclo from gestlok_chat_private.wai_mensajes where id=m;
     if not exists(select 1 from gestlok_chat_private.wai_mensajes x where x.id=m and agente_procesado_at is not null) then raise exception 'Entrada no procesada: %/%/%',s.slug,modo,c.texto;end if;
     if (select count(*) from gestlok_chat_private.wai_mensajes where piloto_id=p.id and direccion='salida')<>1
        or not exists(select 1 from gestlok_chat_private.wai_mensajes where piloto_id=p.id and direccion='salida' and evento='agente:'||m||':elogio' and texto='¡Muchas gracias por tus lindas palabras! ❤️ Nos alegra mucho saber que tuviste una buena experiencia . ¡Te esperamos pronto!' and interaccion is null and imagen_url is null and tipo_enlace_pedido is null and not canal_invitacion) then
      raise exception 'Elogio envió menú o respuesta duplicada: %/%/%',s.slug,modo,c.texto;
     end if;
     if exists(select 1 from gestlok_chat_private.wai_atencion_hilos a where a.hilo_id=gestlok_chat_private.wai_hilo(p) and (a.manual or a.pendiente or a.ficha is not null or a.modalidad is not null or a.pedido_solicitado_at is not null))
       or exists(select 1 from gestlok_chat_private.wai_programaciones z where z.ciclo_id=ciclo)
       or exists(select 1 from gestlok_chat_private.wai_pedidos o where o.hilo_id=gestlok_chat_private.wai_hilo(p)) then raise exception 'Elogio alteró atención/pedido: %/%/%',s.slug,modo,c.texto;end if;
     flujos:=flujos+1;
    end loop;
    -- Ambas sucursales: un saludo sigue mostrando opciones; una solicitud
    -- explícita de pedido con elogio no se convierte en agradecimiento.
    for c in select * from (values('Hola'),('Excelente, quiero hacer un pedido')) v(texto) loop
     ix:=ix+1; qa_tester:='+5491100'||lpad((500000+base+ix)::text,6,'0');
     insert into gestlok_chat_private.wai_pilotos(habilitacion_id,sucursal_id,tester,vence_at,creado_por)
      values(h,s.id,qa_tester,now()+interval '1 hour',admin_id) returning * into p;
     insert into gestlok_chat_private.wai_mensajes(piloto_id,direccion,texto,estado,evento,jid)
      values(p.id,'entrada',c.texto,'recibido','QA-regresion',substring(qa_tester from 2)||'@s.whatsapp.net') returning id into m;
     perform gestlok_chat_private.wai_ciclo_entrada(p,m);
     perform gestlok_chat_private.wai_agente_tick(p);
     if exists(select 1 from gestlok_chat_private.wai_mensajes where piloto_id=p.id and direccion='salida' and evento like '%:elogio') or not exists(select 1 from gestlok_chat_private.wai_mensajes where piloto_id=p.id and direccion='salida') then raise exception 'Regresión saludo/pedido: %/%/%',s.slug,modo,c.texto;end if;
     regresiones:=regresiones+1;
    end loop;
   end loop;
  end loop;
  if flujos<>positivos*4 or regresiones<>8 then raise exception 'Cobertura incompleta: %, %',flujos,regresiones;end if;
  raise exception using errcode='ZX078',message='QA OK; revertir';
 exception when sqlstate 'ZX078' then null;end;
 raise notice 'OK: % elogios, % negativos, % flujos, % regresiones. Todo revertido.',positivos,negativos,flujos,regresiones;
end$qa$;
select 'OK: 32 elogios, 30 negativos, 128 flujos de elogios y 8 regresiones. Sin datos persistidos.' resultado;