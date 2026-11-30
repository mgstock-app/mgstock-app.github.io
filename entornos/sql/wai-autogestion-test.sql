begin;
-- Only run inside a transaction on trial, rollback afterwards. No messages sent.
do $qa$
declare s uuid; otra uuid; admin record; cfg jsonb; original jsonb; v int; result jsonb; qa_user uuid:=gen_random_uuid(); blocked boolean;
begin
 select u.id,u.email into admin from auth.users u join gestlok_platform.admins x on x.user_id=u.id limit 1;
 if admin.id is null then raise exception 'Falta el usuario administrador de ensayo';end if;
 perform set_config('request.jwt.claim.sub',admin.id::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',admin.id,'email',admin.email,'role','authenticated')::text,true);
 if not gestlok_chat_private.es_creadora_chat() then raise exception 'No se pudo verificar el rol administrador';end if;
 select id into s from gestlok_chat_private.sucursales l where gestlok_chat_private.wai_portal_nivel(l.id)='configurar' limit 1;
 if s is null then raise exception 'Falta local de ensayo';end if;
 original=public.gestlok_chat_wai_autogestion(s);
 if (original->>'version')::int<>0 or original->'inicio_actual'<>original->'inicio_default' then raise exception 'No se conserva configuración anterior';end if;
 result=public.gestlok_chat_wai_estadisticas(s,30);
 if not (result?'pedidos' and result?'conversaciones') then raise exception 'Estadísticas inválidas';end if;
 cfg='{"inicio":{"pregunta":"QA sin envío","opciones":[{"id":"resp_1234567890abcdef1234567890abcdef","label":"Consultar condiciones","respuesta":"Respuesta de ensayo"},{"id":"horario","label":"Ver horario"}]},"mensajes":{"cerrado":"Mensaje de ensayo"},"cierres":["2026-11-30"],"resena":"entrega","promos":false,"descuento":false}';
 result=public.gestlok_chat_wai_autogestion(s,'guardar',cfg,0);
 if (result->>'version')::int<>1 or result->'inicio_actual'<>cfg->'inicio' then raise exception 'No se puede editar bienvenida';end if;
 if gestlok_chat_private.wai_autog_mensaje(s,'cerrado','')<>'Mensaje de ensayo' then raise exception 'Mensaje personalizado no aplicado';end if;
 blocked=false;begin
 perform public.gestlok_chat_wai_autogestion(s,'guardar',cfg,0);
 exception when serialization_failure then blocked=true;end;
 if not blocked then raise exception 'Falta protección de versión';end if;
 result=public.gestlok_chat_wai_autogestion(s,'restaurar',null,1,0);
 if result->'config'<>'{}'::jsonb or (result->>'version')::int<>2 then raise exception 'No se restaura config';end if;
 -- Simulate a local managed account in the trial database; rolled back.
 insert into auth.users(id,email,raw_app_meta_data) values(qa_user,'qa-'||qa_user||'@example.invalid','{"gestlok_local_managed":true}');
 insert into gestlok_chat_private.local_accounts(user_id,username,sucursal_id,plan,enabled,created_by) values(qa_user,'qa-'||left(qa_user::text,12),s,'wai',true,admin.id);
 perform set_config('request.jwt.claim.sub',qa_user::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',qa_user,'email','qa@example.invalid','role','authenticated')::text,true);
 if gestlok_chat_private.es_creadora_chat() then raise exception 'Usuario fue tratado como administradora';end if;
 blocked=false;begin perform public.gestlok_chat_wai_autogestion(s);exception when insufficient_privilege then blocked=true;end;
 if not blocked then raise exception 'Usuario puede ver configuración';end if;
 blocked=false;begin perform public.gestlok_chat_wai_estadisticas(s,30);exception when insufficient_privilege then blocked=true;end;
 if not blocked then raise exception 'Usuario puede ver estadísticas';end if;
 blocked=false;begin perform public.gestlok_chat_wai_atencion_config(s,null);exception when insufficient_privilege then blocked=true;end;
 if not blocked then raise exception 'Usuario puede ver atención';end if;
 blocked=false;begin perform public.gestlok_chat_wai_carta_editor(s,null);exception when insufficient_privilege then blocked=true;end;
 if not blocked then raise exception 'Usuario puede editar carta';end if;
 blocked=false;begin perform public.gestlok_chat_panel_config_guardar(s,'{}',null);exception when insufficient_privilege then blocked=true;end;
 if not blocked then raise exception 'Usuario puede editar ajustes';end if;
 blocked=false;begin perform public.gestlok_chat_panel_producto_guardar(s,'{}');exception when insufficient_privilege then blocked=true;end;
 if not blocked then raise exception 'Usuario puede editar producto';end if;
 blocked=false;begin perform public.gestlok_chat_local_contact(s,'email','qa@example.invalid',null);exception when insufficient_privilege then blocked=true;end;
 if not blocked then raise exception 'Usuario puede editar email';end if;
end$qa$;
select 'QA: permisos, edición, restauración, estadísticas y aislamiento de versión correctos' as resultado;
rollback;
