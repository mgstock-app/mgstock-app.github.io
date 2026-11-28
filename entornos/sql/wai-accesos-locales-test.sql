-- Prueba reversible. Números NANP reservados para ficción; no hay mensajes ni cambios confirmados.
begin;
do $$
declare admin_id uuid; local_a uuid;local_b uuid; user_a uuid:=gen_random_uuid(); t uuid; loc text; result jsonb; q jsonb; c jsonb;
begin
 select u.id into admin_id from auth.users u join gestlok_platform.admins a on a.user_id=u.id where lower(u.email)='kmu15lopez@gmail.com' limit 1;
 if admin_id is null then raise exception 'no admin';end if;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',admin_id,'email','kmu15lopez@gmail.com','role','authenticated')::text,true);
 select s.id,s.tenant_id,s.local_id into local_a,t,loc from gestlok_chat_private.sucursales s join gestlok_chat_private.empresas e on e.tenant_id=s.tenant_id and e.habilitada where not exists(select 1 from gestlok_chat_private.local_accounts a where a.sucursal_id=s.id) order by s.id limit 1;
 select id into local_b from gestlok_chat_private.sucursales where id<>local_a limit 1;
 insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,aud,role) values(user_a,'qa-acceso-ficticio@accesos.gestlok.invalid',now(),'{"gestlok_local_managed":true}','{}','authenticated','authenticated');
 result:=public.gestlok_chat_local_account_admin('crear',user_a,'qa-acceso-ficticio',t,loc,null,null,'wai','gastronomia','contacto@example.invalid',null,null);
 if not coalesce((result->>'ok')::boolean,false) then raise exception 'create failed';end if;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',user_a,'email','qa-acceso-ficticio@accesos.gestlok.invalid','role','authenticated')::text,true);
 if gestlok_chat_private.wai_portal_nivel(local_a) is distinct from 'configurar' or (local_b is not null and gestlok_chat_private.nivel(local_b) is not null) then raise exception 'scope failed';end if;
 if public.gestlok_chat_panel_inicio()->>'habilitado'<>'false' then raise exception 'incorrect Chat plan';end if;
 result:=public.gestlok_chat_wai_riesgo(local_a,'estado');
 if not coalesce((result->>'puede_aceptar')::boolean,false) then raise exception 'managed WAI risk permission failed';end if;
 result:=public.gestlok_chat_wai_riesgo(local_a,'aceptar');
 if not coalesce((result->>'aceptado')::boolean,false) then raise exception 'managed WAI risk consent failed';end if;
 if local_b is not null then
  begin perform public.gestlok_chat_wai_riesgo(local_b,'aceptar');raise exception 'cross-local consent leak';exception when insufficient_privilege then null;end;
 end if;
 result:=public.gestlok_chat_local_contact(local_a,'numero',null,'+12025550100');
 if result->>'numero'<> '+12025550100' then raise exception 'phone failed';end if;
 result:=public.gestlok_chat_local_contact(local_a,'numero',null,'+12025550101');
 if result->>'numero'<> '+12025550101' then raise exception 'replace failed';end if;
 if not exists(select 1 from gestlok_chat_private.wai_central_lineas() l where l.sucursal=local_a and l.numero='+12025550101') then raise exception 'central discovery failed';end if;
 if not exists(select 1 from jsonb_array_elements(public.gestlok_chat_wai_conexiones(local_a,'listar',null)) x where x->>'numero'='+12025550101' and (x->>'habilitada')::boolean) then raise exception 'local connection discovery failed';end if;
 if local_b is not null then
  begin perform public.gestlok_chat_wai_conexiones(local_b,'listar',null);raise exception 'cross-local connection leak';exception when insufficient_privilege then null;end;
 end if;
 if (select count(*) from gestlok_chat_private.whatsapp_premium_habilitaciones h join gestlok_chat_private.wai_recepcion_prueba r on r.habilitacion_id=h.id and r.activo where h.tenant_id=t and h.local_id=loc and h.habilitada)<>1 then raise exception 'multiple lines';end if;
 if has_function_privilege('anon','public.gestlok_chat_local_qr_claim(uuid,text)','execute') or has_function_privilege('authenticated','public.gestlok_chat_local_qr_start()','execute') then raise exception 'QR service grants failed';end if;
 q:=public.gestlok_chat_local_qr_start();
 if not public.gestlok_chat_local_qr_approve((q->>'id')::uuid) then raise exception 'approve failed';end if;
 c:=public.gestlok_chat_local_qr_claim((q->>'id')::uuid,repeat('a',64));if c->>'state'<>'invalid' then raise exception 'secret failed';end if;
 c:=public.gestlok_chat_local_qr_claim((q->>'id')::uuid,q->>'secret');if c->>'state'<>'approved' or c->>'user_id'<>user_a::text then raise exception 'claim failed';end if;
 c:=public.gestlok_chat_local_qr_claim((q->>'id')::uuid,q->>'secret');if c->>'state'<>'invalid' then raise exception 'replay failed';end if;
 begin perform public.gestlok_chat_local_account_admin('listar');raise exception 'admin leak';exception when insufficient_privilege then null;end;
 if local_b is not null then
   begin perform public.gestlok_chat_local_contact(local_b,'email','no@example.invalid',null);raise exception 'cross-local leak';exception when insufficient_privilege then null;end;
 end if;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',admin_id,'email','kmu15lopez@gmail.com','role','authenticated')::text,true);
 perform public.gestlok_chat_local_account_admin(p_accion=>'editar',p_user=>user_a,p_plan=>'chat');
 perform set_config('request.jwt.claims',jsonb_build_object('sub',user_a,'email','qa-acceso-ficticio@accesos.gestlok.invalid','role','authenticated')::text,true);
 if gestlok_chat_private.wai_portal_nivel(local_a) is not null or public.gestlok_chat_panel_inicio()->>'habilitado'<>'true' then raise exception 'chat plan failed';end if;
 begin perform public.gestlok_chat_wai_riesgo(local_a,'aceptar');raise exception 'Chat plan consent leak';exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',admin_id,'email','kmu15lopez@gmail.com','role','authenticated')::text,true);
 perform public.gestlok_chat_local_account_admin(p_accion=>'editar',p_user=>user_a,p_enabled=>false);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',user_a,'email','qa-acceso-ficticio@accesos.gestlok.invalid','role','authenticated')::text,true);
 if gestlok_chat_private.nivel(local_a) is not null then raise exception 'revocation failed';end if;
 begin perform public.gestlok_chat_wai_riesgo(local_a,'aceptar');raise exception 'disabled account consent leak';exception when insufficient_privilege then null;end;
end$$;
select 'PASS: acceso local, consentimiento WAI, número y descubrimiento central, QR secreto, planes y revocación' result; rollback;
