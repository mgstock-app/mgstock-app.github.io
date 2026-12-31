-- Opt-in commercial self-service: a fresh, exact-local request only; no existing
-- installation or central becomes active merely by deploying this migration.
begin;
alter table gestlok_chat_private.wai_v2_gateway_comercial_control add column if not exists autogestion boolean not null default false;
create table if not exists gestlok_chat_private.wai_v2_pc_arranques(
 sucursal_id uuid primary key,equipo_id uuid not null,instancia uuid not null,orden uuid not null unique,actor uuid not null,
 modo text not null check(modo in ('qr','manual')),hasta timestamptz not null,consumido boolean not null default false,
 foreign key(sucursal_id,equipo_id) references gestlok_chat_private.wai_v2_relevo_equipos(sucursal_id,equipo_id));
alter table gestlok_chat_private.wai_v2_pc_arranques enable row level security;
revoke all on gestlok_chat_private.wai_v2_pc_arranques from public,anon,authenticated;
-- Emergency OFF disables self-service too, and invalidates any outstanding start.
create or replace function gestlok_chat_private.wai_v2_pc_corte_global() returns trigger language plpgsql set search_path='' as $$
begin
 if new.activo is false then
  update gestlok_chat_private.wai_v2_gateway_comercial_control set autogestion=false where id;
  update gestlok_chat_private.wai_v2_pc_arranques set consumido=true where not consumido;
 end if;return new;
end$$;
drop trigger if exists wai_v2_pc_corte_global on gestlok_chat_private.wai_v2_comercial_global;
create trigger wai_v2_pc_corte_global after update of activo on gestlok_chat_private.wai_v2_comercial_global for each row execute function gestlok_chat_private.wai_v2_pc_corte_global();
revoke all on function gestlok_chat_private.wai_v2_pc_corte_global() from public,anon,authenticated;
create or replace function public.gestlok_chat_wai_v2_admin_autogestion(p_activo boolean,p_confirma boolean) returns boolean language plpgsql security definer set search_path='' as $$
begin
 if not gestlok_chat_private.wai_v2_admin_ok() or p_confirma is distinct from true or p_activo is null then return false;end if;
 perform 1 from gestlok_chat_private.wai_v2_comercial_global where id for update;
 if p_activo and not gestlok_chat_private.wai_v2_comercial_piloto_apagado() then return false;end if;
 if not p_activo then
  if not gestlok_chat_private.wai_v2_comercial_config_global(false,null) then return false;end if;
  update gestlok_chat_private.wai_v2_centrales set activa=false,version=version+1 where activa;
  update gestlok_chat_private.wai_v2_comercial_locales set activo=false,desde=null,hasta=null,epoca=gen_random_uuid() where activo;
  update gestlok_chat_private.wai_v2_comercial_central_locales set habilitada=false where habilitada;
 end if;
 update gestlok_chat_private.wai_v2_gateway_comercial_control set autogestion=p_activo,habilitado=case when p_activo then habilitado else false end where id;
 return found;
