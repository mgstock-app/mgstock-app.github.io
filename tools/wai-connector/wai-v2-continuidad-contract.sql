-- DRAFT CONTRACT ONLY; never run as migration. No public endpoint, no automatic
-- activation, no grants issued, no existing gateway changes. See docs.
begin;
-- Independent DB switch: direct authenticated admin RPC cannot bypass UI/Edge.
create table gestlok_chat_private.wai_v2_continuidad_control(id boolean primary key default true check(id),habilitada boolean not null default false);
insert into gestlok_chat_private.wai_v2_continuidad_control(id) values(true);
alter table gestlok_chat_private.wai_v2_continuidad_control enable row level security;
revoke all on gestlok_chat_private.wai_v2_continuidad_control from public,anon,authenticated,service_role;
create table gestlok_chat_private.wai_v2_continuidad_permiso(
 permiso uuid primary key, clase text not null check(clase in ('central','equipo')),
 identidad uuid not null, sucursal uuid, token_hash text not null check(token_hash~'^[a-f0-9]{64}$'),
 renovacion_hash text not null check(renovacion_hash~'^[a-f0-9]{64}$'), actor uuid not null,
 epoca_global uuid not null, desde timestamptz not null, hasta timestamptz not null,
 revocado boolean not null default false,
 solicitud uuid,dias_autorizados integer check(dias_autorizados between 1 and 30),
 check((solicitud is null)=(dias_autorizados is null)),
 revocado_at timestamptz,revocado_por uuid,revocacion_motivo text check(revocacion_motivo in ('manual','vencido_reemplazo')),
 check((revocado_at is null and revocado_por is null and revocacion_motivo is null) or (revocado and revocado_at is not null and revocado_por is not null and revocacion_motivo is not null)),
 ultimo_ticket_hasta timestamptz,ultimo_fin timestamptz,
 check((ultimo_ticket_hasta is null)=(ultimo_fin is null)),
 check(ultimo_fin is null or (ultimo_fin>ultimo_ticket_hasta and ultimo_fin<=hasta)),
 check((clase='central' and sucursal is null) or (clase='equipo' and sucursal is not null)),
 check(hasta>desde and hasta-desde<=interval '30 days')
);
-- Exactly one unrevoked permission per identity. To replace it, the future
-- admin transaction must revoke the old permission first.
create unique index wai_v2_continuidad_solicitud_unica on gestlok_chat_private.wai_v2_continuidad_permiso(actor,solicitud) where solicitud is not null;
create unique index wai_v2_continuidad_central_unica on gestlok_chat_private.wai_v2_continuidad_permiso(identidad) where clase='central' and not revocado;
create unique index wai_v2_continuidad_equipo_unico on gestlok_chat_private.wai_v2_continuidad_permiso(identidad,sucursal) where clase='equipo' and not revocado;
create table gestlok_chat_private.wai_v2_continuidad_local(
 permiso uuid not null references gestlok_chat_private.wai_v2_continuidad_permiso(permiso),
 sucursal uuid not null, linea uuid not null, equipo uuid not null, instancia uuid not null,
 epoca_local uuid not null,
 primary key(permiso,sucursal),
 foreign key(sucursal,equipo) references gestlok_chat_private.wai_v2_relevo_equipos(sucursal_id,equipo_id)
);
alter table gestlok_chat_private.wai_v2_continuidad_permiso enable row level security;
alter table gestlok_chat_private.wai_v2_continuidad_local enable row level security;
revoke all on gestlok_chat_private.wai_v2_continuidad_permiso,gestlok_chat_private.wai_v2_continuidad_local from public,anon,authenticated,service_role;

-- Future trusted Edge only, *after* verifying a signed renewal capability and
-- current machine ticket and before its expiry. Must replace (not supplement)
-- the existing control reservation when used; no anonymous/new public RPC.
-- Returns an expiry for the Edge to sign into a <=24h machine ticket; never
-- returns any credential. SQL never generates a signature.
create or replace function gestlok_chat_private.wai_v2_continuidad_renovar(
 p_permiso uuid,p_epoca uuid,p_central uuid,p_sucursal uuid,p_equipo uuid,p_token text,
 p_renovacion text,p_ticket_hasta timestamptz,p_cred_hasta timestamptz
) returns jsonb language plpgsql volatile set search_path='' as $$
declare g gestlok_chat_private.wai_v2_comercial_global%rowtype;
 p gestlok_chat_private.wai_v2_continuidad_permiso%rowtype;
 ahora timestamptz; fin timestamptz; candidatas uuid[]:='{}'; resultados jsonb:='[]'; r record;
