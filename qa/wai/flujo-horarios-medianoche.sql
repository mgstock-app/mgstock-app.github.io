-- Run only against the isolated test project. All synthetic data and edits roll back.
begin;
do $qa$
declare
 u uuid:=gen_random_uuid(); s gestlok_chat_private.sucursales; m gestlok_chat_private.sucursales;
 other_schedule jsonb; v int; res jsonb; invalid jsonb; alias text:='qa-midnight-'||substr(replace(gen_random_uuid()::text,'-',''),1,10);
begin
 select * into strict s from gestlok_chat_private.sucursales where slug='mi-gusto-torcuato';
 select * into strict m from gestlok_chat_private.sucursales where slug='mi-gusto-munro';
 other_schedule:=m.turnos_chat;
 insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,aud,role)
 values(u,alias||'@qa.invalid',now(),'{"gestlok_local_managed":true}','{}','authenticated','authenticated');
 insert into gestlok_chat_private.local_accounts(user_id,username,sucursal_id,plan,created_by)
 values(u,alias,s.id,'wai',u);
 insert into gestlok_chat_private.wai_edicion_local_excepciones(user_id,sucursal_id) values(u,s.id);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'email',alias||'@qa.invalid','role','authenticated')::text,true);
 res:=public.gestlok_chat_panel_config_guardar(s.id,'{"dias_apertura":[1,2,3,4,5,6,7],"turnos_chat":[{"inicio":"11:00","fin":"16:00"},{"inicio":"18:00","fin":"00:00"}],"horario":"Todos los días · 11:00 a 16:00 y 18:00 a 00:00"}',s.version);
 v:=(res->>'version')::int;
 select * into strict s from gestlok_chat_private.sucursales where id=s.id;
 if s.turnos_chat->1->>'fin'<>'24:00' then raise exception 'midnight not normalized';end if;
 if not (gestlok_chat_private.estado_atencion(s,'2026-12-15 23:59:59')->>'abierto')::boolean
 or (gestlok_chat_private.estado_atencion(s,'2026-12-16 00:00')->>'abierto')::boolean
 or (gestlok_chat_private.estado_atencion(s,'2026-12-15 16:00')->>'abierto')::boolean
 or not (gestlok_chat_private.estado_atencion(s,'2026-12-15 18:00')->>'abierto')::boolean
 then raise exception 'midnight or split shift status incorrect';end if;
 res:=public.gestlok_chat_panel_config_guardar(s.id,jsonb_build_object('turnos_chat',s.turnos_chat),v);
 v:=(res->>'version')::int;
 foreach invalid in array array[
 '[{"inicio":"11:00","fin":"16:00"},{"inicio":"15:00","fin":"24:00"}]'::jsonb,
 '[{"inicio":"18:00","fin":"24:01"}]'::jsonb,
 '[{"inicio":"24:00","fin":"23:00"}]'::jsonb,
 '[{"inicio":"18:00","fin":"01:00"}]'::jsonb] loop
   begin
    perform public.gestlok_chat_panel_config_guardar(s.id,jsonb_build_object('turnos_chat',invalid),v);
    raise exception 'invalid schedule accepted';
   exception when invalid_parameter_value then null;
   end;
 end loop;
 begin
   perform public.gestlok_chat_panel_config_guardar(m.id,'{"turnos_chat":[{"inicio":"18:00","fin":"24:00"}]}'::jsonb,m.version);
   raise exception 'cross-local change accepted';
 exception when insufficient_privilege then null;
 end;
 if (select turnos_chat from gestlok_chat_private.sucursales where id=m.id) is distinct from other_schedule then raise exception 'other local changed';end if;
end $qa$;
select 'PASS: midnight save/reopen; exact boundaries; invalid and overlapping shifts rejected; local isolation' as resultado;
rollback;
