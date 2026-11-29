-- SOLO GESTLOK PRUEBA. Completa las dependencias de alta de WAI y restaura la exclusión de turnos de respaldo.
-- No se copian empresas, usuarios ni datos de producción. No activa WAI ni respaldos.
do $$ begin
 if to_regclass('public.gestlok_tiendas') is not null or to_regclass('gestlok_chat_private.wai_respaldo_turnos') is null then
  raise exception 'Esta reparación corresponde únicamente a Prueba con el esquema de respaldo instalado';
 end if;
end $$;
create table if not exists gestlok_platform.companies (
 tenant_id uuid primary key references gestlok_tenancy.tenants(id) on delete restrict,
 code text not null unique,
 name text not null,
 local_id text not null unique,
 local_name text not null,
 owner_email text not null unique,
 mode text not null check(mode in ('fisica','online','mixta')),
 created_by uuid not null references auth.users(id),
 created_at timestamptz not null default now()
);
alter table gestlok_platform.companies enable row level security;
revoke all on gestlok_platform.companies from public,anon,authenticated;
CREATE OR REPLACE FUNCTION public.gestlok_creator_prepare_company(p_name text, p_owner_email text, p_mode text, p_local_name text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 v_tenant uuid:=gen_random_uuid();
 v_local text:='loc-'||substr(replace(v_tenant::text,'-',''),1,20);
 v_code text:='neg-'||substr(replace(v_tenant::text,'-',''),1,24);
 v_name text:=trim(coalesce(p_name,''));
 v_owner text:=lower(trim(coalesce(p_owner_email,'')));
 v_local_name text:=trim(coalesce(p_local_name,''));
begin
 if auth.uid() is null or not exists (select 1 from gestlok_platform.admins a where a.user_id=auth.uid()) then
   raise exception 'Acceso exclusivo de la creadora' using errcode='42501';
 end if;
 if length(v_name) not between 2 and 100 or length(v_local_name) not between 2 and 100 then
   raise exception 'Empresa y local deben tener entre 2 y 100 caracteres';
 end if;
 if length(v_owner)>254 or v_owner !~ '^[a-z0-9._%+\-]+@[a-z0-9\-]+(\.[a-z0-9\-]+)+$' then
   raise exception 'Correo del dueño inválido';
 end if;
 if p_mode is distinct from 'fisica' then
   raise exception 'Modalidad inválida';
 end if;
 if exists(select 1 from public.docs d where d.col='equipo' and lower(d.data->>'email')=v_owner)
    or exists(select 1 from gestlok_platform.admins a join auth.users u on u.id=a.user_id
              where lower(u.email)=v_owner) then
   raise exception 'El correo ya está asignado a otra empresa';
 end if;
 insert into gestlok_tenancy.tenants(id,code) values(v_tenant,v_code);
 insert into public.docs(col,id,data,tenant_id,updated_by)
 values('locales',v_local,jsonb_build_object('nombre',v_local_name,'orden',1),v_tenant,'gestlok-platform');
 insert into public.docs(col,id,data,tenant_id,updated_by)
 values('equipo',v_owner,jsonb_build_object('email',v_owner,'rol','dueno',
       'locales',jsonb_build_array(v_local),'agregado',(extract(epoch from now())*1000)::bigint),
       v_tenant,'gestlok-platform');
 insert into public.docs(col,id,data,tenant_id,updated_by)
 values('configuracion_negocio','empresa-'||v_tenant::text,
       jsonb_build_object('tipo',p_mode,'actualizado',(extract(epoch from now())*1000)::bigint),
       v_tenant,'gestlok-platform');
 insert into gestlok_platform.companies(tenant_id,code,name,local_id,local_name,owner_email,mode,created_by)
 values(v_tenant,v_code,v_name,v_local,v_local_name,v_owner,p_mode,auth.uid());
 return jsonb_build_object('tenant_id',v_tenant,'local_id',v_local,'code',v_code,
    'empresa',v_name,'local',v_local_name,'modalidad',p_mode,'propietario',v_owner);
end
$function$;
revoke all on function public.gestlok_creator_prepare_company(text,text,text,text) from public,anon,authenticated;
CREATE OR REPLACE FUNCTION public.gestlok_creator_add_brand_local(p_parent_tenant uuid, p_local_name text, p_owner_email text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 v_root uuid;v_target uuid;v_existing uuid;v_brand text;v_mode text;v_local text;
 v_name text:=btrim(coalesce(p_local_name,''));
 v_email text:=lower(btrim(coalesce(p_owner_email,'')));
 v_setup jsonb;v_new_group boolean:=false;
begin
 perform gestlok_platform.require_admin();
 if not exists(select 1 from gestlok_tenancy.tenants where id=p_parent_tenant) then
  raise exception 'Empresa inexistente' using errcode='P0002';
 end if;
 if length(v_name) not between 2 and 80 then
  raise exception 'Ingresá un nombre de local de 2 a 80 caracteres' using errcode='22023';
 end if;
 if length(v_email)>254 or v_email !~ '^[a-z0-9._%+\-]+@[a-z0-9\-]+(\.[a-z0-9\-]+)+$' then
  raise exception 'Ingresá un correo de dueño válido' using errcode='22023';
 end if;
 select coalesce(m.root_tenant,p_parent_tenant) into v_root
 from gestlok_tenancy.tenants t
 left join gestlok_platform.brand_memberships m on m.tenant_id=t.id
 where t.id=p_parent_tenant;
 perform pg_advisory_xact_lock(hashtextextended(v_root::text,0));
 select coalesce(m.brand_name,c.name,
   case when v_root='cb0dc04a-9a13-434f-a3d0-47f1d8f39670'::uuid then 'Mi Gusto' end,'Empresa'),
   coalesce(c.mode,(select d.data->>'tipo' from public.docs d
     where d.col='configuracion_negocio' and d.tenant_id=v_root limit 1),'fisica')
 into v_brand,v_mode from gestlok_tenancy.tenants t
 left join gestlok_platform.brand_memberships m on m.tenant_id=t.id
 left join gestlok_platform.companies c on c.tenant_id=t.id where t.id=v_root;
 if v_mode not in ('fisica','online','mixta') then v_mode:='fisica';end if;
 insert into gestlok_platform.brand_memberships(tenant_id,root_tenant,brand_name)
 values(v_root,v_root,v_brand) on conflict(tenant_id) do nothing;
 select d.tenant_id into v_existing from public.docs d
 where d.col='equipo' and lower(d.data->>'email')=v_email limit 1;
 if v_existing is not null then
  if not exists(select 1 from public.docs d where d.col='equipo' and d.tenant_id=v_existing
     and lower(d.data->>'email')=v_email and d.data->>'rol'='dueno')
    or coalesce((select m.root_tenant from gestlok_platform.brand_memberships m
       where m.tenant_id=v_existing),v_existing)<>v_root then
   raise exception 'El correo ya está asignado a otro rol o empresa. No se cambió ningún permiso.'
    using errcode='42501';
  end if;
  v_target:=v_existing;
 else
  v_setup:=public.gestlok_creator_prepare_company(v_brand,v_email,v_mode,v_name);
  v_target:=(v_setup->>'tenant_id')::uuid;
  v_local:=v_setup->>'local_id';
  v_new_group:=true;
  insert into gestlok_platform.brand_memberships(tenant_id,root_tenant,brand_name)
    values(v_target,v_root,v_brand);
 end if;
 if not v_new_group then
  if exists(select 1 from public.docs d where d.col='locales' and d.tenant_id=v_target
      and lower(btrim(d.data->>'nombre'))=lower(v_name)) then
   raise exception 'Ese nombre de local ya está registrado para el mismo grupo de dueños'
     using errcode='23505';
  end if;
  v_local:='loc-'||substr(replace(gen_random_uuid()::text,'-',''),1,20);
  insert into public.docs(col,id,data,tenant_id,updated_by)
  values('locales',v_local,jsonb_build_object('nombre',v_name,'orden',
     1+(select count(*) from public.docs d where d.col='locales' and d.tenant_id=v_target)),
     v_target,'gestlok-platform');
 end if;
 -- Registra solo la sucursal nueva en GESTLOK Chat. El chat público queda apagado.
 if exists(select 1 from gestlok_chat_private.empresas e
      where e.tenant_id=v_target and e.habilitada)
    or exists(select 1 from gestlok_chat_private.empresas e
      where e.tenant_id=v_root and e.habilitada) then
   perform public.gestlok_chat_admin_habilitar(v_target,v_brand,
    jsonb_build_array(jsonb_build_object('local_id',v_local,'nombre',v_name)));
 end if;
 return jsonb_build_object('ok',true,'empresa',v_brand,'local',v_name,
  'local_id',v_local,'tenant_id',v_target,'owner_email',v_email,
  'grupo_nuevo',v_new_group,'registro_requerido',v_new_group);
end $function$;
revoke all on function public.gestlok_creator_add_brand_local(uuid,text,text) from public,anon,authenticated;
-- The WAI definer RPCs call the two provisioning helpers internally.
CREATE OR REPLACE FUNCTION public.gestlok_chat_wai_central_sync(p_clave text, p_instancia uuid, p_accion text DEFAULT 'sincronizar'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare c gestlok_chat_private.wai_servidor_central; l record; k text; k_hash text; resultado jsonb:='[]'::jsonb;
begin
 if p_clave is null or p_clave !~ '^[a-f0-9]{64}$' or p_instancia is null
 or not coalesce((select habilitado from gestlok_chat_private.wai_piloto_entorno where id),false) then return null;end if;
 select * into c from gestlok_chat_private.wai_servidor_central where id and clave_hash=encode(sha256(convert_to(p_clave,'UTF8')),'hex') for update;
 if not found then return null;end if;
 if c.instancia is distinct from p_instancia and c.vence_at>clock_timestamp() then return jsonb_build_object('ok',false,'ocupado',true);end if;
 if p_accion='liberar' then
  if c.instancia=p_instancia then
   update gestlok_chat_private.wai_servidor_central set instancia=null,vence_at=null where id;
   update gestlok_chat_private.wai_sesiones set estado='sin_senal',senal_at=null,wa_verificada_at=null,qr=null,qr_vence=null,opciones_at=null,multi_at=null
   where central_instancia=p_instancia;
  end if;
  return jsonb_build_object('ok',true);
 elsif p_accion is distinct from 'sincronizar' then return null;end if;
 update gestlok_chat_private.wai_servidor_central set instancia=p_instancia,senal_at=clock_timestamp(),vence_at=clock_timestamp()+interval '45 seconds' where id;
 -- Paused / removed lines stop receiving and no longer have a live signal.
 update gestlok_chat_private.wai_sesiones w set estado='sin_senal',senal_at=null,wa_verificada_at=null,qr=null,qr_vence=null,opciones_at=null,multi_at=null
 where w.central_instancia is not null and not exists(select 1 from gestlok_chat_private.wai_central_lineas() a where a.id=w.habilitacion_id) and w.senal_at is not null;
 for l in select a.* from gestlok_chat_private.wai_central_lineas() a where not exists(select 1 from gestlok_chat_private.wai_respaldo_turnos t where t.habilitacion_id=a.id and t.vence_at>clock_timestamp()) order by a.id loop
  k=encode(extensions.hmac(convert_to('wai-central-v1:'||p_instancia::text||':'||l.id::text,'UTF8'),decode(p_clave,'hex'),'sha256'),'hex');
  k_hash=encode(sha256(convert_to(k,'UTF8')),'hex');
  -- First enrollment transfers control from the manually configured connector.
  -- Same line ID keeps the private WhatsApp credentials on the same machine.
  insert into gestlok_chat_private.wai_sesiones(habilitacion_id,clave_hash,central_instancia)
  values(l.id,k_hash,p_instancia)
  on conflict(habilitacion_id) do update set clave_hash=excluded.clave_hash,central_instancia=excluded.central_instancia,
  revision=gen_random_uuid(),orden=case when wai_sesiones.orden='qr_forzado' then 'qr_forzado' else 'reconectar' end,solicitada_at=clock_timestamp(),estado='sin_senal',senal_at=null,wa_verificada_at=null,
  qr=null,qr_vence=null,opciones_at=null,imagenes_at=null,salsas_at=null,multi_at=null,multi_revision=null
  where wai_sesiones.clave_hash is distinct from excluded.clave_hash or wai_sesiones.central_instancia is distinct from excluded.central_instancia;
  resultado=resultado||jsonb_build_array(jsonb_build_object('id',l.id,'number',l.numero,'key',k));
 end loop;
 return jsonb_build_object('ok',true,'sessions',resultado,'lease_seconds',45);
end$function$;
