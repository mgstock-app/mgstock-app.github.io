-- DRAFT vertical PC slice. No migration/application, no public deployment.
-- Requires isolated migration fence contracts. Metered independent default OFF.
begin;
create table gestlok_chat_private.wai_v2_metered_pc_control(id boolean primary key default true check(id),habilitada boolean not null default false);
insert into gestlok_chat_private.wai_v2_metered_pc_control(id) values(true);
create table gestlok_chat_private.wai_v2_metered_pc(
 sucursal uuid not null,equipo uuid not null,migracion uuid not null unique,epoca uuid not null unique,nonce uuid not null unique,
 ledger_hash text not null check(ledger_hash~'^[a-f0-9]{64}$'),preparado_at timestamptz not null,
 autorizado boolean not null default false,revocado boolean not null default false,actor uuid,revocado_at timestamptz,epoca_global uuid,epoca_local uuid,
 primary key(sucursal,equipo),foreign key(sucursal,equipo) references gestlok_chat_private.wai_v2_migracion_pc(sucursal,equipo),
 check(not revocado or not autorizado),check((not revocado and revocado_at is null) or(revocado and revocado_at is not null)),
 check(not autorizado or (actor is not null and epoca_global is not null and epoca_local is not null))
);
alter table gestlok_chat_private.wai_v2_metered_pc_control enable row level security;
alter table gestlok_chat_private.wai_v2_metered_pc enable row level security;
revoke all on gestlok_chat_private.wai_v2_metered_pc,gestlok_chat_private.wai_v2_metered_pc_control from public,anon,authenticated,service_role;
-- Same exact canonical zero ledger bytes as initialDailyBudget(day). This
-- only attests the initial state hash; physical fsync is a client invariant.
create or replace function gestlok_chat_private.wai_v2_metered_pc_ledger_hash(p_day date)
returns text language sql immutable set search_path='' as $$
 select encode(sha256(convert_to('{"v":2,"day":"'||to_char(p_day,'YYYY-MM-DD')||'","calls":0,"bytes":0,"media":0,"pending":[],"confirmed":{"calls":0,"bytes":0,"media":0}}','UTF8')),'hex');
