-- Production QA, rollback mandatory. No external messages, images or devices.
-- The test is bound to the approved exception, not arbitrary accounts.
begin;
do $qa$
declare a record; otro record; adm record; local uuid; t uuid; r jsonb; c jsonb; v int; x jsonb; p jsonb; img text; denegado boolean; n int:=0; cat uuid; name text:='QA permisos '||left(gen_random_uuid()::text,8);
begin
 select la.user_id,la.sucursal_id,u.email,l.slug,l.tenant_id into strict a
 from gestlok_chat_private.local_accounts la join auth.users u on u.id=la.user_id
 join gestlok_chat_private.sucursales l on l.id=la.sucursal_id
 join gestlok_chat_private.wai_edicion_local_excepciones ex on ex.user_id=la.user_id and ex.sucursal_id=la.sucursal_id
 where la.username='prueba1' and la.enabled and la.plan='wai' and l.slug='mi-gusto-mi-gusto-prueba';
 local=a.sucursal_id;t=a.tenant_id;
 perform set_config('request.jwt.claim.sub',a.user_id::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',a.user_id,'email',a.email,'role','authenticated')::text,true);
 if gestlok_chat_private.es_creadora_chat() or not gestlok_chat_private.wai_edicion_propia(local) then raise exception 'La excepción no está aislada';end if;
 r=public.gestlok_chat_wai_portal_inicio();
 if r->>'administradora'<>'false' or jsonb_array_length(r->'locales')<>1 or r->'locales'->0->>'edicion_local'<>'true' or r->'locales'->0->>'id'<>local::text then raise exception 'Portal incorrecto';end if;
 r=public.gestlok_chat_panel_config(local);
 if r->>'administradora_chat'<>'false' or r->>'edicion_local'<>'true' or r->>'nivel'<>'configurar' then raise exception 'Datos del local incorrectos';end if;
 v=(r->>'version')::int;
 r=public.gestlok_chat_panel_config_guardar(local,'{"demora_retiro":"QA sin envío"}',v);
 if public.gestlok_chat_panel_config(local)->>'demora_retiro'<>'QA sin envío' then raise exception 'No se puede editar tiempos';end if;
 r=public.gestlok_chat_wai_atencion_config(local,null);
 r=public.gestlok_chat_wai_carta_editor(local,null);
 if not r?'paginas' then raise exception 'No se puede consultar carta';end if;
 r=public.gestlok_chat_wai_carta_editor(local,jsonb_build_object('titulo',name,'imagen_url','','activa',false,'categorias','[]'::jsonb,'productos_nombres','[]'::jsonb,'orden',9000));
 if not exists(select 1 from jsonb_array_elements(r->'paginas') z where z->>'titulo'=name) then raise exception 'No se puede editar carta';end if;
 r=public.gestlok_chat_wai_autogestion(local);v=(r->>'version')::int;c=r->'config';
 c=jsonb_set(c,'{mensajes}',coalesce(c->'mensajes','{}')||'{"confirmacion":"QA sin envío"}',true);
 r=public.gestlok_chat_wai_autogestion(local,'guardar',c,v);
 if r->'config'->'mensajes'->>'confirmacion'<>'QA sin envío' then raise exception 'No se puede guardar personalización';end if;
 r=public.gestlok_chat_wai_estadisticas(local,30);
 if not r?'pedidos' then raise exception 'No se puede consultar estadísticas';end if;
 r=public.gestlok_chat_wai_menu_ajustes(local,'crear_categoria',jsonb_build_object('nombre',name,'orden',9000,'color','azul'));
 if r->>'administradora'<>'true' or not exists(select 1 from jsonb_array_elements(r->'categorias') z where z->>'nombre'=name) then raise exception 'No se puede editar menú';end if;
 r=public.gestlok_chat_panel_categoria_guardar(local,null,name,9000,true);cat=(r->>'id')::uuid;
 r=public.gestlok_chat_panel_producto_guardar(local,jsonb_build_object('categoria_id',cat,'nombre',name,'precio',100,'activo',true,'disponible',true,'opciones','[]'::jsonb));
 if not r?'id' then raise exception 'No se puede editar catálogo';end if;
 r=public.gestlok_chat_panel_catalogo(local);
 if r->>'catalogo_editar'<>'true' then raise exception 'Catálogo no editable';end if;
 img=local::text||'/'||gen_random_uuid()||'.jpg';
 if not public.gestlok_chat_puede_subir_carta(img) then raise exception 'No se pueden cargar fotos propias';end if;
 r=public.gestlok_chat_wai_precios(local,'ver','{}');
 select z into p from jsonb_array_elements(r->'precios') z where z->>'tipo'='producto' and z->>'nombre'=name;
 if p is null then raise exception 'Falta precio editable';end if;
 r=public.gestlok_chat_wai_precios(local,'preparar',jsonb_build_object('tipo','producto','id',p->>'id','precio',101,'alcance','local'));
 if not r?'version' or exists(select 1 from jsonb_array_elements(r->'fotos') z where z->>'sucursal'<>local::text) then raise exception 'Preparación de precio fuera del local';end if;
 denegado=false;begin
  perform public.gestlok_chat_wai_precios(local,'preparar',jsonb_build_object('tipo','producto','id',p->>'id','precio',101,'alcance','empresa'));
 exception when insufficient_privilege then denegado=true;end;
 if not denegado then raise exception 'Permiso para editar toda la empresa';end if;
 denegado=false;begin perform public.gestlok_chat_local_account_admin('listar');exception when insufficient_privilege then denegado=true;end;
 if not denegado then raise exception 'Acceso al administrador general';end if;
 for otro in select id from gestlok_chat_private.sucursales where id<>local loop
  if gestlok_chat_private.wai_edicion_propia(otro.id) then raise exception 'Excepción heredada en otro local';end if;
  denegado=false;begin perform public.gestlok_chat_wai_autogestion(otro.id);exception when insufficient_privilege then denegado=true;end;
  if not denegado then raise exception 'Acceso a personalización ajena';end if;
  if public.gestlok_chat_puede_subir_carta(otro.id::text||'/'||gen_random_uuid()||'.jpg') then raise exception 'Fotos ajenas permitidas';end if;
 end loop;
 -- All other enabled WAI accounts remain limited, both by portal flags and RPCs.
 for otro in select la.user_id,la.sucursal_id,u.email from gestlok_chat_private.local_accounts la join auth.users u on u.id=la.user_id where la.plan='wai' and la.enabled and la.user_id<>a.user_id loop
  perform set_config('request.jwt.claim.sub',otro.user_id::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',otro.user_id,'email',otro.email,'role','authenticated')::text,true);
  r=public.gestlok_chat_wai_portal_inicio();
  if r->>'administradora'<>'false' or exists(select 1 from jsonb_array_elements(r->'locales') z where z->>'edicion_local'='true') then raise exception 'Excepción entregada a otro usuario';end if;
  r=public.gestlok_chat_wai_menu_ajustes(otro.sucursal_id,'ver','{}');
  if r->>'administradora'<>'false' or not r?'categorias' then raise exception 'Menú operativo de otro usuario alterado';end if;
  denegado=false;begin perform public.gestlok_chat_wai_autogestion(otro.sucursal_id);exception when insufficient_privilege then denegado=true;end;
  if not denegado then raise exception 'Otro usuario puede configurar';end if;
  denegado=false;begin perform public.gestlok_chat_panel_config(otro.sucursal_id);exception when insufficient_privilege then denegado=true;end;
  if not denegado then raise exception 'Otro usuario puede leer ajustes';end if;
  n=n+1;
 end loop;
 perform set_config('wai.qa.otros',n::text,true);
end $qa$;
select 'PASS: permiso de edición único, precios locales, catálogo, fotos, botones, ajustes, estadísticas, aislamiento de otros locales y administrador global' as resultado,current_setting('wai.qa.otros')::int as otras_cuentas_verificadas;
rollback;
