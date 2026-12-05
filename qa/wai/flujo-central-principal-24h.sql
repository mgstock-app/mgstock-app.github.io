-- Solo Prueba/Testing. Central principal 24 h (05/12/2026): una PC de local nueva no queda
-- exclusiva, toma su línea solo con el central caído, la devuelve cuando el central vuelve
-- y queda en espera mientras el central da señal. El alta, el equipo y los cambios se revierten.
do $qa$
declare admin_id uuid; admin_email text; root uuid; source uuid; u uuid:=gen_random_uuid(); alias text:='qa-24h-'||substr(replace(gen_random_uuid()::text,'-',''),1,10); r jsonb; s uuid; t uuid; code text; device uuid; preexisting uuid[]; inventory jsonb; line uuid; inst uuid:=gen_random_uuid(); second_inst uuid:=gen_random_uuid(); central_inst uuid:=gen_random_uuid();
 token text:=encode(extensions.gen_random_bytes(32),'hex'); pem text:='-----BEGIN PUBLIC KEY-----'||repeat('A',300);
begin
 if (select count(*) from gestlok_chat_private.sucursales s join gestlok_chat_private.empresas e on e.tenant_id=s.tenant_id where s.slug in ('mi-gusto-munro','mi-gusto-torcuato') and lower(e.nombre_publico)='mi gusto (prueba)')<>2 then raise exception 'Solo ejecutar en Prueba/Testing';end if;
 select array_agg(tenant_id) into preexisting from gestlok_chat_private.empresas;
 begin
  select a.user_id,au.email into strict admin_id,admin_email from gestlok_platform.admins a join auth.users au on au.id=a.user_id order by au.id limit 1;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',admin_id,'email',admin_email,'role','authenticated')::text,true);
  select tenant_id,fuente into root,source from gestlok_chat_private.wai_plantillas_empresa where fuente=(select id from gestlok_chat_private.sucursales where slug='mi-gusto-torcuato');
  insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,aud,role) values(u,alias||'@accesos.gestlok.invalid',now(),'{"gestlok_local_managed":true}','{}','authenticated','authenticated');
  r:=public.gestlok_chat_local_account_admin('crear',u,alias,root,null,'QA 24h (Prueba)','QA 24h '||alias||' (Prueba)','wai','gastronomia',null,'+12025550189',true);
  s:=(r->>'sucursal_id')::uuid;t:=(r->>'tenant_id')::uuid;
  if t=any(preexisting) then raise exception 'QA must use new tenant';end if;
  update gestlok_chat_private.empresas set nombre_publico='QA 24h (Prueba)' where tenant_id=t;
  insert into gestlok_chat_private.wai_recepcion_prueba(habilitacion_id,activo,actualizado_por)
  select h.id,true,admin_id from gestlok_chat_private.whatsapp_premium_habilitaciones h join gestlok_chat_private.sucursales ss on ss.tenant_id=h.tenant_id and ss.local_id=h.local_id where ss.id=s and h.habilitada
  on conflict(habilitacion_id) do update set activo=true;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'email',alias||'@accesos.gestlok.invalid','role','authenticated')::text,true);
  perform public.gestlok_chat_wai_riesgo(s,'aceptar');
  code:=public.gestlok_chat_wai_respaldo_panel(s,'codigo',null)->>'codigo';
  perform set_config('request.jwt.claims','{"role":"anon"}',true);
  r:=public.gestlok_chat_wai_respaldo_vincular(code,token,pem,'PC ficticia 24 h');
  if r->>'aprobado' is distinct from 'true' then raise exception 'Not auto-approved';end if;
  device:=(r->>'id')::uuid;
  if exists(select 1 from gestlok_chat_private.wai_local_exclusivo where sucursal_id=s and activo) then raise exception 'New local PC became exclusive';end if;
  -- Central caído: la PC del local atiende únicamente su línea.
  update gestlok_chat_private.wai_servidor_central set instancia=central_inst,vence_at=clock_timestamp()-interval '1 second' where id;
  inventory:=public.gestlok_chat_wai_respaldo_sync(token,inst,'sincronizar_v2');
  if jsonb_array_length(inventory->'sessions')<>1 then raise exception 'PC did not take its line with the central down';end if;
  line:=(inventory->'sessions'->0->>'id')::uuid;
  if not gestlok_chat_private.wai_turno_vigente(line,inst) then raise exception 'Local lease invalid';end if;
  if public.gestlok_chat_wai_auth(token,inst,line,'guardar',null,null,'[{"t":"creds","k":"session","v":"YQ=="}]')->>'ok' is distinct from 'true' then raise exception 'Cannot persist synthetic auth';end if;
  update gestlok_chat_private.wai_sesiones set estado='conectado',senal_at=clock_timestamp(),wa_verificada_at=clock_timestamp() where habilitacion_id=line;
  perform public.gestlok_chat_wai_respaldo_sync(token,inst,'sincronizar_v2');
  if exists(select 1 from gestlok_chat_private.wai_local_exclusivo where sucursal_id=s and activo) then raise exception 'Connected PC became exclusive';end if;
  -- Vuelve el central: la PC cierra y libera; el central puede retomar la línea.
  update gestlok_chat_private.wai_servidor_central set instancia=central_inst,senal_at=clock_timestamp(),vence_at=clock_timestamp()+interval '45 seconds' where id;
  inventory:=public.gestlok_chat_wai_respaldo_sync(token,inst,'sincronizar_v2');
  if jsonb_array_length(inventory->'sessions')<>0 or inventory->>'cede_central' is distinct from 'true' then raise exception 'PC did not yield to the central';end if;
  perform public.gestlok_chat_wai_respaldo_sync(token,inst,'liberar');
  if gestlok_chat_private.wai_turno_vigente(line,inst) then raise exception 'PC kept its lease';end if;
  if not gestlok_chat_private.wai_turno_vigente(line,central_inst) then raise exception 'Central cannot take the line';end if;
  -- PC reiniciada con el central activo: queda en espera, sin reservar la línea.
  inventory:=public.gestlok_chat_wai_respaldo_sync(token,second_inst,'sincronizar_v2');
  if jsonb_array_length(inventory->'sessions')<>0 or inventory->>'cede_central' is distinct from 'false' then raise exception 'PC took the line with the central alive';end if;
  if exists(select 1 from gestlok_chat_private.wai_respaldo_turnos where dispositivo_id=device and vence_at>clock_timestamp()) then raise exception 'Standby PC reserved a lease';end if;
  raise exception using errcode='ZX024',message='QA central principal 24 h OK; revertir';
 exception when sqlstate 'ZX024' then null;end;
 if exists(select 1 from gestlok_chat_private.empresas where tenant_id=t) or exists(select 1 from gestlok_chat_private.wai_respaldo_dispositivos where sucursal_id=s) or exists(select 1 from auth.users where id=u) then raise exception 'QA data persisted';end if;
end$qa$;
select 'Central principal 24 h: PC nueva sin exclusividad, toma con central caído, devolución al central y espera: OK. Sin datos persistidos.' as resultado;
