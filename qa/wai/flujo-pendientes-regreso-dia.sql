-- Solo Testing: dos sucursales ficticias, transacción revertida.
do $qa$
declare s record; hab uuid; admin_id uuid; p gestlok_chat_private.wai_pilotos; m uuid; viejo uuid; nuevo uuid; ayuda uuid; url text; qa_tester text; caso text; total int; estado_pendiente boolean;
begin
 if (select count(*) from gestlok_chat_private.sucursales ss join gestlok_chat_private.empresas e on e.tenant_id=ss.tenant_id where ss.slug in ('mi-gusto-munro','mi-gusto-torcuato') and lower(e.nombre_publico)='mi gusto (prueba)')<>2 then raise exception 'Solo Prueba/Testing';end if;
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
   foreach estado_pendiente in array array[true,false] loop
   qa_tester='+5491100009'||lpad((floor(random()*900)+100)::int::text,3,'0');
   insert into gestlok_chat_private.wai_pilotos(habilitacion_id,sucursal_id,tester,vence_at,creado_por) values(hab,s.id,qa_tester,now()+interval '1 hour',admin_id) returning * into p;
   if not gestlok_chat_private.wai_piloto_vigente(p) then raise exception 'Piloto QA no vigente';end if;
   insert into gestlok_chat_private.wai_mensajes(piloto_id,direccion,texto,estado,evento,jid) values(p.id,'entrada','Necesito ayuda','recibido','QA-dia-1',substring(qa_tester from 2)||'@s.whatsapp.net') returning id into ayuda;
   perform gestlok_chat_private.wai_ciclo_entrada(p,ayuda);perform gestlok_chat_private.wai_agente_tick(p);
   select ciclo_id into strict viejo from gestlok_chat_private.wai_atencion_hilos where hilo_id=gestlok_chat_private.wai_hilo(p) and manual and pendiente;
   update gestlok_chat_private.wai_atencion_hilos set pendiente=estado_pendiente where hilo_id=gestlok_chat_private.wai_hilo(p);
   select count(*) into total from gestlok_chat_private.wai_mensajes where piloto_id=p.id and direccion='salida';
   -- Mismo día: el asistente no interrumpe. Otro día con actividad humana reciente tampoco.
   foreach caso in array array['mismo-dia','humano-reciente','ficha-activa','salida-reservada','programado'] loop
    if caso<>'mismo-dia' then
     update gestlok_chat_private.wai_atencion_hilos set actualizado_at=clock_timestamp()-interval '1 day' where hilo_id=gestlok_chat_private.wai_hilo(p);
    end if;
    if caso='humano-reciente' then perform gestlok_chat_private.wai_registrar_humano(p.habilitacion_id,p.tester,clock_timestamp());end if;
    if caso='ficha-activa' then update gestlok_chat_private.wai_atencion_hilos set ficha='{"estado":"revision"}' where hilo_id=gestlok_chat_private.wai_hilo(p);end if;
    if caso='salida-reservada' then update gestlok_chat_private.wai_mensajes set estado='reservado',reservado_at=clock_timestamp() where ciclo_id=viejo and direccion='salida';end if;
    if caso='programado' then insert into gestlok_chat_private.wai_programaciones(ciclo_id,estado,apertura,pregunta_evento,entrada_id) values(viejo,'aceptado',clock_timestamp()+interval '1 hour','QA-programado',ayuda);end if;
    insert into gestlok_chat_private.wai_mensajes(piloto_id,direccion,texto,estado,evento,jid) values(p.id,'entrada','Hola','recibido','QA-'||caso,substring(qa_tester from 2)||'@s.whatsapp.net') returning id into m;
    perform gestlok_chat_private.wai_ciclo_entrada(p,m);perform gestlok_chat_private.wai_agente_tick(p);
    if not exists(select 1 from gestlok_chat_private.wai_atencion_hilos where hilo_id=gestlok_chat_private.wai_hilo(p) and ciclo_id=viejo and manual and pendiente=estado_pendiente) then raise exception 'Reinicio indebido: %',caso;end if;
    if (select count(*) from gestlok_chat_private.wai_mensajes where piloto_id=p.id and direccion='salida')<>total then raise exception 'Respuesta indebida: %',caso;end if;
    if caso='humano-reciente' then update gestlok_chat_private.wai_contactos_humanos set ultimo_at=clock_timestamp()-interval '1 day' where habilitacion_id=p.habilitacion_id and contacto_hash=gestlok_chat_private.wai_contacto_humano_hash(p.habilitacion_id,p.tester);end if;
    if caso='ficha-activa' then update gestlok_chat_private.wai_atencion_hilos set ficha=null where hilo_id=gestlok_chat_private.wai_hilo(p);end if;
    if caso='salida-reservada' then update gestlok_chat_private.wai_mensajes set estado='aceptado',entregado_at=clock_timestamp()-interval '1 day' where ciclo_id=viejo and direccion='salida';end if;
    if caso='programado' then delete from gestlok_chat_private.wai_programaciones where ciclo_id=viejo;end if;
   end loop;
   update gestlok_chat_private.wai_atencion_hilos set actualizado_at=clock_timestamp()-interval '1 day',pedido_solicitado_at=clock_timestamp()-interval '1 day',pedido_texto='Texto anterior' where hilo_id=gestlok_chat_private.wai_hilo(p);
   update gestlok_chat_private.wai_ciclos set inicio_at=clock_timestamp()-interval '1 day' where id=viejo;
   update gestlok_chat_private.wai_mensajes set creado_at=clock_timestamp()-interval '1 day' where ciclo_id=viejo;
   insert into gestlok_chat_private.wai_mensajes(piloto_id,direccion,texto,estado,evento,jid) values(p.id,'entrada','6 empanadas','recibido','QA-dia-nuevo',substring(qa_tester from 2)||'@s.whatsapp.net') returning id into m;
   perform gestlok_chat_private.wai_ciclo_entrada(p,m);perform gestlok_chat_private.wai_agente_tick(p);perform gestlok_chat_private.wai_agente_tick(p);
   select ciclo_id into strict nuevo from gestlok_chat_private.wai_atencion_hilos where hilo_id=gestlok_chat_private.wai_hilo(p) and not manual and not pendiente;
   if nuevo=viejo or not exists(select 1 from gestlok_chat_private.wai_ciclos where id=viejo and cerrado_at is not null) then raise exception 'No se reinició (pendiente=%)',estado_pendiente;end if;
   if (select count(*) from gestlok_chat_private.wai_mensajes where piloto_id=p.id and ciclo_id=nuevo and evento='agente:'||m and texto like '%'||url||'%')<>1 then raise exception 'No responde una vez con su enlace';end if;
   if not exists(select 1 from gestlok_chat_private.wai_mensajes where id=ayuda and ciclo_id=viejo and texto='Necesito ayuda') then raise exception 'Historial anterior perdido';end if;
   end loop;
  end loop;
  raise exception using errcode='ZX029',message='QA diario OK; revertir';
 exception when sqlstate 'ZX029' then null;end;
end$qa$;
select 'OK: manual pendiente y no pendiente; mismo día, humano reciente, ficha, envío reservado, programación, nuevo día y enlace único en ambos locales. Todo revertido.' resultado;
