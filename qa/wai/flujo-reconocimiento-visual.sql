-- Synthetic-only trial: no messages sent or real devices modified.
do $qa$
declare
 key text:=repeat('b',64); rev uuid; job jsonb; photo uuid; nextpoll uuid; selected jsonb; message_id text; title text; control jsonb;
 admin_id uuid; root uuid; source uuid; u uuid; alias text; r jsonb; s uuid; t uuid; loc text; h uuid; p gestlok_chat_private.wai_pilotos;
 original_url text; transport_url text; protocol text; poll uuid; pages jsonb; jid text; opts jsonb; admin_email text; caso integer; modo text; forma_pago text; destino text; celular text; preexisting uuid[]; nombre_pago text; dev uuid; inst uuid; ts bigint; n integer; pending_id uuid; secret text; img jsonb; first_cycle uuid; other_s uuid; cat text; j jsonb;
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
 insert into gestlok_chat_private.wai_pilotos(habilitacion_id,sucursal_id,tester,creado_por,entrada_automatica) values(h,s,celular,u,false) returning * into p;
 if not gestlok_chat_private.wai_piloto_vigente(p) then raise exception 'Pilot not eligible';end if;

 update gestlok_chat_private.wai_vision_control set activo=true,solo_sucursal=s,endpoint=null where singleton returning secreto into secret;
 -- Un chat que ya estuvo abierto y se cerró.
 r:=public.gestlok_chat_wai_piloto_motor(h,key,rev,'recibir',p.id,jid,'qa-ack','Ok. Gracias');
 select ciclo_id into first_cycle from gestlok_chat_private.wai_atencion_hilos where hilo_id=p.id;
 if not gestlok_chat_private.wai_cerrar_hilo(p.id,'manual') then raise exception 'QA no pudo cerrar chat';end if;
 cat:=case caso when 1 then 'comprobante' else 'reclamo' end;
 r:=public.gestlok_chat_wai_recibir_imagen(h,key,rev,p.id,jid,'qa-img',case caso when 1 then null else 'Llegó quemado' end,'image/png','iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aMZkAAAAASUVORK5CYII=');
 if r->>'ok' is distinct from 'true' or r->>'adjunto_estado' is distinct from 'imagen' then raise exception 'Imagen no recibida';end if;
 if not exists(select 1 from gestlok_chat_private.wai_atencion_hilos a join gestlok_chat_private.wai_ciclos c on c.id=a.ciclo_id where a.hilo_id=p.id and c.id<>first_cycle and c.cerrado_at is null) then raise exception 'No reabrió chat';end if;
 perform public.gestlok_chat_wai_recibir_imagen(h,key,rev,p.id,jid,'qa-img',null,'image/png','iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aMZkAAAAASUVORK5CYII=');
 if (select count(*) from gestlok_chat_private.wai_vision_trabajos where sucursal_id=s)<>1 then raise exception 'Duplicado en cola';end if;
 if public.gestlok_chat_wai_vision_tomar(repeat('x',64)) is not null then raise exception 'Secreto falso admitido';end if;
 img:=public.gestlok_chat_wai_vision_tomar(secret);
 if jsonb_array_length(img)<>1 or img->0->>'base64' is null then raise exception 'Claim inválido';end if;
 if jsonb_array_length(public.gestlok_chat_wai_vision_tomar(secret))<>0 then raise exception 'Claim duplicado';end if;
 j:=img->0;
 if not public.gestlok_chat_wai_vision_finalizar(secret,(j->>'mensaje_id')::uuid,(j->>'lease')::uuid,cat,0.98) then raise exception 'No finalizó';end if;
 if public.gestlok_chat_wai_vision_finalizar(secret,(j->>'mensaje_id')::uuid,(j->>'lease')::uuid,cat,0.98) then raise exception 'Finalización duplicada';end if;
 if (select count(*) from gestlok_chat_private.wai_mensajes where piloto_id=p.id and evento='vision:'||(j->>'mensaje_id'))<>1 then raise exception 'Respuesta faltante o duplicada';end if;
 if (select texto from gestlok_chat_private.wai_mensajes where piloto_id=p.id and evento='vision:'||(j->>'mensaje_id')) is distinct from gestlok_chat_private.wai_respuesta_texto(s,'imagen_'||cat) then raise exception 'Texto incorrecto';end if;
 if caso=2 then
  if not (select manual and pendiente from gestlok_chat_private.wai_atencion_hilos where hilo_id=p.id) or not gestlok_chat_private.wai_vision_bloquea(p.id) then raise exception 'Reclamo sin derivación';end if;
  if gestlok_chat_private.wai_cerrar_hilo(p.id,'manual') then raise exception 'Cerró reclamo sin resolver';end if;
  if public.gestlok_chat_wai_vision_revisar(other_s,(j->>'mensaje_id')::uuid) then raise exception 'Cruce de sucursal';end if;
 end if;
 if not public.gestlok_chat_wai_vision_revisar(s,(j->>'mensaje_id')::uuid) then raise exception 'No marcó revisado';end if;
 if caso=1 then other_s:=s;end if;
 -- Imagen inválida/no disponible: estado desconocido conservador.
 r:=public.gestlok_chat_wai_recibir_imagen(h,key,rev,p.id,jid,'qa-img-unknown',null,null,null);
 if r->>'adjunto_estado' is distinct from 'no_disponible' then raise exception 'Imagen inválida no conservada';end if;
 img:=public.gestlok_chat_wai_vision_tomar(secret);j:=img->0;
 if j->>'base64' is not null then raise exception 'Bytes inesperados';end if;
 if not public.gestlok_chat_wai_vision_finalizar(secret,(j->>'mensaje_id')::uuid,(j->>'lease')::uuid,'desconocida',0) then raise exception 'Desconocida no finalizó';end if;
 end loop;
 raise exception using errcode='ZX099',message='QA revertida';
 exception when sqlstate 'ZX099' then null;
 end;
end$qa$;
select 'QA visión: dos sucursales sintéticas, reapertura, deduplicación, aislamiento, estado y acuses; rollback' as resultado;

