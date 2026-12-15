-- QA: creating either a direct sibling or an isolated franchise takes the saved
-- OFF value even while the original store has 10%. No data is retained.
do $qa$
declare src gestlok_chat_private.sucursales; t gestlok_chat_private.wai_plantillas_empresa; admin_id uuid; admin_email text; u uuid:=gen_random_uuid(); loc text:='qa-off-'||substr(replace(gen_random_uuid()::text,'-',''),1,10); x uuid; y uuid; r jsonb;
begin
 select tpl.* into strict t from gestlok_chat_private.wai_plantillas_empresa tpl join gestlok_chat_private.sucursales root on root.tenant_id=tpl.tenant_id and root.slug='mi-gusto-munro';
 select * into strict src from gestlok_chat_private.sucursales where id=t.fuente and tenant_id=t.tenant_id;
 select a.user_id,au.email into strict admin_id,admin_email from gestlok_platform.admins a join auth.users au on au.id=a.user_id where lower(au.email)='kmu15lopez@gmail.com';
 begin
  update gestlok_chat_private.sucursales set descuento_efectivo_pct=10 where id=src.id;
  update gestlok_chat_private.wai_plantillas_empresa set config=jsonb_set(config,'{descuento_efectivo_pct}','0'::jsonb) where tenant_id=src.tenant_id;
  insert into public.docs(tenant_id,col,id,data) values(src.tenant_id,'locales',loc,'{"nombre":"QA descuento"}');
  insert into gestlok_chat_private.sucursales(tenant_id,local_id,slug,nombre,prefijo) values(src.tenant_id,loc,loc,'QA descuento','QA') returning id into x;
  if (select descuento_efectivo_pct from gestlok_chat_private.sucursales where id=x)<>0 then raise exception 'Sibling inherited discount';end if;
  if coalesce((gestlok_chat_private.wai_autog_config(x)->>'descuento')::boolean,false) then raise exception 'Sibling toggle on';end if;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',admin_id,'email',admin_email,'role','authenticated')::text,true);
  insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,aud,role) values(u,loc||'@accesos.gestlok.invalid',now(),'{"gestlok_local_managed":true}','{}','authenticated','authenticated');
  r:=public.gestlok_chat_wai_admin_alta(src.tenant_id,u,loc,'QA descuento independiente '||loc,'Dueña QA',null,'wai','gastronomia');
  y:=(r->>'sucursal_id')::uuid;
  if y is null or (r->>'tenant_id')::uuid=src.tenant_id then raise exception 'No independent franchise';end if;
  if (select descuento_efectivo_pct from gestlok_chat_private.sucursales where id=y)<>0 then raise exception 'Franchise inherited discount';end if;
  if coalesce((gestlok_chat_private.wai_autog_config(y)->>'descuento')::boolean,false) then raise exception 'Franchise toggle on';end if;
  if (select count(*) from gestlok_chat_private.productos where sucursal_id=y)<>(select count(*) from gestlok_chat_private.productos where sucursal_id=src.id) then raise exception 'Catalog lost';end if;
  if exists(select 1 from gestlok_chat_private.sucursales where id=y and (activa or direccion<>'' or whatsapp_local<>'' or datos_transferencia<>'')) then raise exception 'Private settings leaked';end if;
  raise exception sqlstate 'ZX001' using message='rollback QA';
 exception when sqlstate 'ZX001' then null;
 end;
 if exists(select 1 from auth.users where id=u) or exists(select 1 from gestlok_chat_private.sucursales where slug=loc) then raise exception 'QA not rolled back';end if;
end $qa$;
select 'PASS: local directo y franquicia independiente sin descuento; origen conservado; carta y aislamiento verificados' as result;