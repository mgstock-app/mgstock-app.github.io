-- Prueba reversible en Prueba, sin enviar WhatsApp ni registrar datos reales.
begin;
do $$
declare admin_id uuid; marca uuid; source uuid; draft uuid; s uuid; t uuid; u uuid:=gen_random_uuid(); u2 uuid:=gen_random_uuid(); r jsonb; src_count int; cat_count int; pages int; uuid_slug text:=substr(replace(gen_random_uuid()::text,'-',''),1,10); alias text; alias2 text; datos jsonb; articulo uuid; precio_previo numeric; preparado jsonb; producto uuid;
begin
 select a.user_id into admin_id from gestlok_platform.admins a join auth.users au on au.id=a.user_id where lower(au.email)='kmu15lopez@gmail.com';
 if admin_id is null then raise exception 'admin missing';end if;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',admin_id,'email','kmu15lopez@gmail.com','role','authenticated')::text,true);
 select p.tenant_id,p.fuente into marca,source from gestlok_chat_private.wai_plantillas_empresa p limit 1;
 if marca is null then raise exception 'template missing';end if;
 select count(*) into src_count from gestlok_chat_private.productos where sucursal_id=source;
 select count(*) into cat_count from gestlok_chat_private.wai_menu_articulos where tenant_id=marca;
 select count(*) into pages from gestlok_chat_private.wai_carta_paginas where sucursal_id=source;
 alias:='qa-wai-'||uuid_slug;alias2:='qa-wai-a-'||uuid_slug;
 insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,aud,role)
 values(u,alias||'@accesos.gestlok.invalid',now(),'{"gestlok_local_managed":true}','{}','authenticated','authenticated'),
 (u2,alias2||'@accesos.gestlok.invalid',now(),'{"gestlok_local_managed":true}','{}','authenticated','authenticated');
 r:=public.gestlok_chat_wai_admin_empresas('crear','QA Empresa '||uuid_slug,'cafeteria');
 draft:=(r->>'company_id')::uuid;
 if not exists(select 1 from jsonb_array_elements(public.gestlok_chat_wai_admin_empresas()) x where x->>'root'=draft::text and x->>'nueva'='true') then raise exception 'empty company missing';end if;
 begin perform public.gestlok_chat_wai_admin_alta(draft,u2,alias2,'QA primer local','Dueña prueba','123','wai','cafeteria');raise exception 'invalid phone accepted';exception when invalid_parameter_value then null;end;
 r:=public.gestlok_chat_wai_admin_alta(draft,u2,alias2,'QA primer local','Dueña prueba',null,'wai','cafeteria');
 if not exists(select 1 from jsonb_array_elements(public.gestlok_chat_local_account_admin('listar')) x where x->>'user_id'=u2::text and x->>'numero' is null and x->>'enabled'='true') then raise exception 'account without phone failed';end if;
 if exists(select 1 from gestlok_chat_private.whatsapp_premium_habilitaciones h join gestlok_chat_private.sucursales su on h.tenant_id=su.tenant_id and h.local_id=su.local_id where su.id=(r->>'sucursal_id')::uuid) then raise exception 'unexpected phone assignment';end if;
 if r->>'ok'<>'true' or r->>'company_id'=draft::text then raise exception 'first local failed';end if;
 if exists(select 1 from jsonb_array_elements(public.gestlok_chat_wai_admin_empresas()) x where x->>'root'=draft::text) then raise exception 'draft duplicated';end if;
 r:=public.gestlok_chat_wai_admin_alta(marca,u,alias,'QA sucursal '||uuid_slug,'Dueña prueba','+12025550108','wai','gastronomia');
 s:=(r->>'sucursal_id')::uuid;t:=(r->>'tenant_id')::uuid;
 if t=marca or r->>'company_id'<>marca::text then raise exception 'tenant isolation failed';end if;
 if (select count(*) from gestlok_chat_private.productos where sucursal_id=s)<>src_count then raise exception 'products mismatch: % vs %',(select count(*) from gestlok_chat_private.productos where sucursal_id=s),src_count;end if;
 if (select count(*) from gestlok_chat_private.wai_menu_articulos where tenant_id=t)<>cat_count then raise exception 'menu metadata mismatch';end if;
 if (select count(*) from gestlok_chat_private.wai_carta_paginas where sucursal_id=s)<>pages then raise exception 'pages mismatch';end if;
 if (select demora_retiro from gestlok_chat_private.sucursales where id=s) is distinct from (select demora_retiro from gestlok_chat_private.sucursales where id=source) then raise exception 'delay mismatch';end if;
 if exists(select 1 from gestlok_chat_private.sucursales where id=s and (activa or direccion<>'' or datos_transferencia<>'')) then raise exception 'private settings copied';end if;
 if not exists(select 1 from jsonb_array_elements(public.gestlok_chat_wai_admin_organizacion()) x where x->>'tenant'=t::text and x->>'responsable'='Dueña prueba') then raise exception 'owner missing';end if;
 if not exists(select 1 from jsonb_array_elements(public.gestlok_chat_local_account_admin('listar')) x where x->>'user_id'=u::text and x->>'numero'='+12025550108') then raise exception 'phone/account mismatch';end if;
 -- Use the active trial branch for price editing; the template source can be a disabled WAI line.
 select id into source from gestlok_chat_private.sucursales where slug='mi-gusto-torcuato';
 -- A price with no printed photo can be saved without manufacturing images.
 select f.id,f.precio into articulo,precio_previo from gestlok_chat_private.wai_menu_filas(source) f
 where f.visible and f.grupo_id is null and f.precio>0 and f.nombre ilike 'Coca Cola%' and jsonb_array_length(gestlok_chat_private.wai_precio_fotos(marca,source,f.id,f.precio,'empresa'))=0 limit 1;
 if articulo is null then raise exception 'No test product without photo';end if;
 preparado:=public.gestlok_chat_wai_precios(source,'preparar',jsonb_build_object('id',articulo,'precio',precio_previo+1,'alcance','empresa'));
 perform public.gestlok_chat_wai_precios(source,'guardar',jsonb_build_object('id',articulo,'precio',precio_previo+1,'alcance','empresa','version',preparado->>'version','fotos','[]'::jsonb));
 if not exists(select 1 from gestlok_chat_private.wai_menu_filas(s) f join gestlok_chat_private.wai_menu_articulos a on a.id=f.id join gestlok_chat_private.wai_menu_articulos orig on orig.id=articulo and orig.clave=a.clave where f.precio=precio_previo+1) then raise exception 'company-wide price failed';end if;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'email',alias||'@accesos.gestlok.invalid','role','authenticated')::text,true);
 if gestlok_chat_private.wai_portal_nivel(s) is distinct from 'configurar' or gestlok_chat_private.nivel(source) is not null then raise exception 'scope failed';end if;
 begin perform public.gestlok_chat_wai_admin_empresas('crear','No autorizado','gastronomia');raise exception 'admin leak';exception when insufficient_privilege then null;end;
 begin perform public.gestlok_chat_wai_admin_alta(marca,u,alias,'No autorizado','Prueba','+12025550107','wai','gastronomia');raise exception 'admin leak';exception when insufficient_privilege then null;end;
end$$;
select 'PASS: empresa vacía, primer local, sucursal de marca, catálogo, carta, demora, dueño, acceso y permisos' result;
rollback;

