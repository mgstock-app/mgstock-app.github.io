-- Respaldo de una sucursal. Nunca se entrega la clave central al equipo del comercio.
-- Instalar primero en Prueba; solo la administradora puede habilitar enrolamiento.
begin;
create table if not exists gestlok_chat_private.wai_respaldo_control(
 id boolean primary key default true check(id), habilitado boolean not null default false
);
insert into gestlok_chat_private.wai_respaldo_control(id) values(true) on conflict do nothing;
create table if not exists gestlok_chat_private.wai_respaldo_codigos(
 codigo_hash text primary key check(codigo_hash ~ '^[a-f0-9]{64}$'),
 sucursal_id uuid not null references gestlok_chat_private.sucursales(id),
 creado_por uuid not null, vence_at timestamptz not null
);
create table if not exists gestlok_chat_private.wai_respaldo_dispositivos(
 id uuid primary key default gen_random_uuid(),
 sucursal_id uuid not null references gestlok_chat_private.sucursales(id),
 creado_por uuid not null, nombre text not null check(length(nombre) between 1 and 80),
 token_hash text not null unique check(token_hash ~ '^[a-f0-9]{64}$'),
 publica text not null check(length(publica) between 200 and 1600),
 aprobado boolean not null default false, revocado_at timestamptz,
 creado_at timestamptz not null default clock_timestamp(), senal_at timestamptz
);
create table if not exists gestlok_chat_private.wai_respaldo_llaves(
 dispositivo_id uuid not null references gestlok_chat_private.wai_respaldo_dispositivos(id),
 habilitacion_id uuid not null references gestlok_chat_private.whatsapp_premium_habilitaciones(id),
 generacion text not null, sobre text not null check(length(sobre) between 100 and 2000),
 primary key(dispositivo_id,habilitacion_id)
);
create table if not exists gestlok_chat_private.wai_respaldo_turnos(
 habilitacion_id uuid primary key references gestlok_chat_private.whatsapp_premium_habilitaciones(id),
 dispositivo_id uuid not null references gestlok_chat_private.wai_respaldo_dispositivos(id),
 instancia uuid not null, vence_at timestamptz not null
);
-- A store designates at most one Windows PC and one Android phone. Old
-- Windows enrollments remain valid; ordinary web/app logins aren't enrollments.
alter table gestlok_chat_private.wai_respaldo_control add column if not exists android_habilitado boolean not null default false;
alter table gestlok_chat_private.wai_respaldo_codigos add column if not exists tipo text not null default 'windows' check(tipo in ('windows','android'));
alter table gestlok_chat_private.wai_respaldo_dispositivos add column if not exists tipo text not null default 'windows' check(tipo in ('windows','android'));
create unique index if not exists wai_respaldo_un_equipo_por_tipo on gestlok_chat_private.wai_respaldo_dispositivos(sucursal_id,tipo)
 where aprobado and revocado_at is null;
do $$declare t text;begin
 foreach t in array array['wai_respaldo_control','wai_respaldo_codigos','wai_respaldo_dispositivos','wai_respaldo_llaves','wai_respaldo_turnos'] loop
  execute format('alter table gestlok_chat_private.%I enable row level security',t);
  execute format('revoke all on gestlok_chat_private.%I from public,anon,authenticated',t);
 end loop;
end$$;
create or replace function gestlok_chat_private.wai_respaldo_hash(p text) returns text language sql immutable set search_path='' as
 $$select encode(sha256(convert_to(p,'UTF8')),'hex')$$;
revoke all on function gestlok_chat_private.wai_respaldo_hash(text) from public,anon,authenticated;
create or replace function gestlok_chat_private.wai_respaldo_habilitado() returns boolean language sql stable set search_path='' as
 $$select coalesce((select habilitado from gestlok_chat_private.wai_respaldo_control where id),false) and coalesce((select habilitado from gestlok_chat_private.wai_piloto_entorno where id),false)$$;