end$$;
-- A fresh QR or an explicit re-enable after pause. Requesting it never opens the business gate.
create or replace function public.gestlok_chat_wai_v2_pc_arranque_pedir(p_sucursal uuid,p_equipo uuid,p_instancia uuid,p_clave jsonb,p_confirma boolean) returns jsonb language plpgsql security definer set search_path='' as $$
declare ready boolean;r jsonb;ahora timestamptz:=clock_timestamp();o uuid;fin timestamptz;
begin
 if auth.uid() is null or coalesce(gestlok_chat_private.wai_portal_nivel(p_sucursal),'')<>'configurar' or p_confirma is distinct from true then return null;end if;
 perform 1 from gestlok_chat_private.wai_v2_comercial_global where id for share;
 if not gestlok_chat_private.wai_v2_comercial_piloto_apagado() or not exists(select 1 from gestlok_chat_private.wai_v2_gateway_comercial_control where id and autogestion) then return null;end if;
 select e.preparado into ready from gestlok_chat_private.wai_v2_comercial_pc pc join gestlok_chat_private.wai_v2_relevo_equipos e on e.sucursal_id=pc.sucursal_id and e.equipo_id=pc.equipo_id
 join gestlok_chat_private.wai_v2_comercial_locales b on b.sucursal_id=pc.sucursal_id
 where pc.sucursal_id=p_sucursal and pc.equipo_id=p_equipo and pc.instancia=p_instancia and e.tipo='pc' and e.autorizado and not(b.activo and b.hasta>ahora) for update of b;
 if not found or ready is null or ready<>(p_clave is null) then return null;end if;
 if exists(select 1 from gestlok_chat_private.wai_v2_pc_arranques where sucursal_id=p_sucursal and hasta>ahora and not consumido and (modo='manual' or exists(select 1 from gestlok_chat_private.wai_v2_link_requests r where r.orden=wai_v2_pc_arranques.orden and r.estado in ('pendiente','autorizado','qr','confirmado')))) then return null;end if;
 if ready then o:=gen_random_uuid();fin:=ahora+interval '5 minutes';r:=jsonb_build_object('orden',o,'vence_ms',floor(extract(epoch from fin)*1000)::bigint,'estado','pendiente');
 else r:=public.gestlok_chat_wai_v2_qr_pedir(p_sucursal,p_equipo,p_instancia,p_clave,true);if r is null then return null;end if;o:=(r->>'orden')::uuid;fin:=to_timestamp((r->>'vence_ms')::double precision/1000);end if;
 insert into gestlok_chat_private.wai_v2_pc_arranques(sucursal_id,equipo_id,instancia,orden,actor,modo,hasta,consumido) values(p_sucursal,p_equipo,p_instancia,o,auth.uid(),case when ready then 'manual' else 'qr' end,fin,false)
 on conflict(sucursal_id) do update set equipo_id=excluded.equipo_id,instancia=excluded.instancia,orden=excluded.orden,actor=excluded.actor,modo=excluded.modo,hasta=excluded.hasta,consumido=false;
 return r;
end$$;
-- Device claims once, only after persisted authenticated pairing (or explicit resume).
create or replace function gestlok_chat_private.wai_v2_pc_arrancar(p_sucursal uuid,p_linea uuid,p_equipo uuid,p_instancia uuid,p_token text,p_orden uuid) returns jsonb language plpgsql volatile set search_path='' as $$
declare g record;b record;a record;ahora timestamptz:=clock_timestamp();fin timestamptz;
begin
 if p_token is null or p_token!~'^[a-f0-9]{64}$' or p_orden is null then return null;end if;
 select activo,hasta into g from gestlok_chat_private.wai_v2_comercial_global where id for update;
 if not found or not gestlok_chat_private.wai_v2_comercial_piloto_apagado() or not exists(select 1 from gestlok_chat_private.wai_v2_gateway_comercial_control where id and autogestion for share) then return null;end if;
 select l.linea_id,l.numero_clave,l.activo,l.hasta into b from gestlok_chat_private.wai_v2_comercial_locales l join gestlok_chat_private.wai_v2_comercial_pc pc on pc.sucursal_id=l.sucursal_id join gestlok_chat_private.wai_v2_relevo_equipos e on e.sucursal_id=pc.sucursal_id and e.equipo_id=pc.equipo_id join gestlok_chat_private.sucursales s on s.id=l.sucursal_id and s.activa join gestlok_chat_private.whatsapp_premium_habilitaciones h on h.id=l.linea_id and h.tenant_id=s.tenant_id and h.local_id=s.local_id and h.habilitada
 where l.sucursal_id=p_sucursal and l.linea_id=p_linea and pc.equipo_id=p_equipo and pc.instancia=p_instancia and e.tipo='pc' and e.autorizado and e.preparado and e.token_hash=encode(sha256(convert_to(p_token,'UTF8')),'hex') and regexp_replace(h.numero,'[^0-9]','','g')=l.numero_clave and (select count(*) from gestlok_chat_private.whatsapp_premium_habilitaciones x where x.tenant_id=s.tenant_id and x.local_id=s.local_id and x.habilitada)=1 for update of l;
 if not found or (b.activo and b.hasta>ahora) then return null;end if;
 select * into a from gestlok_chat_private.wai_v2_pc_arranques where sucursal_id=p_sucursal and equipo_id=p_equipo and instancia=p_instancia and orden=p_orden and hasta>ahora and not consumido for update;
 if not found or (a.modo='qr' and not exists(select 1 from gestlok_chat_private.wai_v2_link_requests r where r.sucursal_id=p_sucursal and r.equipo_id=p_equipo and r.instancia=p_instancia and r.orden=p_orden and r.actor=a.actor and r.estado='confirmado' and r.hasta>ahora)) then return null;end if;
 -- Refuse to revive other branches after a global cut: only the requested PC becomes eligible.
 if g.activo is not true or g.hasta<=ahora then
  update gestlok_chat_private.wai_v2_comercial_locales set activo=false,desde=null,hasta=null,epoca=gen_random_uuid() where activo and sucursal_id<>p_sucursal;
  update gestlok_chat_private.wai_v2_comercial_central_locales set habilitada=false where habilitada;
  update gestlok_chat_private.wai_v2_centrales set activa=false,version=version+1 where activa;
  fin:=ahora+interval '24 hours';if not gestlok_chat_private.wai_v2_comercial_config_global(true,fin) then raise exception 'Servicio no habilitado';end if;
 else fin:=g.hasta;end if;
 if fin<=ahora+interval '1 minute' then return null;end if;
 if not gestlok_chat_private.wai_v2_comercial_config_local(p_sucursal,b.linea_id,b.numero_clave,true,fin) then raise exception 'Local no habilitado';end if;
 update gestlok_chat_private.wai_v2_gateway_comercial_control set habilitado=true where id;
 update gestlok_chat_private.wai_v2_pc_arranques set consumido=true where orden=p_orden;
 return jsonb_build_object('estado','activado');
