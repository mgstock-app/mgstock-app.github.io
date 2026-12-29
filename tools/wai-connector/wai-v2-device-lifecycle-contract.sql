-- DRAFT OFFLINE ONLY. No migration, public RPC, automatic activation, or real device command.
-- The future authenticated admin bridge must authorize actor/company/local/device before
-- calling solicitar; sign exact typed envelopes with its protected private signing key.
begin;
create table if not exists gestlok_chat_private.wai_v2_dispositivo_retiro(
 sucursal_id uuid not null,
 equipo_id uuid not null,
 orden uuid not null unique,
 secuencia bigint not null check(secuencia>0),
 accion text not null check(accion in ('apagar','desinstalar')),
 actor uuid not null,
 solicitada_at timestamptz not null default clock_timestamp(),
 confirmada_at timestamptz,
 estado text not null default 'solicitado' check(estado in ('solicitado','apagado_confirmado','retirado_confirmado')),
 primary key(sucursal_id,equipo_id),
 foreign key(sucursal_id,equipo_id) references gestlok_chat_private.wai_v2_relevo_equipos(sucursal_id,equipo_id)
);
alter table gestlok_chat_private.wai_v2_dispositivo_retiro enable row level security;
revoke all on gestlok_chat_private.wai_v2_dispositivo_retiro from public,anon,authenticated;
create or replace function gestlok_chat_private.wai_v2_dispositivo_solicitar(
 p_sucursal uuid,p_equipo uuid,p_orden uuid,p_actor uuid,p_accion text,p_confirmar boolean)
returns jsonb language plpgsql set search_path='' as $$
declare e gestlok_chat_private.wai_v2_relevo_equipos%rowtype;
 r gestlok_chat_private.wai_v2_dispositivo_retiro%rowtype;
begin
 if p_sucursal is null or p_equipo is null or p_orden is null or p_actor is null
 or p_accion is null or p_accion not in ('apagar','desinstalar') or p_confirmar is distinct from true then return null;end if;
 -- Lock line first, matching commercial authorization lock order. Never invalidate another owner's turn.
 perform 1 from gestlok_chat_private.wai_v2_relevo_lineas where sucursal_id=p_sucursal for update;
 if not found then return null;end if;
 select * into e from gestlok_chat_private.wai_v2_relevo_equipos where sucursal_id=p_sucursal and equipo_id=p_equipo for update;
 if not found then return null;end if;
 select * into r from gestlok_chat_private.wai_v2_dispositivo_retiro where sucursal_id=p_sucursal and equipo_id=p_equipo;
 if found then
  if r.orden=p_orden then return jsonb_build_object('orden',r.orden,'secuencia',r.secuencia,'estado',r.estado,'accion',r.accion);end if;
  -- Never downgrade removal. Repeated stop/removal requests simply return current state.
  if r.accion='desinstalar' or p_accion='apagar' then return jsonb_build_object('orden',r.orden,'secuencia',r.secuencia,'estado',r.estado,'accion',r.accion);end if;
 end if;
 -- Revoke business authorization immediately; retain an existing lease until its natural expiry
 -- to avoid concurrent physical WhatsApp connections. Remove only the revoked PC's interest.
 update gestlok_chat_private.wai_v2_relevo_equipos set autorizado=false,preparado=false
 where sucursal_id=p_sucursal and equipo_id=p_equipo;
 delete from gestlok_chat_private.wai_v2_relevo_interes_pc where sucursal_id=p_sucursal and equipo_id=p_equipo;
 insert into gestlok_chat_private.wai_v2_dispositivo_retiro
 (sucursal_id,equipo_id,orden,secuencia,accion,actor) values(p_sucursal,p_equipo,p_orden,coalesce(r.secuencia,0)+1,p_accion,p_actor)
 on conflict(sucursal_id,equipo_id) do update set orden=excluded.orden,secuencia=excluded.secuencia,accion=excluded.accion,actor=excluded.actor,
 solicitada_at=clock_timestamp(),confirmada_at=null,estado='solicitado'
 returning * into r;
 return jsonb_build_object('orden',r.orden,'secuencia',r.secuencia,'estado',r.estado,'accion',r.accion);
