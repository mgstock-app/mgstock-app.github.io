-- QA de fotos nativas y navegación: ÚNICAMENTE en Prueba/Testing. Todo se revierte;
-- no se usa una sesión de WhatsApp real. Las fichas devueltas son ficticias.
do $qa$
declare
 key text:=repeat('b',64); rev uuid; job jsonb; photo uuid; nextpoll uuid; selected jsonb; message_id text; title text; control jsonb;
 admin_id uuid; root uuid; source uuid; u uuid; alias text; r jsonb; s uuid; t uuid; loc text; h uuid; p gestlok_chat_private.wai_pilotos;
 original_url text; transport_url text; protocol text; poll uuid; pages jsonb; jid text; opts jsonb; admin_email text; caso integer; modo text; forma_pago text; destino text; celular text; preexisting uuid[]; nombre_pago text;
begin
 if (select count(*) from gestlok_chat_private.sucursales s
   join gestlok_chat_private.empresas e on e.tenant_id=s.tenant_id
   where s.slug in ('mi-gusto-munro','mi-gusto-torcuato') and lower(e.nombre_publico)='mi gusto (prueba)')<>2 then
   raise exception 'Solo ejecutar en Prueba/Testing';
 end if;
 select array_agg(tenant_id) into preexisting from gestlok_chat_private.empresas;
 begin
 for caso in 1..2 loop
 u:=gen_random_uuid(); alias:='qa-punta-'||substr(replace(gen_random_uuid()::text,'-',''),1,10);
 modo:=case caso when 1 then 'retiro' else 'delivery' end; forma_pago:=case caso when 1 then 'p_1234567890abcdef12345678' else 'transferencia' end; nombre_pago:=case caso when 1 then 'Tarjeta regalo' else 'Transferencia bancaria' end; destino:=case caso when 1 then '+12025550188' else '+12025550187' end; celular:=case caso when 1 then '+12025550189' else '+12025550186' end; jid:=substring(celular from 2)||'@s.whatsapp.net';
 select a.user_id,au.email into strict admin_id,admin_email from gestlok_platform.admins a join auth.users au on au.id=a.user_id order by au.id limit 1;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',admin_id,'email',admin_email,'role','authenticated')::text,true);
 select tenant_id,fuente into root,source from gestlok_chat_private.wai_plantillas_empresa where fuente=(select id from gestlok_chat_private.sucursales where slug='mi-gusto-munro');
 insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,aud,role) values(u,alias||'@accesos.gestlok.invalid',now(),'{"gestlok_local_managed":true}','{}','authenticated','authenticated');
 r:=public.gestlok_chat_wai_admin_alta(root,u,alias,'QA recorrido '||alias,'Responsable ficticio',destino,'wai','gastronomia');
 s:=(r->>'sucursal_id')::uuid;t:=(r->>'tenant_id')::uuid;
 if t=any(preexisting) then raise exception 'QA must use a new synthetic tenant';end if;
 if caso=2 then insert into gestlok_chat_private.wai_salsa_adicional(tenant_id,precio,grupo_id) values(t,750,'salsas') on conflict do nothing;end if;
 select local_id into loc from gestlok_chat_private.sucursales where id=s;
 select id into strict h from gestlok_chat_private.whatsapp_premium_habilitaciones where tenant_id=t and local_id=loc and habilitada;
 pages:=gestlok_chat_private.wai_menu_paginas(s);
 if jsonb_array_length(pages)<>5 or pages is distinct from gestlok_chat_private.wai_menu_paginas(source) then raise exception '01 photos not inherited';end if;
 if not (select bool_and(gestlok_chat_private.wai_imagen_permitida(s,value->>'url')) from jsonb_array_elements(pages)) then raise exception '02 inherited images not permitted';end if;
 -- Synthetic owner accepts only in this rollback transaction.
 perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'email',alias||'@accesos.gestlok.invalid','role','authenticated')::text,true);
 r:=public.gestlok_chat_wai_riesgo(s,'aceptar');
 if r->>'aceptado' is distinct from 'true' then raise exception 'Synthetic consent failed';end if;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',admin_id,'email',admin_email,'role','authenticated')::text,true);
 insert into gestlok_chat_private.wai_pilotos(habilitacion_id,sucursal_id,tester,creado_por,entrada_automatica) values(h,s,celular,u,false) returning * into p;
 insert into gestlok_chat_private.wai_sesiones(habilitacion_id,clave_hash,estado,senal_at,imagenes_at,opciones_at,salsas_at,multi_at,solicitada_at,wa_verificada_at,central_instancia) values(h,encode(sha256(convert_to(key,'UTF8')),'hex'),'conectado',now(),now(),now(),now(),now(),now()-interval '1 minute',now(),(select instancia from gestlok_chat_private.wai_servidor_central where vence_at>now()));
 update gestlok_chat_private.sucursales set turnos_chat='[]',acepta_retiro=true,acepta_envio=true,medios_pago_retiro=array['efectivo','transferencia'],medios_pago_envio=array['efectivo','transferencia'],demora_retiro='15-20 min',demora_envio='35-40 min',envio_costo=1000,pedido_minimo=0,datos_transferencia='Alias ficticio: demo.no-transferir',direccion='Dirección ficticia' where id=s;
 update gestlok_chat_private.wai_atencion_config set agente_activo=true,pedidos=true,bienvenida_auto=false where sucursal_id=s;

 if not gestlok_chat_private.wai_piloto_vigente(p) then raise exception 'Fixture pilot not eligible';end if;
 select revision into rev from gestlok_chat_private.wai_sesiones where habilitacion_id=h;
 -- Trusted synthetic connector, no WhatsApp sends. Production-format RPC must work in Trial.
 control:=public.gestlok_chat_wai_piloto_motor(h,key,rev,'control',p.id,null,null,null,null,'opciones_imagen_v2');
 if control->>'siguiente_v2' is distinct from 'true' then raise exception 'Fast claim unavailable: %',control;end if;
 if public.gestlok_chat_wai_piloto_motor(h,repeat('c',64),rev,'tomar',p.id,null,null,'siguiente_v2',null,'opciones_imagen_v2') is not null then raise exception 'Wrong key admitted';end if;
 -- Both ordinary greeting and written "carta" must stay in WhatsApp.
 r:=public.gestlok_chat_wai_piloto_motor(h,key,rev,'recibir',p.id,jid,'qa-carta',case when caso=1 then 'Hola' else 'Carta' end);
 if r->>'ok' is distinct from 'true' then raise exception 'Input rejected';end if;
 select id,interaccion->'opciones' into poll,opts from gestlok_chat_private.wai_mensajes where piloto_id=p.id and direccion='salida' and interaccion is not null order by creado_at desc limit 1;
 if poll is null then raise exception 'Expected native menu';end if;
 -- Pause is preserved before any reservation; age the synthetic job to avoid sleeping.
 update gestlok_chat_private.wai_mensajes set creado_at=clock_timestamp() where id=poll;
 job:=public.gestlok_chat_wai_piloto_motor(h,key,rev,'tomar',p.id,null,null,'siguiente_v2',null,'opciones_imagen_v2');
 if job->>'espera_ms' is null or (select count(*) from jsonb_object_keys(job))<>1 then raise exception 'Expected unreserved wait: %',job;end if;
 update gestlok_chat_private.wai_mensajes set creado_at=clock_timestamp()-interval '5 seconds' where id=poll;
 update gestlok_chat_private.wai_mensajes set creado_at=clock_timestamp()-interval '6 seconds' where piloto_id=p.id and direccion='entrada';
 job:=public.gestlok_chat_wai_piloto_motor(h,key,rev,'tomar',p.id,null,null,'siguiente_v2',null,'opciones_imagen_v2');
 if job->>'id' is distinct from poll::text or job->'interaccion' is null then raise exception 'Native poll claim failed: %',job;end if;
 message_id:='qa-menu-'||caso;
 r:=public.gestlok_chat_wai_piloto_motor(h,key,rev,'resultado',p.id,jid,message_id,null,poll,'aceptado');
 if caso=1 then
  r:=public.gestlok_chat_wai_piloto_motor(h,key,rev,'voto',p.id,jid,message_id,'catalogo');
  if r->>'ok' is distinct from 'true' then raise exception 'Greeting vote not registered: %',r;end if;
  select id,interaccion->'opciones' into poll,opts from gestlok_chat_private.wai_mensajes where piloto_id=p.id and direccion='salida' and interaccion is not null and id<>poll order by creado_at desc limit 1;
  if jsonb_array_length(opts)<>5 then raise exception 'Categories absent';end if;
  update gestlok_chat_private.wai_mensajes set creado_at=clock_timestamp()-interval '5 seconds' where id=poll;
  update gestlok_chat_private.wai_mensajes set creado_at=clock_timestamp()-interval '6 seconds' where piloto_id=p.id and direccion='entrada';
  job:=public.gestlok_chat_wai_piloto_motor(h,key,rev,'tomar',p.id,null,null,'siguiente_v2',null,'opciones_imagen_v2');
  if job->>'id' is distinct from poll::text then raise exception 'Category claim';end if;
  message_id:='qa-categories-'||caso;
  perform public.gestlok_chat_wai_piloto_motor(h,key,rev,'resultado',p.id,jid,message_id,null,poll,'aceptado');
 end if;
 selected:=pages->(caso-1);
 r:=public.gestlok_chat_wai_piloto_motor(h,key,rev,'voto',p.id,jid,message_id,selected->>'id');
 if r->>'ok' is distinct from 'true' then raise exception 'Category vote failed: %',r;end if;
 select id,continuar_carta into photo,opts from gestlok_chat_private.wai_mensajes where piloto_id=p.id and direccion='salida' and imagen_url=selected->>'url';
 if photo is null or not (opts @> '[{"id":"menu_mas"},{"id":"pedido"}]') or opts @> '[{"id":"catalogo_texto"}]' then raise exception 'Image or continuation not prepared: %',opts;end if;
 -- No public URL in text; actual payload image_url is intended for the native bytes loader.
 if exists(select 1 from gestlok_chat_private.wai_mensajes where id=photo and texto like '%https://%') then raise exception 'Photo became link';end if;
 update gestlok_chat_private.wai_mensajes set creado_at=clock_timestamp()-interval '5 seconds' where id=photo;
 -- Synthetic clock adjustment should not mark the originating category event as a later request.
 update gestlok_chat_private.wai_mensajes set creado_at=clock_timestamp()-interval '6 seconds' where piloto_id=p.id and direccion='entrada';
 -- Reproduce the production URL in a synthetic row; legacy clients only know
 -- the older public static origin, while updated motors take the canonical URL.
 original_url:=replace(selected->>'url','https://gestlok-prueba.vercel.app','https://gestlok.com.ar');
 update gestlok_chat_private.wai_mensajes set imagen_url=original_url where id=photo;
 protocol:=case when caso=1 then 'espera_v1' else 'siguiente_v2' end;
 transport_url:=case when caso=1 then replace(original_url,'https://gestlok.com.ar','https://gestlok-prueba.vercel.app') else original_url end;
 job:=public.gestlok_chat_wai_piloto_motor(h,key,rev,'tomar',p.id,null,null,protocol,null,'opciones_imagen_v2');
 if job->>'id' is distinct from photo::text or job->>'imagen_url' is distinct from transport_url or job->>'texto'<>'' then raise exception 'Wrong native photo: %',job;end if;
 if (select imagen_url from gestlok_chat_private.wai_mensajes where id=photo) is distinct from original_url then raise exception 'Canonical image altered';end if;
 if (select motor_fotos from gestlok_chat_private.wai_sesiones where habilitacion_id=h) is distinct from (case when caso=1 then 'anterior' else 'actual' end) then raise exception 'Engine protocol not tracked';end if;
 if gestlok_chat_private.wai_foto_url_transporte('https://vgsepaaewbctjsjcpeta.supabase.co/storage/v1/object/public/gestlok-chat-cartas/aaa/bbb.jpg','espera_v1') is distinct from 'https://vgsepaaewbctjsjcpeta.supabase.co/storage/v1/object/public/gestlok-chat-cartas/aaa/bbb.jpg' then raise exception 'Private/customer URL rewritten';end if;
 if caso=1 then
  r:=public.gestlok_chat_wai_piloto_motor(h,key,rev,'resultado',p.id,jid,'qa-photo',null,photo,'aceptado');
 else
  r:=public.gestlok_chat_wai_piloto_motor(h,key,rev,'resultado',p.id,null,null,'foto_transporte_incierto',photo,'incierto');
  if (select alerta_sync from gestlok_chat_private.wai_pilotos where id=p.id) is distinct from 'foto_transporte_incierto' then raise exception 'Missing media failure reason';end if;
 end if;
 if r->>'ok' is distinct from 'true' then raise exception 'Outcome not registered';end if;
 select id,interaccion->'opciones',interaccion->>'pregunta' into nextpoll,opts,title from gestlok_chat_private.wai_mensajes where piloto_id=p.id and evento='agente:continuar:'||photo;
 if nextpoll is null or not (opts @> '[{"id":"menu_mas"}]') or opts @> '[{"id":"catalogo_texto"}]' or (caso=2 and title not like 'No pudimos confirmar%') then raise exception 'Navigation lost after result: % %',opts,title;end if;
 -- Duplicate outcomes never re-send or append a second navigation prompt.
 perform public.gestlok_chat_wai_piloto_motor(h,key,rev,'resultado',p.id,null,null,null,photo,'incierto');
 if (select count(*) from gestlok_chat_private.wai_mensajes where piloto_id=p.id and evento='agente:continuar:'||photo)<>1 then raise exception 'Duplicate continuation';end if;
 update gestlok_chat_private.wai_mensajes set creado_at=clock_timestamp()-interval '5 seconds' where id=nextpoll;
 job:=public.gestlok_chat_wai_piloto_motor(h,key,rev,'tomar',p.id,null,null,'siguiente_v2',null,'opciones_imagen_v2');
 if job->>'id' is distinct from nextpoll::text then raise exception 'Continuation not claimable: %',job;end if;
 perform public.gestlok_chat_wai_piloto_motor(h,key,rev,'resultado',p.id,jid,'qa-continue',null,nextpoll,'aceptado');
 r:=public.gestlok_chat_wai_piloto_motor(h,key,rev,'voto',p.id,jid,'qa-continue','menu_mas');
 if r->>'ok' is distinct from 'true' then raise exception 'Navigation action failed: %',r;end if;
 if not exists(select 1 from gestlok_chat_private.wai_mensajes where piloto_id=p.id and estado='pendiente' and interaccion->>'pregunta'='Elegí qué parte de la carta querés ver') then raise exception 'Other promotions did not reopen menu';end if;
 -- Legacy capability: no external photo URL; text uses the same branch and exposes continuation.
 update gestlok_chat_private.wai_sesiones set imagenes_at=null where habilitacion_id=h;
 if not gestlok_chat_private.wai_encolar_foto(p,'qa-legacy-photo',selected) then raise exception 'Text fallback failed';end if;
 if not exists(select 1 from gestlok_chat_private.wai_mensajes where piloto_id=p.id and evento='qa-legacy-photo' and imagen_url is null and texto not like '%https://%' and continuar_carta @> '[{"id":"menu_mas"}]') then raise exception 'Fallback leaves WhatsApp';end if;
 -- Manual outbox always takes the fast route, even with the old motor.
 -- Only synthetic rows are touched; all changes are rolled back below.
 update gestlok_chat_private.wai_mensajes set cancelada_at=clock_timestamp() where piloto_id=p.id and estado='pendiente';
 perform public.gestlok_chat_wai_bandeja(s,'responder',p.id,'QA respuesta manual',gen_random_uuid()::text);
 select id into photo from gestlok_chat_private.wai_mensajes where piloto_id=p.id and texto='QA respuesta manual';
 if public.gestlok_chat_wai_trabajo_pendiente(h,key,rev) is distinct from jsonb_build_array(p.id) then raise exception 'Manual wake hint not isolated';end if;
 if public.gestlok_chat_wai_trabajo_pendiente(h,repeat('c',64),rev) is not null or public.gestlok_chat_wai_trabajo_pendiente(h,key,gen_random_uuid()) is not null then raise exception 'Invalid credentials accepted';end if;
 job:=public.gestlok_chat_wai_piloto_motor(h,key,rev,'tomar',p.id,null,null,'espera_v1',null,'opciones_imagen_v2');
 if job->>'id' is distinct from photo::text then raise exception 'Manual message waited: %',job;end if;
 if public.gestlok_chat_wai_trabajo_pendiente(h,key,rev) is distinct from '[]'::jsonb then raise exception 'Manual work was claimed twice';end if;
 end loop;
 raise exception using errcode='ZX001',message='Two synthetic lines tested and rolled back';
 exception when sqlstate 'ZX001' then null;end;
end
$qa$;
select 'QA: fotos y bot conservados; toma manual sin espera incluso en motor anterior, señal aislada, no duplicados; dos locales ficticios revertidos' resultado;
