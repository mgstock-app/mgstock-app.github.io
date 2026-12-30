-- DRAFT: account-scoped installer enrollment. Credentials are generated on device;
-- only hashes arrive through the authorized portal, never service keys or raw secrets.
begin;
create or replace function gestlok_chat_private.wai_v2_admin_ok()
returns boolean language plpgsql stable set search_path='' as $$
declare u uuid:=auth.uid();begin
 if u is null or gestlok_chat_private.es_creadora_chat() is distinct from true then return false;end if;
 return gestlok_platform.require_admin() is not distinct from u;
end$$;
create table if not exists gestlok_chat_private.wai_v2_comercial_pc(
 sucursal_id uuid primary key,equipo_id uuid not null,instancia uuid not null,
 foreign key(sucursal_id,equipo_id) references gestlok_chat_private.wai_v2_relevo_equipos(sucursal_id,equipo_id)
);
alter table gestlok_chat_private.wai_v2_comercial_pc enable row level security;
revoke all on gestlok_chat_private.wai_v2_comercial_pc from public,anon,authenticated;
create or replace function public.gestlok_chat_wai_v2_admin_registrar_pc(p_sucursal uuid,p_equipo uuid,p_instancia uuid,p_hash text,p_confirma boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare l record;begin
 if not gestlok_chat_private.wai_v2_admin_ok() or p_confirma is distinct from true or p_sucursal is null or p_equipo is null or p_instancia is null or p_hash is null or p_hash!~'^[a-f0-9]{64}$' then return null;end if;
 if not gestlok_chat_private.wai_v2_comercial_piloto_apagado() then return null;end if;
 select b.linea_id,b.numero_clave into l from gestlok_chat_private.wai_v2_comercial_locales b join gestlok_chat_private.sucursales s on s.id=b.sucursal_id join gestlok_chat_private.whatsapp_premium_habilitaciones h on h.id=b.linea_id and h.tenant_id=s.tenant_id and h.local_id=s.local_id where b.sucursal_id=p_sucursal and s.activa and h.habilitada and not(b.activo and b.hasta>clock_timestamp()) for update of b;
 if not found then return null;end if;
 perform 1 from gestlok_chat_private.wai_v2_relevo_lineas where sucursal_id=p_sucursal and habilitacion_id=l.linea_id for update;if not found then return null;end if;
 if exists(select 1 from gestlok_chat_private.wai_v2_relevo_turnos where sucursal_id=p_sucursal and vence_at>clock_timestamp()) then return null;end if;
 if exists(select 1 from gestlok_chat_private.wai_v2_comercial_pc where sucursal_id=p_sucursal and (equipo_id<>p_equipo or instancia<>p_instancia)) then return null;end if;
 if exists(select 1 from gestlok_chat_private.wai_v2_relevo_equipos where sucursal_id=p_sucursal and tipo='pc' and autorizado and equipo_id<>p_equipo) then return null;end if;
 insert into gestlok_chat_private.wai_v2_relevo_equipos(sucursal_id,equipo_id,tipo,token_hash,autorizado,preparado) values(p_sucursal,p_equipo,'pc',p_hash,true,false) on conflict do nothing;
 if not exists(select 1 from gestlok_chat_private.wai_v2_relevo_equipos where sucursal_id=p_sucursal and equipo_id=p_equipo and tipo='pc' and autorizado and token_hash=p_hash) then return null;end if;
 insert into gestlok_chat_private.wai_v2_comercial_pc values(p_sucursal,p_equipo,p_instancia) on conflict do nothing;
 return jsonb_build_object('sucursal',p_sucursal,'linea',l.linea_id,'equipo',p_equipo,'instancia',p_instancia,'number',l.numero_clave,'registrado',true);
end$$;
revoke all on function public.gestlok_chat_wai_v2_admin_registrar_pc(uuid,uuid,uuid,text,boolean) from public,anon;
grant execute on function public.gestlok_chat_wai_v2_admin_registrar_pc(uuid,uuid,uuid,text,boolean) to authenticated;
create or replace function public.gestlok_chat_wai_v2_admin_central(p_central uuid,p_hash text,p_confirma boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if not gestlok_chat_private.wai_v2_admin_ok() or p_confirma is distinct from true or p_central is null or p_hash is null or p_hash!~'^[a-f0-9]{64}$' then return null;end if;
 -- Idempotent enrollment only; never replace another registered token.
 insert into gestlok_chat_private.wai_v2_centrales(central_id,token_hash,activa) values(p_central,p_hash,false) on conflict do nothing;
 if not exists(select 1 from gestlok_chat_private.wai_v2_centrales c where c.central_id=p_central and c.token_hash=p_hash) then return null;end if;
 return jsonb_build_object('central',p_central,'registrado',true,'activo',(select activa from gestlok_chat_private.wai_v2_centrales where central_id=p_central));
end$$;
create or replace function public.gestlok_chat_wai_v2_admin_asignar(p_central uuid,p_sucursal uuid,p_equipo uuid,p_instancia uuid,p_hash text,p_confirma boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare h record;numero text;v_hash text;pendiente boolean:=p_hash is null;
begin
 if not gestlok_chat_private.wai_v2_admin_ok() or p_confirma is distinct from true or p_central is null or p_sucursal is null or p_equipo is null or p_instancia is null or(p_hash is not null and p_hash!~'^[a-f0-9]{64}$') then return null;end if;
 -- Actual paid/enabled WhatsApp branch identity (read only, no change to old tables).
 select a.id,a.numero into h from gestlok_chat_private.whatsapp_premium_habilitaciones a join gestlok_chat_private.sucursales s on s.tenant_id=a.tenant_id and s.local_id=a.local_id where s.id=p_sucursal and s.activa and a.habilitada and (select count(*) from gestlok_chat_private.whatsapp_premium_habilitaciones b where b.tenant_id=s.tenant_id and b.local_id=s.local_id and b.habilitada)=1;
 if not found then return null;end if;
 numero:=regexp_replace(h.numero,'[^0-9]','','g');if numero!~'^[1-9][0-9]{7,14}$' then return null;end if;
 perform 1 from gestlok_chat_private.wai_v2_comercial_global where id for share;
 if not gestlok_chat_private.wai_v2_comercial_piloto_apagado() then return null;end if;
 perform 1 from gestlok_chat_private.wai_v2_comercial_locales where sucursal_id=p_sucursal for update;
 if exists(select 1 from gestlok_chat_private.wai_v2_comercial_locales l where l.sucursal_id=p_sucursal and l.activo and l.hasta>clock_timestamp()) then return null;end if;
 insert into gestlok_chat_private.wai_v2_relevo_lineas(sucursal_id,habilitacion_id,activa) values(p_sucursal,h.id,true) on conflict do nothing;
 perform 1 from gestlok_chat_private.wai_v2_relevo_lineas where sucursal_id=p_sucursal and habilitacion_id=h.id for update;if not found then return null;end if;
 if exists(select 1 from gestlok_chat_private.wai_v2_relevo_turnos t where t.sucursal_id=p_sucursal and t.vence_at>clock_timestamp()) then return null;end if;
 perform 1 from gestlok_chat_private.wai_v2_centrales where central_id=p_central for update;if not found then return null;end if;
 if (select count(*) from gestlok_chat_private.wai_v2_comercial_central_locales where central_id=p_central)>=30 and not exists(select 1 from gestlok_chat_private.wai_v2_comercial_central_locales where central_id=p_central and sucursal_id=p_sucursal) then return null;end if;
 if exists(select 1 from gestlok_chat_private.wai_v2_comercial_central_locales where sucursal_id=p_sucursal and (central_id<>p_central or equipo_id<>p_equipo or instancia<>p_instancia)) then return null;end if;
 if pendiente and exists(select 1 from gestlok_chat_private.wai_v2_comercial_central_locales where central_id=p_central and sucursal_id=p_sucursal and equipo_id=p_equipo and instancia=p_instancia) then return jsonb_build_object('sucursal',p_sucursal,'linea',h.id,'equipo',p_equipo,'registrado',true,'conectado',false);end if;
 v_hash:=coalesce(p_hash,encode(sha256(convert_to(gen_random_uuid()::text||gen_random_uuid()::text,'UTF8')),'hex'));
 if exists(select 1 from gestlok_chat_private.wai_v2_relevo_equipos where sucursal_id=p_sucursal and tipo='central' and autorizado and equipo_id<>p_equipo) then return null;end if;
 insert into gestlok_chat_private.wai_v2_relevo_equipos(sucursal_id,equipo_id,tipo,token_hash,autorizado,preparado) values(p_sucursal,p_equipo,'central',v_hash,true,false) on conflict do nothing;
 if not exists(select 1 from gestlok_chat_private.wai_v2_relevo_equipos where sucursal_id=p_sucursal and equipo_id=p_equipo and tipo='central' and autorizado and token_hash=v_hash) then return null;end if;
 if not gestlok_chat_private.wai_v2_comercial_config_local(p_sucursal,h.id,numero,false,null) then return null;end if;
 insert into gestlok_chat_private.wai_v2_comercial_central_locales(central_id,sucursal_id,equipo_id,instancia,linea_id,habilitada,bootstrap_pendiente) values(p_central,p_sucursal,p_equipo,p_instancia,h.id,false,pendiente) on conflict do nothing;
 return jsonb_build_object('sucursal',p_sucursal,'linea',h.id,'equipo',p_equipo,'registrado',true,'conectado',false);
end$$;
-- Ticket issuer reads an authenticated exact digest, not a raw token. The
-- server signs the digest only after this admin role and scope check succeeds.
create or replace function public.gestlok_chat_wai_v2_admin_ticket(p_central uuid,p_sucursal uuid default null,p_equipo uuid default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare h text;begin
 if not gestlok_chat_private.wai_v2_admin_ok() then return null;end if;
 if p_sucursal is null and p_equipo is null then
  select token_hash into h from gestlok_chat_private.wai_v2_centrales where central_id=p_central;
  if not found then return null;end if;return jsonb_build_object('kind','central','central',p_central,'hash',h);
 end if;
 select e.token_hash into h from gestlok_chat_private.wai_v2_comercial_central_locales l join gestlok_chat_private.wai_v2_relevo_equipos e on e.sucursal_id=l.sucursal_id and e.equipo_id=l.equipo_id where l.central_id=p_central and l.sucursal_id=p_sucursal and l.equipo_id=p_equipo and e.autorizado and not l.bootstrap_pendiente;
 if not found then
  select e.token_hash into h from gestlok_chat_private.wai_v2_comercial_pc pc join gestlok_chat_private.wai_v2_relevo_equipos e on e.sucursal_id=pc.sucursal_id and e.equipo_id=pc.equipo_id where pc.sucursal_id=p_sucursal and pc.equipo_id=p_equipo and e.autorizado;
 end if;
 if h is null then return null;end if;return jsonb_build_object('kind','equipo','sucursal',p_sucursal,'equipo',p_equipo,'hash',h);
end$$;
-- Two independent controls, no automatic activation from installer enrollment.
create or replace function public.gestlok_chat_wai_v2_admin_activar(p_central uuid,p_sucursal uuid,p_activo boolean,p_segundos int,p_confirma boolean)
returns boolean language plpgsql security definer set search_path='' as $$
declare l record;fin timestamptz;begin
 if not gestlok_chat_private.wai_v2_admin_ok() or p_confirma is distinct from true or p_activo is null then return false;end if;
 if p_activo and(p_segundos is null or p_segundos not between 60 and 86400) then return false;end if;
 fin:=case when p_activo then clock_timestamp()+make_interval(secs=>p_segundos) end;
 if p_sucursal is null then
  if not exists(select 1 from gestlok_chat_private.wai_v2_centrales where central_id=p_central) then return false;end if;
  -- Global switch is creator-only, local enrollment remains OFF individually.
  if p_activo and gestlok_chat_private.wai_v2_comercial_epoca() is not null then return exists(select 1 from gestlok_chat_private.wai_v2_centrales where central_id=p_central and activa);end if;
  if not gestlok_chat_private.wai_v2_comercial_config_global(p_activo,fin) then return false;end if;
  update gestlok_chat_private.wai_v2_gateway_comercial_control set habilitado=p_activo where id;
  update gestlok_chat_private.wai_v2_centrales set activa=p_activo,version=version+1 where central_id=p_central;
  return true;
 end if;
 select b.linea_id,b.numero_clave,e.preparado,e.autorizado into l from gestlok_chat_private.wai_v2_comercial_central_locales c join gestlok_chat_private.wai_v2_comercial_locales b on b.sucursal_id=c.sucursal_id join gestlok_chat_private.wai_v2_relevo_equipos e on e.sucursal_id=c.sucursal_id and e.equipo_id=c.equipo_id where c.central_id=p_central and c.sucursal_id=p_sucursal;
 if not found or(p_activo and((not(l.preparado and l.autorizado) and not exists(select 1 from gestlok_chat_private.wai_v2_comercial_pc pc join gestlok_chat_private.wai_v2_relevo_equipos pe on pe.sucursal_id=pc.sucursal_id and pe.equipo_id=pc.equipo_id where pc.sucursal_id=p_sucursal and pe.preparado and pe.autorizado)) or gestlok_chat_private.wai_v2_comercial_epoca() is null)) then return false;end if;
 if not gestlok_chat_private.wai_v2_comercial_config_local(p_sucursal,l.linea_id,l.numero_clave,p_activo,fin) then return false;end if;
 update gestlok_chat_private.wai_v2_comercial_central_locales set habilitada=p_activo where central_id=p_central and sucursal_id=p_sucursal;
 return true;
end$$;
-- Explicit setup mode, central can receive a pending link request while all
-- business gates remain OFF. Turning setup mode off when business active is denied.
create or replace function public.gestlok_chat_wai_v2_admin_preparar_central(p_central uuid,p_activo boolean,p_confirma boolean)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if not gestlok_chat_private.wai_v2_admin_ok() or p_confirma is distinct from true or p_activo is null or gestlok_chat_private.wai_v2_comercial_epoca() is not null then return false;end if;
 if not gestlok_chat_private.wai_v2_comercial_piloto_apagado() then return false;end if;
 update gestlok_chat_private.wai_v2_centrales set activa=p_activo,version=version+1 where central_id=p_central;if not found then return false;end if;
 update gestlok_chat_private.wai_v2_gateway_comercial_control set habilitado=p_activo where id;
 return true;
end$$;
revoke all on function public.gestlok_chat_wai_v2_admin_preparar_central(uuid,boolean,boolean) from public,anon;
grant execute on function public.gestlok_chat_wai_v2_admin_preparar_central(uuid,boolean,boolean) to authenticated;
-- Symmetric interlock. Old activation flags remain OFF while new commercial gate
-- has a live epoch; turning legacy OFF is always permitted. Never touch other modules.
create or replace function gestlok_chat_private.wai_v2_bloquear_legacy()
returns trigger language plpgsql set search_path='' as $$
begin
 if tg_table_name='wai_piloto_ambito_v2' then
  if new.hasta is null or new.hasta<=clock_timestamp() then return new;end if;
 elsif new.habilitado is not true then return new;end if;
 if exists(select 1 from gestlok_chat_private.wai_v2_comercial_global where id and activo and hasta>clock_timestamp()) then raise exception 'WAI comercial activo; no se permite el motor antiguo' using errcode='55000';end if;
 return new;
end$$;
drop trigger if exists wai_v2_interlock_entorno on gestlok_chat_private.wai_piloto_entorno;
create trigger wai_v2_interlock_entorno before insert or update on gestlok_chat_private.wai_piloto_entorno for each row execute function gestlok_chat_private.wai_v2_bloquear_legacy();
drop trigger if exists wai_v2_interlock_consumo on gestlok_chat_private.wai_piloto_consumo;
create trigger wai_v2_interlock_consumo before insert or update on gestlok_chat_private.wai_piloto_consumo for each row execute function gestlok_chat_private.wai_v2_bloquear_legacy();
drop trigger if exists wai_v2_interlock_respaldo on gestlok_chat_private.wai_respaldo_control;
create trigger wai_v2_interlock_respaldo before insert or update on gestlok_chat_private.wai_respaldo_control for each row execute function gestlok_chat_private.wai_v2_bloquear_legacy();
drop trigger if exists wai_v2_interlock_ambito on gestlok_chat_private.wai_piloto_ambito_v2;
create trigger wai_v2_interlock_ambito before insert or update on gestlok_chat_private.wai_piloto_ambito_v2 for each row execute function gestlok_chat_private.wai_v2_bloquear_legacy();
revoke all on function gestlok_chat_private.wai_v2_bloquear_legacy() from public,anon,authenticated;
revoke all on function gestlok_chat_private.wai_v2_admin_ok() from public,anon,authenticated;
revoke all on function public.gestlok_chat_wai_v2_admin_central(uuid,text,boolean),public.gestlok_chat_wai_v2_admin_asignar(uuid,uuid,uuid,uuid,text,boolean),public.gestlok_chat_wai_v2_admin_ticket(uuid,uuid,uuid),public.gestlok_chat_wai_v2_admin_activar(uuid,uuid,boolean,int,boolean) from public,anon;
grant execute on function public.gestlok_chat_wai_v2_admin_central(uuid,text,boolean),public.gestlok_chat_wai_v2_admin_asignar(uuid,uuid,uuid,uuid,text,boolean),public.gestlok_chat_wai_v2_admin_ticket(uuid,uuid,uuid),public.gestlok_chat_wai_v2_admin_activar(uuid,uuid,boolean,int,boolean) to authenticated;
commit;
