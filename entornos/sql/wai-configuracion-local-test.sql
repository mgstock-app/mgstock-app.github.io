-- Prueba reversible del editor de carta y de los ajustes WAI, con responsable ficticio.
begin;
do $qa$
declare admin_id uuid; root uuid; source uuid; u uuid:=gen_random_uuid(); alias text:='qa-punta-'||substr(replace(gen_random_uuid()::text,'-',''),1,10); r jsonb; s uuid; t uuid; loc text; h uuid; p gestlok_chat_private.wai_pilotos; m uuid; poll uuid; pages jsonb; pagina jsonb; jid text:='12025550189@s.whatsapp.net'; token uuid; menu jsonb; item jsonb; oferta jsonb; grupo jsonb; grupos jsonb:='{}'; lineas jsonb; cart jsonb; total numeric; ficha jsonb; pid uuid; paso text; estado text; evt text; i int; opts jsonb; selected text; articulo uuid; source_qty boolean; nuevo_slug text; admin_email text;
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

 -- Authenticated owner adjusts their own bot and inherited visual card.
 perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'email',alias||'@accesos.gestlok.invalid','role','authenticated')::text,true);
 r:=public.gestlok_chat_wai_atencion_config(s);
 r:=public.gestlok_chat_wai_atencion_config(s,r||jsonb_build_object('pregunta','¿En qué podemos ayudarte? QA','bienvenida_auto',true,'seguimiento_min',3,'cierre_auto',true,'cierre_min',90));
 if r->>'pregunta' is distinct from '¿En qué podemos ayudarte? QA' or (r->>'seguimiento_min')::int<>3 or (r->>'cierre_min')::int<>90 then raise exception 'settings did not save';end if;
 r:=public.gestlok_chat_wai_carta_editor(s);
 if jsonb_array_length(r->'paginas')<>5 then raise exception 'editor missing inherited photos';end if;
 pagina:=r->'paginas'->0;
 r:=public.gestlok_chat_wai_carta_editor(s,pagina||jsonb_build_object('titulo','QA edición visual'));
 if not exists(select 1 from jsonb_array_elements(r->'paginas') v where v->>'clave'=pagina->>'clave' and v->>'titulo'='QA edición visual' and v->>'imagen_url'=pagina->>'imagen_url') then raise exception 'editor save invalid';end if;
 begin perform public.gestlok_chat_wai_carta_editor(s,pagina);raise exception 'stale version accepted';exception when raise_exception then if SQLERRM='stale version accepted' then raise;end if;end;
 begin perform public.gestlok_chat_wai_carta_editor(source);raise exception 'editor scope leaked';exception when insufficient_privilege then null;end;
 begin perform public.gestlok_chat_wai_atencion_config(source);raise exception 'config scope leaked';exception when insufficient_privilege then null;end;
 if pages is distinct from gestlok_chat_private.wai_menu_paginas(source) then raise exception 'editing local affected source';end if;
end $qa$;
select 'PASS: owner bot welcome, timings, closing, card editor, stale version, no cross-local edits' as resultado;
rollback;