$$;
-- Trusted Edge verifies signed baseline + local receipt, before this one RPC.
-- SQL verifies exact epoch/scope/token/proof/nonce/expected initial ledger.
-- Confirmation prepares new hash only, never authorizes WhatsApp or local.
create or replace function public.gestlok_chat_wai_v2_metered_pc_confirmar(p_migracion uuid,p_epoca uuid,p_nonce uuid,p_sucursal uuid,p_linea uuid,p_equipo uuid,p_instancia uuid,p_protocol integer,p_token text,p_prueba text,p_ledger text)
returns boolean language plpgsql security definer volatile set search_path='' as $$
declare m gestlok_chat_private.wai_v2_migracion_pc%rowtype;r gestlok_chat_private.wai_v2_metered_pc%rowtype;t timestamptz;d date;
begin
 if p_protocol is distinct from 2 or p_token is null or p_token!~'^[a-f0-9]{64}$' or p_prueba is null or p_prueba!~'^[a-f0-9]{64}$' or p_ledger is null then return false;end if;
 perform 1 from gestlok_chat_private.wai_v2_comercial_global where id for update;if not found then return false;end if;
 perform 1 from gestlok_chat_private.wai_v2_gateway_comercial_control where id for update;if not found then return false;end if;
 perform 1 from gestlok_chat_private.wai_v2_metered_pc_control where id and habilitada for share;if not found then return false;end if;
 perform 1 from gestlok_chat_private.wai_v2_migracion_control where id and habilitada for share;if not found then return false;end if;
 select * into m from gestlok_chat_private.wai_v2_migracion_pc
 where migracion=p_migracion and epoca=p_epoca and nonce=p_nonce and sucursal=p_sucursal and linea=p_linea and equipo=p_equipo and instancia=p_instancia
 and token_nuevo=encode(sha256(convert_to(p_token,'UTF8')),'hex') and prueba_hash=encode(sha256(convert_to(p_prueba,'UTF8')),'hex') for update;
 if not found or p_ledger<>gestlok_chat_private.wai_v2_metered_pc_ledger_hash(m.dia) then return false;end if;
 select * into r from gestlok_chat_private.wai_v2_metered_pc where sucursal=p_sucursal and equipo=p_equipo for update;
 if found then return not r.revocado and not r.autorizado and r.actor is null and r.epoca=p_epoca and r.nonce=p_nonce and r.ledger_hash=p_ledger and m.estado='baseline_confirmado'
 and m.dia=(clock_timestamp() at time zone 'UTC')::date and m.vence>clock_timestamp()
 and not exists(select 1 from gestlok_chat_private.wai_v2_gateway_comercial_presupuesto where clase='equipo' and identidad=p_equipo and(dia>m.dia or dia=m.dia and n_dia>0))
 and exists(select 1 from gestlok_chat_private.wai_v2_relevo_equipos where sucursal_id=p_sucursal and equipo_id=p_equipo and not autorizado and token_hash=m.token_nuevo);end if;
 if not gestlok_chat_private.wai_v2_migracion_pc_scope(p_sucursal,p_equipo,p_linea,p_instancia) then return false;end if;
 t:=clock_timestamp();d:=(t at time zone 'UTC')::date;
 if m.dia<>d or m.vence<=t or exists(select 1 from gestlok_chat_private.wai_v2_gateway_comercial_presupuesto where clase='equipo' and identidad=p_equipo and(dia>d or dia=d and n_dia>0)) then return false;end if;
 if gestlok_chat_private.wai_v2_migracion_pc_confirmar(p_migracion,p_epoca,p_nonce,p_token,p_prueba,p_ledger) is distinct from true then return false;end if;
 insert into gestlok_chat_private.wai_v2_metered_pc(sucursal,equipo,migracion,epoca,nonce,ledger_hash,preparado_at) values(p_sucursal,p_equipo,p_migracion,p_epoca,p_nonce,p_ledger,t);
 update gestlok_chat_private.wai_v2_relevo_equipos set token_hash=m.token_nuevo,autorizado=false where sucursal_id=p_sucursal and equipo_id=p_equipo and not autorizado and token_hash=m.tumba;
 if not found then raise exception 'metered preparation conflict';end if;
 return true;
end$$;
-- PRIVATE, no public admin endpoint. Separate intended action from ledger
-- acknowledgement, cannot make a paused store active or touch alternative
-- central/another PC. Irreversible revocation for this draft version.
create or replace function gestlok_chat_private.wai_v2_metered_pc_autorizar(p_sucursal uuid,p_equipo uuid,p_epoca uuid,p_confirma boolean)
returns boolean language plpgsql volatile set search_path='' as $$
declare a uuid:=auth.uid();m gestlok_chat_private.wai_v2_migracion_pc%rowtype;r gestlok_chat_private.wai_v2_metered_pc%rowtype;eg uuid;el uuid;
begin
 if a is null or gestlok_chat_private.wai_v2_admin_ok() is distinct from true or p_confirma is distinct from true then return false;end if;
 perform 1 from gestlok_chat_private.wai_v2_comercial_global where id for update;if not found then return false;end if;
 perform 1 from gestlok_chat_private.wai_v2_gateway_comercial_control where id and habilitado for update;if not found then return false;end if;
 perform 1 from gestlok_chat_private.wai_v2_metered_pc_control where id and habilitada for share;if not found then return false;end if;
 eg:=gestlok_chat_private.wai_v2_comercial_epoca();if eg is null then return false;end if;
 select * into m from gestlok_chat_private.wai_v2_migracion_pc where sucursal=p_sucursal and equipo=p_equipo and epoca=p_epoca and estado='baseline_confirmado' for update;if not found then return false;end if;
 select * into r from gestlok_chat_private.wai_v2_metered_pc where sucursal=p_sucursal and equipo=p_equipo and epoca=p_epoca and not revocado for update;if not found then return false;end if;
 if not gestlok_chat_private.wai_v2_migracion_pc_scope(p_sucursal,p_equipo,m.linea,m.instancia)
 or exists(select 1 from gestlok_chat_private.wai_v2_dispositivo_retiro where sucursal_id=p_sucursal and equipo_id=p_equipo)
 or not exists(select 1 from gestlok_chat_private.wai_v2_relevo_equipos where sucursal_id=p_sucursal and equipo_id=p_equipo and token_hash=m.token_nuevo and preparado) then return false;end if;
 select epoca into el from gestlok_chat_private.wai_v2_comercial_locales where sucursal_id=p_sucursal and linea_id=m.linea and activo and desde<=clock_timestamp() and hasta>clock_timestamp() for share;if not found then return false;end if;
 update gestlok_chat_private.wai_v2_metered_pc set autorizado=true,actor=a,epoca_global=eg,epoca_local=el where sucursal=p_sucursal and equipo=p_equipo;
 update gestlok_chat_private.wai_v2_relevo_equipos set autorizado=true where sucursal_id=p_sucursal and equipo_id=p_equipo;
 return true;
