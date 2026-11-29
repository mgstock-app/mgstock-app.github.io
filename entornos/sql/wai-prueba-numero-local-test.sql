-- Prueba reversible: dos locales ficticios y números NANP reservados para ficción. Sin mensajes ni datos reales.
begin;
do $$
declare admin_id uuid; draft uuid; s uuid; s2 uuid; t uuid; loc text; u uuid:=gen_random_uuid(); u2 uuid:=gen_random_uuid(); r jsonb; old_id uuid; new_id uuid; slug text:=substr(replace(gen_random_uuid()::text,'-',''),1,10); alias text; alias2 text;
begin
 select a.user_id into admin_id from gestlok_platform.admins a join auth.users au on au.id=a.user_id where lower(au.email)='kmu15lopez@gmail.com';
 if admin_id is null then raise exception 'admin missing';end if;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',admin_id,'email','kmu15lopez@gmail.com','role','authenticated')::text,true);
 alias:='qa-wai-num-'||slug;alias2:='qa-wai-num-b-'||slug;
 insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,aud,role)
 values(u,alias||'@accesos.gestlok.invalid',now(),'{"gestlok_local_managed":true}','{}','authenticated','authenticated'),
 (u2,alias2||'@accesos.gestlok.invalid',now(),'{"gestlok_local_managed":true}','{}','authenticated','authenticated');
 r:=public.gestlok_chat_wai_admin_empresas('crear','QA Número (prueba) '||slug,'cafeteria');
 draft:=(r->>'company_id')::uuid;
 r:=public.gestlok_chat_wai_admin_alta(draft,u,alias,'QA primer local','Dueña prueba','+12025550110','wai','cafeteria');
 s:=(r->>'sucursal_id')::uuid;t:=(r->>'tenant_id')::uuid;
 select local_id into loc from gestlok_chat_private.sucursales where id=s;
 r:=public.gestlok_chat_wai_admin_alta((r->>'company_id')::uuid,u2,alias2,'QA segundo local','Dueña prueba','+12025550112','wai','cafeteria');
 s2:=(r->>'sucursal_id')::uuid;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'email',alias||'@accesos.gestlok.invalid','role','authenticated')::text,true);
 if gestlok_chat_private.wai_portal_nivel(s) is distinct from 'configurar' then raise exception 'scope';end if;
 if not exists(select 1 from jsonb_array_elements(public.gestlok_chat_wai_conexiones(s,'listar',null)) x where x->>'estado'='pendiente_aceptacion' and x->>'qr' is null) then raise exception 'missing consent warning';end if;
 select h.id into old_id from gestlok_chat_private.whatsapp_premium_habilitaciones h where h.tenant_id=t and h.local_id=loc and h.numero='+12025550110';
 begin perform public.gestlok_chat_wai_conexiones(s,'qr',old_id);raise exception 'QR allowed without consent';exception when insufficient_privilege then null;end;
 r:=public.gestlok_chat_wai_riesgo(s,'aceptar');
 if r->>'aceptado'<>'true' then raise exception 'risk';end if;
 select id into old_id from gestlok_chat_private.wai_central_lineas() where sucursal=s and numero='+12025550110';
 if old_id is null then raise exception 'initial line missing';end if;
 insert into gestlok_chat_private.wai_sesiones(habilitacion_id,clave_hash,estado,senal_at,qr,qr_vence,solicitada_at)
 values(old_id,repeat('a',64),'qr',now(),'QR-DE-PRUEBA',now()+interval '40 seconds',now()-interval '20 seconds');
 if not exists(select 1 from jsonb_array_elements(public.gestlok_chat_wai_conexiones(s,'listar',null)) x where x->>'id'=old_id::text and x->>'qr'='QR-DE-PRUEBA') then raise exception 'initial QR missing';end if;
 r:=public.gestlok_chat_local_contact(s,'numero',null,'');
 if r->>'numero' is not null or r->>'wai'<>'true' or gestlok_chat_private.wai_portal_nivel(s) is distinct from 'configurar' then raise exception 'remove disabled local';end if;
 if exists(select 1 from gestlok_chat_private.wai_central_lineas() where sucursal=s) then raise exception 'removed line still active';end if;
 if exists(select 1 from gestlok_chat_private.wai_sesiones where habilitacion_id=old_id and (qr is not null or senal_at is not null)) then raise exception 'old signal not invalidated';end if;
 begin perform public.gestlok_chat_wai_conexiones(s,'qr',old_id);raise exception 'old QR allowed';exception when insufficient_privilege then null;end;
 r:=public.gestlok_chat_local_contact(s,'numero',null,'+12025550111');
 if r->>'numero'<>'+12025550111' or r->>'wai'<>'true' then raise exception 'replacement failed';end if;
 select id into new_id from gestlok_chat_private.wai_central_lineas() where sucursal=s and numero='+12025550111';
 if new_id is null or new_id=old_id or (select count(*) from gestlok_chat_private.wai_central_lineas() where sucursal=s)<>1 then raise exception 'new line missing';end if;
 if not gestlok_chat_private.wai_riesgo_ok(s) then raise exception 'risk consent changed';end if;
 insert into gestlok_chat_private.wai_sesiones(habilitacion_id,clave_hash,estado,senal_at,qr,qr_vence,solicitada_at)
 values(new_id,repeat('b',64),'qr',now(),'QR-NUEVO-DE-PRUEBA',now()+interval '40 seconds',now()-interval '20 seconds');
 if not exists(select 1 from jsonb_array_elements(public.gestlok_chat_wai_conexiones(s,'listar',null)) x where x->>'id'=new_id::text and x->>'qr'='QR-NUEVO-DE-PRUEBA') then raise exception 'new QR not visible';end if;
 perform public.gestlok_chat_wai_conexiones(s,'qr',new_id);
 if not exists(select 1 from gestlok_chat_private.wai_sesiones where habilitacion_id=new_id and orden='qr') then raise exception 'QR request failed';end if;
 begin perform public.gestlok_chat_local_contact(s,'numero',null,'+12025550112');raise exception 'other local number accepted';exception when unique_violation then null;end;
 begin perform public.gestlok_chat_local_contact(s2,'numero',null,'+12025550113');raise exception 'cross-local edit allowed';exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',admin_id,'email','kmu15lopez@gmail.com','role','authenticated')::text,true);
 perform public.gestlok_chat_wai_admin_comercial('registrar',t,loc,'+12025550110',null,true,null);
 if (select count(*) from gestlok_chat_private.wai_central_lineas() where sucursal=s)<>1 or not exists(select 1 from gestlok_chat_private.wai_central_lineas() where sucursal=s and id=old_id) then raise exception 'admin register multiple';end if;
 if not exists(select 1 from gestlok_chat_private.wai_sesiones where habilitacion_id=old_id and orden='qr_forzado' and qr is null) then raise exception 'old phone needs new QR';end if;
 perform public.gestlok_chat_wai_admin_comercial('numero',t,loc,null,new_id,true,null);
 if (select count(*) from gestlok_chat_private.wai_central_lineas() where sucursal=s)<>1 or not exists(select 1 from gestlok_chat_private.wai_central_lineas() where sucursal=s and id=new_id) then raise exception 'admin activation multiple';end if;
 perform public.gestlok_chat_wai_admin_comercial('numero',t,loc,null,new_id,false,null);
 if exists(select 1 from gestlok_chat_private.wai_central_lineas() where sucursal=s) then raise exception 'admin pause failed';end if;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'email',alias||'@accesos.gestlok.invalid','role','authenticated')::text,true);
 r:=public.gestlok_chat_local_contact(s,'leer',null,null);
 if r->>'numero' is not null or r->>'wai'<>'true' then raise exception 'admin pause changed eligibility or left stale contact';end if;
 if (select count(*) from gestlok_chat_private.whatsapp_premium_habilitaciones where tenant_id=t and local_id=loc)<>2 then raise exception 'historic line deleted';end if;
end$$;
select 'PASS: quitar, cambiar, nuevo QR, consentimiento local, exclusividad, aislamiento, administración e historial' result;
rollback;
