-- Prueba reversible en Prueba. Usa únicamente un local temporal y teléfonos NANP reservados.
begin;
do $qa$
<<qa>>
declare admin_id uuid; root uuid; source uuid; u uuid:=gen_random_uuid(); alias text:='qa-punta-'||substr(replace(gen_random_uuid()::text,'-',''),1,10); r jsonb; s uuid; t uuid; loc text; h uuid; p gestlok_chat_private.wai_pilotos; m uuid; poll uuid; pages jsonb; pagina jsonb; jid text:='12025550189@s.whatsapp.net'; token uuid; menu jsonb; item jsonb; oferta jsonb; grupo jsonb; grupos jsonb:='{}'; lineas jsonb; cart jsonb; total numeric; pid uuid; paso text; evt text; i int; opts jsonb; selected text; articulo uuid; source_qty boolean; nuevo_slug text; admin_email text; suc gestlok_chat_private.sucursales; ci uuid; llave text:=repeat('a',64); rev uuid; ref uuid; n int:=0; foto uuid; otra uuid; catalogo jsonb; pack jsonb; d jsonb; f jsonb; o gestlok_chat_private.wai_pedidos; apertura timestamptz; bloqueado boolean; voto_id uuid;
begin
 select a.user_id,au.email into strict admin_id,admin_email from gestlok_platform.admins a join auth.users au on au.id=a.user_id order by au.id limit 1;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',admin_id,'email',admin_email,'role','authenticated')::text,true);
 select tenant_id,fuente into root,source from gestlok_chat_private.wai_plantillas_empresa where fuente=(select id from gestlok_chat_private.sucursales where slug='mi-gusto-munro');
 insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,aud,role) values(u,alias||'@accesos.gestlok.invalid',now(),'{"gestlok_local_managed":true}','{}','authenticated','authenticated');
 r:=public.gestlok_chat_wai_admin_alta(root,u,alias,'QA recorrido '||alias,'Responsable ficticio','+12025550188','wai','gastronomia');
 s:=(r->>'sucursal_id')::uuid;t:=(r->>'tenant_id')::uuid;
 select local_id into loc from gestlok_chat_private.sucursales where id=s;
 select id into strict h from gestlok_chat_private.whatsapp_premium_habilitaciones where tenant_id=t and local_id=loc and habilitada;
 pages:=gestlok_chat_private.wai_menu_paginas(s);
 if jsonb_array_length(pages)<>5 or pages is distinct from gestlok_chat_private.wai_menu_paginas(source) then raise exception '01 photos not inherited';end if;
 if not (select bool_and(gestlok_chat_private.wai_imagen_permitida(s,value->>'url')) from jsonb_array_elements(pages)) then raise exception '02 inherited images not permitted';end if;
 -- No real device/consent: synthetic pilot and test connector capability only, all rolled back.
 insert into gestlok_chat_private.wai_pilotos(habilitacion_id,sucursal_id,tester,creado_por) values(h,s,'+12025550189',u) returning * into p;
 insert into gestlok_chat_private.wai_sesiones(habilitacion_id,clave_hash,estado,senal_at,imagenes_at,opciones_at,salsas_at,multi_at,solicitada_at,wa_verificada_at) values(h,repeat('a',64),'conectado',now(),now(),now(),now(),now(),now()-interval '1 minute',now());
 update gestlok_chat_private.sucursales set turnos_chat='[]',acepta_retiro=true,acepta_envio=true,medios_pago_retiro=array['efectivo','transferencia'],medios_pago_envio=array['efectivo','transferencia'],demora_retiro='15-20 min',demora_envio='35-40 min',envio_costo=1000,pedido_minimo=0,datos_transferencia='Alias ficticio: demo.no-transferir',direccion='Dirección ficticia' where id=s;
 update gestlok_chat_private.wai_atencion_config set agente_activo=true,pedidos=true,bienvenida_auto=false where sucursal_id=s;
 if not gestlok_chat_private.wai_piloto_vigente(p) then raise exception '03 fixture pilot not eligible';end if;
   -- Tomorrow only, two turns. Today's clock cannot accidentally be open.
   update gestlok_chat_private.sucursales set dias_apertura=array[extract(isodow from (clock_timestamp() at time zone 'America/Argentina/Buenos_Aires')::date+1)::smallint],turnos_chat='[{"inicio":"11:00","fin":"14:40"},{"inicio":"19:00","fin":"23:15"}]' where id=s returning * into suc;
   apertura=(gestlok_chat_private.estado_atencion(suc)->>'proxima_apertura')::timestamptz;
   if apertura<=clock_timestamp() then raise exception 'Próxima apertura incorrecta';end if;
   update gestlok_chat_private.wai_sesiones set clave_hash=encode(sha256(convert_to(llave,'UTF8')),'hex') where habilitacion_id=h returning revision into rev;
   insert into gestlok_chat_private.wai_ciclos(hilo_id) values(p.id) returning id into ci;
   insert into gestlok_chat_private.wai_atencion_hilos(hilo_id,ciclo_id) values(p.id,ci);
   insert into gestlok_chat_private.wai_mensajes(piloto_id,direccion,texto,estado,evento,jid,origen) values(p.id,'entrada','Carta','recibido','qa-menu',jid,'wai') returning id into m;
   perform gestlok_chat_private.wai_ciclo_entrada(p,m,null);perform gestlok_chat_private.wai_agente_tick(p);
   if not exists(select 1 from gestlok_chat_private.wai_programaciones where ciclo_id=ci and estado='ofrecido' and wai_programaciones.apertura=qa.apertura) then raise exception 'No ofreció pedido programado: %',nuevo_slug;end if;
   if exists(select 1 from gestlok_chat_private.wai_menu_accesos where piloto_id=p.id) then raise exception 'Envió menú sin consentimiento';end if;
   select wm.id into voto_id from gestlok_chat_private.wai_mensajes wm join gestlok_chat_private.wai_programaciones z on z.pregunta_evento=wm.evento where wm.piloto_id=p.id and z.ciclo_id=ci;
   if voto_id is null then raise exception 'Falta pregunta';end if;
   update gestlok_chat_private.wai_mensajes set estado='aceptado',reservado_at=clock_timestamp(),wa_id='qa-programar-no' where id=voto_id;
   r:=gestlok_chat_private.wai_recibir_voto(p,jid,'qa-programar-no','programar_no');perform gestlok_chat_private.wai_agente_tick(p);
   if not exists(select 1 from gestlok_chat_private.wai_programaciones where ciclo_id=ci and estado='rechazado') then raise exception 'No procesó rechazo';end if;
   insert into gestlok_chat_private.wai_mensajes(piloto_id,direccion,texto,estado,evento,jid,origen) values(p.id,'entrada','Hola','recibido','qa-nuevo',jid,'wai') returning id into m;
   perform gestlok_chat_private.wai_ciclo_entrada(p,m,null);perform gestlok_chat_private.wai_agente_tick(p);
   select wm.id into voto_id from gestlok_chat_private.wai_mensajes wm join gestlok_chat_private.wai_programaciones z on z.pregunta_evento=wm.evento where wm.piloto_id=p.id and z.ciclo_id=ci;
   update gestlok_chat_private.wai_mensajes set estado='aceptado',reservado_at=clock_timestamp(),wa_id='qa-programar-si' where id=voto_id;
   r:=gestlok_chat_private.wai_recibir_voto(p,jid,'qa-programar-si','programar_si');perform gestlok_chat_private.wai_agente_tick(p);
   if not exists(select 1 from gestlok_chat_private.wai_programaciones where ciclo_id=ci and estado='aceptado') then raise exception 'No procesó aceptación';end if;
   select id into token from gestlok_chat_private.wai_menu_accesos where piloto_id=p.id;
   if token is null then raise exception 'No emitió acceso: %', nuevo_slug;end if;
   catalogo=public.gestlok_chat_wai_menu(token);
   if not coalesce((catalogo->>'ok')::boolean,false) or jsonb_array_length(catalogo->'productos')<20 or catalogo?'tester' then raise exception 'Carta incorrecta';end if;
   if coalesce((public.gestlok_chat_wai_menu(gen_random_uuid())->>'ok')::boolean,false) then raise exception 'Acceso ajeno';end if;
   select x into pack from jsonb_array_elements(catalogo->'productos') x where lower(x->>'nombre')='6 empanadas + 2 salsas';
   if pack is null then raise exception 'Falta el pack';end if;
   d=jsonb_build_object('lineas',jsonb_build_array(jsonb_build_object('id',pack->>'id','grupos','{"empanadas":{"big_burger":6},"salsas":{"cheddar":2}}'::jsonb,'salsas_extra','{}'::jsonb)),
      'total',(pack->>'precio')::numeric);
   r=public.gestlok_chat_wai_menu_preparar(token,jsonb_set(d,'{lineas,0,grupos,empanadas,big_burger}','5'));
   if (r->>'ok')::boolean then raise exception 'Aceptó 5 empanadas';end if;
   r=public.gestlok_chat_wai_menu_preparar(token,jsonb_set(d,'{total}','1'));
   if (r->>'ok')::boolean then raise exception 'Aceptó precio manipulado';end if;
   r=public.gestlok_chat_wai_menu_preparar(token,d);
   if not (r->>'ok')::boolean then raise exception 'No preparó pedido: %',r;end if;
   ref=(r->>'referencia')::uuid;
   if (public.gestlok_chat_wai_menu_preparar(token,d)->>'referencia')::uuid is distinct from ref then raise exception 'No es idempotente';end if;
   if exists(select 1 from gestlok_chat_private.wai_atencion_hilos where hilo_id=p.id and pendiente) then raise exception 'Confirmó antes de WhatsApp';end if;
   insert into gestlok_chat_private.wai_mensajes(piloto_id,direccion,texto,estado,evento,jid,origen) values(p.id,'entrada','Mi selección WAI '||ref,'recibido','qa-seleccion',jid,'wai') returning id into m;
   perform gestlok_chat_private.wai_ciclo_entrada(p,m,null);perform gestlok_chat_private.wai_agente_tick(p);
   select ficha into f from gestlok_chat_private.wai_atencion_hilos where hilo_id=p.id;
   if f->>'estado' is distinct from 'nombre' or f?'nombre' or f?'modalidad' or f?'pago' or exists(select 1 from gestlok_chat_private.wai_pedidos where hilo_id=p.id) then raise exception 'El menú no regresó al asistente: %',f;end if;
   foreach paso in array array['Cliente ficticio','Delivery','Calle Ejemplo 123 entre Calle A y Calle B','transferencia','Confirmar mi pedido'] loop
    n=n+1;
    insert into gestlok_chat_private.wai_mensajes(piloto_id,direccion,texto,estado,evento,jid,origen) values(p.id,'entrada',paso,'recibido','qa-datos:'||n,jid,'wai') returning id into m;
    perform gestlok_chat_private.wai_ciclo_entrada(p,m,null);perform gestlok_chat_private.wai_agente_tick(p);
   end loop;
   select ficha into f from gestlok_chat_private.wai_atencion_hilos where hilo_id=p.id;
   if f->>'estado' is distinct from 'pendiente' or (f->>'total')::numeric is distinct from (d->>'total')::numeric+1000 or f->>'demora' is distinct from '35-40 min' then raise exception 'Solicitud incompleta: %',f;end if;
   if f->'carrito'->0->'selecciones'->0->'valores'->0->>'id'<>'big_burger' or f->'carrito'->0->'selecciones'->1->'valores'->0->>'cantidad'<>'2' then raise exception 'Selecciones incorrectas';end if;
   if exists(select 1 from gestlok_chat_private.wai_pedidos where hilo_id=p.id) then raise exception 'Confirmó sin gerente';end if;
   if not public.gestlok_chat_wai_pedido(s,p.id,'transferencia',null,null,2,gen_random_uuid()) then raise exception 'Falla transferencia';end if;
   -- Only a new, authorized ordinary image is stored; a caption cannot
   -- trigger a payment or confirm the request.
   if public.gestlok_chat_wai_recibir_imagen(h,llave,rev,p.id,'12025550177@s.whatsapp.net','qa-photo-unauth',null,'image/png','iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aG4YAAAAASUVORK5CYII=') is not null then raise exception 'Aceptó remitente ajeno';end if;
   r=public.gestlok_chat_wai_recibir_imagen(h,llave,rev,p.id,jid,'qa-photo','Confirmar mi pedido','image/png','iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aG4YAAAAASUVORK5CYII=');
   if r->>'adjunto_estado'<>'imagen' then raise exception 'No guardó foto: %',r;end if;
   perform public.gestlok_chat_wai_recibir_imagen(h,llave,rev,p.id,jid,'qa-photo',null,null,null);
   select id into foto from gestlok_chat_private.wai_mensajes where piloto_id=p.id and evento='qa-photo';
   if (select count(*) from gestlok_chat_private.wai_mensajes where piloto_id=p.id and evento='qa-photo')<>1 then raise exception 'Duplicó foto';end if;
   if public.gestlok_chat_wai_adjunto_imagen(s,foto)->>'mime' is distinct from 'image/png' then raise exception 'No se puede ver foto';end if;
   otra:=source;
   begin
    if public.gestlok_chat_wai_adjunto_imagen(otra,foto) is not null then raise exception 'Foto cruzada entre sucursales';end if;
   exception when insufficient_privilege then null;
   end;
   if not exists(select 1 from jsonb_array_elements(public.gestlok_chat_wai_bandeja(s)->'chats') x cross join lateral jsonb_array_elements(x->'mensajes') y where y->>'id'=foto::text and y->>'adjunto_estado'='imagen' and not (y?'base64') and y->>'leido'='false') then raise exception 'No aparece imagen no leída en bandeja';end if;
   r=public.gestlok_chat_wai_recibir_imagen(h,llave,rev,p.id,jid,'qa-photo-invalid',null,'image/png','dGVzdA==');
   if r->>'adjunto_estado'<>'no_disponible' then raise exception 'Aceptó formato inválido';end if;
   if exists(select 1 from gestlok_chat_private.wai_pedidos where hilo_id=p.id) or (select ficha->>'estado' from gestlok_chat_private.wai_atencion_hilos where hilo_id=p.id)<>'pendiente' then raise exception 'La imagen cambió el pedido';end if;
   if (f->>'programado_para')::timestamptz is distinct from apertura then raise exception 'Perdió programación';end if;
   if not exists(select 1 from gestlok_chat_private.wai_mensajes where piloto_id=p.id and direccion='salida' and texto like '%Demora aproximada desde la apertura:%') then raise exception 'Falta demora programada';end if;
   bloqueado=false;
   begin
    perform public.gestlok_chat_wai_pedido(s,p.id,'aceptar',null,null,2,gen_random_uuid());
   exception when raise_exception then
    if sqlerrm not like 'Pedido programado:%' then raise;end if;
    bloqueado=true;
   end;
   if not bloqueado or exists(select 1 from gestlok_chat_private.wai_pedidos where hilo_id=p.id) then raise exception 'Aceptó pedido antes de apertura';end if;
   -- Simulate opening by moving only synthetic fixture to past and enabling manual schedule.
   update gestlok_chat_private.sucursales set turnos_chat='[]'::jsonb where id=s;
   update gestlok_chat_private.wai_atencion_hilos set ficha=jsonb_set(ficha,'{programado_para}',to_jsonb(clock_timestamp()-interval '1 minute')) where hilo_id=p.id;
   if not public.gestlok_chat_wai_pedido(s,p.id,'aceptar',null,null,2,gen_random_uuid()) then raise exception 'Falla aceptación humana al abrir';end if;
   select * into o from gestlok_chat_private.wai_pedidos where hilo_id=p.id;
   if o.id is null or o.ficha->>'total' is distinct from f->>'total' then raise exception 'Pedido no conservado';end if;
   if (public.gestlok_chat_wai_menu(token)->>'ok')::boolean then raise exception 'Acceso reutilizable';end if;

end $qa$;
select 'PASS: pedido programado, confirmación rechazada/aceptada, pack y salsas, pago y foto del cliente, prueba de seguridad y aceptación solo al abrir' as resultado;
rollback;