end$$;
create or replace function gestlok_chat_private.wai_v2_metered_pc_revocar(p_sucursal uuid,p_equipo uuid,p_epoca uuid,p_confirma boolean)
returns boolean language plpgsql volatile set search_path='' as $$
declare a uuid:=auth.uid();r gestlok_chat_private.wai_v2_metered_pc%rowtype;
begin
 if a is null or gestlok_chat_private.wai_v2_admin_ok() is distinct from true or p_confirma is distinct from true then return false;end if;
 perform 1 from gestlok_chat_private.wai_v2_comercial_global where id for update;if not found then return false;end if;
 perform 1 from gestlok_chat_private.wai_v2_gateway_comercial_control where id for update;if not found then return false;end if;
 -- Revocation available even if the metered or migration switch is OFF.
 select * into r from gestlok_chat_private.wai_v2_metered_pc where sucursal=p_sucursal and equipo=p_equipo and epoca=p_epoca for update;if not found then return false;end if;
 perform 1 from gestlok_chat_private.wai_v2_relevo_lineas where sucursal_id=p_sucursal for update;
 perform 1 from gestlok_chat_private.wai_v2_relevo_equipos where sucursal_id=p_sucursal and equipo_id=p_equipo for update;
 update gestlok_chat_private.wai_v2_metered_pc set autorizado=false,revocado=true,actor=a,revocado_at=coalesce(revocado_at,clock_timestamp()) where sucursal=p_sucursal and equipo=p_equipo;
 update gestlok_chat_private.wai_v2_relevo_equipos set autorizado=false where sucursal_id=p_sucursal and equipo_id=p_equipo;
 delete from gestlok_chat_private.wai_v2_relevo_interes_pc where sucursal_id=p_sucursal and equipo_id=p_equipo;
 return true;
