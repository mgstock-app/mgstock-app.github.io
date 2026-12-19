-- Prueba/Testing only. Auth fixtures and challenges all rolled back; no real tokens minted.
do $qa$
declare u uuid:=gen_random_uuid(); ses uuid:=gen_random_uuid(); challenge_id uuid; r jsonb; origin text:='https://gestlok-prueba.vercel.app'; desk text:=repeat('a',64); scan text:=repeat('b',64); pin text:='123456';
begin
 if not exists(select 1 from gestlok_chat_private.empresas where lower(nombre_publico)='mi gusto (prueba)') or to_regprocedure('public.mi_acceso()') is not null then raise exception 'Solo entorno aislado Prueba/Testing';end if;
 if has_function_privilege('anon','public.gestlok_qr_operation(text,text,uuid,text,text,text,uuid,uuid)','EXECUTE') or has_function_privilege('authenticated','public.gestlok_qr_operation(text,text,uuid,text,text,text,uuid,uuid)','EXECUTE') or not has_function_privilege('service_role','public.gestlok_qr_operation(text,text,uuid,text,text,text,uuid,uuid)','EXECUTE') then raise exception 'RPC de desafíos expuesta';end if;
 begin
  insert into auth.users(id,email,email_confirmed_at,created_at,updated_at,aud,role) values(u,'qa-qr-'||u||'@example.invalid',now(),now(),now(),'authenticated','authenticated');
  insert into auth.sessions(id,user_id,created_at,updated_at,not_after) values(ses,u,now(),now(),now()+interval '1 hour');
  begin perform public.gestlok_qr_operation('create','https://gestlok.com.ar',null,desk,scan,pin);raise exception 'Aceptó origen de producción';exception when invalid_parameter_value then null;end;
  r=public.gestlok_qr_operation('create',origin,null,desk,scan,pin);challenge_id=(r->>'id')::uuid;
  if public.gestlok_qr_operation('preview',origin,challenge_id,scan,null,null,u,ses)->>'state' is distinct from 'unsupported' then raise exception 'Permitió usuario no listado';end if;
  insert into gestlok_qr_private.pilot_users(user_id,enabled,expires_at) values(u,true,now()+interval '1 hour');
  if public.gestlok_qr_operation('preview',origin,challenge_id,desk,null,null,u,ses)->>'state' is distinct from 'expired' then raise exception 'Aceptó secreto de PC para escaneo';end if;
  if public.gestlok_qr_operation('preview',origin,challenge_id,scan,null,null,u,ses)->>'code' is distinct from pin then raise exception 'No muestra PIN correcto';end if;
  if public.gestlok_qr_operation('approve',origin,challenge_id,scan,null,'111111',u,ses)->>'state' is distinct from 'invalid' then raise exception 'Aceptó PIN incorrecto';end if;
  if public.gestlok_qr_operation('approve',origin,challenge_id,scan,null,pin,u,ses)->>'state' is distinct from 'approved' then raise exception 'No aprobó';end if;
  if public.gestlok_qr_operation('claim',origin,challenge_id,scan)->>'state' is distinct from 'expired' then raise exception 'Escaneo no debe canjear';end if;
  if public.gestlok_qr_operation('claim',origin,challenge_id,desk)->>'state' is distinct from 'claimed' then raise exception 'Canje no válido';end if;
  if public.gestlok_qr_operation('claim',origin,challenge_id,desk)->>'state' is distinct from 'expired' then raise exception 'Replay permitido';end if;
  challenge_id=(public.gestlok_qr_operation('create',origin,null,desk,scan,pin)->>'id')::uuid;
  perform public.gestlok_qr_operation('approve',origin,challenge_id,scan,null,pin,u,ses);
  update gestlok_qr_private.pilot_users set enabled=false where user_id=u;
  if public.gestlok_qr_operation('claim',origin,challenge_id,desk)->>'state' is distinct from 'expired' then raise exception 'Canje tras revocar acceso';end if;
  update gestlok_qr_private.pilot_users set enabled=true where user_id=u;
  challenge_id=(public.gestlok_qr_operation('create',origin,null,desk,scan,pin)->>'id')::uuid;
  perform public.gestlok_qr_operation('approve',origin,challenge_id,scan,null,pin,u,ses);
  update auth.sessions set not_after=now()-interval '1 minute' where auth.sessions.id=ses;
  if public.gestlok_qr_operation('claim',origin,challenge_id,desk)->>'state' is distinct from 'expired' then raise exception 'Canje tras caducar sesión móvil';end if;
  update auth.sessions set not_after=now()+interval '1 hour' where auth.sessions.id=ses;
  challenge_id=(public.gestlok_qr_operation('create',origin,null,desk,scan,pin)->>'id')::uuid;
  insert into auth.mfa_factors(id,user_id,factor_type,status,created_at,updated_at) values(gen_random_uuid(),u,'totp','verified',now(),now());
  if public.gestlok_qr_operation('preview',origin,challenge_id,scan,null,null,u,ses)->>'state' is distinct from 'unsupported' then raise exception 'MFA no rechazado';end if;
  delete from auth.mfa_factors where user_id=u;
  update gestlok_qr_private.challenges set expires_at=now()-interval '1 minute' where gestlok_qr_private.challenges.id=challenge_id;
  if public.gestlok_qr_operation('preview',origin,challenge_id,scan,null,null,u,ses)->>'state' is distinct from 'expired' then raise exception 'QR vencido aceptado';end if;
  raise exception using errcode='ZX031',message='QA OK revertir';
 exception when sqlstate 'ZX031' then null;end;
end$qa$;
select 'OK: origen aislado, usuario no autorizado, PIN, secretos separados, canje único/replay, revocación, expiración de sesión y QR, MFA, permisos RPC. Todo revertido.' resultado;
