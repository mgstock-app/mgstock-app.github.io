begin;
-- Read-only additions to the existing authorized inbox snapshot; no new data or rights.
do $patch$
declare d text; original text;
begin
 select pg_get_functiondef('public.gestlok_chat_wai_bandeja(uuid,text,uuid,text,text)'::regprocedure) into d;
 original:=d;
 if strpos(d,$new$'pedido_solicitado_at',(select wh.pedido_solicitado_at from gestlok_chat_private.wai_atencion_hilos wh where wh.hilo_id=d.id),$new$)=0 then
  if strpos(d,$old$'pedido_pendiente',exists(select 1 from gestlok_chat_private.wai_atencion_hilos wh where wh.hilo_id=d.id and wh.pedido_solicitado_at is not null),$old$)=0 then raise exception 'Unexpected wai_bandeja pending projection';end if;
  d:=replace(d,$old$'pedido_pendiente',exists(select 1 from gestlok_chat_private.wai_atencion_hilos wh where wh.hilo_id=d.id and wh.pedido_solicitado_at is not null),$old$,$new$'pedido_pendiente',exists(select 1 from gestlok_chat_private.wai_atencion_hilos wh where wh.hilo_id=d.id and wh.pedido_solicitado_at is not null),
   'pedido_solicitado_at',(select wh.pedido_solicitado_at from gestlok_chat_private.wai_atencion_hilos wh where wh.hilo_id=d.id),$new$);
 end if;
 if strpos(d,$new$'id',o.id,'ciclo_id',o.ciclo_id,'ficha',o.ficha,$new$)=0 then
  if strpos(d,$old$'id',o.id,'ficha',o.ficha,$old$)=0 then raise exception 'Unexpected wai_bandeja order projection';end if;
  d:=replace(d,$old$'id',o.id,'ficha',o.ficha,$old$,$new$'id',o.id,'ciclo_id',o.ciclo_id,'ficha',o.ficha,$new$);
 end if;
 if d is distinct from original then execute d;end if;
end $patch$;

