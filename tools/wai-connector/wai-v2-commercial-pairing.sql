-- DRAFT: one branch, one explicitly requested, short-lived QR grant.
-- Encrypted QR envelope only; no plaintext QR, no customer data, no global activation.
begin;
create table if not exists gestlok_chat_private.wai_v2_link_requests(
 sucursal_id uuid not null,equipo_id uuid not null,instancia uuid not null,orden uuid not null unique,
 actor uuid not null,desde timestamptz not null,hasta timestamptz not null,
 estado text not null check(estado in('pendiente','autorizado','qr','confirmado','cancelado')),
 clave_publica jsonb not null,sobre jsonb,revisiones int not null default 0 check(revisiones between 0 and 5),
 primary key(sucursal_id,equipo_id),foreign key(sucursal_id,equipo_id) references gestlok_chat_private.wai_v2_relevo_equipos(sucursal_id,equipo_id)
);
alter table gestlok_chat_private.wai_v2_link_requests enable row level security;
revoke all on gestlok_chat_private.wai_v2_link_requests from public,anon,authenticated;
-- No user-supplied endpoint/key location; only a bounded RSA public JWK.
create or replace function gestlok_chat_private.wai_v2_qr_public_key(p jsonb)
returns boolean language sql immutable set search_path='' as $$
 select coalesce(jsonb_typeof(p)='object' and p->>'kty'='RSA' and p->>'e'='AQAB' and length(p->>'n') between 342 and 344 and p->>'n'~'^[A-Za-z0-9_-]+$' and p=jsonb_build_object('kty','RSA','e','AQAB','n',p->>'n'),false)