revoke all on function gestlok_chat_private.wai_respaldo_habilitado() from public,anon,authenticated;
create or replace function gestlok_chat_private.wai_respaldo_android_habilitado() returns boolean language sql stable set search_path='' as
 $$select gestlok_chat_private.wai_respaldo_habilitado() and coalesce((select android_habilitado from gestlok_chat_private.wai_respaldo_control where id),false)$$;
revoke all on function gestlok_chat_private.wai_respaldo_android_habilitado() from public,anon,authenticated;
-- One admin/owner-authorized code, expires in 10 minutes. No credential is returned by listar.
create or replace function public.gestlok_chat_wai_respaldo_panel(p_sucursal uuid default null,p_accion text default 'listar',p_dispositivo uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a boolean; k text; u uuid:=auth.uid(); n text; plataforma text; d gestlok_chat_private.wai_respaldo_dispositivos;
begin
 if u is null then raise exception 'Sin permiso' using errcode='42501';end if;
 a:=gestlok_chat_private.es_creadora_chat();
 if a then perform gestlok_platform.require_admin();
 else
  if p_sucursal is null then raise exception 'Sin permiso' using errcode='42501';end if;
  n:=gestlok_chat_private.wai_portal_nivel(p_sucursal);
  if n is distinct from 'configurar' then raise exception 'Solo dueño o administración' using errcode='42501';end if;
 end if;
 if p_accion in ('habilitar','deshabilitar') then
  if not a then raise exception 'Solo administración' using errcode='42501';end if;
  update gestlok_chat_private.wai_respaldo_control set habilitado=(p_accion='habilitar') where id;
 elsif p_accion in ('habilitar_android','deshabilitar_android') then
  if not a then raise exception 'Solo administración' using errcode='42501';end if;
  update gestlok_chat_private.wai_respaldo_control set android_habilitado=(p_accion='habilitar_android') where id;
 elsif p_accion in ('codigo','codigo_android') then
  plataforma:=case when p_accion='codigo_android' then 'android' else 'windows' end;
  if plataforma='android' and not gestlok_chat_private.wai_respaldo_android_habilitado() then raise exception 'Respaldo Android no habilitado';end if;
  if not gestlok_chat_private.wai_respaldo_habilitado() or p_sucursal is null or not exists(select 1 from gestlok_chat_private.wai_central_lineas() where sucursal=p_sucursal) then raise exception 'Respaldo no habilitado para este local';end if;
  perform pg_advisory_xact_lock(hashtextextended('wai-local-code:'||p_sucursal::text||':'||u::text||':'||plataforma,0));
  -- A fresh code supersedes earlier codes from this owner/local.
  delete from gestlok_chat_private.wai_respaldo_codigos where vence_at<=clock_timestamp() or (sucursal_id=p_sucursal and creado_por=u and tipo=plataforma);
  k=encode(extensions.gen_random_bytes(32),'hex');
  insert into gestlok_chat_private.wai_respaldo_codigos(codigo_hash,sucursal_id,creado_por,vence_at,tipo) values(gestlok_chat_private.wai_respaldo_hash(k),p_sucursal,u,clock_timestamp()+interval '10 minutes',plataforma);
  return jsonb_build_object('codigo',k,'vence_segundos',600,'tipo',plataforma);
 elsif p_accion in ('aprobar','revocar') then
  perform 1 from gestlok_chat_private.wai_servidor_central where id for update;
  select * into d from gestlok_chat_private.wai_respaldo_dispositivos where id=p_dispositivo and (a and p_sucursal is null or sucursal_id=p_sucursal) for update;
  if not found then raise exception 'Dispositivo no autorizado' using errcode='42501';end if;
  if p_accion='aprobar' then
   if not a or d.revocado_at is not null or not gestlok_chat_private.wai_respaldo_habilitado() or not exists(select 1 from gestlok_chat_private.wai_central_lineas() where sucursal=d.sucursal_id) then raise exception 'Solo administración puede aprobar un equipo de un local activo' using errcode='42501';end if;
   if d.tipo='android' and not gestlok_chat_private.wai_respaldo_android_habilitado() then raise exception 'Respaldo Android no habilitado';end if;
   if exists(select 1 from gestlok_chat_private.wai_respaldo_dispositivos x where x.sucursal_id=d.sucursal_id and x.tipo=d.tipo and x.id<>d.id and x.aprobado and x.revocado_at is null) then
    raise exception 'Ya existe un equipo aprobado de este tipo. Revocá el anterior primero.';
   end if;
   update gestlok_chat_private.wai_respaldo_dispositivos set aprobado=true where id=d.id;
  else
   update gestlok_chat_private.wai_respaldo_dispositivos set revocado_at=clock_timestamp(),aprobado=false where id=d.id;
   delete from gestlok_chat_private.wai_respaldo_llaves where dispositivo_id=d.id;
   -- Reserve the old lease until expiry. Do not allow immediate concurrent socket.
   update gestlok_chat_private.wai_sesiones w set clave_hash=encode(extensions.gen_random_bytes(32),'hex'),revision=gen_random_uuid(),estado='sin_senal',senal_at=null,wa_verificada_at=null,qr=null,qr_vence=null
    where exists(select 1 from gestlok_chat_private.wai_respaldo_turnos t where t.dispositivo_id=d.id and t.habilitacion_id=w.habilitacion_id and t.instancia=w.central_instancia and t.vence_at>clock_timestamp());
  end if;
 elsif p_accion is distinct from 'listar' then raise exception 'Acción inválida';end if;
 return jsonb_build_object('habilitado',gestlok_chat_private.wai_respaldo_habilitado(),'administradora',a,'android_habilitado',gestlok_chat_private.wai_respaldo_android_habilitado(),
 'equipos',coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'sucursal',x.sucursal_id,'local',s.nombre,'empresa',e.nombre_publico,'nombre',x.nombre,'tipo',x.tipo,'aprobado',x.aprobado,'revocado',x.revocado_at is not null,'senal_at',x.senal_at,
  'atendiendo',exists(select 1 from gestlok_chat_private.wai_respaldo_turnos t where t.dispositivo_id=x.id and t.vence_at>clock_timestamp() and x.aprobado and x.revocado_at is null),
  'preparado',exists(select 1 from gestlok_chat_private.wai_respaldo_llaves l join gestlok_chat_private.wai_servidor_central c on c.id and c.clave_hash=l.generacion where l.dispositivo_id=x.id)) order by x.creado_at desc)
 from gestlok_chat_private.wai_respaldo_dispositivos x join gestlok_chat_private.sucursales s on s.id=x.sucursal_id join gestlok_chat_private.empresas e on e.tenant_id=s.tenant_id where (a and p_sucursal is null) or x.sucursal_id=p_sucursal),'[]'::jsonb));
