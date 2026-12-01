-- Synthetic-only trial: no messages sent or real devices modified.
do $qa$
declare
 m gestlok_chat_private.wai_mensajes; key text:=repeat('b',64); rev uuid; job jsonb; photo uuid; nextpoll uuid; selected jsonb; message_id text; title text; control jsonb;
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
 select tenant_id,fuente into root,source from gestlok_chat_private.wai_plantillas_empresa where fuente=(select id from gestlok_chat_private.sucursales where slug='mi-gusto-torcuato');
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

 perform public.gestlok_chat_wai_admin_enlace_pedidos('guardar',t,loc,'https://example.com/pedidos/'||caso);
 if (select url from gestlok_chat_private.wai_enlaces_pedidos where sucursal_id=s) is distinct from 'https://example.com/pedidos/'||caso then raise exception 'Save failed';end if;
 begin
  perform public.gestlok_chat_wai_admin_enlace_pedidos('guardar',root,loc,'https://example.com/wrong');
  raise exception 'Cross tenant accepted';
 exception when insufficient_privilege then null;end;
 foreach original_url in array array['javascript:alert(1)','https://user:secret@example.com','https://example.com/a b','https://example.com'||chr(92)||'evil'] loop
  begin
   perform public.gestlok_chat_wai_admin_enlace_pedidos('guardar',t,loc,original_url);
   raise exception 'Invalid URL accepted';
  exception when invalid_parameter_value then null;end;
 end loop;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'email',alias||'@accesos.gestlok.invalid','role','authenticated')::text,true);
 begin
  perform public.gestlok_chat_wai_admin_enlace_pedidos('guardar',t,loc,'https://example.com/owner');raise exception 'Owner could edit';
 exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',admin_id,'email',admin_email,'role','authenticated')::text,true);
 begin
  perform public.gestlok_chat_wai_admin_cuotas('impago',t,'qa',null);raise exception 'Legacy fees accepted';
 exception when invalid_parameter_value then null;end;
 r:=public.gestlok_chat_wai_admitir_entrada(h,key,rev,jid,'qa-link-admit',extract(epoch from clock_timestamp())::bigint);
 select * into p from gestlok_chat_private.wai_pilotos where id=(r->>'id')::uuid;
 if p.id is null or not gestlok_chat_private.wai_piloto_vigente(p) then raise exception 'Pilot unavailable %',r;end if;
 insert into gestlok_chat_private.wai_ciclos(hilo_id) values(p.id) returning id into poll;
 insert into gestlok_chat_private.wai_atencion_hilos(hilo_id,ciclo_id) values(p.id,poll) on conflict(hilo_id) do update set ciclo_id=excluded.ciclo_id,manual=false,pendiente=false;
 if not gestlok_chat_private.wai_menu_invitar(p,'qa-link') then raise exception 'Invite failed';end if;
 if not exists(select 1 from gestlok_chat_private.wai_mensajes where piloto_id=p.id and evento='qa-link' and texto='Realizá tu pedido acá: https://example.com/pedidos/'||caso) then raise exception 'Wrong link';end if;
 perform gestlok_chat_private.wai_menu_invitar(p,'qa-link');
 if (select count(*) from gestlok_chat_private.wai_mensajes where piloto_id=p.id and evento='qa-link')<>1 then raise exception 'Duplicate';end if;

 update gestlok_chat_private.sucursales set dias_apertura=array[1,2,3,4,5,6,7]::smallint[],turnos_chat='[]' where id=s;
 select (jsonb_populate_record(null::gestlok_chat_private.wai_mensajes,jsonb_build_object('id',gen_random_uuid(),'piloto_id',p.id,'evento','agente-voto:qa:pedido','texto','Hacer un pedido'))).* into strict m from (select 1) q;
 if not gestlok_chat_private.wai_pedido_guiado(p,m) then raise exception 'Hacer un pedido not handled';end if;
 if not exists(select 1 from gestlok_chat_private.wai_mensajes where piloto_id=p.id and evento<>'qa-link' and texto='Realizá tu pedido acá: https://example.com/pedidos/'||caso) then raise exception 'Button did not send external link: %',(select jsonb_agg(jsonb_build_object('e',evento,'t',texto)) from gestlok_chat_private.wai_mensajes where piloto_id=p.id);end if;
 update gestlok_chat_private.wai_atencion_hilos set manual=true where hilo_id=p.id;
 if gestlok_chat_private.wai_menu_invitar(p,'qa-manual') then raise exception 'Manual bypass';end if;
 update gestlok_chat_private.wai_atencion_hilos set manual=false where hilo_id=p.id;
 perform public.gestlok_chat_wai_admin_enlace_pedidos('guardar',t,loc,'');
 if not gestlok_chat_private.wai_menu_invitar(p,'qa-fallback') then raise exception 'Fallback refused';end if;
 if not exists(select 1 from gestlok_chat_private.wai_mensajes where piloto_id=p.id and evento='qa-fallback' and texto like '%/chat/wai/menu/#%') then raise exception 'Fallback failed: %', (select jsonb_agg(jsonb_build_object('event',evento,'text',texto)) from gestlok_chat_private.wai_mensajes where piloto_id=p.id);end if;
 perform public.gestlok_chat_wai_admin_enlace_pedidos('guardar',t,loc,'https://example.com/pedidos/'||caso);
 if caso=2 and (select count(distinct url) from gestlok_chat_private.wai_enlaces_pedidos where url like 'https://example.com/pedidos/%')<>2 then raise exception 'Isolation failed';end if;
 end loop;
 raise exception 'QA_OK: two synthetic stores; persistence, tenant isolation, admin-only, URL validation, external bot response, deduplication, manual pause, fallback, legacy fee rejection; rolled back' using errcode='ZX009';
 end;
end $qa$;
