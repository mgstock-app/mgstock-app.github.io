-- Only Prueba/Testing. Synthetic contacts, no real outbound or provider call.
do $qa$
declare s record; u uuid; hab uuid; p gestlok_chat_private.wai_pilotos; m uuid; c uuid; h uuid; secret text; job jsonb; jobs jsonb; caso text; qa_tester text; e text; category text; result boolean;
begin
 if (select count(*) from gestlok_chat_private.sucursales ss join gestlok_chat_private.empresas e on e.tenant_id=ss.tenant_id where lower(e.nombre_publico)='mi gusto (prueba)' and ss.slug in ('mi-gusto-munro','mi-gusto-torcuato'))<>2 then raise exception 'Solo Prueba/Testing';end if;
 select user_id into strict u from gestlok_platform.admins limit 1;
 begin
  for s in select ss.* from gestlok_chat_private.sucursales ss join gestlok_chat_private.empresas e on e.tenant_id=ss.tenant_id where lower(e.nombre_publico)='mi gusto (prueba)' and ss.slug in ('mi-gusto-munro','mi-gusto-torcuato') loop
   select x.id into hab from gestlok_chat_private.whatsapp_premium_habilitaciones x where x.tenant_id=s.tenant_id and x.local_id=s.local_id and x.habilitada;
   if hab is null then insert into gestlok_chat_private.whatsapp_premium_habilitaciones(tenant_id,local_id,numero,habilitada,creada_por,actualizada_por)
    values(s.tenant_id,s.local_id,'+12025550100',true,u,u) returning id into hab;end if;
   foreach caso in array array['respaldo','manual','comprobante','reclamo','desconocida'] loop
    qa_tester='+120255501'||case caso when 'respaldo' then '41' when 'manual' then '42' when 'comprobante' then '43' when 'reclamo' then '44' else '45' end;
    if exists(select 1 from gestlok_chat_private.wai_pilotos x where x.habilitacion_id=hab and x.tester=qa_tester) then raise exception 'Número QA ya usado';end if;
    insert into gestlok_chat_private.wai_pilotos(habilitacion_id,sucursal_id,tester,creado_por) values(hab,s.id,qa_tester,u) returning * into p;
    e='QA-VISION-'||gen_random_uuid();
    insert into gestlok_chat_private.wai_mensajes(piloto_id,direccion,texto,evento,jid,estado,agente_procesado_at,adjunto_estado)
    values(p.id,'entrada','Imagen recibida',e,substring(qa_tester from 2)||'@s.whatsapp.net','recibido',clock_timestamp(),'no_disponible') returning id into m;
    perform gestlok_chat_private.wai_ciclo_entrada(p,m);
    h=gestlok_chat_private.wai_hilo(p);
    select ciclo_id into c from gestlok_chat_private.wai_atencion_hilos where hilo_id=h;
    if caso in ('respaldo','manual') then
     update gestlok_chat_private.wai_vision_control set activo=false,endpoint=null where singleton;
     if caso='manual' then update gestlok_chat_private.wai_atencion_hilos set manual=true,manual_explicito=true where hilo_id=h;end if;
     perform gestlok_chat_private.wai_vision_recibir(m,p);
     perform gestlok_chat_private.wai_vision_recibir(m,p);
     if caso='manual' then
      if exists(select 1 from gestlok_chat_private.wai_mensajes where piloto_id=p.id and direccion='salida') then raise exception 'Respuesta automática en modo manual';end if;
     elsif (select count(*) from gestlok_chat_private.wai_mensajes where piloto_id=p.id and direccion='salida' and evento='vision:'||m and texto=gestlok_chat_private.wai_respuesta_texto(s.id,'imagen_desconocida'))<>1
      or not exists(select 1 from gestlok_chat_private.wai_atencion_hilos where hilo_id=h and manual and pendiente) then raise exception 'No recibió respaldo: %',s.slug;end if;
    else
     update gestlok_chat_private.wai_vision_control set activo=true,solo_sucursal=s.id,endpoint='https://irqeitzbfyerxcrogkyh.supabase.co/functions/v1/gestlok-wai-vision',limite_diario=100 where singleton returning secreto into secret;
     perform gestlok_chat_private.wai_vision_recibir(m,p);
     if not gestlok_chat_private.wai_vision_bloquea(h) then raise exception 'No bloqueó menú durante análisis';end if;
     jobs=public.gestlok_chat_wai_vision_tomar(secret);
     select x into job from jsonb_array_elements(jobs) x where x->>'mensaje_id'=m::text;
     if job is null then raise exception 'No tomó imagen';end if;
     result=public.gestlok_chat_wai_vision_finalizar(secret,m,(job->>'lease')::uuid,caso,case when caso='desconocida' then 0 else 0.95 end);
     if result is distinct from true then raise exception 'No finalizó';end if;
     if not exists(select 1 from gestlok_chat_private.wai_vision_trabajos where mensaje_id=m and estado='terminado' and categoria=caso) then raise exception 'Categoría no preservada';end if;
     category=case caso when 'comprobante' then 'imagen_comprobante' when 'reclamo' then 'imagen_reclamo' else 'imagen_desconocida' end;
     if (select count(*) from gestlok_chat_private.wai_mensajes where piloto_id=p.id and direccion='salida' and evento='vision:'||m and texto=gestlok_chat_private.wai_respuesta_texto(s.id,category))<>1 then raise exception 'Respuesta incorrecta %',caso;end if;
     if caso='reclamo' and not exists(select 1 from gestlok_chat_private.wai_atencion_hilos where hilo_id=h and manual and pendiente) then raise exception 'Reclamo no derivado';end if;
    end if;
    if exists(select 1 from gestlok_chat_private.wai_pedidos where hilo_id=h) then raise exception 'Creó un pedido por una imagen';end if;
   end loop;
  end loop;
  raise exception using errcode='ZX029',message='QA OK revertir';
 exception when sqlstate 'ZX029' then null;end;
end$qa$;
select 'OK: 10 casos en Munro y Torcuato: respaldo sin IA, modo manual, comprobante, reclamo y desconocida. Sin pedidos ni pagos; todo revertido.' resultado;