end$$;
revoke all on function public.gestlok_chat_wai_respaldo_panel(uuid,text,uuid) from public,anon,authenticated;
grant execute on function public.gestlok_chat_wai_respaldo_panel(uuid,text,uuid) to authenticated;
create or replace function public.gestlok_chat_wai_respaldo_vincular(p_codigo text,p_token text,p_publica text,p_nombre text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare c gestlok_chat_private.wai_respaldo_codigos; i uuid;
begin
 if not gestlok_chat_private.wai_respaldo_habilitado() or p_codigo is null or p_codigo !~ '^[a-f0-9]{64}$' or p_token is null or p_token !~ '^[a-f0-9]{64}$' or coalesce(length(p_publica),0) not between 200 and 1600 or p_publica not like '-----BEGIN PUBLIC KEY-----%' or coalesce(length(trim(p_nombre)),0) not between 1 and 80 then return null;end if;
 delete from gestlok_chat_private.wai_respaldo_codigos where codigo_hash=gestlok_chat_private.wai_respaldo_hash(p_codigo) and vence_at>clock_timestamp() returning * into c;
 if not found or (c.tipo='android' and not gestlok_chat_private.wai_respaldo_android_habilitado()) or not exists(select 1 from gestlok_chat_private.wai_central_lineas() where sucursal=c.sucursal_id) then return null;end if;
 insert into gestlok_chat_private.wai_respaldo_dispositivos(sucursal_id,creado_por,nombre,token_hash,publica,tipo) values(c.sucursal_id,c.creado_por,trim(p_nombre),gestlok_chat_private.wai_respaldo_hash(p_token),p_publica,c.tipo) returning id into i;
 return jsonb_build_object('id',i,'sucursal',c.sucursal_id,'tipo',c.tipo);
end$$;
revoke all on function public.gestlok_chat_wai_respaldo_vincular(text,text,text,text) from public,anon,authenticated;
grant execute on function public.gestlok_chat_wai_respaldo_vincular(text,text,text,text) to anon,authenticated;
-- Only the active CENTRAL connector sees public encryption keys and provisions the existing
-- per-line derived key, encrypted on the connector to the approved computer's public key.
create or replace function public.gestlok_chat_wai_respaldo_provisionar(p_clave text,p_instancia uuid,p_dispositivo uuid default null,p_id uuid default null,p_sobre text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare c gestlok_chat_private.wai_servidor_central;
begin
 if not gestlok_chat_private.wai_respaldo_habilitado() or p_clave is null or p_clave !~ '^[a-f0-9]{64}$' then return null;end if;
 select * into c from gestlok_chat_private.wai_servidor_central where id and clave_hash=gestlok_chat_private.wai_respaldo_hash(p_clave) and instancia=p_instancia and vence_at>clock_timestamp() for update;
 if not found then return null;end if;
 if p_dispositivo is null and p_id is null and p_sobre is null then
  return coalesce((select jsonb_agg(jsonb_build_object('dispositivo',d.id,'id',l.id,'publica',d.publica))
   from (select d.id,d.publica,a.id as linea from gestlok_chat_private.wai_respaldo_dispositivos d
    join gestlok_chat_private.wai_central_lineas() a on a.sucursal=d.sucursal_id
    where d.aprobado and d.revocado_at is null and (d.tipo='windows' or gestlok_chat_private.wai_respaldo_android_habilitado()) and not exists(select 1 from gestlok_chat_private.wai_respaldo_llaves k where k.dispositivo_id=d.id and k.habilitacion_id=a.id and k.generacion=c.clave_hash) limit 30) p
   join gestlok_chat_private.wai_respaldo_dispositivos d on d.id=p.id
   join gestlok_chat_private.wai_central_lineas() l on l.id=p.linea),'[]'::jsonb);
 end if;
 if coalesce(length(p_sobre),0) not between 100 and 2000 or p_sobre !~ '^[A-Za-z0-9+/]+={0,2}$' or not exists(select 1 from gestlok_chat_private.wai_respaldo_dispositivos d join gestlok_chat_private.wai_central_lineas() a on a.sucursal=d.sucursal_id where d.id=p_dispositivo and a.id=p_id and d.aprobado and d.revocado_at is null and (d.tipo='windows' or gestlok_chat_private.wai_respaldo_android_habilitado())) then return null;end if;
 insert into gestlok_chat_private.wai_respaldo_llaves values(p_dispositivo,p_id,c.clave_hash,p_sobre)
 on conflict(dispositivo_id,habilitacion_id) do update set generacion=excluded.generacion,sobre=excluded.sobre;
 return jsonb_build_object('ok',true);
end$$;
revoke all on function public.gestlok_chat_wai_respaldo_provisionar(text,uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.gestlok_chat_wai_respaldo_provisionar(text,uuid,uuid,uuid,text) to anon,authenticated;
-- Single-owner lease. Serialize with legacy central heartbeat via its singleton row.
create or replace function public.gestlok_chat_wai_respaldo_sync(p_token text,p_instancia uuid,p_accion text default 'sincronizar')
returns jsonb language plpgsql security definer set search_path='' as $$
declare d gestlok_chat_private.wai_respaldo_dispositivos;c gestlok_chat_private.wai_servidor_central;l record;k text;kh text;resultado jsonb:='[]'::jsonb;
begin
 if p_token is null or p_token !~ '^[a-f0-9]{64}$' or p_instancia is null or not gestlok_chat_private.wai_respaldo_habilitado() then return null;end if;
 select * into c from gestlok_chat_private.wai_servidor_central where id for update;
 if not found then return null;end if;
 select * into d from gestlok_chat_private.wai_respaldo_dispositivos where token_hash=gestlok_chat_private.wai_respaldo_hash(p_token) and revocado_at is null for update;
 if not found or (d.tipo='android' and not gestlok_chat_private.wai_respaldo_android_habilitado()) then return null;end if;
 update gestlok_chat_private.wai_respaldo_dispositivos set senal_at=clock_timestamp() where id=d.id;
 if p_accion='liberar' then
  update gestlok_chat_private.wai_sesiones w set estado='sin_senal',senal_at=null,wa_verificada_at=null,qr=null,qr_vence=null
   where exists(select 1 from gestlok_chat_private.wai_respaldo_turnos t where t.dispositivo_id=d.id and t.instancia=p_instancia and t.habilitacion_id=w.habilitacion_id and w.central_instancia=p_instancia);
  delete from gestlok_chat_private.wai_respaldo_turnos where dispositivo_id=d.id and instancia=p_instancia;
  return jsonb_build_object('ok',true);
 elsif p_accion is distinct from 'sincronizar' then return null;end if;
 if not d.aprobado then return jsonb_build_object('ok',false,'pendiente',true);end if;
 -- Central has recovered. Keep the lease reserved until the local runner explicitly
 -- closes its sockets and acknowledges release (or its lease expires).
 if c.vence_at>clock_timestamp() then
  return jsonb_build_object('ok',true,'sessions','[]'::jsonb,'cede_central',exists(select 1 from gestlok_chat_private.wai_respaldo_turnos where dispositivo_id=d.id and instancia=p_instancia and vence_at>clock_timestamp()));
 end if;
 -- Android remains in standby while the authorised Windows PC is online
 -- and prepared for EVERY enabled line of its own store. If the PC returns,
 -- the phone must close ALL its sockets before releasing its reserved leases.
 if d.tipo='android' and exists(
  select 1 from gestlok_chat_private.wai_respaldo_dispositivos pc
   where pc.sucursal_id=d.sucursal_id and pc.tipo='windows' and pc.aprobado and pc.revocado_at is null
    and pc.senal_at>clock_timestamp()-interval '45 seconds'
    and not exists(select 1 from gestlok_chat_private.wai_central_lineas() a
      where a.sucursal=d.sucursal_id and not exists(select 1 from gestlok_chat_private.wai_respaldo_llaves k
        where k.habilitacion_id=a.id and k.dispositivo_id=pc.id and k.generacion=c.clave_hash))
 ) then
  return jsonb_build_object('ok',true,'sessions','[]'::jsonb,'cede_central',exists(select 1 from gestlok_chat_private.wai_respaldo_turnos where dispositivo_id=d.id and instancia=p_instancia and vence_at>clock_timestamp()),'espera_pc',true);
 end if;
 for l in select a.id,a.numero,k.sobre from gestlok_chat_private.wai_central_lineas() a
   join gestlok_chat_private.wai_respaldo_llaves k on k.habilitacion_id=a.id and k.dispositivo_id=d.id and k.generacion=c.clave_hash
   where a.sucursal=d.sucursal_id order by a.id loop
  -- A central process that recovered can serve other lines, never this one while its local lease is live.
  -- Local claims only once the global lease expires.
  if exists(select 1 from gestlok_chat_private.wai_respaldo_turnos t where t.habilitacion_id=l.id and t.vence_at>clock_timestamp() and (t.dispositivo_id<>d.id or t.instancia<>p_instancia)) then continue;end if;
  k=encode(extensions.hmac(convert_to('wai-local-v1:'||p_instancia::text||':'||l.id::text,'UTF8'),decode(p_token,'hex'),'sha256'),'hex');kh=gestlok_chat_private.wai_respaldo_hash(k);
  insert into gestlok_chat_private.wai_respaldo_turnos values(l.id,d.id,p_instancia,clock_timestamp()+interval '45 seconds')
  on conflict(habilitacion_id) do update set dispositivo_id=excluded.dispositivo_id,instancia=excluded.instancia,vence_at=excluded.vence_at;
  insert into gestlok_chat_private.wai_sesiones(habilitacion_id,clave_hash,central_instancia) values(l.id,kh,p_instancia)
   on conflict(habilitacion_id) do update set clave_hash=excluded.clave_hash,central_instancia=excluded.central_instancia,
    revision=gen_random_uuid(),orden=case when wai_sesiones.orden='qr_forzado' then 'qr_forzado' else 'reconectar' end,solicitada_at=clock_timestamp(),estado='sin_senal',senal_at=null,wa_verificada_at=null,qr=null,qr_vence=null,opciones_at=null,imagenes_at=null,salsas_at=null,multi_at=null,multi_revision=null
   where wai_sesiones.clave_hash is distinct from excluded.clave_hash or wai_sesiones.central_instancia is distinct from excluded.central_instancia;
  resultado=resultado||jsonb_build_array(jsonb_build_object('id',l.id,'number',l.numero,'key',k,'envelope',l.sobre));
 end loop;
 return jsonb_build_object('ok',true,'sessions',resultado,'lease_seconds',45);
end$$;
revoke all on function public.gestlok_chat_wai_respaldo_sync(text,uuid,text) from public,anon,authenticated;
grant execute on function public.gestlok_chat_wai_respaldo_sync(text,uuid,text) to anon,authenticated;
-- Validate a line's holder against BOTH scopes. Revocation/pausing rejects immediately.
create or replace function gestlok_chat_private.wai_turno_vigente(p_id uuid,p_instancia uuid)
returns boolean language sql stable set search_path='' as $$
 select exists(select 1 from gestlok_chat_private.wai_central_lineas() a where a.id=p_id)
 and (exists(select 1 from gestlok_chat_private.wai_servidor_central c where c.id and c.instancia=p_instancia and c.vence_at>clock_timestamp())
  or (gestlok_chat_private.wai_respaldo_habilitado() and exists(
   select 1 from gestlok_chat_private.wai_respaldo_turnos t
   join gestlok_chat_private.wai_respaldo_dispositivos d on d.id=t.dispositivo_id and d.aprobado and d.revocado_at is null and (d.tipo='windows' or gestlok_chat_private.wai_respaldo_android_habilitado())
   join gestlok_chat_private.wai_respaldo_llaves k on k.dispositivo_id=d.id and k.habilitacion_id=t.habilitacion_id
   join gestlok_chat_private.wai_servidor_central c on c.id and c.clave_hash=k.generacion
   join gestlok_chat_private.wai_central_lineas() a on a.id=t.habilitacion_id and a.sucursal=d.sucursal_id
   where t.habilitacion_id=p_id and t.instancia=p_instancia and t.vence_at>clock_timestamp())))
$$;
revoke all on function gestlok_chat_private.wai_turno_vigente(uuid,uuid) from public,anon,authenticated;
-- Patch only the existing lease predicates; preserve environment-specific logic.
do $$
declare d text;f regprocedure;old text;new text;
begin
 f:='public.gestlok_chat_wai_central_sync(text,uuid,text)'::regprocedure;d:=pg_get_functiondef(f);
 old:='for l in select * from gestlok_chat_private.wai_central_lineas() order by id loop';
 new:='for l in select a.* from gestlok_chat_private.wai_central_lineas() a where not exists(select 1 from gestlok_chat_private.wai_respaldo_turnos t where t.habilitacion_id=a.id and t.vence_at>clock_timestamp()) order by a.id loop';
 if position(new in d)=0 then if position(old in d)=0 then raise exception 'WAI central_sync changed';end if;execute replace(d,old,new);end if;
 -- Prevent rotation of central encryption key during a live local lease.
 f:='public.gestlok_chat_wai_central_admin(text)'::regprocedure;d:=pg_get_functiondef(f);
 old:='if c.vence_at>clock_timestamp() then raise exception';
 new:='if (c.vence_at>clock_timestamp() or exists(select 1 from gestlok_chat_private.wai_respaldo_turnos where vence_at>clock_timestamp())) then raise exception';
 if position(new in d)=0 then if position(old in d)=0 then raise exception 'WAI central_admin changed';end if;execute replace(d,old,new);end if;
 for f in select unnest(array['public.gestlok_chat_wai_senal_v2(uuid,text,uuid,text,text,text)'::regprocedure,'public.gestlok_chat_wai_ensayos_autorizados(uuid,text,uuid,boolean)'::regprocedure]) loop
  d:=pg_get_functiondef(f);
  new:='not gestlok_chat_private.wai_turno_vigente(p_id,w.central_instancia)';
  if position(new in d)=0 then
   old:='not exists(select 1 from gestlok_chat_private.wai_servidor_central c where c.id and c.instancia=w.central_instancia and c.vence_at>clock_timestamp() and exists(select 1 from gestlok_chat_private.wai_central_lineas() a where a.id=p_id))';
   if position(old in d)=0 then old:=replace(old,'clock_timestamp()','now()');end if;
   if position(old in d)=0 then raise exception 'WAI lease predicate changed: %',f;end if;execute replace(d,old,new);
  end if;
 end loop;
 for f in select unnest(array['gestlok_chat_private.wai_recepcion_activa(uuid)'::regprocedure,'public.gestlok_chat_wai_recepcion_admin(uuid,boolean)'::regprocedure]) loop
  d:=replace(pg_get_functiondef(f),chr(13)||chr(10),chr(10));old:='join gestlok_chat_private.wai_servidor_central c on c.id and c.instancia=w.central_instancia'||chr(10)||' where w.habilitacion_id=p_id and c.vence_at>now()';
  new:='where w.habilitacion_id=p_id and gestlok_chat_private.wai_turno_vigente(p_id,w.central_instancia)';
  if position(new in d)=0 then if position(old in d)=0 then raise exception 'WAI reception changed: %',f;end if;execute replace(d,old,new);end if;
 end loop;
 f:='gestlok_chat_private.wai_piloto_vigente(gestlok_chat_private.wai_pilotos)'::regprocedure;d:=pg_get_functiondef(f);
 old:='exists(select 1 from gestlok_chat_private.wai_servidor_central c where c.id and c.instancia=w.central_instancia and c.vence_at>now())';
 if position(old in d)>0 then execute replace(d,old,'gestlok_chat_private.wai_turno_vigente(w.habilitacion_id,w.central_instancia)');end if;
 -- The same existing encrypted state RPC accepts a scoped device token but only while
 -- it holds that exact line's lease; global callers also have to hold the line.
 f:='public.gestlok_chat_wai_auth(text,uuid,uuid,text,text,text[],jsonb)'::regprocedure;d:=replace(pg_get_functiondef(f),chr(13)||chr(10),chr(10));
 old:='if not found then return null;end if;'||chr(10)||' if not exists(select 1 from gestlok_chat_private.wai_central_lineas() a where a.id=p_id) then return null;end if;';
 new:='if not found and not exists(select 1 from gestlok_chat_private.wai_respaldo_turnos t join gestlok_chat_private.wai_respaldo_dispositivos d on d.id=t.dispositivo_id and d.token_hash=gestlok_chat_private.wai_respaldo_hash(p_clave) and d.aprobado and d.revocado_at is null where t.habilitacion_id=p_id and t.instancia=p_instancia and t.vence_at>clock_timestamp()) then return null;end if;'||chr(10)||
 ' if not exists(select 1 from gestlok_chat_private.wai_sesiones w where w.habilitacion_id=p_id and w.central_instancia=p_instancia and gestlok_chat_private.wai_turno_vigente(p_id,p_instancia)) then return null;end if;';
 if position(new in d)=0 then
  if position(old in d)=0 then raise exception 'WAI auth changed';end if;
  d:=replace(d,old,new);
  d:=replace(d,'select * into c from gestlok_chat_private.wai_servidor_central','perform 1 from gestlok_chat_private.wai_servidor_central where id for share;'||chr(10)||' select * into c from gestlok_chat_private.wai_servidor_central');
  execute d;
 end if;
end$$;
commit;