begin
 if p_permiso is null or p_epoca is null or p_token is null or p_token!~'^[a-f0-9]{64}$' or p_renovacion is null or p_renovacion!~'^[a-f0-9]{64}$'
 or (p_central is null and (p_sucursal is null or p_equipo is null))
 or (p_central is not null and (p_sucursal is not null or p_equipo is not null)) then return null;end if;
 -- Stable administration lock order, BEFORE any share lock in reserve().
 select * into g from gestlok_chat_private.wai_v2_comercial_global where id for update;
 ahora:=clock_timestamp();
 if not found or not g.activo or g.desde>ahora or g.hasta<=ahora or
 p_ticket_hasta is null or p_ticket_hasta<=ahora or p_ticket_hasta>ahora+interval '24 hours'
 or p_cred_hasta is null or p_cred_hasta<=ahora or p_cred_hasta>ahora+interval '30 days'
 or g.epoca<>p_epoca or not gestlok_chat_private.wai_v2_comercial_piloto_apagado() then return null;end if;
 perform 1 from gestlok_chat_private.wai_v2_continuidad_control where id and habilitada for share;if not found then return null;end if;
 select * into p from gestlok_chat_private.wai_v2_continuidad_permiso where permiso=p_permiso and not revocado and desde<=ahora and hasta>ahora
 and epoca_global=g.epoca and token_hash=encode(sha256(convert_to(p_token,'UTF8')),'hex')
 and renovacion_hash=encode(sha256(convert_to(p_renovacion,'UTF8')),'hex')
 and ((p_central is not null and clase='central' and identidad=p_central) or (p_central is null and clase='equipo' and identidad=p_equipo and sucursal=p_sucursal))
 for update;
 if not found then return null;end if;
 if p.ultimo_ticket_hasta is not null and p_ticket_hasta<p.ultimo_ticket_hasta then return null;end if;
 fin:=least(ahora+interval '24 hours',p.hasta,p_cred_hasta,coalesce(case when p_ticket_hasta=p.ultimo_ticket_hasta then p.ultimo_fin end,'infinity'::timestamptz));
 if fin<=p_ticket_hasta then return null;end if;
 -- Only in last 30 min of a current ticket/window, no refresh on every heartbeat.

 if (select count(*) from gestlok_chat_private.wai_v2_continuidad_local where permiso=p.permiso) not between 1 and 30 then return null;end if;
 -- One ordered row lock per explicitly approved local; exact premium, line,
 -- epoch, device and instance. Never resurrect an expired or paused local.
 for r in
 select b.sucursal_id,b.hasta,b.epoca,b.linea_id,x.equipo,x.instancia
 from gestlok_chat_private.wai_v2_continuidad_local x
 join gestlok_chat_private.wai_v2_comercial_locales b on b.sucursal_id=x.sucursal and b.linea_id=x.linea and b.epoca=x.epoca_local
 join gestlok_chat_private.wai_v2_relevo_lineas l on l.sucursal_id=x.sucursal and l.habilitacion_id=x.linea and l.activa
 join gestlok_chat_private.wai_v2_relevo_equipos e on e.sucursal_id=x.sucursal and e.equipo_id=x.equipo and e.autorizado and e.preparado
 join gestlok_chat_private.sucursales s on s.id=x.sucursal and s.activa
 join gestlok_chat_private.whatsapp_premium_habilitaciones h on h.id=x.linea and h.tenant_id=s.tenant_id and h.local_id=s.local_id and h.habilitada
 where regexp_replace(h.numero,'[^0-9]','','g')=b.numero_clave and (select count(*) from gestlok_chat_private.whatsapp_premium_habilitaciones h2 where h2.tenant_id=s.tenant_id and h2.local_id=s.local_id and h2.habilitada)=1 and x.permiso=p.permiso and b.activo and b.desde<=ahora and b.hasta>ahora
 and ((p_central is not null and e.tipo='central' and exists(
 select 1 from gestlok_chat_private.wai_v2_comercial_central_locales c where c.central_id=p_central and c.sucursal_id=x.sucursal and c.linea_id=x.linea and c.equipo_id=x.equipo and c.instancia=x.instancia and c.habilitada and not c.bootstrap_pendiente))
 or (p_central is null and e.tipo='pc' and x.sucursal=p_sucursal and x.equipo=p_equipo and exists(
 select 1 from gestlok_chat_private.wai_v2_comercial_pc pc where pc.sucursal_id=x.sucursal and pc.equipo_id=x.equipo and pc.instancia=x.instancia)))
 order by b.sucursal_id for update of b for share of l,e,s,h
 loop
  -- Lock the exact assignment as well; a concurrent unpair/reassignment
  -- cannot invalidate the scope while the renewal commits.
  if p_central is not null then
   perform 1 from gestlok_chat_private.wai_v2_comercial_central_locales c where c.central_id=p_central and c.sucursal_id=r.sucursal_id and c.linea_id=r.linea_id and c.equipo_id=r.equipo and c.instancia=r.instancia and c.habilitada and not c.bootstrap_pendiente for share;
  else
   perform 1 from gestlok_chat_private.wai_v2_comercial_pc pc where pc.sucursal_id=r.sucursal_id and pc.equipo_id=r.equipo and pc.instancia=r.instancia for share;
  end if;
  if found and least(g.hasta,p_ticket_hasta,r.hasta)<=ahora+interval '30 minutes' then candidatas:=array_append(candidatas,r.sucursal_id);end if;
 end loop;
 if cardinality(candidatas)=0 then return null;end if;
 -- Re-read time after acquiring locks, so waiting on a concurrent admin
 -- action cannot extend an already expired grant/window/ticket.
 ahora:=clock_timestamp();fin:=least(ahora+interval '24 hours',p.hasta,p_cred_hasta,coalesce(case when p_ticket_hasta=p.ultimo_ticket_hasta then p.ultimo_fin end,'infinity'::timestamptz));
 if g.hasta<=ahora or p.hasta<=ahora or p_cred_hasta<=ahora or p_ticket_hasta<=ahora or fin<=p_ticket_hasta
 or exists(select 1 from gestlok_chat_private.wai_v2_comercial_locales where sucursal_id=any(candidatas) and hasta<=ahora) then return null;end if;
 -- Extending the global fence must not prolong effective authority of
 -- any ungranted local with a longer local window. Reject, never mutate it.
 if g.hasta<fin and exists(select 1 from gestlok_chat_private.wai_v2_comercial_locales b where b.activo and b.hasta>g.hasta and not(b.sucursal_id=any(candidatas))) then return null;end if;
 if p_central is not null then
  perform 1 from gestlok_chat_private.wai_v2_centrales where central_id=p_central and activa and token_hash=p.token_hash for share;
  if not found then return null;end if;
 end if;
 -- Existing persistent budget also verifies principal token and enabled gateway.
 -- No renewal may reset or bypass the minute/day counters.
 if not gestlok_chat_private.wai_v2_gateway_comercial_reservar(p_central,p_sucursal,p_equipo,p_token,true) then return jsonb_build_object('reservado',false,'estado','presupuesto_denegado');end if;
 -- No change of active flags or epochs; current authority leases unaffected.
 -- Never shorten a window because a shorter grant has a closer expiry.
 if g.hasta<fin then
  update gestlok_chat_private.wai_v2_comercial_global set desde=ahora,hasta=fin where id;
 end if;
 update gestlok_chat_private.wai_v2_comercial_locales set desde=ahora,hasta=fin
 where sucursal_id=any(candidatas) and hasta<fin;
 select coalesce(jsonb_agg(jsonb_build_object('sucursal',sucursal_id,'hasta',floor(extract(epoch from hasta)*1000)::bigint) order by sucursal_id),'[]') into resultados
 from gestlok_chat_private.wai_v2_comercial_locales where sucursal_id=any(candidatas);
 update gestlok_chat_private.wai_v2_continuidad_permiso set ultimo_ticket_hasta=p_ticket_hasta,ultimo_fin=fin where permiso=p.permiso;
 return jsonb_build_object('reservado',true,'vence_ms',floor(extract(epoch from fin)*1000)::bigint,'locales',resultados);
end$$;
revoke all on function gestlok_chat_private.wai_v2_continuidad_renovar(uuid,uuid,uuid,uuid,uuid,text,text,timestamptz,timestamptz) from public,anon,authenticated,service_role;
commit;