end$$;
-- Separate meter-v2 reserve: old RPC still blocked by migration fence, no
-- bypass or duplicate legacy reservation. Same per-equipment budget row/limits.
create or replace function gestlok_chat_private.wai_v2_metered_pc_reservar(p_sucursal uuid,p_linea uuid,p_equipo uuid,p_instancia uuid,p_epoca uuid,p_protocol integer,p_token text)
returns boolean language plpgsql volatile set search_path='' as $$
declare ctl gestlok_chat_private.wai_v2_gateway_comercial_control%rowtype;m gestlok_chat_private.wai_v2_migracion_pc%rowtype;saldo gestlok_chat_private.wai_v2_gateway_comercial_presupuesto%rowtype;r gestlok_chat_private.wai_v2_metered_pc%rowtype;eg uuid;t timestamptz;d date;mi timestamptz;
begin
 if p_protocol is distinct from 2 or p_token is null or p_token!~'^[a-f0-9]{64}$' then return false;end if;
 eg:=gestlok_chat_private.wai_v2_comercial_epoca();if eg is null then return false;end if;
 select * into ctl from gestlok_chat_private.wai_v2_gateway_comercial_control where id and habilitado for share;if not found then return false;end if;
 perform 1 from gestlok_chat_private.wai_v2_metered_pc_control where id and habilitada for share;if not found then return false;end if;
 select * into m from gestlok_chat_private.wai_v2_migracion_pc where sucursal=p_sucursal and linea=p_linea and equipo=p_equipo and instancia=p_instancia and epoca=p_epoca and estado='baseline_confirmado' and token_nuevo=encode(sha256(convert_to(p_token,'UTF8')),'hex') for share;if not found then return false;end if;
 select * into r from gestlok_chat_private.wai_v2_metered_pc where sucursal=p_sucursal and equipo=p_equipo and epoca=p_epoca and migracion=m.migracion and nonce=m.nonce and ledger_hash=m.ledger_hash and autorizado and not revocado and epoca_global=eg for share;if not found then return false;end if;
 perform 1 from gestlok_chat_private.wai_v2_comercial_locales b join gestlok_chat_private.sucursales s on s.id=b.sucursal_id and s.activa
 join gestlok_chat_private.whatsapp_premium_habilitaciones h on h.id=b.linea_id and h.tenant_id=s.tenant_id and h.local_id=s.local_id and h.habilitada
 where b.sucursal_id=p_sucursal and b.linea_id=p_linea and b.epoca=r.epoca_local and b.activo and b.desde<=clock_timestamp() and b.hasta>clock_timestamp() and regexp_replace(h.numero,'[^0-9]','','g')=b.numero_clave
 and(select count(*) from gestlok_chat_private.whatsapp_premium_habilitaciones h2 where h2.tenant_id=s.tenant_id and h2.local_id=s.local_id and h2.habilitada)=1 for share of b,s,h;
 if not found then return false;end if;
 perform 1 from gestlok_chat_private.wai_v2_relevo_lineas where sucursal_id=p_sucursal and habilitacion_id=p_linea and activa for update;if not found then return false;end if;
 perform 1 from gestlok_chat_private.wai_v2_comercial_pc where sucursal_id=p_sucursal and equipo_id=p_equipo and instancia=p_instancia for share;if not found then return false;end if;
 perform 1 from gestlok_chat_private.wai_v2_relevo_equipos where sucursal_id=p_sucursal and equipo_id=p_equipo and tipo='pc' and autorizado and preparado and token_hash=m.token_nuevo for share;if not found then return false;end if;
 if exists(select 1 from gestlok_chat_private.wai_v2_dispositivo_retiro where sucursal_id=p_sucursal and equipo_id=p_equipo) then return false;end if;
 t:=clock_timestamp();d:=(t at time zone 'UTC')::date;mi:=date_trunc('minute',t);
 insert into gestlok_chat_private.wai_v2_gateway_comercial_presupuesto values('equipo',p_equipo,d,mi,0,0) on conflict(clase,identidad) do nothing;
 select * into saldo from gestlok_chat_private.wai_v2_gateway_comercial_presupuesto where clase='equipo' and identidad=p_equipo for update;if not found then return false;end if;
 t:=clock_timestamp();d:=(t at time zone 'UTC')::date;mi:=date_trunc('minute',t);
 if d<saldo.dia or mi<saldo.minuto or(d=saldo.dia and saldo.n_dia>=ctl.limite_dia) or(mi=saldo.minuto and saldo.n_min>=ctl.limite_min) then return false;end if;
 update gestlok_chat_private.wai_v2_gateway_comercial_presupuesto set dia=d,minuto=mi,n_dia=case when d=saldo.dia then saldo.n_dia+1 else 1 end,n_min=case when mi=saldo.minuto then saldo.n_min+1 else 1 end where clase='equipo' and identidad=p_equipo;
 return found;
