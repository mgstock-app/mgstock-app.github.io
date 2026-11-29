-- QA de medios personalizados: ejecutar ÚNICAMENTE en Prueba/Testing. Todo se revierte;
-- no se usa una sesión de WhatsApp real. Las fichas devueltas son ficticias.
do $qa$
declare admin_id uuid; root uuid; source uuid; u uuid:=gen_random_uuid(); alias text:='qa-punta-'||substr(replace(gen_random_uuid()::text,'-',''),1,10); r jsonb; s uuid; t uuid; loc text; h uuid; p gestlok_chat_private.wai_pilotos; m uuid; poll uuid; pages jsonb; jid text:='12025550189@s.whatsapp.net'; token uuid; menu jsonb; item jsonb; grupo jsonb; lineas jsonb; total numeric; ficha jsonb; pid uuid; paso text; estado text; opts jsonb; admin_email text; caso integer; modo text; forma_pago text; destino text; celular text; bc jsonb; cycle uuid; prior_local uuid; prior_hilo uuid; pack jsonb; opciones_grupo jsonb; elegida jsonb; salsa jsonb; cantidad int; captured jsonb:='[]'; preexisting uuid[]; nombre_pago text; catalogo jsonb; invalido jsonb; vconfig jsonb; config_guardada jsonb; consulta jsonb; pago_poll uuid;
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
 insert into gestlok_chat_private.wai_sesiones(habilitacion_id,clave_hash,estado,senal_at,imagenes_at,opciones_at,salsas_at,multi_at,solicitada_at,wa_verificada_at,central_instancia) values(h,repeat('a',64),'conectado',now(),now(),now(),now(),now(),now()-interval '1 minute',now(),(select instancia from gestlok_chat_private.wai_servidor_central where vence_at>now()));
 update gestlok_chat_private.sucursales set turnos_chat='[]',acepta_retiro=true,acepta_envio=true,medios_pago_retiro=array['efectivo','transferencia'],medios_pago_envio=array['efectivo','transferencia'],demora_retiro='15-20 min',demora_envio='35-40 min',envio_costo=1000,pedido_minimo=0,datos_transferencia='Alias ficticio: demo.no-transferir',direccion='Dirección ficticia' where id=s;
 update gestlok_chat_private.wai_atencion_config set agente_activo=true,pedidos=true,bienvenida_auto=false where sucursal_id=s;
 -- Authorized owner edits only the local's WAI catalog; legacy Chat arrays stay intact.
 perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'email',alias||'@accesos.gestlok.invalid','role','authenticated')::text,true);
 vconfig:=public.gestlok_chat_panel_config(s);
 if not (vconfig->'wai_medios_pago'->'retiro' @> '[{"id":"efectivo","nombre":"Efectivo","activo":true},{"id":"transferencia","nombre":"Transferencia","activo":true}]') then raise exception 'Defaults changed';end if;
 catalogo:=case caso when 1 then '{"retiro":[{"id":"efectivo","nombre":"Contado","activo":true},{"id":"p_1234567890abcdef12345678","nombre":"Tarjeta regalo","activo":true}],"delivery":[{"id":"efectivo","nombre":"Efectivo","activo":true}]}'::jsonb else '{"retiro":[{"id":"efectivo","nombre":"Efectivo","activo":true}],"delivery":[{"id":"transferencia","nombre":"Transferencia bancaria","activo":true},{"id":"debito","nombre":"Tarjeta de débito","activo":false}]}'::jsonb end;
 invalido:=jsonb_set(catalogo,'{retiro}',catalogo->'retiro'||jsonb_build_array(catalogo->'retiro'->0));
 begin
  perform public.gestlok_chat_panel_config_guardar(s,jsonb_build_object('wai_medios_pago',invalido),(vconfig->>'version')::int);
  raise exception 'Duplicate accepted';
 exception when invalid_parameter_value then null;end;
 begin
  perform public.gestlok_chat_panel_config_guardar(source,jsonb_build_object('wai_medios_pago',catalogo),(vconfig->>'version')::int);
  raise exception 'Cross-local config accepted';
 exception when insufficient_privilege then null;end;
 r:=public.gestlok_chat_panel_config_guardar(s,jsonb_build_object('wai_medios_pago',catalogo),(vconfig->>'version')::int);
 if r->>'ok' is distinct from 'true' then raise exception 'Config save failed';end if;
 config_guardada:=public.gestlok_chat_panel_config(s);
 if config_guardada->'wai_medios_pago' is distinct from catalogo or config_guardada->'medios_pago_retiro' is distinct from vconfig->'medios_pago_retiro' or config_guardada->'medios_pago_envio' is distinct from vconfig->'medios_pago_envio' then raise exception 'Config readback or legacy isolation failed';end if;
 if prior_local is not null then
  begin perform public.gestlok_chat_panel_config(prior_local);raise exception 'Second owner read other local';exception when insufficient_privilege then null;end;
 end if;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',admin_id,'email',admin_email,'role','authenticated')::text,true);

 if not gestlok_chat_private.wai_piloto_vigente(p) then raise exception '03 fixture pilot not eligible';end if;
 -- Customer greets and sees the interactive options.
 insert into gestlok_chat_private.wai_mensajes(piloto_id,direccion,texto,estado,evento,jid,origen) values(p.id,'entrada','Hola','recibido','qa-hola',jid,'wai') returning id into m;
 perform gestlok_chat_private.wai_ciclo_entrada(p,m,null);perform gestlok_chat_private.wai_agente_tick(p);
 select id,interaccion->'opciones' into poll,opts from gestlok_chat_private.wai_mensajes where piloto_id=p.id and direccion='salida' and evento='agente:'||m and interaccion is not null;
 if poll is null or not exists(select 1 from jsonb_array_elements(opts) v where v->>'id'='pedido') or not exists(select 1 from jsonb_array_elements(opts) v where v->>'id'='catalogo' and v->>'label'='Ver carta con fotos') then raise exception '04 greeting missing order button: %',opts;end if;
 -- Customer opens interactive menu from the order button.
 insert into gestlok_chat_private.wai_mensajes(piloto_id,direccion,texto,estado,evento,jid,origen) values(p.id,'entrada','Hacer un pedido','recibido','qa-menu',jid,'wai') returning id into m;
 perform gestlok_chat_private.wai_ciclo_entrada(p,m,null);perform gestlok_chat_private.wai_agente_tick(p);
 select id into token from gestlok_chat_private.wai_menu_accesos where piloto_id=p.id and evento='agente:'||m;
 if token is null then raise exception '07 menu link missing';end if;
 menu:=public.gestlok_chat_wai_menu(token);
 if menu->>'ok'<>'true' or jsonb_array_length(menu->'paginas')<>5 or jsonb_array_length(menu->'productos')<20 then raise exception '08 live interactive menu missing';end if;
 select v into item from jsonb_array_elements(menu->'productos') v where coalesce((v->>'habilitado')::boolean,true) and coalesce((v->>'disponible')::boolean,true) and (v->>'precio')::numeric>0 and jsonb_array_length(v->'grupos')=0 and exists(select 1 from gestlok_chat_private.wai_menu_filas(s) ff where ff.producto_id=(v->>'id')::uuid and ff.visible) order by (v->>'precio')::numeric limit 1;
 if item is null then raise exception '09 no simple product';end if;
 total:=(item->>'precio')::numeric;
 lineas:=jsonb_build_array(jsonb_build_object('id',item->>'id','grupos','{}'::jsonb,'salsas_extra','{}'::jsonb));
 -- Second case includes a promotion with every mandatory group, one extra sauce, and a separate product.
 if caso=2 then
   select v into pack from jsonb_array_elements(menu->'productos') v
    where coalesce((v->>'habilitado')::boolean,true) and coalesce((v->>'disponible')::boolean,true)
      and v->>'nombre' ilike 'Pack%' and (v->>'salsa_precio')::numeric>0
      and exists(select 1 from jsonb_array_elements(v->'grupos') g where g->>'id'='salsas')
    order by (v->>'precio')::numeric limit 1;
   if pack is null then raise exception 'QA no pack with options and extra sauces';end if;
   total:=total+(pack->>'precio')::numeric;
   opciones_grupo:='{}'::jsonb;
   for grupo in select value from jsonb_array_elements(pack->'grupos') loop
     select v into elegida from jsonb_array_elements(grupo->'valores') v where coalesce((v->>'disponible')::boolean,true) order by coalesce((v->>'extra')::numeric,0), v->>'id' limit 1;
     if elegida is null then raise exception 'QA missing available option';end if;
     cantidad:=case when grupo->>'tipo'='cantidad' then (grupo->>'total')::int else 1 end;
     opciones_grupo:=opciones_grupo||jsonb_build_object(grupo->>'id',jsonb_build_object(elegida->>'id',cantidad));
     total:=total+cantidad*coalesce((elegida->>'extra')::numeric,0);
     if grupo->>'id'='salsas' then salsa:=elegida;end if;
   end loop;
   if salsa is null then raise exception 'QA missing sauce';end if;
   total:=total+(pack->>'salsa_precio')::numeric;
   lineas:=lineas||jsonb_build_array(jsonb_build_object('id',pack->>'id','grupos',opciones_grupo,'salsas_extra',jsonb_build_object(salsa->>'id',1)));
 end if;
 r:=public.gestlok_chat_wai_menu_preparar(token,jsonb_build_object('lineas',lineas,'total',total+1));
 if r->>'ok'<>'false' then raise exception '10 altered total accepted';end if;
 r:=public.gestlok_chat_wai_menu_preparar(token,jsonb_build_object('lineas',lineas,'total',total));
 if r->>'ok'<>'true' then raise exception '11 order selection failed: %',r;end if;
 insert into gestlok_chat_private.wai_mensajes(piloto_id,direccion,texto,estado,evento,jid,origen) values(p.id,'entrada','Mi selección WAI '||(r->>'referencia'),'recibido','qa-seleccion',jid,'wai') returning id into m;
 perform gestlok_chat_private.wai_ciclo_entrada(p,m,null);perform gestlok_chat_private.wai_agente_tick(p);
 select wh.ficha into ficha from gestlok_chat_private.wai_atencion_hilos wh where hilo_id=p.id;
 if ficha->>'estado' is distinct from 'nombre' then raise exception '12 contact name step missing: %',ficha->>'estado';end if;
 for paso in select unnest(case caso when 1 then array['Cliente Ficticio','Retiro en el local','Débito',nombre_pago,'Confirmar'] else array['Cliente Ficticio','Delivery','Calle Ficticia 123','Uno y Dos','Tarjeta de débito',nombre_pago,'Confirmar'] end) loop
  if paso=nombre_pago then
   select wm.id,wm.interaccion->'opciones' into pago_poll,opts from gestlok_chat_private.wai_mensajes wm join gestlok_chat_private.wai_atencion_hilos wh on wh.hilo_id=p.id and wm.evento=wh.ficha->>'espera' where wm.piloto_id=p.id and wm.direccion='salida';
   if not exists(select 1 from jsonb_array_elements(opts) v where v->>'id'='pay_'||forma_pago and v->>'label'=nombre_pago) or exists(select 1 from jsonb_array_elements(opts) v where v->>'id'='pay_debito') or (caso=1 and not exists(select 1 from jsonb_array_elements(opts) v where v->>'id'='pay_efectivo' and v->>'label'='Contado')) then raise exception 'Custom poll missing or disabled option leaked';end if;
   if (case when caso=1 then exists(select 1 from jsonb_array_elements(opts) v where v->>'id'='pay_transferencia') else exists(select 1 from jsonb_array_elements(opts) v where v->>'id'='pay_efectivo') end) then raise exception 'Removed method leaked';end if;
  end if;
  insert into gestlok_chat_private.wai_mensajes(piloto_id,direccion,texto,estado,evento,jid,origen) values(p.id,'entrada',paso,'recibido',case when paso=nombre_pago and caso=2 then 'agente-voto:'||pago_poll||':pay_'||forma_pago else 'qa-step-'||gen_random_uuid() end,jid,'wai') returning id into m;
  perform gestlok_chat_private.wai_ciclo_entrada(p,m,null);perform gestlok_chat_private.wai_agente_tick(p);
  select wh.ficha->>'estado' into estado from gestlok_chat_private.wai_atencion_hilos wh where hilo_id=p.id;
  raise notice 'QA paso % -> %',paso,estado;
 end loop;
 select wh.ficha into ficha from gestlok_chat_private.wai_atencion_hilos wh where hilo_id=p.id;
 if ficha->>'estado' is distinct from 'pendiente' then raise exception '13 checkout not pending, state %',ficha->>'estado';end if;
 if ficha->>'modalidad' is distinct from modo or ficha->>'pago' is distinct from forma_pago or ficha->>'pago_nombre' is distinct from nombre_pago or (ficha->>'total')::numeric is distinct from total+(case caso when 1 then 0 else 1000 end) then raise exception '13 total/modality/payment invalid';end if;
 if caso=2 then
  if jsonb_array_length(ficha->'carrito')<>2 or ficha->'carrito'->1->>'producto' is distinct from pack->>'nombre'
     or jsonb_array_length(ficha->'carrito'->1->'selecciones')<>jsonb_array_length(pack->'grupos')
     or jsonb_array_length(ficha->'carrito'->1->'extras')<>1
     or (ficha->'carrito'->1->'extras'->0->>'precio')::numeric is distinct from (pack->>'salsa_precio')::numeric
     or exists(select 1 from jsonb_array_elements(ficha->'carrito'->1->'selecciones') g
       where not exists(select 1 from jsonb_array_elements(pack->'grupos') pg where pg->>'nombre'=g->>'grupo' and
          (select coalesce(jsonb_object_agg(z->>'id',(z->>'cantidad')::int),'{}'::jsonb) from jsonb_array_elements(g->'valores') z)=opciones_grupo->(pg->>'id'))) then raise exception 'BOARD lost pack, quantities or extra sauce';end if;
 end if;
 if caso=2 and (ficha->>'direccion' is distinct from 'Calle Ficticia 123' or ficha->>'entrecalles' is distinct from 'Uno y Dos') then raise exception '13 delivery address invalid';end if;
 -- Manager account can accept, mark ready and resolve a complaint.
 perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'email',alias||'@accesos.gestlok.invalid','role','authenticated')::text,true);
 if gestlok_chat_private.wai_portal_nivel(s) is distinct from 'configurar' or gestlok_chat_private.wai_portal_nivel(source) is not null then raise exception '14 roles not isolated';end if;
 r:=public.gestlok_chat_wai_bandeja(s);
 select v into bc from jsonb_array_elements(r->'chats') v where v->>'id'=p.id::text;
 if bc is null or bc->>'pedido_pendiente' is distinct from 'true' or bc->'ficha'->>'estado' is distinct from 'pendiente' or bc->>'pedido_solicitado_at' is null or bc->>'ciclo_activo' is null then raise exception 'BOARD pending snapshot invalid';end if;
 if bc->>'cliente' is distinct from celular or bc->'ficha' is distinct from ficha or bc->'ficha'->>'nombre' is distinct from 'Cliente Ficticio' or jsonb_array_length(bc->'ficha'->'carrito')<1 then raise exception 'BOARD incomplete customer/order fields';end if;
 if prior_local is not null then
   begin
     perform public.gestlok_chat_wai_bandeja(prior_local);
     raise exception using errcode='ZX003',message='Cross-local access allowed';
   exception when insufficient_privilege then null;end;
   if exists(select 1 from jsonb_array_elements(r->'chats') x where x->>'id'=prior_hilo::text) then raise exception 'BOARD cross-local order leaked';end if;
 end if;
 prior_local:=s;prior_hilo:=p.id;
 captured:=captured||jsonb_build_array(jsonb_build_object('id',bc->'id','linea',bc->'linea','cliente',bc->'cliente','ciclo_activo',bc->'ciclo_activo','pedido_solicitado_at',bc->'pedido_solicitado_at','pedido_pendiente',bc->'pedido_pendiente','ficha',bc->'ficha','pedidos',bc->'pedidos','puede_responder',bc->'puede_responder','puede_operar_pedido',bc->'puede_operar_pedido','vence_at',bc->'vence_at','mensajes','[]'::jsonb));
 cycle:=(bc->>'ciclo_activo')::uuid;
 if not public.gestlok_chat_wai_pedido(s,p.id,'aceptar',null,null,null,gen_random_uuid()) then raise exception '15 local cannot accept';end if;
 select id into strict pid from gestlok_chat_private.wai_pedidos where hilo_id=p.id and wai_pedidos.estado='preparacion';
 r:=public.gestlok_chat_wai_bandeja(s);select v into bc from jsonb_array_elements(r->'chats') v where v->>'id'=p.id::text;
 if bc->>'pedido_pendiente' is distinct from 'false' or bc->'pedidos'->0->>'estado' is distinct from 'preparacion' or bc->'pedidos'->0->>'ciclo_id' is distinct from cycle::text or bc->'pedidos'->0->>'id' is distinct from pid::text then raise exception 'BOARD preparation snapshot invalid';end if;
 if bc->'pedidos'->0->'ficha' is distinct from (ficha||'{"estado":"confirmado"}'::jsonb) then raise exception 'BOARD lost details in preparation';end if;
 -- A rename after acceptance must never rewrite the historical order snapshot.
 config_guardada:=public.gestlok_chat_panel_config(s);
 catalogo:=jsonb_set(catalogo,case caso when 1 then '{retiro,1,nombre}'::text[] else '{delivery,0,nombre}'::text[] end,to_jsonb('Nombre nuevo'::text));
 perform public.gestlok_chat_panel_config_guardar(s,jsonb_build_object('wai_medios_pago',catalogo),(config_guardada->>'version')::int);
 if caso=2 then
  if not public.gestlok_chat_wai_pedido(s,p.id,'transferencia',pid,null,null,gen_random_uuid()) then raise exception '15 transfer failed';end if;
  if not exists(select 1 from gestlok_chat_private.wai_mensajes where piloto_id=p.id and texto like '%demo.no-transferir%') then raise exception '15 transfer details missing';end if;
 end if;
 if not public.gestlok_chat_wai_pedido(s,p.id,'listo',pid,null,null,gen_random_uuid()) then raise exception '16 ready update failed';end if;
 if not exists(select 1 from gestlok_chat_private.wai_pedidos where id=pid and wai_pedidos.estado=(case caso when 1 then 'listo' else 'en_camino' end)) then raise exception '16 ready state missing';end if;
 if not exists(select 1 from gestlok_chat_private.wai_mensajes wm where wm.piloto_id=p.id and wm.evento='pedido:'||pid||(case caso when 1 then ':listo' else ':en_camino' end) and wm.texto ilike (case caso when 1 then '%listo para retirar%' else '%en camino%' end)) then raise exception '17 ready message missing';end if;
 r:=public.gestlok_chat_wai_bandeja(s);select v into bc from jsonb_array_elements(r->'chats') v where v->>'id'=p.id::text;
 if bc->'pedidos'->0->>'estado' is distinct from (case caso when 1 then 'listo' else 'en_camino' end) then raise exception 'BOARD ready snapshot invalid';end if;
 if bc->'pedidos'->0->'ficha' is distinct from (ficha||'{"estado":"confirmado"}'::jsonb) then raise exception 'BOARD lost details in ready';end if;
 if not exists(select 1 from jsonb_array_elements(bc->'mensajes') v where v->>'evento'='pedido:'||pid||(case caso when 1 then ':listo' else ':en_camino' end)) then raise exception 'BOARD message snapshot missing';end if;
 -- Customer complaint remains tied to this order and requires human resolution.
 insert into gestlok_chat_private.wai_mensajes(piloto_id,direccion,texto,estado,evento,jid,origen) values(p.id,'entrada','Mi pedido llegó frío','recibido','qa-complaint',jid,'wai') returning id into m;
 if not gestlok_chat_private.wai_postventa_texto(p,m,'Mi pedido llegó frío') then raise exception '18 complaint not captured';end if;
 if not exists(select 1 from gestlok_chat_private.wai_pedidos o where o.id=pid and o.valoracion='problema' and o.detalle is not null) then raise exception '18 complaint missing';end if;
 if not exists(select 1 from gestlok_chat_private.wai_atencion_hilos wh where wh.hilo_id=p.id and wh.manual and wh.pendiente) then raise exception '19 handoff missing';end if;
 if not public.gestlok_chat_wai_pedido(s,p.id,'resolver',pid,null,null,gen_random_uuid()) then raise exception '20 complaint resolution failed';end if;
 end loop;
 raise exception using errcode='ZX001',message='Rollback exitoso de todos los datos ficticios';
 exception when sqlstate 'ZX001' then null;end;
 perform set_config('qa.wai_board_ficticio',captured::text,true);
end $qa$;
select 'PASS: medios personalizados, opción retirada/desactivada, voto y texto, cobro por sucursal, transferencia y nombre histórico. Todo revertido.' as resultado;
