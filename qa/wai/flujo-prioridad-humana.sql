-- Synthetic-only trial: no messages sent or real devices modified.
do $qa$
declare
 key text:=repeat('b',64); rev uuid; job jsonb; photo uuid; nextpoll uuid; selected jsonb; message_id text; title text; control jsonb;
 admin_id uuid; root uuid; source uuid; u uuid; alias text; r jsonb; s uuid; t uuid; loc text; h uuid; p gestlok_chat_private.wai_pilotos;
 original_url text; transport_url text; protocol text; poll uuid; pages jsonb; jid text; opts jsonb; admin_email text; caso integer; modo text; forma_pago text; destino text; celular text; preexisting uuid[]; nombre_pago text; dev uuid; inst uuid; ts bigint; n integer; pending_id uuid;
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
 modo:=case caso when 1 then 'retiro' else 'delivery' end; forma_pago:=case caso when 1 then 'p_1234567890abcdef12345678' else 'transferencia' end; nombre_pago:=case caso when 1 then 'Tarjeta regalo' else 'Transferencia bancaria' end; destino:=case caso when 1 then '+12025550188' else '+12025550187' end; celular:='+12025550189'; jid:=substring(celular from 2)||'@s.whatsapp.net';
 select a.user_id,au.email into strict admin_id,admin_email from gestlok_platform.admins a join auth.users au on au.id=a.user_id order by au.id limit 1;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',admin_id,'email',admin_email,'role','authenticated')::text,true);
 select tenant_id,fuente into root,source from gestlok_chat_private.wai_plantillas_empresa where fuente=(select id from gestlok_chat_private.sucursales where slug='mi-gusto-munro');
 insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,aud,role) values(u,alias||'@accesos.gestlok.invalid',now(),'{"gestlok_local_managed":true}','{}','authenticated','authenticated');
 r:=public.gestlok_chat_wai_admin_alta(root,u,alias,'QA recorrido '||alias,'Responsable ficticio',destino,'wai','gastronomia');
 s:=(r->>'sucursal_id')::uuid;t:=(r->>'tenant_id')::uuid;
 if t=any(preexisting) then raise exception 'QA must use a new synthetic tenant';end if;
 update gestlok_chat_private.empresas set nombre_publico='QA sintética (Prueba)' where tenant_id=t;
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

 insert into gestlok_chat_private.wai_sesiones(habilitacion_id,clave_hash,estado,senal_at,imagenes_at,opciones_at,salsas_at,multi_at,solicitada_at,wa_verificada_at,central_instancia) values(h,encode(sha256(convert_to(key,'UTF8')),'hex'),'conectado',now(),now(),now(),now(),now(),now()-interval '1 minute',now(),(select instancia from gestlok_chat_private.wai_servidor_central where vence_at>now()));
 update gestlok_chat_private.sucursales set dias_apertura=array[extract(isodow from (clock_timestamp() at time zone 'America/Argentina/Buenos_Aires')::date+1)::smallint],turnos_chat='[{"inicio":"11:00","fin":"14:40"},{"inicio":"19:00","fin":"23:15"}]',acepta_retiro=true,acepta_envio=true,medios_pago_retiro=array['efectivo','transferencia'],medios_pago_envio=array['efectivo','transferencia'],demora_retiro='15-20 min',demora_envio='35-40 min',envio_costo=1000,pedido_minimo=0,datos_transferencia='Alias ficticio: demo.no-transferir',direccion='Dirección ficticia' where id=s;
 update gestlok_chat_private.wai_atencion_config set agente_activo=true,pedidos=true,bienvenida_auto=false where sucursal_id=s;


 select revision into rev from gestlok_chat_private.wai_sesiones where habilitacion_id=h;

 -- Guarantee an actual (synthetic) per-line Windows lease without touching real devices.
 insert into gestlok_chat_private.wai_recepcion_prueba(habilitacion_id,activo,desde,actualizado_por) values(h,true,now()-interval '1 minute',admin_id) on conflict(habilitacion_id) do update set activo=true,desde=excluded.desde;
 insert into gestlok_chat_private.wai_respaldo_dispositivos(sucursal_id,creado_por,nombre,token_hash,publica,aprobado,senal_at,tipo)
 values(s,admin_id,'QA ficticia',encode(sha256(convert_to(h::text,'UTF8')),'hex'),repeat('x',200),true,now(),'windows') returning id into dev;
 insert into gestlok_chat_private.wai_windows_llaves(habilitacion_id,clave) values(h,repeat('a',64)) on conflict do nothing;
 inst:=gen_random_uuid();
 insert into gestlok_chat_private.wai_respaldo_turnos(habilitacion_id,dispositivo_id,instancia,vence_at) values(h,dev,inst,now()+interval '1 minute');
 update gestlok_chat_private.wai_sesiones set central_instancia=inst where habilitacion_id=h;
 if not gestlok_chat_private.wai_recepcion_activa(h) then raise exception 'QA synthetic reception unavailable: line %, lease %, risk %',exists(select 1 from gestlok_chat_private.wai_central_lineas() x where x.id=h),gestlok_chat_private.wai_turno_vigente(h,inst),gestlok_chat_private.wai_riesgo_ok(s);end if;
 ts:=extract(epoch from clock_timestamp())::bigint;
 if caso=2 then
  -- Another location with the SAME number must not inherit the first local's pause.
  if exists(select 1 from gestlok_chat_private.wai_contactos_humanos where habilitacion_id=h) then raise exception 'Cross-local leak';end if;
  if public.gestlok_chat_wai_aviso_humano(h,repeat('c',64),rev,jid,'bad',ts) is not null or public.gestlok_chat_wai_aviso_humano(h,key,gen_random_uuid(),jid,'bad',ts) is not null or public.gestlok_chat_wai_aviso_humano(h,key,rev,jid,'stale',ts-300) is not null then raise exception 'Invalid notice admitted';end if;
  r:=public.gestlok_chat_wai_aviso_humano(h,key,rev,jid,'qa-phone-first',ts);
  if r->>'ok' is distinct from 'true' then raise exception 'Outbound-first notice was rejected';end if;
  if exists(select 1 from gestlok_chat_private.wai_pilotos where habilitacion_id=h) then raise exception 'Outbound-only contact was admitted';end if;
  r:=public.gestlok_chat_wai_admitir_entrada(h,key,rev,jid,'qa-query',ts);
  if r->>'id' is null then raise exception 'Incoming admission failed';end if;
  select * into p from gestlok_chat_private.wai_pilotos where id=(r->>'id')::uuid;
 else
  insert into gestlok_chat_private.wai_pilotos(habilitacion_id,sucursal_id,tester,creado_por,entrada_automatica) values(h,s,celular,u,false) returning * into p;
 end if;
 if not gestlok_chat_private.wai_piloto_vigente(p) then raise exception 'Pilot not eligible';end if;
 control:=public.gestlok_chat_wai_piloto_motor(h,key,rev,'control',p.id,null,null,null,null,'opciones_imagen_v2');
 if caso=1 then
  -- Exact screenshot, legacy connector: even if the phone's first outbound
  -- could not be seen, a standalone acknowledgement must not greet.
  r:=public.gestlok_chat_wai_piloto_motor(h,key,rev,'recibir',p.id,jid,'qa-ack','Ok. Gracias 🙏');
  if r->>'ok' is distinct from 'true' then raise exception 'Ack not stored';end if;
  if exists(select 1 from gestlok_chat_private.wai_mensajes where piloto_id=p.id and direccion='salida') then raise exception 'Acknowledgement triggered bot';end if;
  r:=public.gestlok_chat_wai_piloto_motor(h,key,rev,'recibir',p.id,jid,'qa-real','Hola, ¿puedo hacer un pedido?');
  if not exists(select 1 from gestlok_chat_private.wai_mensajes where piloto_id=p.id and direccion='salida' and estado='pendiente' and interaccion is not null) then raise exception 'Genuine new request did not get menu';end if;
  -- Human intervenes from the linked phone; pending automated replies cancel.
  r:=public.gestlok_chat_wai_piloto_motor(h,key,rev,'recibir_salida',p.id,jid,'qa-phone-text','Disculpe la demora con su pedido.',null,'entregado');
  if r->>'ok' is distinct from 'true' then raise exception 'Phone mirror failed';end if;
  if not (select manual from gestlok_chat_private.wai_atencion_hilos where hilo_id=p.id) then raise exception 'Phone did not take over';end if;
  if exists(select 1 from gestlok_chat_private.wai_mensajes where piloto_id=p.id and direccion='salida' and estado='pendiente' and cancelada_at is null) then raise exception 'Automated backlog not canceled';end if;
 else
  r:=public.gestlok_chat_wai_piloto_motor(h,key,rev,'recibir',p.id,jid,'qa-query','¿Cuánto falta para que llegue?');
  if r->>'ok' is distinct from 'true' or not (select manual from gestlok_chat_private.wai_atencion_hilos where hilo_id=p.id) then raise exception 'Outbound-first reply not human';end if;
  if exists(select 1 from gestlok_chat_private.wai_mensajes where piloto_id=p.id and direccion='salida') then raise exception 'Bot interrupted an outbound-first conversation';end if;
 end if;
 select count(*) into n from gestlok_chat_private.wai_mensajes where piloto_id=p.id and direccion='salida';
 perform public.gestlok_chat_wai_piloto_motor(h,key,rev,'recibir',p.id,jid,'qa-followup','Muchas gracias');
 perform public.gestlok_chat_wai_piloto_motor(h,key,rev,'control',p.id,null,null,null,null,'opciones_imagen_v2');
 if (select count(*) from gestlok_chat_private.wai_mensajes where piloto_id=p.id and direccion='salida')<>n then raise exception 'Manual conversation got an automatic reply';end if;
 -- Owner explicitly resumes. Fresh request returns to normal.
 perform public.gestlok_chat_wai_atencion_accion(s,p.id,'asistido');
 if gestlok_chat_private.wai_contacto_humano_reciente(p) then raise exception 'Old phone notice still paused after resume';end if;
 update gestlok_chat_private.sucursales set turnos_chat='[]' where id=s;
 perform public.gestlok_chat_wai_piloto_motor(h,key,rev,'recibir',p.id,jid,'qa-after-resume','Ver carta');
 if not exists(select 1 from gestlok_chat_private.wai_mensajes where piloto_id=p.id and direccion='salida' and estado='pendiente' and cancelada_at is null) then raise exception 'Reactivated bot did not handle real request';end if;
 -- Explicit WAI composer is human too, but an outgoing bot echo is not.
 select id into pending_id from gestlok_chat_private.wai_mensajes where piloto_id=p.id and direccion='salida' and estado='pendiente' and cancelada_at is null order by creado_at limit 1;
 update gestlok_chat_private.wai_mensajes set estado='aceptado',wa_id='QA-OWN-BOT' where id=pending_id;
 perform public.gestlok_chat_wai_aviso_humano(h,key,rev,jid,'QA-OWN-BOT',ts);
 if (select manual from gestlok_chat_private.wai_atencion_hilos where hilo_id=p.id) then raise exception 'Own bot send treated as human';end if;
 perform public.gestlok_chat_wai_bandeja(s,'responder',p.id,'Respuesta humana por WAI',gen_random_uuid()::text);
 if not (select manual from gestlok_chat_private.wai_atencion_hilos where hilo_id=p.id) then raise exception 'WAI manual composer did not take over';end if;
 end loop;
 if not gestlok_chat_private.wai_acuse_simple('Ok. Gracias! 🙏') or gestlok_chat_private.wai_acuse_simple('Gracias, quiero 6 empanadas') or gestlok_chat_private.wai_acuse_simple('No, gracias') or gestlok_chat_private.wai_acuse_simple('¿Gracias?') then raise exception 'Ack classification too broad';end if;
 raise exception using errcode='ZX001',message='Synthetic transactions rolled back';
 exception when sqlstate 'ZX001' then null;end;
end $qa$;
select 'PASS: acuse solo, intervención del teléfono, salida previa a admisión, aislamiento, reactivación, eco del bot y compositor WAI; 2 locales ficticios revertidos' resultado;