$$;
create or replace function public.gestlok_chat_wai_v2_qr_pedir(p_sucursal uuid,p_equipo uuid,p_instancia uuid,p_clave jsonb,p_confirma boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r gestlok_chat_private.wai_v2_link_requests%rowtype;ahora timestamptz:=clock_timestamp();
begin
 if auth.uid() is null or coalesce(gestlok_chat_private.wai_portal_nivel(p_sucursal),'') not in ('gestionar','configurar') or p_confirma is distinct from true or not gestlok_chat_private.wai_v2_qr_public_key(p_clave) then return null;end if;
 if not gestlok_chat_private.wai_v2_comercial_piloto_apagado() then return null;end if;
 perform 1 from gestlok_chat_private.wai_v2_comercial_locales l where sucursal_id=p_sucursal and not (l.activo and l.hasta>ahora) for update;if not found then return null;end if;
 perform 1 from gestlok_chat_private.wai_v2_relevo_lineas where sucursal_id=p_sucursal for update;if not found then return null;end if;
 if exists(select 1 from gestlok_chat_private.wai_v2_relevo_turnos where sucursal_id=p_sucursal and vence_at>ahora) then return null;end if;
 if not exists(select 1 from gestlok_chat_private.wai_v2_relevo_equipos e where e.sucursal_id=p_sucursal and e.equipo_id=p_equipo and e.autorizado and not e.preparado and ((e.tipo='central' and exists(select 1 from gestlok_chat_private.wai_v2_comercial_central_locales l where l.sucursal_id=e.sucursal_id and l.equipo_id=e.equipo_id and l.instancia=p_instancia)) or(e.tipo='pc' and exists(select 1 from gestlok_chat_private.wai_v2_comercial_pc pc where pc.sucursal_id=e.sucursal_id and pc.equipo_id=e.equipo_id and pc.instancia=p_instancia)))) then return null;end if;
 if exists(select 1 from gestlok_chat_private.wai_v2_link_requests x where x.sucursal_id=p_sucursal and x.hasta>ahora and x.estado in ('pendiente','autorizado','qr')) then return null;end if;
 insert into gestlok_chat_private.wai_v2_link_requests(sucursal_id,equipo_id,instancia,orden,actor,desde,hasta,estado,clave_publica) values(p_sucursal,p_equipo,p_instancia,gen_random_uuid(),auth.uid(),ahora,ahora+interval '5 minutes','pendiente',p_clave)
 on conflict(sucursal_id,equipo_id) do update set instancia=excluded.instancia,orden=excluded.orden,actor=excluded.actor,desde=excluded.desde,hasta=excluded.hasta,estado='pendiente',clave_publica=excluded.clave_publica,sobre=null,revisiones=0 returning * into r;
 update gestlok_chat_private.wai_v2_centrales c set version=version+1 where exists(select 1 from gestlok_chat_private.wai_v2_comercial_central_locales l where l.central_id=c.central_id and l.sucursal_id=p_sucursal and l.equipo_id=p_equipo);
 return jsonb_build_object('orden',r.orden,'vence_ms',floor(extract(epoch from r.hasta)*1000)::bigint,'estado','pendiente');
end$$;
-- Panel caller is the explicit request owner; the ciphertext cannot be used by another session.
create or replace function public.gestlok_chat_wai_v2_qr_estado(p_sucursal uuid,p_orden uuid,p_cancelar boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r gestlok_chat_private.wai_v2_link_requests%rowtype;
begin
 if auth.uid() is null or coalesce(gestlok_chat_private.wai_portal_nivel(p_sucursal),'') not in ('gestionar','configurar') then return null;end if;
 select * into r from gestlok_chat_private.wai_v2_link_requests where sucursal_id=p_sucursal and orden=p_orden and actor=auth.uid();if not found then return null;end if;
 if r.hasta<=clock_timestamp() then update gestlok_chat_private.wai_v2_link_requests set sobre=null,estado=case when estado in ('pendiente','autorizado','qr') then 'cancelado' else estado end where orden=r.orden;return jsonb_build_object('estado','vencido');end if;
 if p_cancelar and r.estado in ('pendiente','autorizado','qr') then update gestlok_chat_private.wai_v2_link_requests set estado='cancelado',sobre=null where orden=p_orden;return jsonb_build_object('estado','cancelado');end if;
 return jsonb_build_object('estado',r.estado,'sobre',case when r.estado='qr' then r.sobre end,'revisiones',r.revisiones);
end$$;
-- Only machine with exact valid ticket (Edge) and raw token can invoke, only
-- while the explicit grant is open. No commercial gate needed for pairing;
-- this one-time control cannot claim a lease or business work.
create or replace function public.gestlok_chat_wai_v2_gateway_parear(p_sucursal uuid,p_linea uuid,p_equipo uuid,p_instancia uuid,p_token text,p_accion text,p_orden uuid,p_numero text default null,p_sobre jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r gestlok_chat_private.wai_v2_link_requests%rowtype;esperado text;ahora timestamptz:=clock_timestamp();
begin
 if p_accion not in ('solicitar','publicar','confirmar','cancelar') or p_token is null or p_token!~'^[a-f0-9]{64}$' or p_orden is null or not gestlok_chat_private.wai_v2_comercial_piloto_apagado() then return null;end if;
 select l.numero_clave into esperado from gestlok_chat_private.wai_v2_comercial_locales l where l.sucursal_id=p_sucursal and l.linea_id=p_linea and not(l.activo and l.hasta>ahora) for update;if not found then return null;end if;
 perform 1 from gestlok_chat_private.wai_v2_relevo_lineas where sucursal_id=p_sucursal and habilitacion_id=p_linea for update;if not found then return null;end if;
 if exists(select 1 from gestlok_chat_private.wai_v2_relevo_turnos where sucursal_id=p_sucursal and vence_at>ahora) then return null;end if;
 if not exists(select 1 from gestlok_chat_private.wai_v2_relevo_equipos where sucursal_id=p_sucursal and equipo_id=p_equipo and autorizado and not preparado and token_hash=encode(sha256(convert_to(p_token,'UTF8')),'hex')) then return null;end if;
 select * into r from gestlok_chat_private.wai_v2_link_requests where sucursal_id=p_sucursal and equipo_id=p_equipo and instancia=p_instancia and orden=p_orden and hasta>ahora and estado in ('pendiente','autorizado','qr') for update;if not found then return null;end if;
 if p_accion='solicitar' then
  if r.estado<>'pendiente' or p_numero is not null or p_sobre is not null then return null;end if;
  update gestlok_chat_private.wai_v2_link_requests set estado='autorizado' where orden=r.orden;
  return jsonb_build_object('estado','autorizado','orden',r.orden,'numero',esperado,'clave_publica',r.clave_publica,'vence_ms',floor(extract(epoch from r.hasta)*1000)::bigint);
 elsif p_accion='publicar' then
  -- Encrypted hybrid envelope only: 256-byte wrapped AES key, 12-byte IV, bounded ciphertext.
  if r.estado not in ('autorizado','qr') or r.revisiones>=5 or p_numero is not null or jsonb_typeof(p_sobre) is distinct from 'object' or octet_length(p_sobre::text)>4096 or (length(coalesce(p_sobre->>'clave','')) not between 342 and 344 or p_sobre->>'clave'!~'^[A-Za-z0-9_-]+$') or p_sobre->>'iv'!~'^[A-Za-z0-9_-]{16}$' or (length(coalesce(p_sobre->>'cifrado','')) not between 24 and 3500 or p_sobre->>'cifrado'!~'^[A-Za-z0-9_-]+$') or p_sobre<>jsonb_build_object('clave',p_sobre->>'clave','iv',p_sobre->>'iv','cifrado',p_sobre->>'cifrado') then return null;end if;
  update gestlok_chat_private.wai_v2_link_requests set estado='qr',sobre=p_sobre,revisiones=revisiones+1 where orden=r.orden;
  return jsonb_build_object('estado','qr');
 elsif p_accion='confirmar' then
  if r.estado<>'qr' or p_numero is distinct from esperado or p_sobre is not null then return null;end if;
  update gestlok_chat_private.wai_v2_relevo_equipos set preparado=true where sucursal_id=p_sucursal and equipo_id=p_equipo;
  update gestlok_chat_private.wai_v2_link_requests set estado='confirmado',sobre=null where orden=r.orden;
  return jsonb_build_object('estado','confirmado');
 end if;
 if p_numero is not null or p_sobre is not null then return null;end if;
 update gestlok_chat_private.wai_v2_link_requests set estado='cancelado',sobre=null where orden=r.orden;
 return jsonb_build_object('estado','cancelado');
end$$;
revoke all on function gestlok_chat_private.wai_v2_qr_public_key(jsonb) from public,anon,authenticated;
revoke all on function public.gestlok_chat_wai_v2_qr_pedir(uuid,uuid,uuid,jsonb,boolean),public.gestlok_chat_wai_v2_qr_estado(uuid,uuid,boolean) from public,anon;
grant execute on function public.gestlok_chat_wai_v2_qr_pedir(uuid,uuid,uuid,jsonb,boolean),public.gestlok_chat_wai_v2_qr_estado(uuid,uuid,boolean) to authenticated;
revoke all on function public.gestlok_chat_wai_v2_gateway_parear(uuid,uuid,uuid,uuid,text,text,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.gestlok_chat_wai_v2_gateway_parear(uuid,uuid,uuid,uuid,text,text,uuid,text,jsonb) to service_role;
commit;
