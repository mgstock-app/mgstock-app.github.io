-- REEMPLAZADO el 05/12/2026 por qa/wai/flujo-central-principal-24h.sql: la marca «PC exclusiva»
-- se retiró (entornos/sql/wai-central-principal-24h.sql) y este QA ya no corresponde.
-- Solo Prueba/Testing. El alta, los códigos y equipos ficticios se revierten.
do $qa$
declare admin_id uuid; admin_email text; root uuid; source uuid; u uuid:=gen_random_uuid(); alias text:='qa-pc-'||substr(replace(gen_random_uuid()::text,'-',''),1,10); r jsonb; s uuid; t uuid; code text; replacement text; device uuid; preexisting uuid[]; inventory jsonb; line uuid; first_key text; inst uuid:=gen_random_uuid(); second_inst uuid:=gen_random_uuid();
 token text:=encode(extensions.gen_random_bytes(32),'hex'); other text:=encode(extensions.gen_random_bytes(32),'hex'); pem text:='-----BEGIN PUBLIC KEY-----'||repeat('A',300);
begin
 if (select count(*) from gestlok_chat_private.sucursales s join gestlok_chat_private.empresas e on e.tenant_id=s.tenant_id where s.slug in ('mi-gusto-munro','mi-gusto-torcuato') and lower(e.nombre_publico)='mi gusto (prueba)')<>2 then raise exception 'Solo ejecutar en Prueba/Testing';end if;
 select array_agg(tenant_id) into preexisting from gestlok_chat_private.empresas;
 begin
  select a.user_id,au.email into strict admin_id,admin_email from gestlok_platform.admins a join auth.users au on au.id=a.user_id order by au.id limit 1;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',admin_id,'email',admin_email,'role','authenticated')::text,true);
  select tenant_id,fuente into root,source from gestlok_chat_private.wai_plantillas_empresa where fuente=(select id from gestlok_chat_private.sucursales where slug='mi-gusto-torcuato');
  insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,aud,role) values(u,alias||'@accesos.gestlok.invalid',now(),'{"gestlok_local_managed":true}','{}','authenticated','authenticated');
  r:=public.gestlok_chat_local_account_admin('crear',u,alias,root,null,'QA PC (Prueba)','QA PC '||alias||' (Prueba)','wai','gastronomia',null,'+12025550188',true);
  s:=(r->>'sucursal_id')::uuid;t:=(r->>'tenant_id')::uuid;
  if t=any(preexisting) then raise exception 'QA must use new tenant';end if;
  update gestlok_chat_private.empresas set nombre_publico='QA PC (Prueba)' where tenant_id=t;
  insert into gestlok_chat_private.wai_recepcion_prueba(habilitacion_id,activo,actualizado_por)
  select h.id,true,admin_id from gestlok_chat_private.whatsapp_premium_habilitaciones h join gestlok_chat_private.sucursales ss on ss.tenant_id=h.tenant_id and ss.local_id=h.local_id where ss.id=s and h.habilitada
  on conflict(habilitacion_id) do update set activo=true;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'email',alias||'@accesos.gestlok.invalid','role','authenticated')::text,true);
  if gestlok_chat_private.wai_portal_nivel(s) is distinct from 'configurar' then raise exception 'Owner not configured';end if;
  perform public.gestlok_chat_wai_riesgo(s,'aceptar');
  begin perform public.gestlok_chat_wai_respaldo_panel(source,'codigo',null);raise exception 'Cross-local code allowed';exception when insufficient_privilege then null;end;
  code:=public.gestlok_chat_wai_respaldo_panel(s,'codigo',null)->>'codigo';
  perform set_config('request.jwt.claims','{"role":"anon"}',true);
  r:=public.gestlok_chat_wai_respaldo_vincular(code,token,pem,'PC ficticia');
  if r->>'aprobado' is distinct from 'true' or r->>'sucursal' is distinct from s::text then raise exception 'Not auto-approved';end if;
  device:=(r->>'id')::uuid;
  if public.gestlok_chat_wai_respaldo_vincular(code,other,pem,'Código usado') is not null then raise exception 'Code reused';end if;
  if not exists(select 1 from gestlok_chat_private.wai_respaldo_dispositivos where id=device and aprobado and revocado_at is null) then raise exception 'Device not authorized';end if;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'email',alias||'@accesos.gestlok.invalid','role','authenticated')::text,true);
  r:=public.gestlok_chat_wai_respaldo_panel(s,'listar',null);
  if jsonb_array_length(r->'equipos')<>1 or r->'equipos'->0->>'aprobado' is distinct from 'true' then raise exception 'Panel not updated';end if;
  begin
   perform public.gestlok_chat_wai_respaldo_panel(s,'codigo',null);raise exception 'Duplicate code allowed';
  exception when raise_exception then if sqlerrm not like 'Ya existe un equipo autorizado%' then raise;end if;end;
  perform set_config('request.jwt.claims','{"role":"anon"}',true);
  inventory:=public.gestlok_chat_wai_respaldo_sync(token,inst,'sincronizar_v2');
  if jsonb_array_length(inventory->'sessions')<>1 then raise exception 'Local initial inventory missing';end if;
  line:=(inventory->'sessions'->0->>'id')::uuid;first_key:=inventory->'sessions'->0->>'encryption_key';
  if first_key is null then raise exception 'No autonomous key';end if;
  if not exists(select 1 from gestlok_chat_private.wai_local_exclusivo where sucursal_id=s and activo) then raise exception 'New local is not exclusive';end if;
  if not gestlok_chat_private.wai_turno_vigente(line,inst) then raise exception 'Local lease invalid';end if;
  if gestlok_chat_private.wai_turno_vigente(line,(select instancia from gestlok_chat_private.wai_servidor_central where id)) then raise exception 'Central retained local-only lease';end if;
  if public.gestlok_chat_wai_auth(token,inst,line,'guardar',null,null,'[{"t":"creds","k":"session","v":"YQ=="}]')->>'ok' is distinct from 'true' then raise exception 'Cannot persist synthetic auth';end if;
  update gestlok_chat_private.wai_respaldo_turnos set vence_at=clock_timestamp()-interval '1 second' where dispositivo_id=device;
  inventory:=public.gestlok_chat_wai_respaldo_sync(token,second_inst,'sincronizar_v2');
  if inventory->'sessions'->0->>'encryption_key' is distinct from first_key then raise exception 'Session key changed during restart';end if;
  if public.gestlok_chat_wai_auth(token,second_inst,line,'leer','creds',array['session'],null)->'valores'->>'session' is distinct from 'YQ==' then raise exception 'Lost session after restart';end if;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'email',alias||'@accesos.gestlok.invalid','role','authenticated')::text,true);
  perform public.gestlok_chat_wai_respaldo_panel(s,'revocar',device);
  replacement:=public.gestlok_chat_wai_respaldo_panel(s,'codigo',null)->>'codigo';
  perform set_config('request.jwt.claims','{"role":"anon"}',true);
  if public.gestlok_chat_wai_respaldo_vincular(replacement,other,pem,'PC reemplazo')->>'aprobado' is distinct from 'true' then raise exception 'Replacement not auto-approved';end if;
  raise exception using errcode='ZX001',message='QA autoaprobación OK; revertir';
 exception when sqlstate 'ZX001' then null;end;
 if exists(select 1 from gestlok_chat_private.empresas where tenant_id=t) or exists(select 1 from gestlok_chat_private.wai_respaldo_dispositivos where sucursal_id=s) or exists(select 1 from auth.users where id=u) then raise exception 'QA data persisted';end if;
end$qa$;
select 'Alta exclusiva, recuperación sin central, sesión conservada, aislamiento y revocación: OK. Sin datos persistidos.' as resultado;
