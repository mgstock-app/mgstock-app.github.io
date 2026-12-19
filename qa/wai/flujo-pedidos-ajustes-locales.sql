-- Solo Prueba/Testing; cuentas ficticias y rollback externo.
do $qa$
declare m uuid; t uuid; a uuid; u uuid:=gen_random_uuid(); v uuid:=gen_random_uuid();
 correo text:='qa-'||u||'@accesos.gestlok.invalid';
 otro text:='qa-'||v||'@accesos.gestlok.invalid';
 r jsonb; texto_base text; url_base text;
begin
 select s.id into strict m from gestlok_chat_private.sucursales s join gestlok_chat_private.empresas e on e.tenant_id=s.tenant_id
  where s.slug='mi-gusto-munro' and lower(e.nombre_publico)='mi gusto (prueba)';
 select s.id into strict t from gestlok_chat_private.sucursales s join gestlok_chat_private.empresas e on e.tenant_id=s.tenant_id
  where s.slug='mi-gusto-torcuato' and lower(e.nombre_publico)='mi gusto (prueba)';
 select user_id into strict a from gestlok_platform.admins order by user_id limit 1;
 begin
  insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,aud,role)
   values(u,correo,now(),'{"gestlok_local_managed":true}','{}','authenticated','authenticated'),
         (v,otro,now(),'{"gestlok_local_managed":true}','{}','authenticated','authenticated');
  insert into gestlok_chat_private.local_accounts(user_id,username,sucursal_id,plan,enabled,created_by)
   values(u,'qa-'||left(u::text,12),m,'wai',true,a),(v,'qa-'||left(v::text,12),t,'wai',true,a);
  perform set_config('request.jwt.claim.sub',u::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'email',correo,'role','authenticated')::text,true);
  r=public.gestlok_chat_wai_pedidos_ajustes_local(m);
  if r->>'sucursal_id'<>m::text then raise exception 'No abrió su sucursal';end if;
  select url into url_base from gestlok_chat_private.wai_enlaces_pedidos where sucursal_id=t;
  texto_base=gestlok_chat_private.wai_pedido_texto_efectivo(t);
  begin perform public.gestlok_chat_wai_pedidos_ajustes_local(t);raise exception 'Leyó otra sucursal';exception when insufficient_privilege then null;end;
  begin perform public.gestlok_chat_wai_pedidos_ajustes_local(t,'guardar_url','https://example.invalid/ajeno');raise exception 'Modificó otra sucursal';exception when insufficient_privilege then null;end;
  begin perform public.gestlok_chat_wai_pedidos_ajustes_local(m,'guardar_url','http://example.invalid/inseguro');raise exception 'Aceptó sitio sin HTTPS';exception when invalid_parameter_value then null;end;
  begin perform public.gestlok_chat_wai_pedidos_ajustes_local(m,'guardar_texto','sin marcador');raise exception 'Aceptó texto sin enlace';exception when invalid_parameter_value then null;end;
  perform public.gestlok_chat_wai_pedidos_ajustes_local(m,'guardar_url','https://example.invalid/munro');
  perform public.gestlok_chat_wai_pedidos_ajustes_local(m,'guardar_texto','Pedido Munro {{enlace}}');
  if gestlok_chat_private.wai_mensaje_pedido_render(m,'https://example.invalid/munro')<>'Pedido Munro https://example.invalid/munro' then raise exception 'Render no usa texto local';end if;
  if gestlok_chat_private.wai_pedido_texto_efectivo(t) is distinct from texto_base
   or (select url from gestlok_chat_private.wai_enlaces_pedidos where sucursal_id=t) is distinct from url_base then raise exception 'Editar el modelo modificó Torcuato';end if;
  perform set_config('request.jwt.claim.sub',v::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',v,'email',otro,'role','authenticated')::text,true);
  perform public.gestlok_chat_wai_pedidos_ajustes_local(t,'guardar_url','https://example.invalid/torcuato');
  perform public.gestlok_chat_wai_pedidos_ajustes_local(t,'guardar_texto','Pedido Torcuato {{enlace}}');
  if gestlok_chat_private.wai_mensaje_pedido_render(t,'https://example.invalid/torcuato')<>'Pedido Torcuato https://example.invalid/torcuato' then raise exception 'No editó el local no modelo';end if;
  if gestlok_chat_private.wai_mensaje_pedido_render(m,'https://example.invalid/munro')<>'Pedido Munro https://example.invalid/munro' then raise exception 'Torcuato modificó Munro';end if;
  r=public.gestlok_chat_wai_pedidos_ajustes_local(t,'restaurar_texto');
  if r->>'plantilla' is distinct from texto_base or (r->>'personalizado')::boolean or r->>'url'<>'https://example.invalid/torcuato' then raise exception 'Restaurar texto alteró el enlace';end if;
  r=public.gestlok_chat_wai_pedidos_ajustes_local(t,'guardar_url','');
  if r->>'url'<>'' or (r->>'enlace_activo')::boolean
   or gestlok_chat_private.wai_filtrar_enlaces(t,'[{"id":"pedido","label":"Pedido"},{"id":"humano","label":"Humano"}]'::jsonb) @> '[{"id":"pedido"}]'::jsonb then
   raise exception 'No ocultó el botón al quitar enlace';end if;
  if not gestlok_chat_private.wai_link_pedido_activo(m) then raise exception 'Quitó enlace de otro local';end if;
  update gestlok_chat_private.local_accounts set enabled=false where user_id=v;
  begin perform public.gestlok_chat_wai_pedidos_ajustes_local(t);raise exception 'No revocó el acceso';exception when insufficient_privilege then null;end;
  if has_function_privilege('anon','public.gestlok_chat_wai_pedidos_ajustes_local(uuid,text,text)','execute') then raise exception 'Acceso anónimo';end if;
  raise exception using errcode='ZX032',message='Éxito, revertir ensayo';
 exception when sqlstate 'ZX032' then null;end;
end$qa$;
select 'OK: edición propia y aislada, modelo intacto, restauración, botón oculto, permisos y revocación. Todo revertido.' resultado;