end$$;
-- One metered control/operation RPC. No fallback to legacy reserve, no pairing
-- or autoactivation in this slice. Calendar metadata uses actual reserved row.
create or replace function public.gestlok_chat_wai_v2_metered_pc_control(p_sucursal uuid,p_linea uuid,p_equipo uuid,p_instancia uuid,p_epoca uuid,p_protocol integer,p_token text,p_solicitudes jsonb)
returns jsonb language plpgsql security definer volatile set search_path='' as $$
declare q jsonb;controles jsonb;calendario jsonb;
begin
 if p_solicitudes is null or jsonb_typeof(p_solicitudes) is distinct from 'array' or jsonb_array_length(p_solicitudes)<>1 or octet_length(p_solicitudes::text)>2000 then return null;end if;
 q:=p_solicitudes->0;
 if q->>'sucursal' is distinct from p_sucursal::text or q->>'linea' is distinct from p_linea::text or q->>'equipo' is distinct from p_equipo::text or q->>'instancia' is distinct from p_instancia::text or q->>'token' is distinct from p_token then return null;end if;
 if not gestlok_chat_private.wai_v2_metered_pc_reservar(p_sucursal,p_linea,p_equipo,p_instancia,p_epoca,p_protocol,p_token) then return null;end if;
 controles:=gestlok_chat_private.wai_v2_dispositivo_control_lote(p_solicitudes);if controles is null then return null;end if;
 select jsonb_build_object('dia',dia::text,'servidor_ms',floor(extract(epoch from clock_timestamp())*1000)::bigint) into calendario from gestlok_chat_private.wai_v2_gateway_comercial_presupuesto where clase='equipo' and identidad=p_equipo;
 return jsonb_build_object('controles',controles,'calendario',calendario);
end$$;
create or replace function public.gestlok_chat_wai_v2_metered_pc_operacion(p_sucursal uuid,p_linea uuid,p_equipo uuid,p_instancia uuid,p_epoca uuid,p_protocol integer,p_generacion uuid,p_token text,p_operacion text,p_datos jsonb)
returns jsonb language plpgsql security definer volatile set search_path='' as $$
begin
 -- No intake or claim until media/poll dispatch parity. Reject BEFORE reserve.
 if p_operacion not in ('resultado','entrega') or p_generacion is null or p_datos is null or jsonb_typeof(p_datos) is distinct from 'object' or octet_length(p_datos::text)>6000 then return null;end if;
 -- Exact renewed lease fence, also checked by real business function.
 if not gestlok_chat_private.wai_v2_metered_pc_reservar(p_sucursal,p_linea,p_equipo,p_instancia,p_epoca,p_protocol,p_token) then return null;end if;
 if not gestlok_chat_private.wai_v2_relevo_vigente(p_sucursal,p_linea,p_equipo,p_instancia,p_generacion) then return null;end if;
 return gestlok_chat_private.wai_v2_business_operacion(p_sucursal,p_linea,p_equipo,p_instancia,p_generacion,p_token,p_operacion,p_datos);
end$$;
revoke all on function gestlok_chat_private.wai_v2_metered_pc_ledger_hash(date),gestlok_chat_private.wai_v2_metered_pc_autorizar(uuid,uuid,uuid,boolean),gestlok_chat_private.wai_v2_metered_pc_revocar(uuid,uuid,uuid,boolean),gestlok_chat_private.wai_v2_metered_pc_reservar(uuid,uuid,uuid,uuid,uuid,integer,text) from public,anon,authenticated,service_role;
revoke all on function public.gestlok_chat_wai_v2_metered_pc_confirmar(uuid,uuid,uuid,uuid,uuid,uuid,uuid,integer,text,text,text),public.gestlok_chat_wai_v2_metered_pc_control(uuid,uuid,uuid,uuid,uuid,integer,text,jsonb),public.gestlok_chat_wai_v2_metered_pc_operacion(uuid,uuid,uuid,uuid,uuid,integer,uuid,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.gestlok_chat_wai_v2_metered_pc_confirmar(uuid,uuid,uuid,uuid,uuid,uuid,uuid,integer,text,text,text),public.gestlok_chat_wai_v2_metered_pc_control(uuid,uuid,uuid,uuid,uuid,integer,text,jsonb),public.gestlok_chat_wai_v2_metered_pc_operacion(uuid,uuid,uuid,uuid,uuid,integer,uuid,text,text,jsonb) to service_role;
commit;