end$$;
revoke all on function gestlok_chat_private.wai_v2_dispositivo_solicitar(uuid,uuid,uuid,uuid,text,boolean) from public,anon,authenticated;
-- Invoked by future combined control bridge only for the exact device's existing request.
-- It cannot authorize business work or deliver history/credentials. The bridge must sign
-- with a short expiration and bind to the current caller instance before relaying.
create or replace function gestlok_chat_private.wai_v2_dispositivo_orden_pendiente(
 p_sucursal uuid,p_linea uuid,p_equipo uuid,p_instancia uuid,p_token text)
returns jsonb language plpgsql set search_path='' as $$
declare r gestlok_chat_private.wai_v2_dispositivo_retiro%rowtype;
begin
 if p_token is null or p_token !~ '^[a-f0-9]{64}$' or p_instancia is null then return null;end if;
 select o.* into r from gestlok_chat_private.wai_v2_dispositivo_retiro o
 join gestlok_chat_private.wai_v2_relevo_equipos e on e.sucursal_id=o.sucursal_id and e.equipo_id=o.equipo_id
 join gestlok_chat_private.wai_v2_relevo_lineas l on l.sucursal_id=o.sucursal_id
 where o.sucursal_id=p_sucursal and o.equipo_id=p_equipo and l.habilitacion_id=p_linea and not e.autorizado
 and e.token_hash=encode(sha256(convert_to(p_token,'UTF8')),'hex') and o.estado='solicitado';
 if not found then return null;end if;
 return jsonb_build_object('version',1,'sucursal',p_sucursal,'equipo',p_equipo,'instancia',p_instancia,
 'orden',r.orden,'secuencia',r.secuencia,'accion',r.accion);
end$$;
revoke all on function gestlok_chat_private.wai_v2_dispositivo_orden_pendiente(uuid,uuid,uuid,uuid,text) from public,anon,authenticated;
-- One optional final device acknowledgement. UI must distinguish these client-reported
-- confirmations from independently verified disk removal. No retry loop or new lease.
create or replace function gestlok_chat_private.wai_v2_dispositivo_confirmar(
 p_sucursal uuid,p_equipo uuid,p_orden uuid,p_secuencia bigint,p_token text,p_estado text)
returns boolean language plpgsql set search_path='' as $$
declare r gestlok_chat_private.wai_v2_dispositivo_retiro%rowtype;
begin
 if p_token is null or p_token !~ '^[a-f0-9]{64}$' or p_estado is null or p_estado not in ('apagado_confirmado','retirado_confirmado') then return false;end if;
 perform 1 from gestlok_chat_private.wai_v2_relevo_lineas where sucursal_id=p_sucursal for update;
 select o.* into r from gestlok_chat_private.wai_v2_dispositivo_retiro o join gestlok_chat_private.wai_v2_relevo_equipos e
 on e.sucursal_id=o.sucursal_id and e.equipo_id=o.equipo_id
 where o.sucursal_id=p_sucursal and o.equipo_id=p_equipo and o.orden=p_orden and o.secuencia=p_secuencia and not e.autorizado
 and e.token_hash=encode(sha256(convert_to(p_token,'UTF8')),'hex');
 if not found or (r.accion='desinstalar' and p_estado<>'retirado_confirmado') or (r.accion='apagar' and p_estado<>'apagado_confirmado') then return false;end if;
 if r.estado=p_estado then return true;end if;
 if r.estado<>'solicitado' then return false;end if;
 update gestlok_chat_private.wai_v2_dispositivo_retiro set estado=p_estado,confirmada_at=clock_timestamp()
 where sucursal_id=p_sucursal and equipo_id=p_equipo and orden=p_orden and secuencia=p_secuencia;
 return true;
end$$;
revoke all on function gestlok_chat_private.wai_v2_dispositivo_confirmar(uuid,uuid,uuid,bigint,text,text) from public,anon,authenticated;
commit;
