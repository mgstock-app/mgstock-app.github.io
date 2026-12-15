-- Solo Prueba/Testing. Dos sucursales ficticias sin conexiones ni envíos.
do $qa$
declare f gestlok_chat_private.sucursales; a uuid;b uuid; u uuid; x jsonb; m jsonb;
 opts jsonb:='[{"id":"catalogo","label":"Carta"},{"id":"pedido","label":"Hacer un pedido"},{"id":"programar_si","label":"Programar"},{"id":"canal_whatsapp","label":"Canal"},{"id":"resena_si","label":"Reseña"},{"id":"resena_no","label":"Ahora no"},{"id":"humano","label":"Persona"}]';
begin
 select * into strict f from gestlok_chat_private.sucursales where slug='mi-gusto-munro' and tenant_id='7e570000-0000-4000-8000-00000000000a';
 select user_id into strict u from gestlok_platform.admins order by user_id limit 1;
 begin
  insert into public.docs(tenant_id,col,id,data) values(f.tenant_id,'locales','qa-links-a','{"nombre":"QA A"}'),(f.tenant_id,'locales','qa-links-b','{"nombre":"QA B"}');
  insert into gestlok_chat_private.sucursales(tenant_id,local_id,slug,nombre) values(f.tenant_id,'qa-links-a','wai-qa-links-a','QA A') returning id into a;
  insert into gestlok_chat_private.sucursales(tenant_id,local_id,slug,nombre) values(f.tenant_id,'qa-links-b','wai-qa-links-b','QA B') returning id into b;
  -- Fuente y otra sucursal pueden tener enlaces, pero un local recién creado no.
  if gestlok_chat_private.wai_link_pedido_activo(a) or gestlok_chat_private.wai_link_resena_activo(a) is not null or exists(select 1 from gestlok_chat_private.wai_canal_config where sucursal_id=a and url<>'') then raise exception 'Los links se heredaron';end if;
  x:=gestlok_chat_private.wai_filtrar_enlaces(a,opts);
  if x is distinct from '[{"id":"catalogo","label":"Carta"},{"id":"humano","label":"Persona"}]'::jsonb then raise exception 'Opciones de enlace sin configurar';end if;
  foreach m in array array[gestlok_chat_private.wai_autog_inicio(a),gestlok_chat_private.wai_autog_menu(a,'continuar'),gestlok_chat_private.wai_autog_menu(a,'regreso'),gestlok_chat_private.wai_autog_menu(a,'cerrado')] loop
   if exists(select 1 from jsonb_array_elements(m->'opciones') v where v->>'id' in ('pedido','programar_si','canal_whatsapp','resena_si','resena_no')) then raise exception 'Menú efectivo con enlace no habilitado';end if;
  end loop;
  insert into gestlok_chat_private.wai_enlaces_pedidos(sucursal_id,url,actualizado_por) values(a,'https://example.com/pedido-qa',u);
  insert into gestlok_chat_private.wai_canal_config(sucursal_id,url,plantilla,actualizado_por) values(a,'https://whatsapp.com/channel/0029VbQA0000000000000000','Canal QA {{enlace}}',u);
  update gestlok_chat_private.sucursales set mensajes=mensajes||'{"resena_url":"https://g.page/r/QAResena123/review"}' where id=a;
  update gestlok_chat_private.wai_autogestion set config=config-'resena' where sucursal_id=f.id;
  if gestlok_chat_private.wai_filtrar_enlaces(a,opts) is distinct from opts then raise exception 'Enlaces habilitados no visibles';end if;
  if jsonb_array_length(gestlok_chat_private.wai_filtrar_enlaces(b,opts))<>2 then raise exception 'Se mezclaron enlaces entre sucursales';end if;
  update gestlok_chat_private.wai_canal_config set url='' where sucursal_id=a;
  update gestlok_chat_private.sucursales set mensajes=mensajes-'resena_url' where id=a;
  if exists(select 1 from jsonb_array_elements(gestlok_chat_private.wai_filtrar_enlaces(a,opts)) v where v->>'id' in ('canal_whatsapp','resena_si','resena_no')) then raise exception 'Desactivar enlace no ocultó opción';end if;
  raise exception using errcode='ZX083',message='QA enlaces OK; revertir';
 exception when sqlstate 'ZX083' then null;end;
end$qa$;
select 'OK: links opcionales por local, nuevas sucursales sin enlaces heredados, activación independiente y desactivación de botones. Todo revertido.' resultado;