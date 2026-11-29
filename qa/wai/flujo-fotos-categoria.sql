-- ONLY against the isolated Prueba/Testing database.
-- Fotos por categoría (#677): alta opcional, envío por el bot, «Quitar del WhatsApp» sin perder la foto,
-- volver a enviar, y rechazo de categorías o fotos de otra sucursal. Todo se revierte.
do $test$
declare
 s gestlok_chat_private.sucursales%rowtype; otra uuid; u uuid; r jsonb; pg jsonb; url text; cat text; res text:='';
begin
 if not exists(select 1 from gestlok_chat_private.wai_piloto_entorno where id and habilitado) then raise exception 'Solo entorno de ensayo';end if;
 select a.user_id into u from gestlok_platform.admins a order by a.user_id limit 1;
 if u is null then raise exception 'No hay administradora de ensayo';end if;
 for s in select * from gestlok_chat_private.sucursales where slug in ('mi-gusto-munro','mi-gusto-torcuato') order by slug loop
 begin
  perform set_config('request.jwt.claim.sub',u::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'email',(select email from auth.users where id=u),'role','authenticated')::text,true);
  select id into otra from gestlok_chat_private.sucursales where slug in ('mi-gusto-munro','mi-gusto-torcuato') and id<>s.id;
  if not exists(select 1 from gestlok_chat_private.whatsapp_premium_habilitaciones where tenant_id=s.tenant_id and local_id=s.local_id) then
   insert into gestlok_chat_private.whatsapp_premium_habilitaciones(tenant_id,local_id,numero,creada_por,actualizada_por)
   values(s.tenant_id,s.local_id,case s.slug when 'mi-gusto-munro' then '+5491100000073' else '+5491100000074' end,u,u);
  end if;
  select c.nombre into cat from gestlok_chat_private.categorias c where c.sucursal_id=s.id and c.activa order by c.orden,c.nombre limit 1;
  if cat is null then raise exception '% sin categorías',s.slug;end if;
  -- Dejar lugar para un botón activo más (dentro de la transacción revertida).
  update gestlok_chat_private.wai_carta_paginas set activa=false where sucursal_id=s.id;
  url:='https://irqeitzbfyerxcrogkyh.supabase.co/storage/v1/object/public/gestlok-chat-cartas/'||s.id||'/'||gen_random_uuid()||'.jpg';
  r:=public.gestlok_chat_wai_carta_editor(s.id,jsonb_build_object('clave',null,'version',null,'titulo',left(cat,60),'imagen_url',url,'orden',90,'activa',true,'categorias',jsonb_build_array(cat),'productos_nombres','[]'::jsonb,'detalle_clave',null,'detalle_grupo',null));
  select x into pg from jsonb_array_elements(r->'paginas') x where x->>'imagen_url'=url;
  if pg is null or not (pg->>'activa')::boolean then raise exception 'No creó la foto de categoría';end if;
  if not exists(select 1 from jsonb_array_elements(gestlok_chat_private.wai_menu_paginas(s.id)) x where x->>'url'=url) then raise exception 'El bot no la ofrece';end if;
  if exists(select 1 from jsonb_array_elements(gestlok_chat_private.wai_menu_paginas(otra)) x where x->>'url'=url) then raise exception 'Fuga a la otra sucursal';end if;
  r:=public.gestlok_chat_wai_carta_editor(s.id,jsonb_build_object('clave',pg->>'clave','version',pg->>'version','titulo',pg->>'titulo','imagen_url',url,'orden',90,'activa',false,'categorias',jsonb_build_array(cat),'productos_nombres','[]'::jsonb,'detalle_clave',null,'detalle_grupo',null));
  if exists(select 1 from jsonb_array_elements(gestlok_chat_private.wai_menu_paginas(s.id)) x where x->>'url'=url) then raise exception 'Sigue enviándose';end if;
  select x into pg from jsonb_array_elements(r->'paginas') x where x->>'clave'=pg->>'clave';
  if pg->>'imagen_url' is distinct from url then raise exception 'Perdió la foto';end if;
  r:=public.gestlok_chat_wai_carta_editor(s.id,jsonb_build_object('clave',pg->>'clave','version',pg->>'version','titulo',pg->>'titulo','imagen_url',url,'orden',90,'activa',true,'categorias',jsonb_build_array(cat),'productos_nombres','[]'::jsonb,'detalle_clave',null,'detalle_grupo',null));
  if not exists(select 1 from jsonb_array_elements(gestlok_chat_private.wai_menu_paginas(s.id)) x where x->>'url'=url) then raise exception 'No volvió a enviarse';end if;
  begin perform public.gestlok_chat_wai_carta_editor(s.id,jsonb_build_object('clave',null,'version',null,'titulo','QA','imagen_url',url,'orden',91,'activa',false,'categorias',jsonb_build_array('Categoría inexistente QA'),'productos_nombres','[]'::jsonb,'detalle_clave',null,'detalle_grupo',null));
   raise exception using errcode='ZX003',message='Aceptó categoría ajena';
  exception when raise_exception then if sqlerrm not like 'Categoría ajena%' then raise;end if;end;
  begin perform public.gestlok_chat_wai_carta_editor(s.id,jsonb_build_object('clave',null,'version',null,'titulo','QA2','imagen_url',replace(url,s.id::text,otra::text),'orden',92,'activa',false,'categorias',jsonb_build_array(cat),'productos_nombres','[]'::jsonb,'detalle_clave',null,'detalle_grupo',null));
   raise exception using errcode='ZX003',message='Aceptó foto ajena';
  exception when raise_exception then if sqlerrm not like 'Subí%' then raise;end if;end;
  perform set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',gen_random_uuid(),'role','authenticated')::text,true);
  begin perform public.gestlok_chat_wai_carta_editor(s.id);raise exception using errcode='ZX003',message='Usuario ajeno leyó la carta';
  exception when insufficient_privilege then null;end;
  raise exception using errcode='ZX001',message='Rollback de fixture exitoso';
 exception when sqlstate 'ZX001' then raise notice '%: foto de «%» alta, envío, quitar, volver a enviar y aislamiento OK (revertido)',s.slug,cat;end;
 end loop;
end
$test$;
select 'Fotos por categoría: flujo ficticio completado y revertido en ambas sucursales' as resultado;
