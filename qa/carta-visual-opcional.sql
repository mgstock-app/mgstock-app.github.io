-- Only Prueba/Testing. No real storage uploads. Synthetic metadata and user binding rolled back.
do $qa$
declare s gestlok_chat_private.sucursales; o gestlok_chat_private.sucursales; u uuid; first_path text; second_path text; other_path text; config jsonb; result jsonb; leaves jsonb; old_text text; old_image text; rev int;
begin
 select ss.* into strict s from gestlok_chat_private.sucursales ss join gestlok_chat_private.empresas e on e.tenant_id=ss.tenant_id where lower(e.nombre_publico)='mi gusto (prueba)' and ss.slug='mi-gusto-munro';
 select ss.* into strict o from gestlok_chat_private.sucursales ss where ss.tenant_id=s.tenant_id and ss.slug='mi-gusto-torcuato';
 select user_id into strict u from gestlok_platform.admins limit 1;
 if exists(select 1 from gestlok_chat_private.local_accounts where user_id=u) then raise exception 'QA requiere operador de prueba sin cuenta local';end if;
 begin
  insert into gestlok_chat_private.local_accounts(user_id,username,sucursal_id,plan,created_by) values(u,'qa-carta-visual',s.id,'chat',u);
  perform set_config('request.jwt.claim.sub',u::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'role','authenticated')::text,true);
  first_path=s.id||'/1-'||gen_random_uuid()||'.webp';second_path=s.id||'/2-'||gen_random_uuid()||'.webp';other_path=o.id||'/1-'||gen_random_uuid()||'.webp';
  if not public.gestlok_chat_carta_puede_escribir(first_path) or public.gestlok_chat_carta_puede_escribir(other_path) or public.gestlok_chat_carta_puede_escribir(s.id||'/../privado.webp') then raise exception 'Permisos de Storage incorrectos';end if;
  if has_function_privilege('anon','public.gestlok_chat_panel_carta_visual(uuid,boolean,jsonb,integer)','EXECUTE') or has_function_privilege('anon','public.gestlok_chat_carta_puede_escribir(text)','EXECUTE') then raise exception 'RPC anónima';end if;
  insert into storage.objects(bucket_id,name,metadata) values('gestlok-chat-carta-visual',first_path,'{"mimetype":"image/webp"}'),('gestlok-chat-carta-visual',second_path,'{"mimetype":"image/webp"}'),('gestlok-chat-carta-visual',other_path,'{"mimetype":"image/webp"}');
  old_text=s.carta_texto;old_image=s.carta_imagen_url;
  config=public.gestlok_chat_panel_carta_visual(s.id);
  rev=(config->>'revision')::int;
  leaves=jsonb_build_array(jsonb_build_object('slot',1,'titulo','Sabores','promo',false,'path',first_path),jsonb_build_object('slot',2,'titulo','Promos','promo',true,'path',second_path));
  begin perform public.gestlok_chat_panel_carta_visual(o.id,true,leaves,0);raise exception 'Modificó otra sucursal';exception when insufficient_privilege then null;end;
  begin perform public.gestlok_chat_panel_carta_visual(s.id,true,jsonb_build_array(jsonb_build_object('slot',1,'titulo','Otra tienda','promo',false,'path',other_path)),rev);raise exception 'Aceptó archivo ajeno';exception when invalid_parameter_value then null;end;
  result=public.gestlok_chat_panel_carta_visual(s.id,true,leaves,rev);
  if result->'hojas' is distinct from leaves or result->>'enabled' is distinct from 'true' then raise exception 'No guardó carta';end if;
  select * into s from gestlok_chat_private.sucursales where id=s.id;
  if gestlok_chat_private.sucursal_publica(s)->'carta_visual_hojas' is distinct from leaves then raise exception 'No hizo visible la carta activa';end if;
  begin perform public.gestlok_chat_panel_carta_visual(s.id,true,leaves,rev);raise exception 'Aceptó revisión vieja';exception when serialization_failure then null;end;
  result=public.gestlok_chat_panel_carta_visual(s.id,true,jsonb_build_array(leaves->1,leaves->0),rev+1);
  if result->'hojas'->0->>'path' is distinct from second_path then raise exception 'No conserva el orden';end if;
  result=public.gestlok_chat_panel_carta_visual(s.id,false,jsonb_build_array(leaves->0),rev+2);
  select * into s from gestlok_chat_private.sucursales where id=s.id;
  if gestlok_chat_private.sucursal_publica(s)->'carta_visual_hojas' is distinct from '[]'::jsonb or s.carta_texto is distinct from old_text or s.carta_imagen_url is distinct from old_image then raise exception 'Desactivación incorrecta o alteró carta existente';end if;
  raise exception using errcode='ZX030',message='QA OK revertir';
 exception when sqlstate 'ZX030' then null;end;
end$qa$;
select 'OK: permiso de cada sucursal, ruta ajena, RPC anon, 2 imágenes, publicación, revisión, orden, quitar/desactivar y carta anterior intacta; todo revertido.' resultado;