do $qa$
declare admin_id uuid; root uuid; source uuid; u uuid:=gen_random_uuid(); alias text:='qa-punta-'||substr(replace(gen_random_uuid()::text,'-',''),1,10); r jsonb; s uuid; t uuid; loc text; h uuid; p gestlok_chat_private.wai_pilotos; m uuid; poll uuid; pages jsonb; pagina jsonb; jid text:='12025550189@s.whatsapp.net'; token uuid; menu jsonb; item jsonb; oferta jsonb; grupo jsonb; grupos jsonb:='{}'; lineas jsonb; cart jsonb; total numeric; ficha jsonb; pid uuid; paso text; estado text; evt text; i int; opts jsonb; selected text; articulo uuid; source_qty boolean; nuevo_slug text; admin_email text; caso integer; modo text; forma_pago text; destino text; celular text; bc jsonb; cycle uuid;
begin
 for caso in 1..2 loop
 u:=gen_random_uuid(); alias:='qa-punta-'||substr(replace(gen_random_uuid()::text,'-',''),1,10);
 modo:=case caso when 1 then 'retiro' else 'delivery' end; forma_pago:=case caso when 1 then 'efectivo' else 'transferencia' end; destino:=case caso when 1 then '+12025550188' else '+12025550187' end; celular:='+12025550189';
 select a.user_id,au.email into strict admin_id,admin_email from gestlok_platform.admins a join auth.users au on au.id=a.user_id order by au.id limit 1;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',admin_id,'email',admin_email,'role','authenticated')::text,true);
 select tenant_id,fuente into root,source from gestlok_chat_private.wai_plantillas_empresa where fuente=(select id from gestlok_chat_private.sucursales where slug='mi-gusto-munro');
 insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,aud,role) values(u,alias||'@accesos.gestlok.invalid',now(),'{"gestlok_local_managed":true}','{}','authenticated','authenticated');
 r:=public.gestlok_chat_wai_admin_alta(root,u,alias,'QA recorrido '||alias,'Responsable ficticio',destino,'wai','gastronomia');
 s:=(r->>'sucursal_id')::uuid;t:=(r->>'tenant_id')::uuid;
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
 insert into gestlok_chat_private.wai_pilotos(habilitacion_id,sucursal_id,tester,creado_por,entrada_automatica) values(h,s,'+12025550189',u,true) returning * into p;
 insert into gestlok_chat_private.wai_sesiones(habilitacion_id,clave_hash,estado,senal_at,imagenes_at,opciones_at,salsas_at,multi_at,solicitada_at,wa_verificada_at,central_instancia) values(h,repeat('a',64),'conectado',now(),now(),now(),now(),now(),now()-interval '1 minute',now(),(select instancia from gestlok_chat_private.wai_servidor_central where vence_at>now()));
 update gestlok_chat_private.sucursales set turnos_chat='[]',acepta_retiro=true,acepta_envio=true,medios_pago_retiro=array['efectivo','transferencia'],medios_pago_envio=array['efectivo','transferencia'],demora_retiro='15-20 min',demora_envio='35-40 min',envio_costo=1000,pedido_minimo=0,datos_transferencia='Alias ficticio: demo.no-transferir',direccion='Dirección ficticia' where id=s;
 update gestlok_chat_private.wai_atencion_config set agente_activo=true,pedidos=true,bienvenida_auto=false where sucursal_id=s;
 if not gestlok_chat_private.wai_piloto_vigente(p) then raise exception '03 fixture pilot not eligible';end if;
 -- Customer greets and sees the interactive options.
 insert into gestlok_chat_private.wai_mensajes(piloto_id,direccion,texto,estado,evento,jid,origen) values(p.id,'entrada','Hola','recibido','qa-hola',jid,'wai') returning id into m;
 perform gestlok_chat_private.wai_ciclo_entrada(p,m,null);perform gestlok_chat_private.wai_agente_tick(p);
 select id,interaccion->'opciones' into poll,opts from gestlok_chat_private.wai_mensajes where piloto_id=p.id and direccion='salida' and evento='agente:'||m and interaccion is not null;
 if poll is null or not exists(select 1 from jsonb_array_elements(opts) v where v->>'id'='pedido') or not exists(select 1 from jsonb_array_elements(opts) v where v->>'id'='catalogo' and v->>'label'='Ver carta con fotos') then raise exception '04 greeting missing order button: %',opts;end if;
 -- Use the actual welcome button to open the categories instead of requiring a typed phrase.
 evt:='QA'||replace(gen_random_uuid()::text,'-','');
 update gestlok_chat_private.wai_mensajes set estado='aceptado',wa_id=evt,reservado_at=clock_timestamp() where id=poll;
 r:=gestlok_chat_private.wai_recibir_voto(p,jid,evt,'catalogo');
 if r->>'cerrada' is distinct from 'true' then raise exception '04 catalog vote failed %',r;end if;
 select id into m from gestlok_chat_private.wai_mensajes where piloto_id=p.id and evento='agente-voto:'||poll||':catalogo';
 perform gestlok_chat_private.wai_agente_tick(p);
 if not exists(select 1 from gestlok_chat_private.wai_mensajes wm where wm.piloto_id=p.id and wm.evento='agente:'||m and jsonb_array_length(wm.interaccion->'opciones')=5) then raise exception '04 catalog button did not open photo categories';end if;
 -- Ask for promotions and vote on each category with a separate real test poll.
 for pagina in select value from jsonb_array_elements(pages) loop
  insert into gestlok_chat_private.wai_mensajes(piloto_id,direccion,texto,estado,evento,jid,origen,creado_at) values(p.id,'entrada','promociones','recibido','qa-promos-'||gen_random_uuid(),jid,'wai',clock_timestamp()) returning id into m;
  perform gestlok_chat_private.wai_ciclo_entrada(p,m,null);perform gestlok_chat_private.wai_agente_tick(p);
  select id,interaccion->'opciones' into poll,opts from gestlok_chat_private.wai_mensajes where piloto_id=p.id and direccion='salida' and evento='agente:'||m and interaccion is not null;
  if jsonb_array_length(opts) is distinct from 5 then raise exception '05 photo category buttons missing: %',opts;end if;
  evt:='QA'||replace(gen_random_uuid()::text,'-','');
  update gestlok_chat_private.wai_mensajes set estado='aceptado',wa_id=evt,reservado_at=clock_timestamp() where id=poll;
  r:=gestlok_chat_private.wai_recibir_voto(p,jid,evt,pagina->>'id');
  if r->>'cerrada' is distinct from 'true' then raise exception '05 valid vote not processed %',r;end if;
  select id into m from gestlok_chat_private.wai_mensajes where piloto_id=p.id and evento='agente-voto:'||poll||':'||(pagina->>'id');
  perform gestlok_chat_private.wai_agente_tick(p);
  if not exists(select 1 from gestlok_chat_private.wai_mensajes where piloto_id=p.id and evento='agente:'||m and imagen_url=pagina->>'url' and jsonb_array_length(continuar_carta)>0) then raise exception '06 photo missing for %',pagina->>'label';end if;
  r:=gestlok_chat_private.wai_recibir_voto(p,jid,evt,(pages->0)->>'id');
  if r->>'ignorada' is distinct from 'true' then raise exception '06 repeat vote not closed';end if;
 end loop;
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
 -- Test portal, stock controls and public menu using the newly created manager only.
 perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'email',alias||'@accesos.gestlok.invalid','role','authenticated')::text,true);
 r:=public.gestlok_chat_wai_portal_inicio();
 if jsonb_array_length(r->'locales')<>1 or r->'locales'->0->>'id' is distinct from s::text or r->'locales'->0->>'nivel' is distinct from 'configurar' then raise exception '09 portal scope invalid';end if;
 select f.id into strict articulo from gestlok_chat_private.wai_menu_filas(s) f where f.producto_id=(item->>'id')::uuid and f.visible;
 select f.disponible into source_qty from gestlok_chat_private.wai_menu_filas(source) f join gestlok_chat_private.wai_menu_articulos orig on orig.id=f.id join gestlok_chat_private.wai_menu_articulos copia on copia.id=articulo and copia.clave=orig.clave;
 r:=public.gestlok_chat_wai_menu_ajustes(s,'stock',jsonb_build_object('id',articulo,'disponible',false));
 if not exists(select 1 from jsonb_array_elements(public.gestlok_chat_wai_menu(token)->'productos') v where v->>'id'=item->>'id' and (v->>'disponible')::boolean=false) then raise exception '09 sold-out item not visible as unavailable';end if;
 r:=public.gestlok_chat_wai_menu_preparar(token,jsonb_build_object('lineas',lineas,'total',total));
 if r->>'ok'<>'false' then raise exception '09 sold-out item accepted';end if;
 if source_qty is distinct from (select f.disponible from gestlok_chat_private.wai_menu_filas(source) f join gestlok_chat_private.wai_menu_articulos orig on orig.id=f.id join gestlok_chat_private.wai_menu_articulos copia on copia.id=articulo and copia.clave=orig.clave) then raise exception '09 stock leaked to source';end if;
 perform public.gestlok_chat_wai_menu_ajustes(s,'stock',jsonb_build_object('id',articulo,'disponible',true));
 perform set_config('request.jwt.claims',jsonb_build_object('sub',admin_id,'email',admin_email,'role','authenticated')::text,true);
 r:=public.gestlok_chat_wai_menu_preparar(token,jsonb_build_object('lineas',lineas,'total',total+1));
 if r->>'ok'<>'false' then raise exception '10 altered total accepted';end if;
 r:=public.gestlok_chat_wai_menu_preparar(token,jsonb_build_object('lineas',lineas,'total',total));
 if r->>'ok'<>'true' then raise exception '11 order selection failed: %',r;end if;
 insert into gestlok_chat_private.wai_mensajes(piloto_id,direccion,texto,estado,evento,jid,origen) values(p.id,'entrada','Mi selección WAI '||(r->>'referencia'),'recibido','qa-seleccion',jid,'wai') returning id into m;
 perform gestlok_chat_private.wai_ciclo_entrada(p,m,null);perform gestlok_chat_private.wai_agente_tick(p);
 select wh.ficha into ficha from gestlok_chat_private.wai_atencion_hilos wh where hilo_id=p.id;
 if ficha->>'estado' is distinct from 'nombre' then raise exception '12 contact name step missing: %',ficha->>'estado';end if;
 for paso in select unnest(case caso when 1 then array['Cliente Ficticio','Retiro en el local','Efectivo','Confirmar'] else array['Cliente Ficticio','Delivery','Calle Ficticia 123','Uno y Dos','Transferencia','Confirmar'] end) loop
  insert into gestlok_chat_private.wai_mensajes(piloto_id,direccion,texto,estado,evento,jid,origen) values(p.id,'entrada',paso,'recibido','qa-step-'||gen_random_uuid(),jid,'wai') returning id into m;
  perform gestlok_chat_private.wai_ciclo_entrada(p,m,null);perform gestlok_chat_private.wai_agente_tick(p);
  select wh.ficha->>'estado' into estado from gestlok_chat_private.wai_atencion_hilos wh where hilo_id=p.id;
  raise notice 'QA paso % -> %',paso,estado;
 end loop;
 select wh.ficha into ficha from gestlok_chat_private.wai_atencion_hilos wh where hilo_id=p.id;
 if ficha->>'estado' is distinct from 'pendiente' then raise exception '13 checkout not pending, state %',ficha->>'estado';end if;
 if ficha->>'modalidad' is distinct from modo or ficha->>'pago' is distinct from forma_pago or (ficha->>'total')::numeric is distinct from total+(case caso when 1 then 0 else 1000 end) then raise exception '13 total/modality/payment invalid';end if;
 if caso=2 and (ficha->>'direccion' is distinct from 'Calle Ficticia 123' or ficha->>'entrecalles' is distinct from 'Uno y Dos') then raise exception '13 delivery address invalid';end if;
 -- Manager account can accept, mark ready and resolve a complaint.
 perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'email',alias||'@accesos.gestlok.invalid','role','authenticated')::text,true);
 if gestlok_chat_private.wai_portal_nivel(s) is distinct from 'configurar' or gestlok_chat_private.wai_portal_nivel(source) is not null then raise exception '14 roles not isolated';end if;
 r:=public.gestlok_chat_wai_bandeja(s);
 select v into bc from jsonb_array_elements(r->'chats') v where v->>'id'=p.id::text;
 if bc is null or bc->>'pedido_pendiente' is distinct from 'true' or bc->'ficha'->>'estado' is distinct from 'pendiente' or bc->>'pedido_solicitado_at' is null or bc->>'ciclo_activo' is null then raise exception 'BOARD pending snapshot invalid';end if;
 cycle:=(bc->>'ciclo_activo')::uuid;
 if not public.gestlok_chat_wai_pedido(s,p.id,'aceptar',null,null,null,gen_random_uuid()) then raise exception '15 local cannot accept';end if;
 select id into strict pid from gestlok_chat_private.wai_pedidos where hilo_id=p.id and wai_pedidos.estado='preparacion';
 r:=public.gestlok_chat_wai_bandeja(s);select v into bc from jsonb_array_elements(r->'chats') v where v->>'id'=p.id::text;
 if bc->>'pedido_pendiente' is distinct from 'false' or bc->'pedidos'->0->>'estado' is distinct from 'preparacion' or bc->'pedidos'->0->>'ciclo_id' is distinct from cycle::text or bc->'pedidos'->0->>'id' is distinct from pid::text then raise exception 'BOARD preparation snapshot invalid';end if;
 if caso=2 then
  if not public.gestlok_chat_wai_pedido(s,p.id,'transferencia',pid,null,null,gen_random_uuid()) then raise exception '15 transfer failed';end if;
  if not exists(select 1 from gestlok_chat_private.wai_mensajes where piloto_id=p.id and texto like '%demo.no-transferir%') then raise exception '15 transfer details missing';end if;
 end if;
 if not public.gestlok_chat_wai_pedido(s,p.id,'listo',pid,null,null,gen_random_uuid()) then raise exception '16 ready update failed';end if;
 if not exists(select 1 from gestlok_chat_private.wai_pedidos where id=pid and wai_pedidos.estado=(case caso when 1 then 'listo' else 'en_camino' end)) then raise exception '16 ready state missing';end if;
 if not exists(select 1 from gestlok_chat_private.wai_mensajes wm where wm.piloto_id=p.id and wm.evento='pedido:'||pid||(case caso when 1 then ':listo' else ':en_camino' end) and wm.texto ilike (case caso when 1 then '%listo para retirar%' else '%en camino%' end)) then raise exception '17 ready message missing';end if;
 r:=public.gestlok_chat_wai_bandeja(s);select v into bc from jsonb_array_elements(r->'chats') v where v->>'id'=p.id::text;
 if bc->'pedidos'->0->>'estado' is distinct from (case caso when 1 then 'listo' else 'en_camino' end) then raise exception 'BOARD ready snapshot invalid';end if;
 if not exists(select 1 from jsonb_array_elements(bc->'mensajes') v where v->>'evento'='pedido:'||pid||(case caso when 1 then ':listo' else ':en_camino' end)) then raise exception 'BOARD message snapshot missing';end if;
 -- Customer complaint remains tied to this order and requires human resolution.
 insert into gestlok_chat_private.wai_mensajes(piloto_id,direccion,texto,estado,evento,jid,origen) values(p.id,'entrada','Mi pedido llegó frío','recibido','qa-complaint',jid,'wai') returning id into m;
 if not gestlok_chat_private.wai_postventa_texto(p,m,'Mi pedido llegó frío') then raise exception '18 complaint not captured';end if;
 if not exists(select 1 from gestlok_chat_private.wai_pedidos o where o.id=pid and o.valoracion='problema' and o.detalle is not null) then raise exception '18 complaint missing';end if;
 if not exists(select 1 from gestlok_chat_private.wai_atencion_hilos wh where wh.hilo_id=p.id and wh.manual and wh.pendiente) then raise exception '19 handoff missing';end if;
 if not public.gestlok_chat_wai_pedido(s,p.id,'resolver',pid,null,null,gen_random_uuid()) then raise exception '20 complaint resolution failed';end if;
 end loop;
end $qa$;
select 'PASS: tablero pendiente, preparación, listo/en camino y aviso, botón de bienvenida, alta, cinco fotos nativas por botón, menú, precios, stock aislado, agotados, total adulterado rechazado, selección, datos de cliente, retiro, efectivo, delivery, transferencia, costo de envío, confirmación, panel local aislado, preparación, listo/en camino, aviso, reclamo, atención manual y resolución' as resultado;
rollback;