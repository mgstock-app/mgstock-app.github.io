-- Solo Prueba/Testing. Registros ficticios que nunca llegan a un conector.
do $qa$
declare
 u uuid; base gestlok_chat_private.sucursales; s uuid; other uuid; h uuid; h2 uuid; p uuid; p2 uuid; ev uuid; img text; foreign_img text; path text; t text; cfg jsonb; ver uuid; n int; registro gestlok_chat_private.wai_publicidad_envios; local_key text; suffix text:=left(gen_random_uuid()::text,8);
begin
 if not exists(select 1 from gestlok_chat_private.wai_piloto_entorno where id and habilitado) then raise exception 'Solo Prueba';end if;
 select ss.* into strict base from gestlok_chat_private.sucursales ss join gestlok_chat_private.empresas e on e.tenant_id=ss.tenant_id where ss.slug='mi-gusto-munro' and lower(e.nombre_publico)='mi gusto (prueba)';
 select user_id into strict u from gestlok_platform.admins order by user_id limit 1;
 perform set_config('request.jwt.claim.sub',u::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'email',(select email from auth.users where id=u),'role','authenticated')::text,true);
 begin
  local_key:='qa-publicidad-a-'||suffix;
  insert into public.docs(tenant_id,col,id,data) values(base.tenant_id,'locales',local_key,'{"nombre":"QA Publicidad A"}');
  insert into gestlok_chat_private.sucursales(tenant_id,local_id,slug,nombre) values(base.tenant_id,local_key,local_key,'QA Publicidad A') returning id into s;
  perform public.gestlok_chat_wai_admin_comercial('local',base.tenant_id,local_key,null,null,true,'gastronomia');
  insert into gestlok_chat_private.whatsapp_premium_habilitaciones(tenant_id,local_id,numero,habilitada,creada_por,actualizada_por) values(base.tenant_id,local_key,'+12025550191',true,u,u) returning id into h;
  local_key:='qa-publicidad-b-'||suffix;
  insert into public.docs(tenant_id,col,id,data) values(base.tenant_id,'locales',local_key,'{"nombre":"QA Publicidad B"}');
  insert into gestlok_chat_private.sucursales(tenant_id,local_id,slug,nombre) values(base.tenant_id,local_key,local_key,'QA Publicidad B') returning id into other;
  perform public.gestlok_chat_wai_admin_comercial('local',base.tenant_id,local_key,null,null,true,'gastronomia');
  insert into gestlok_chat_private.whatsapp_premium_habilitaciones(tenant_id,local_id,numero,habilitada,creada_por,actualizada_por) values(base.tenant_id,local_key,'+12025550192',true,u,u) returning id into h2;
  insert into gestlok_chat_private.wai_sesiones(habilitacion_id,clave_hash,estado,senal_at,wa_verificada_at,imagenes_at,motor_fotos,motor_fotos_at)
   values(h,repeat('a',64),'conectado',now(),now(),now(),'actual',now()),(h2,repeat('b',64),'conectado',now(),now(),now(),'actual',now());
  insert into gestlok_chat_private.wai_pilotos(habilitacion_id,sucursal_id,tester,vence_at,creado_por) values(h,s,'+12025550193',now()+interval '1 hour',u) returning id into p;
  insert into gestlok_chat_private.wai_pilotos(habilitacion_id,sucursal_id,tester,vence_at,creado_por) values(h2,other,'+12025550193',now()+interval '1 hour',u) returning id into p2;
  insert into gestlok_chat_private.wai_mensajes(piloto_id,direccion,texto,estado,evento,jid) values(p,'entrada','Hola QA','recibido','qa-pub-a','12025550193@s.whatsapp.net'),(p2,'entrada','Hola QA','recibido','qa-pub-b','12025550193@s.whatsapp.net');
  cfg:=public.gestlok_chat_wai_publicidad_config(s);
  if (cfg->>'configurado')::boolean then raise exception 'Publicidad heredada';end if;
  cfg:=public.gestlok_chat_wai_publicidad_config(s,'guardar','Promo QA','','ambos');ver:=(cfg->>'version')::uuid;
  if (public.gestlok_chat_wai_publicidad_config(other)->>'configurado')::boolean then raise exception 'Fuga a otro local';end if;
  ev:=gen_random_uuid();
  perform public.gestlok_chat_wai_publicidad_enviar(s,p,ev,ver);
  perform public.gestlok_chat_wai_publicidad_enviar(s,p,ev,ver);
  if (select count(*) from gestlok_chat_private.wai_mensajes where piloto_id=p and direccion='salida' and texto='Promo QA')<>1 then raise exception 'Duplicado o texto erróneo';end if;
  begin perform public.gestlok_chat_wai_publicidad_enviar(s,p,gen_random_uuid(),ver);raise exception using errcode='ZX001',message='Duplicado aceptado';exception when sqlstate '22023' then null;end;
  begin perform public.gestlok_chat_wai_publicidad_enviar(s,p2,gen_random_uuid(),ver);raise exception using errcode='ZX001',message='Aceptó chat ajeno';exception when sqlstate '22023' then null;end;
  path:=s::text||'/'||gen_random_uuid()||'.jpg';
  img:='https://irqeitzbfyerxcrogkyh.supabase.co/storage/v1/object/public/gestlok-chat-cartas/'||path;
  -- Solo metadato ficticio en subtransacción revertida, nunca archivo real.
  insert into storage.objects(bucket_id,name) values('gestlok-chat-cartas',path);
  begin perform public.gestlok_chat_wai_publicidad_config(other,'guardar','',img,'publicidad');raise exception using errcode='ZX001',message='Foto ajena aceptada';exception when sqlstate '22023' then null;end;
  cfg:=public.gestlok_chat_wai_publicidad_config(s,'guardar','',img,'publicidad');
  ev:=gen_random_uuid();ver:=(cfg->>'version')::uuid;
  perform public.gestlok_chat_wai_publicidad_enviar(s,p,ev,ver);
  select * into strict registro from gestlok_chat_private.wai_publicidad_envios where sucursal_id=s and evento=ev;
  if registro.texto_id is not null or not exists(select 1 from gestlok_chat_private.wai_mensajes where id=registro.mensaje_id and imagen_url=img and estado='pendiente') then raise exception 'Solo imagen incorrecta';end if;
  cfg:=public.gestlok_chat_wai_publicidad_config(s,'guardar','¡Promo imagen y texto!',img,'ambos');
  ev:=gen_random_uuid();ver:=(cfg->>'version')::uuid;
  perform public.gestlok_chat_wai_publicidad_enviar(s,p,ev,ver);
  select * into strict registro from gestlok_chat_private.wai_publicidad_envios where sucursal_id=s and evento=ev;
  if not exists(select 1 from gestlok_chat_private.wai_mensajes i join gestlok_chat_private.wai_mensajes j on j.id=registro.texto_id where i.id=registro.mensaje_id and i.imagen_url=img and j.imagen_url is null and j.texto='¡Promo imagen y texto!' and j.creado_at>i.creado_at) then raise exception 'Imagen y texto incorrectos';end if;
  cfg:=public.gestlok_chat_wai_publicidad_config(s,'guardar','','','publicidad');
  if (cfg->>'configurado')::boolean then raise exception 'No desactivó contenido vacío';end if;
  begin perform public.gestlok_chat_wai_publicidad_enviar(s,p,gen_random_uuid(),(cfg->>'version')::uuid);raise exception using errcode='ZX001',message='Aceptó contenido vacío';exception when sqlstate '22023' then null;end;
  perform set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',gen_random_uuid(),'role','authenticated')::text,true);
  begin perform public.gestlok_chat_wai_publicidad_config(s);raise exception using errcode='ZX001',message='Usuario ajeno leyó publicidad';exception when insufficient_privilege then null;end;
  if has_function_privilege('anon','public.gestlok_chat_wai_publicidad_enviar(uuid,uuid,uuid,uuid)','execute') or has_table_privilege('authenticated','gestlok_chat_private.wai_publicidad_envios','select') then raise exception 'Permiso directo indebido';end if;
  raise exception using errcode='ZX029',message='QA OK, revertir';
 exception when sqlstate 'ZX029' then null;end;
end$qa$;
select 'OK: solo texto, solo foto, ambos, aislamiento, duplicados, contenido vacío y permisos. Todo revertido.' as resultado;