end$$;
-- Pause is independent of the PC's location; never remove the authenticated session.
create or replace function public.gestlok_chat_wai_v2_pc_pausar(p_sucursal uuid,p_confirma boolean) returns boolean language plpgsql security definer set search_path='' as $$
declare b record;begin
 if auth.uid() is null or coalesce(gestlok_chat_private.wai_portal_nivel(p_sucursal),'')<>'configurar' or p_confirma is distinct from true then return false;end if;
 perform 1 from gestlok_chat_private.wai_v2_comercial_global where id for share;
 select linea_id,numero_clave into b from gestlok_chat_private.wai_v2_comercial_locales where sucursal_id=p_sucursal for update;
 if not found then return false;end if;
 update gestlok_chat_private.wai_v2_pc_arranques set consumido=true where sucursal_id=p_sucursal and not consumido;
 if not gestlok_chat_private.wai_v2_comercial_config_local(p_sucursal,b.linea_id,b.numero_clave,false,null) then return false;end if;
 update gestlok_chat_private.wai_v2_comercial_central_locales set habilitada=false where sucursal_id=p_sucursal and habilitada;
 return true;
end$$;
revoke all on function gestlok_chat_private.wai_v2_pc_arrancar(uuid,uuid,uuid,uuid,text,uuid) from public,anon,authenticated;
revoke all on function public.gestlok_chat_wai_v2_admin_autogestion(boolean,boolean),public.gestlok_chat_wai_v2_pc_arranque_pedir(uuid,uuid,uuid,jsonb,boolean),public.gestlok_chat_wai_v2_pc_pausar(uuid,boolean) from public,anon;
grant execute on function public.gestlok_chat_wai_v2_admin_autogestion(boolean,boolean),public.gestlok_chat_wai_v2_pc_arranque_pedir(uuid,uuid,uuid,jsonb,boolean),public.gestlok_chat_wai_v2_pc_pausar(uuid,boolean) to authenticated;
create or replace function public.gestlok_chat_wai_v2_gateway_parear(p_sucursal uuid,p_linea uuid,p_equipo uuid,p_instancia uuid,p_token text,p_accion text,p_orden uuid,p_numero text default null,p_sobre jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r gestlok_chat_private.wai_v2_link_requests%rowtype;esperado text;ahora timestamptz:=clock_timestamp();
begin
 if p_accion='activar' then if p_numero is not null or p_sobre is not null then return null;end if;return gestlok_chat_private.wai_v2_pc_arrancar(p_sucursal,p_linea,p_equipo,p_instancia,p_token,p_orden);end if;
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
create or replace function public.gestlok_chat_wai_v2_locales(p_slug text default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare filas jsonb;begin
 if auth.uid() is null or(p_slug is not null and(p_slug!~'^[a-z0-9]+(-[a-z0-9]+)*$' or length(p_slug)>60))then return null;end if;
 select coalesce(jsonb_agg(to_jsonb(q) order by q.slug),'[]'::jsonb) into filas from(
 select s.id,s.slug,s.nombre,gestlok_chat_private.wai_portal_nivel(s.id) nivel,l.central_id central,l.equipo_id equipo,l.instancia,coalesce(e.preparado,false) or coalesce(pe.preparado,false) preparado,
 coalesce(b.activo and b.hasta>now() and exists(select 1 from gestlok_chat_private.wai_v2_comercial_global g where g.id and g.activo and g.hasta>now()),false) activo,coalesce(e.autorizado,false) autorizado,pc.equipo_id pc_equipo,pc.instancia pc_instancia,pe.preparado pc_preparado
 from gestlok_chat_private.sucursales s join gestlok_chat_private.whatsapp_premium_habilitaciones h on h.tenant_id=s.tenant_id and h.local_id=s.local_id and h.habilitada
 left join gestlok_chat_private.wai_v2_comercial_central_locales l on l.sucursal_id=s.id left join gestlok_chat_private.wai_v2_comercial_locales b on b.sucursal_id=s.id left join gestlok_chat_private.wai_v2_relevo_equipos e on e.sucursal_id=s.id and e.equipo_id=l.equipo_id
 left join gestlok_chat_private.wai_v2_comercial_pc pc on pc.sucursal_id=s.id left join gestlok_chat_private.wai_v2_relevo_equipos pe on pe.sucursal_id=s.id and pe.equipo_id=pc.equipo_id
 where s.activa and (select count(*) from gestlok_chat_private.whatsapp_premium_habilitaciones hx where hx.tenant_id=s.tenant_id and hx.local_id=s.local_id and hx.habilitada)=1 and(p_slug is null or s.slug=p_slug) and gestlok_chat_private.wai_portal_nivel(s.id) in ('gestionar','configurar') order by s.slug limit 30)q;
 return jsonb_build_object('locales',filas,'administradora',gestlok_chat_private.wai_v2_admin_ok(),'autogestion',coalesce((select autogestion from gestlok_chat_private.wai_v2_gateway_comercial_control where id),false));
end$$;
-- Explicit operation status for manual start; no data, no background polling.
create or replace function public.gestlok_chat_wai_v2_pc_arranque_estado(p_sucursal uuid,p_orden uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('estado',case when a.consumido and coalesce(b.activo and b.hasta>now() and g.activo and g.hasta>now(),false) then 'activado' when a.consumido or a.hasta<=now() then 'cerrado' else 'pendiente' end)
 from gestlok_chat_private.wai_v2_pc_arranques a join gestlok_chat_private.wai_v2_comercial_locales b on b.sucursal_id=a.sucursal_id cross join gestlok_chat_private.wai_v2_comercial_global g
 where a.sucursal_id=p_sucursal and a.orden=p_orden and a.actor=auth.uid() and g.id and gestlok_chat_private.wai_portal_nivel(p_sucursal)='configurar'
$$;
revoke all on function public.gestlok_chat_wai_v2_pc_arranque_estado(uuid,uuid) from public,anon;
grant execute on function public.gestlok_chat_wai_v2_pc_arranque_estado(uuid,uuid) to authenticated;
create or replace function public.gestlok_chat_wai_v2_qr_estado(p_sucursal uuid,p_orden uuid,p_cancelar boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r gestlok_chat_private.wai_v2_link_requests%rowtype;
begin
 if auth.uid() is null or coalesce(gestlok_chat_private.wai_portal_nivel(p_sucursal),'') not in ('gestionar','configurar') then return null;end if;
 select * into r from gestlok_chat_private.wai_v2_link_requests where sucursal_id=p_sucursal and orden=p_orden and actor=auth.uid();if not found then return null;end if;
 if r.hasta<=clock_timestamp() then update gestlok_chat_private.wai_v2_link_requests set sobre=null,estado=case when estado in ('pendiente','autorizado','qr') then 'cancelado' else estado end where orden=r.orden;return jsonb_build_object('estado','vencido');end if;
 if p_cancelar and r.estado in ('pendiente','autorizado','qr') then update gestlok_chat_private.wai_v2_link_requests set estado='cancelado',sobre=null where orden=p_orden;update gestlok_chat_private.wai_v2_pc_arranques set consumido=true where orden=p_orden and not consumido;return jsonb_build_object('estado','cancelado');end if;
 return jsonb_build_object('estado',r.estado,'sobre',case when r.estado='qr' then r.sobre end,'revisiones',r.revisiones,'arranque',case when r.estado='confirmado' then public.gestlok_chat_wai_v2_pc_arranque_estado(p_sucursal,p_orden)->>'estado' end);
end$$;
revoke all on function public.gestlok_chat_wai_v2_gateway_parear(uuid,uuid,uuid,uuid,text,text,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.gestlok_chat_wai_v2_gateway_parear(uuid,uuid,uuid,uuid,text,text,uuid,text,jsonb) to service_role;
commit;
