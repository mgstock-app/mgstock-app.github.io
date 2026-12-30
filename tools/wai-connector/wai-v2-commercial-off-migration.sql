-- GESTLOK WAI v2 commercial schema, OFF by default. Only new WAI objects; no data migration.
begin;
set local lock_timeout='3s';
set local statement_timeout='60s';

-- Source: wai-v2-relevo-contract.sql
-- Draft only / offline QA. No public RPC, no legacy callers, no activation.
-- One line per local until a future version defines multi-line ownership.
create table if not exists gestlok_chat_private.wai_v2_relevo_lineas(
 sucursal_id uuid primary key,
 habilitacion_id uuid not null unique,
 activa boolean not null default false
);
create table if not exists gestlok_chat_private.wai_v2_relevo_equipos(
 sucursal_id uuid not null references gestlok_chat_private.wai_v2_relevo_lineas(sucursal_id),
 equipo_id uuid not null,
 tipo text not null check(tipo in ('central','pc')),
 token_hash text not null check(token_hash ~ '^[a-f0-9]{64}$'),
 autorizado boolean not null default false,
 preparado boolean not null default false,
 primary key(sucursal_id,equipo_id)
);
create unique index if not exists wai_v2_relevo_un_equipo_por_tipo on gestlok_chat_private.wai_v2_relevo_equipos(sucursal_id,tipo) where autorizado;
create table if not exists gestlok_chat_private.wai_v2_relevo_turnos(
 sucursal_id uuid primary key references gestlok_chat_private.wai_v2_relevo_lineas(sucursal_id),
 equipo_id uuid not null,
 instancia uuid not null,
 generacion uuid not null,
 vence_at timestamptz not null,
 foreign key(sucursal_id,equipo_id) references gestlok_chat_private.wai_v2_relevo_equipos(sucursal_id,equipo_id)
);
create table if not exists gestlok_chat_private.wai_v2_relevo_interes_pc(
 sucursal_id uuid primary key references gestlok_chat_private.wai_v2_relevo_lineas(sucursal_id),
 equipo_id uuid not null,
 instancia uuid not null,
 hasta timestamptz not null,
 foreign key(sucursal_id,equipo_id) references gestlok_chat_private.wai_v2_relevo_equipos(sucursal_id,equipo_id)
);
alter table gestlok_chat_private.wai_v2_relevo_lineas enable row level security;
alter table gestlok_chat_private.wai_v2_relevo_equipos enable row level security;
alter table gestlok_chat_private.wai_v2_relevo_turnos enable row level security;
alter table gestlok_chat_private.wai_v2_relevo_interes_pc enable row level security;
revoke all on gestlok_chat_private.wai_v2_relevo_lineas,gestlok_chat_private.wai_v2_relevo_equipos,
 gestlok_chat_private.wai_v2_relevo_turnos,gestlok_chat_private.wai_v2_relevo_interes_pc from public,anon,authenticated;
-- Every future signal, inbound admission, outbound claim and receipt must additionally
-- check this fence inside the same server transaction. A lease never implies a WA login.
create or replace function gestlok_chat_private.wai_v2_relevo_vigente(p_sucursal uuid,p_linea uuid,p_equipo uuid,p_instancia uuid,p_generacion uuid)
returns boolean language plpgsql volatile set search_path='' as $$
begin
 perform 1 from gestlok_chat_private.wai_v2_relevo_lineas where sucursal_id=p_sucursal for share;
 return exists(select 1 from gestlok_chat_private.wai_v2_relevo_lineas l
 join gestlok_chat_private.wai_v2_relevo_turnos t on t.sucursal_id=l.sucursal_id
 join gestlok_chat_private.wai_v2_relevo_equipos e on e.sucursal_id=t.sucursal_id and e.equipo_id=t.equipo_id
 where l.sucursal_id=p_sucursal and l.habilitacion_id=p_linea and l.activa
 and e.autorizado and e.preparado and t.equipo_id=p_equipo and t.instancia=p_instancia
 and t.generacion=p_generacion and t.vence_at>clock_timestamp());
end$$;
revoke all on function gestlok_chat_private.wai_v2_relevo_vigente(uuid,uuid,uuid,uuid,uuid) from public,anon,authenticated;

create or replace function gestlok_chat_private.wai_v2_relevo_control(
 p_sucursal uuid,p_linea uuid,p_equipo uuid,p_instancia uuid,p_token text,p_accion text default 'solicitar',p_generacion uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 l gestlok_chat_private.wai_v2_relevo_lineas%rowtype;
 e gestlok_chat_private.wai_v2_relevo_equipos%rowtype;
 t gestlok_chat_private.wai_v2_relevo_turnos%rowtype;
 ahora timestamptz;
 pc_presente boolean;
begin
 if p_sucursal is null or p_linea is null or p_equipo is null or p_instancia is null
 or p_token is null or p_token !~ '^[a-f0-9]{64}$'
 or p_accion is null or p_accion not in ('solicitar','renovar','liberar') then return null;end if;
 -- Lock only the branch row, not a global central singleton.
 select * into l from gestlok_chat_private.wai_v2_relevo_lineas where sucursal_id=p_sucursal and habilitacion_id=p_linea for update;
 if not found or not l.activa then return null;end if;
 select * into e from gestlok_chat_private.wai_v2_relevo_equipos where sucursal_id=p_sucursal and equipo_id=p_equipo
 and autorizado and preparado and token_hash=encode(sha256(convert_to(p_token,'UTF8')),'hex') for share;
 if not found then return null;end if;
 ahora:=clock_timestamp();
 select * into t from gestlok_chat_private.wai_v2_relevo_turnos where sucursal_id=p_sucursal;
 if p_accion='liberar' then
  -- Only after socket closed and sends drained; stale release must never kill new owner.
  if t.equipo_id=p_equipo and t.instancia=p_instancia and t.generacion=p_generacion then
   delete from gestlok_chat_private.wai_v2_relevo_turnos where sucursal_id=p_sucursal;
   delete from gestlok_chat_private.wai_v2_relevo_interes_pc where sucursal_id=p_sucursal and equipo_id=p_equipo and instancia=p_instancia;
   return jsonb_build_object('estado','liberado');
  end if;
  return jsonb_build_object('estado','espera','retry_ms',25000);
 end if;
 -- Only a provisioned Windows PC signals interest; merely installing does not reserve the local.
 if e.tipo='pc' and ((p_accion='solicitar' and p_generacion is null and not coalesce(t.vence_at>ahora and t.equipo_id=p_equipo and t.instancia<>p_instancia,false)) or (p_accion='renovar' and t.vence_at>ahora and t.equipo_id=p_equipo and t.instancia=p_instancia and t.generacion=p_generacion)) then
  insert into gestlok_chat_private.wai_v2_relevo_interes_pc values(p_sucursal,p_equipo,p_instancia,ahora+interval '35 seconds')
  on conflict(sucursal_id) do update set equipo_id=excluded.equipo_id,instancia=excluded.instancia,hasta=excluded.hasta;
 end if;
 select exists(select 1 from gestlok_chat_private.wai_v2_relevo_interes_pc i
 join gestlok_chat_private.wai_v2_relevo_equipos a on a.sucursal_id=i.sucursal_id and a.equipo_id=i.equipo_id
 where i.sucursal_id=p_sucursal and i.hasta>ahora and a.tipo='pc' and a.autorizado and a.preparado) into pc_presente;
 if t.vence_at>ahora then
  if t.equipo_id=p_equipo and t.instancia=p_instancia and t.generacion=p_generacion and p_accion='renovar' then
   -- PC may request a handoff, never take a live lease. Central stops on 'ceder'.
   if e.tipo='central' and pc_presente then return jsonb_build_object('estado','ceder');end if;
   update gestlok_chat_private.wai_v2_relevo_turnos set vence_at=ahora+interval '45 seconds' where sucursal_id=p_sucursal;
   return jsonb_build_object('estado','titular','generacion',t.generacion,'lease_ms',45000,'retry_ms',25000);
  end if;
  return jsonb_build_object('estado','espera','retry_ms',25000);
 end if;
 -- A stale renewal does not reacquire automatically. Request a new generation explicitly.
 if p_accion<>'solicitar' or p_generacion is not null or (e.tipo='central' and pc_presente) then
  return jsonb_build_object('estado','espera','retry_ms',25000);
 end if;
 insert into gestlok_chat_private.wai_v2_relevo_turnos values(p_sucursal,p_equipo,p_instancia,gen_random_uuid(),ahora+interval '45 seconds')
 on conflict(sucursal_id) do update set equipo_id=excluded.equipo_id,instancia=excluded.instancia,
 generacion=excluded.generacion,vence_at=excluded.vence_at
 returning * into t;
 return jsonb_build_object('estado','titular','generacion',t.generacion,'lease_ms',45000,'retry_ms',25000);
end$$;
revoke all on function gestlok_chat_private.wai_v2_relevo_control(uuid,uuid,uuid,uuid,text,text,uuid) from public,anon,authenticated;
-- Future central batches every local in ONE control call. Validate shape before
-- any writes, then acquire branch locks in a deterministic order across batches.
create or replace function gestlok_chat_private.wai_v2_relevo_control_lote(p_solicitudes jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare q jsonb;r jsonb;resultado jsonb:='{}'::jsonb;
begin
 if p_solicitudes is null or jsonb_typeof(p_solicitudes) is distinct from 'array' then return null;end if;
 if jsonb_array_length(p_solicitudes) not between 1 and 30 then return null;end if;
 if exists(select 1 from jsonb_array_elements(p_solicitudes) x
  where jsonb_typeof(x) is distinct from 'object'
    or coalesce(x->>'sucursal','') !~ '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'
    or coalesce(x->>'linea','') !~ '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'
    or coalesce(x->>'equipo','') !~ '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'
    or coalesce(x->>'instancia','') !~ '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'
    or coalesce(x->>'token','') !~ '^[a-f0-9]{64}$'
    or coalesce(x->>'accion','') not in ('solicitar','renovar','liberar')
    or (x->>'generacion' is not null and x->>'generacion' !~ '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$')) then return null;end if;
 if (select count(distinct x->>'sucursal') from jsonb_array_elements(p_solicitudes) x)<>jsonb_array_length(p_solicitudes) then return null;end if;
 for q in select x from jsonb_array_elements(p_solicitudes) x order by x->>'sucursal' loop
  r:=gestlok_chat_private.wai_v2_relevo_control((q->>'sucursal')::uuid,(q->>'linea')::uuid,(q->>'equipo')::uuid,
    (q->>'instancia')::uuid,q->>'token',q->>'accion',(q->>'generacion')::uuid);
  if r is not null then resultado:=resultado||jsonb_build_object(q->>'sucursal',r||jsonb_build_object(
    'sucursal',q->>'sucursal','linea',q->>'linea','equipo',q->>'equipo','instancia',q->>'instancia'));end if;
 end loop;
 return resultado;
end$$;
revoke all on function gestlok_chat_private.wai_v2_relevo_control_lote(jsonb) from public,anon,authenticated;


-- Source: wai-v2-comercial-contract.sql
-- DRAFT ONLY: private commercial authorization/transport contract, not a migration.
-- Does not alter pilot #859/#866, old WAI endpoints, WAI Web, Gestlok or real sessions.
create table if not exists gestlok_chat_private.wai_v2_comercial_global(
 id boolean primary key default true check(id),
 activo boolean not null default false,
 epoca uuid not null default gen_random_uuid(),
 desde timestamptz,hasta timestamptz,
 check((not activo and desde is null and hasta is null) or
 (activo and desde is not null and hasta is not null and hasta>desde and hasta-desde<=interval '24 hours'))
);
insert into gestlok_chat_private.wai_v2_comercial_global(id) values(true) on conflict do nothing;
create table if not exists gestlok_chat_private.wai_v2_comercial_locales(
 sucursal_id uuid primary key references gestlok_chat_private.wai_v2_relevo_lineas(sucursal_id),
 linea_id uuid not null unique,
 numero_clave text not null check(numero_clave ~ '^[1-9][0-9]{7,14}$'),
 activo boolean not null default false,
 epoca uuid not null default gen_random_uuid(),
 desde timestamptz,hasta timestamptz,
 check((not activo and desde is null and hasta is null) or
 (activo and desde is not null and hasta is not null and hasta>desde and hasta-desde<=interval '24 hours'))
);
create table if not exists gestlok_chat_private.wai_v2_comercial_senales(
 sucursal_id uuid primary key references gestlok_chat_private.wai_v2_comercial_locales(sucursal_id),
 equipo_id uuid not null,instancia uuid not null,generacion uuid not null,
 epoca_global uuid not null,epoca_local uuid not null,
 verificada_at timestamptz,verificada_hasta timestamptz,
 check((verificada_at is null and verificada_hasta is null) or
 (verificada_at is not null and verificada_hasta is not null and verificada_hasta>=verificada_at))
);
-- Stable deduplication ledger. No message text, raw phone, QR or session key here.
create table if not exists gestlok_chat_private.wai_v2_comercial_eventos(
 sucursal_id uuid not null references gestlok_chat_private.wai_v2_comercial_locales(sucursal_id),
 tipo text not null check(tipo in ('entrada','alerta')),
 evento text not null check(evento ~ '^[a-f0-9]{64}$'),
 generacion uuid not null,
 registrado_at timestamptz not null default clock_timestamp(),
 primary key(sucursal_id,tipo,evento)
);
-- Isolated business queue contract: only a future authorized policy producer may enqueue.
-- Test fixture is synthetic. No legacy UI or policy is plugged in.
create table if not exists gestlok_chat_private.wai_v2_comercial_trabajos(
 sucursal_id uuid not null references gestlok_chat_private.wai_v2_comercial_locales(sucursal_id),
 trabajo_id uuid not null default gen_random_uuid(),
 evento text not null check(evento ~ '^[a-f0-9]{64}$'),
 tipo text not null check(tipo in ('enlace_web','pedido','aviso_retira','publicidad')),
 destino text not null check(destino ~ '^[1-9][0-9]{7,14}$'),
 texto text not null check(length(texto) between 1 and 2048),
 estado text not null default 'pendiente' check(estado in ('pendiente','reservado','enviado','incierto','cancelado','entregado')),
 creado_at timestamptz not null default clock_timestamp(),
 epoca_global uuid not null,epoca_local uuid not null,vence_at timestamptz not null,
 check(vence_at>creado_at),
 equipo_id uuid,instancia uuid,generacion uuid,reserva uuid,peticion uuid,
 resultado_at timestamptz,
 primary key(sucursal_id,trabajo_id),
 unique(sucursal_id,evento),
 unique(sucursal_id,peticion),
 check((estado='pendiente' and peticion is null and reserva is null and equipo_id is null and instancia is null and generacion is null)
 or (estado<>'pendiente' and peticion is not null and reserva is not null and equipo_id is not null and instancia is not null and generacion is not null))
);
create index if not exists wai_v2_comercial_trabajos_pendientes on gestlok_chat_private.wai_v2_comercial_trabajos(sucursal_id,epoca_global,epoca_local,creado_at,trabajo_id) where estado='pendiente';
create index if not exists wai_v2_comercial_trabajos_reservados on gestlok_chat_private.wai_v2_comercial_trabajos(sucursal_id,generacion) where estado='reservado';
alter table gestlok_chat_private.wai_v2_comercial_global enable row level security;
alter table gestlok_chat_private.wai_v2_comercial_locales enable row level security;
alter table gestlok_chat_private.wai_v2_comercial_senales enable row level security;
alter table gestlok_chat_private.wai_v2_comercial_eventos enable row level security;
alter table gestlok_chat_private.wai_v2_comercial_trabajos enable row level security;
revoke all on gestlok_chat_private.wai_v2_comercial_global,gestlok_chat_private.wai_v2_comercial_locales,
 gestlok_chat_private.wai_v2_comercial_senales,gestlok_chat_private.wai_v2_comercial_eventos,
 gestlok_chat_private.wai_v2_comercial_trabajos from public,anon,authenticated;

-- Read only the safety gates; never call legacy motor/auth/queue functions.
-- Missing or stale configuration is not permission to start commercial.
create or replace function gestlok_chat_private.wai_v2_comercial_piloto_apagado()
returns boolean language plpgsql volatile set search_path='' as $$
declare entorno boolean;consumo boolean;respaldo boolean;ambito boolean;
begin
 if to_regclass('gestlok_chat_private.wai_piloto_entorno') is null
 or to_regclass('gestlok_chat_private.wai_piloto_consumo') is null
 or to_regclass('gestlok_chat_private.wai_respaldo_control') is null
 or to_regclass('gestlok_chat_private.wai_piloto_ambito_v2') is null then return false;end if;
 select habilitado into entorno from gestlok_chat_private.wai_piloto_entorno where id for share;
 select habilitado into consumo from gestlok_chat_private.wai_piloto_consumo where id for share;
 select habilitado into respaldo from gestlok_chat_private.wai_respaldo_control where id for share;
 select hasta is null or hasta<=clock_timestamp() into ambito from gestlok_chat_private.wai_piloto_ambito_v2 where id for share;
 return entorno is false and consumo is false and respaldo is false and ambito is true;
end$$;
revoke all on function gestlok_chat_private.wai_v2_comercial_piloto_apagado() from public,anon,authenticated;

create or replace function gestlok_chat_private.wai_v2_comercial_config_global(p_activo boolean,p_hasta timestamptz default null)
returns boolean language plpgsql volatile set search_path='' as $$
declare ahora timestamptz:=clock_timestamp();
begin
 if p_activo is null then return false;end if;
 perform 1 from gestlok_chat_private.wai_v2_comercial_global where id for update;
 if not found then return false;end if;
 if p_activo and (p_hasta is null or p_hasta<=ahora or p_hasta>ahora+interval '24 hours'
  or not gestlok_chat_private.wai_v2_comercial_piloto_apagado()) then return false;end if;
 -- Every change rotates the epoch. A process left across OFF/ON must acquire a fresh generation.
 update gestlok_chat_private.wai_v2_comercial_global set activo=p_activo,epoca=gen_random_uuid(),
 desde=case when p_activo then ahora else null end,hasta=case when p_activo then p_hasta else null end where id;
 return true;
end$$;
revoke all on function gestlok_chat_private.wai_v2_comercial_config_global(boolean,timestamptz) from public,anon,authenticated;

create or replace function gestlok_chat_private.wai_v2_comercial_epoca()
returns uuid language plpgsql volatile set search_path='' as $$
declare e uuid;
begin
 select epoca into e from gestlok_chat_private.wai_v2_comercial_global
 where id and activo and desde<=clock_timestamp() and hasta>clock_timestamp() for share;
 if not found or e is null then return null;end if;
 if not gestlok_chat_private.wai_v2_comercial_piloto_apagado() then return null;end if;
 return e;
end$$;
revoke all on function gestlok_chat_private.wai_v2_comercial_epoca() from public,anon,authenticated;

create or replace function gestlok_chat_private.wai_v2_comercial_config_local(p_sucursal uuid,p_linea uuid,p_numero text,
 p_activo boolean default false,p_hasta timestamptz default null)
returns boolean language plpgsql volatile set search_path='' as $$
declare ahora timestamptz:=clock_timestamp();
begin
 if p_sucursal is null or p_linea is null or p_numero is null or p_numero !~ '^[1-9][0-9]{7,14}$'
 or p_activo is null then return false;end if;
 if p_activo and (p_hasta is null or p_hasta<=ahora or p_hasta>ahora+interval '24 hours') then return false;end if;
 -- Global row -> local config -> branch lease row. Same order for administration and requests.
 perform 1 from gestlok_chat_private.wai_v2_comercial_global where id for share;
 perform 1 from gestlok_chat_private.wai_v2_comercial_locales where sucursal_id=p_sucursal for update;
 perform 1 from gestlok_chat_private.wai_v2_relevo_lineas where sucursal_id=p_sucursal and habilitacion_id=p_linea for update;
 if not found then return false;end if;
 insert into gestlok_chat_private.wai_v2_comercial_locales(sucursal_id,linea_id,numero_clave,activo,epoca,desde,hasta)
 values(p_sucursal,p_linea,p_numero,p_activo,gen_random_uuid(),case when p_activo then ahora else null end,case when p_activo then p_hasta else null end)
 on conflict(sucursal_id) do update set linea_id=excluded.linea_id,numero_clave=excluded.numero_clave,activo=excluded.activo,
 epoca=excluded.epoca,desde=excluded.desde,hasta=excluded.hasta;
 return true;
end$$;
revoke all on function gestlok_chat_private.wai_v2_comercial_config_local(uuid,uuid,text,boolean,timestamptz) from public,anon,authenticated;

-- Scoped token check; private, no credential is returned.
create or replace function gestlok_chat_private.wai_v2_comercial_equipo(p_sucursal uuid,p_equipo uuid,p_token text)
returns boolean language plpgsql volatile set search_path='' as $$
begin
 if p_sucursal is null or p_equipo is null or p_token is null or p_token !~ '^[a-f0-9]{64}$' then return false;end if;
 perform 1 from gestlok_chat_private.wai_v2_relevo_equipos where sucursal_id=p_sucursal and equipo_id=p_equipo
 and autorizado and preparado and token_hash=encode(sha256(convert_to(p_token,'UTF8')),'hex') for share;
 return found;
end$$;
revoke all on function gestlok_chat_private.wai_v2_comercial_equipo(uuid,uuid,text) from public,anon,authenticated;

-- Combined authority: one compact call centrally for up to 30 locals, no inbox,
-- no business-data history, no QR, no authentication payload and no old RPC.
-- Initial acquisition never enables business. A renewed owner needs a verified
-- WA ping reported by its own registered transport and exact expected number.
create or replace function gestlok_chat_private.wai_v2_comercial_control_lote(p_solicitudes jsonb)
returns jsonb language plpgsql volatile set search_path='' as $$
declare eg uuid; q jsonb; l gestlok_chat_private.wai_v2_comercial_locales%rowtype;
 s gestlok_chat_private.wai_v2_comercial_senales%rowtype; r jsonb; resultado jsonb:='{}'::jsonb;
 g uuid; v_equipo uuid;v_instancia uuid;v_accion text; ahora timestamptz; vencimiento timestamptz;fin_global timestamptz;
begin
 eg:=gestlok_chat_private.wai_v2_comercial_epoca();
 if eg is null then return null;end if;
 select hasta into fin_global from gestlok_chat_private.wai_v2_comercial_global where id;
 if p_solicitudes is null or jsonb_typeof(p_solicitudes) is distinct from 'array' then return null;end if;
 if jsonb_array_length(p_solicitudes) not between 1 and 30 or octet_length(p_solicitudes::text)>24000 then return null;end if;
 if exists(select 1 from jsonb_array_elements(p_solicitudes) x
 where jsonb_typeof(x) is distinct from 'object'
 or coalesce(x->>'sucursal','') !~ '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'
 or coalesce(x->>'linea','') !~ '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'
 or coalesce(x->>'equipo','') !~ '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'
 or coalesce(x->>'instancia','') !~ '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'
 or coalesce(x->>'token','') !~ '^[a-f0-9]{64}$'
 or coalesce(x->>'accion','') not in ('solicitar','renovar','liberar')
 or (x->>'generacion' is not null and x->>'generacion' !~ '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$')
 or (x->>'accion'='solicitar' and x->>'generacion' is not null)
 or (x->>'accion' in ('renovar','liberar') and x->>'generacion' is null)
 or (x->>'accion'='renovar' and jsonb_typeof(x->'ping_ok') is distinct from 'boolean')
 or (x->>'ping_ok'='true' and coalesce(x->>'numero','') !~ '^[1-9][0-9]{7,14}$')
 or (x->>'accion'<>'renovar' and (x ? 'ping_ok' or x ? 'numero'))
 or exists(select 1 from jsonb_object_keys(case when jsonb_typeof(x)='object' then x else '{}'::jsonb end) k
 where k not in ('sucursal','linea','equipo','instancia','token','accion','generacion','ping_ok','numero'))) then return null;end if;
 if (select count(distinct x->>'sucursal') from jsonb_array_elements(p_solicitudes) x)<>jsonb_array_length(p_solicitudes) then return null;end if;
 for q in select x from jsonb_array_elements(p_solicitudes) x order by x->>'sucursal' loop
  ahora:=clock_timestamp();
  select * into l from gestlok_chat_private.wai_v2_comercial_locales where sucursal_id=(q->>'sucursal')::uuid
   and linea_id=(q->>'linea')::uuid and activo and desde<=ahora and hasta>ahora for share;
  if not found then continue;end if;
  -- Serialize with all business operations and other devices.
  perform 1 from gestlok_chat_private.wai_v2_relevo_lineas where sucursal_id=l.sucursal_id and habilitacion_id=l.linea_id and activa for update;
  if not found then continue;end if;
  v_equipo:=(q->>'equipo')::uuid;v_instancia:=(q->>'instancia')::uuid;g:=(q->>'generacion')::uuid;v_accion:=q->>'accion';
  if not gestlok_chat_private.wai_v2_comercial_equipo(l.sucursal_id,v_equipo,q->>'token') then continue;end if;
  select * into s from gestlok_chat_private.wai_v2_comercial_senales where sucursal_id=l.sucursal_id;
  if v_accion='renovar' and (s.generacion is distinct from g or s.equipo_id is distinct from v_equipo
   or s.instancia is distinct from v_instancia or s.epoca_global is distinct from eg or s.epoca_local is distinct from l.epoca
   or q->>'ping_ok' is distinct from 'true' or q->>'numero' is distinct from l.numero_clave
   or least(l.hasta,fin_global)<=ahora+interval '30 seconds') then
   -- Wrong device/epoch or unverified WA cannot starve the alternate process by renewal.
   update gestlok_chat_private.wai_v2_comercial_senales set verificada_at=null,verificada_hasta=null
    where sucursal_id=l.sucursal_id and equipo_id=v_equipo and instancia=v_instancia and generacion=g;
   r:=jsonb_build_object('estado','cerrar','senal',false);
  else
   if v_accion='solicitar' and least(l.hasta,fin_global)<=ahora+interval '30 seconds' then continue;end if;
   r:=gestlok_chat_private.wai_v2_relevo_control(l.sucursal_id,l.linea_id,v_equipo,v_instancia,q->>'token',v_accion,g);
   if r is null then continue;end if;
   if r->>'estado'='titular' then
    if v_accion='solicitar' then
     g:=(r->>'generacion')::uuid;
     insert into gestlok_chat_private.wai_v2_comercial_senales values(l.sucursal_id,v_equipo,v_instancia,g,eg,l.epoca,null,null)
     on conflict(sucursal_id) do update set equipo_id=excluded.equipo_id,instancia=excluded.instancia,generacion=excluded.generacion,
      epoca_global=excluded.epoca_global,epoca_local=excluded.epoca_local,verificada_at=null,verificada_hasta=null;
     -- An interrupted old reservation is uncertain, never automatically emitted again.
     update gestlok_chat_private.wai_v2_comercial_trabajos set estado='incierto',resultado_at=clock_timestamp()
      where sucursal_id=l.sucursal_id and estado='reservado' and generacion<>g;
     r:=r||jsonb_build_object('senal',false,'pendiente',false,'lease_ms',least(45000,floor(extract(epoch from(least(l.hasta,fin_global)-clock_timestamp()))*1000)::integer));
    elsif v_accion='renovar' then
     ahora:=clock_timestamp();
     select least(t.vence_at,l.hasta,fin_global,ahora+interval '35 seconds')
      into vencimiento from gestlok_chat_private.wai_v2_relevo_turnos t where t.sucursal_id=l.sucursal_id and t.generacion=g;
     if vencimiento is null or vencimiento<=ahora then
      r:=jsonb_build_object('estado','cerrar','senal',false);
     else
      update gestlok_chat_private.wai_v2_comercial_senales set verificada_at=ahora,verificada_hasta=vencimiento where sucursal_id=l.sucursal_id and generacion=g;
      r:=r||jsonb_build_object('senal',true,'lease_ms',least(45000,floor(extract(epoch from(least(l.hasta,fin_global)-clock_timestamp()))*1000)::integer),'pendiente',exists(select 1 from gestlok_chat_private.wai_v2_comercial_trabajos
        where sucursal_id=l.sucursal_id and estado='pendiente' and epoca_global=eg and epoca_local=l.epoca and vence_at>clock_timestamp()));
     end if;
    end if;
   elsif r->>'estado' in ('ceder','liberado') then
    update gestlok_chat_private.wai_v2_comercial_senales set verificada_at=null,verificada_hasta=null
     where sucursal_id=l.sucursal_id and equipo_id=v_equipo and instancia=v_instancia and generacion=g;
    r:=r||jsonb_build_object('senal',false,'pendiente',false);
   end if;
  end if;
  resultado:=resultado||jsonb_build_object(l.sucursal_id::text,r||jsonb_build_object('sucursal',l.sucursal_id,
   'linea',l.linea_id,'equipo',v_equipo,'instancia',v_instancia));
 end loop;
 return resultado;
end$$;
revoke all on function gestlok_chat_private.wai_v2_comercial_control_lote(jsonb) from public,anon,authenticated;

-- All actual business operations must pass this authority IN their transaction;
-- the shared branch row lock prevents transfer of authority during a DB claim.
create or replace function gestlok_chat_private.wai_v2_comercial_autorizar(
 p_sucursal uuid,p_linea uuid,p_equipo uuid,p_instancia uuid,p_generacion uuid,p_token text)
returns boolean language plpgsql volatile set search_path='' as $$
declare eg uuid;el uuid;
begin
 eg:=gestlok_chat_private.wai_v2_comercial_epoca();
 if eg is null or p_generacion is null then return false;end if;
 select epoca into el from gestlok_chat_private.wai_v2_comercial_locales where sucursal_id=p_sucursal
 and linea_id=p_linea and activo and desde<=clock_timestamp() and hasta>clock_timestamp() for share;
 if not found then return false;end if;
 if not gestlok_chat_private.wai_v2_relevo_vigente(p_sucursal,p_linea,p_equipo,p_instancia,p_generacion)
 or not gestlok_chat_private.wai_v2_comercial_equipo(p_sucursal,p_equipo,p_token) then return false;end if;
 return exists(select 1 from gestlok_chat_private.wai_v2_comercial_senales s where s.sucursal_id=p_sucursal
 and s.equipo_id=p_equipo and s.instancia=p_instancia and s.generacion=p_generacion and s.epoca_global=eg and s.epoca_local=el
 and s.verificada_hasta>clock_timestamp());
end$$;
revoke all on function gestlok_chat_private.wai_v2_comercial_autorizar(uuid,uuid,uuid,uuid,uuid,text) from public,anon,authenticated;

create or replace function gestlok_chat_private.wai_v2_comercial_operacion(
 p_sucursal uuid,p_linea uuid,p_equipo uuid,p_instancia uuid,p_generacion uuid,p_token text,
 p_operacion text,p_datos jsonb default '{}'::jsonb)
returns jsonb language plpgsql volatile set search_path='' as $$
declare t gestlok_chat_private.wai_v2_comercial_trabajos%rowtype;n int;estado_resultado text;eg uuid;el uuid;pet uuid;
begin
 if p_operacion is null or p_operacion not in ('admitir','alerta','tomar','resultado','entrega')
 or p_datos is null or jsonb_typeof(p_datos) is distinct from 'object' or octet_length(p_datos::text)>4096 then return null;end if;
 if not gestlok_chat_private.wai_v2_comercial_autorizar(p_sucursal,p_linea,p_equipo,p_instancia,p_generacion,p_token) then return null;end if;
 -- Locks from the authorization remain held for the entire operation.
 select epoca into eg from gestlok_chat_private.wai_v2_comercial_global where id;
 select epoca into el from gestlok_chat_private.wai_v2_comercial_locales where sucursal_id=p_sucursal;
 if p_operacion in ('admitir','alerta') then
  if coalesce(p_datos->>'evento','') !~ '^[a-f0-9]{64}$' or p_datos<>jsonb_build_object('evento',p_datos->>'evento') then return null;end if;
  insert into gestlok_chat_private.wai_v2_comercial_eventos(sucursal_id,tipo,evento,generacion)
   values(p_sucursal,case when p_operacion='admitir' then 'entrada' else 'alerta' end,p_datos->>'evento',p_generacion)
   on conflict(sucursal_id,tipo,evento) do nothing;
  get diagnostics n=row_count;
  return jsonb_build_object('estado',case when n=1 then 'admitido' else 'duplicado' end);
 elsif p_operacion='tomar' then
  if coalesce(p_datos->>'peticion','') !~ '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'
   or p_datos<>jsonb_build_object('peticion',p_datos->>'peticion') then return null;end if;
  pet:=(p_datos->>'peticion')::uuid;
  if exists(select 1 from gestlok_chat_private.wai_v2_comercial_trabajos where sucursal_id=p_sucursal and peticion=pet) then return jsonb_build_object('estado','peticion_repetida');end if;
  select * into t from gestlok_chat_private.wai_v2_comercial_trabajos where sucursal_id=p_sucursal and estado='pendiente'
   and epoca_global=eg and epoca_local=el and vence_at>clock_timestamp()
   order by creado_at,trabajo_id limit 1 for update skip locked;
  if not found then return jsonb_build_object('estado','sin_trabajo');end if;
  begin
   update gestlok_chat_private.wai_v2_comercial_trabajos set estado='reservado',equipo_id=p_equipo,instancia=p_instancia,
    generacion=p_generacion,reserva=gen_random_uuid(),peticion=pet where sucursal_id=t.sucursal_id and trabajo_id=t.trabajo_id
    and vence_at>clock_timestamp() returning * into t;
   if not found then return jsonb_build_object('estado','sin_trabajo');end if;
  exception when unique_violation then return jsonb_build_object('estado','peticion_repetida');end;
  return jsonb_build_object('estado','reservado','trabajo_id',t.trabajo_id,'reserva',t.reserva,'tipo',t.tipo,'destino',t.destino,'texto',t.texto);
 end if;
 if coalesce(p_datos->>'trabajo_id','') !~ '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'
 or coalesce(p_datos->>'reserva','') !~ '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$' then return null;end if;
 select * into t from gestlok_chat_private.wai_v2_comercial_trabajos where sucursal_id=p_sucursal and trabajo_id=(p_datos->>'trabajo_id')::uuid
 and equipo_id=p_equipo and instancia=p_instancia and generacion=p_generacion and reserva=(p_datos->>'reserva')::uuid for update;
 if not found then return null;end if;
 if p_operacion='resultado' then
  if p_datos<>jsonb_build_object('trabajo_id',p_datos->>'trabajo_id','reserva',p_datos->>'reserva','estado',p_datos->>'estado') then return null;end if;
  estado_resultado:=p_datos->>'estado';
  if estado_resultado is null or estado_resultado not in ('enviado','incierto','cancelado') then return null;end if;
  if t.estado=estado_resultado or (estado_resultado='enviado' and t.estado='entregado') then return jsonb_build_object('estado','ya_registrado');end if;
  if t.estado<>'reservado' then return null;end if;
 elsif p_operacion='entrega' then
  if p_datos<>jsonb_build_object('trabajo_id',p_datos->>'trabajo_id','reserva',p_datos->>'reserva') then return null;end if;
  if t.estado='entregado' then return jsonb_build_object('estado','ya_registrado');end if;
  if t.estado<>'enviado' then return null;end if;
  estado_resultado:='entregado';
 end if;
 update gestlok_chat_private.wai_v2_comercial_trabajos set estado=estado_resultado,resultado_at=clock_timestamp()
  where sucursal_id=t.sucursal_id and trabajo_id=t.trabajo_id;
 return jsonb_build_object('estado','registrado');
end$$;
revoke all on function gestlok_chat_private.wai_v2_comercial_operacion(uuid,uuid,uuid,uuid,uuid,text,text,jsonb) from public,anon,authenticated;


-- Source: wai-v2-device-lifecycle-contract.sql
-- DRAFT OFFLINE ONLY. No migration, public RPC, automatic activation, or real device command.
-- The future authenticated admin bridge must authorize actor/company/local/device before
-- calling solicitar; sign exact typed envelopes with its protected private signing key.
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

-- One private combined RPC: activity, signal and retirement metadata in the same
-- database roundtrip. Pending retirement is accessible ONLY with exact device token.
-- SQL returns unsigned metadata; protected server signs it; never open to browser clients.
create or replace function gestlok_chat_private.wai_v2_dispositivo_control_lote(p_solicitudes jsonb)
returns jsonb language plpgsql volatile set search_path='' as $$
declare q jsonb; normal jsonb; resultado jsonb:='{}'::jsonb; orden jsonb; v_key text;
begin
 if p_solicitudes is null or jsonb_typeof(p_solicitudes) is distinct from 'array' then return null;end if;
 if jsonb_array_length(p_solicitudes) not between 1 and 30 or octet_length(p_solicitudes::text)>24000 then return null;end if;
 if exists(select 1 from jsonb_array_elements(p_solicitudes) x where
 jsonb_typeof(x) is distinct from 'object'
 or coalesce(x->>'sucursal','') !~ '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'
 or coalesce(x->>'linea','') !~ '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'
 or coalesce(x->>'equipo','') !~ '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'
 or coalesce(x->>'instancia','') !~ '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'
 or coalesce(x->>'token','') !~ '^[a-f0-9]{64}$'
 or coalesce(x->>'accion','') not in ('solicitar','renovar','liberar')
 or (x->>'generacion' is not null and x->>'generacion' !~ '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$')
 or (x->>'accion'='solicitar' and x->>'generacion' is not null)
 or (x->>'accion' in ('renovar','liberar') and x->>'generacion' is null)
 or (x->>'accion'='renovar' and jsonb_typeof(x->'ping_ok') is distinct from 'boolean')
 or (x->>'ping_ok'='true' and coalesce(x->>'numero','') !~ '^[1-9][0-9]{7,14}$')
 or (x->>'accion'<>'renovar' and (x ? 'ping_ok' or x ? 'numero'))
 or exists(select 1 from jsonb_object_keys(case when jsonb_typeof(x)='object' then x else '{}'::jsonb end) k
 where k not in ('sucursal','linea','equipo','instancia','token','accion','generacion','ping_ok','numero'))) then return null;end if;
 if (select count(distinct x->>'sucursal') from jsonb_array_elements(p_solicitudes) x)<>jsonb_array_length(p_solicitudes) then return null;end if;
 normal:=coalesce(gestlok_chat_private.wai_v2_comercial_control_lote(p_solicitudes),'{}'::jsonb);
 for q in select x from jsonb_array_elements(p_solicitudes) x order by x->>'sucursal' loop
  v_key:=q->>'sucursal';
  if normal ? v_key then resultado:=resultado||jsonb_build_object(v_key,normal->v_key);
  else
   orden:=gestlok_chat_private.wai_v2_dispositivo_orden_pendiente((q->>'sucursal')::uuid,(q->>'linea')::uuid,(q->>'equipo')::uuid,(q->>'instancia')::uuid,q->>'token');
   resultado:=resultado||jsonb_build_object(v_key,jsonb_build_object('sucursal',v_key,'linea',q->>'linea',
    'equipo',q->>'equipo','instancia',q->>'instancia','estado','deshabilitado')||
    case when orden is null then '{}'::jsonb else jsonb_build_object('retiro_metadata',orden) end);
  end if;
 end loop;
 return resultado;
end$$;
revoke all on function gestlok_chat_private.wai_v2_dispositivo_control_lote(jsonb) from public,anon,authenticated;

-- Source: wai-v2-central-registry-contract.sql
-- DRAFT OFFLINE ONLY. Central registration is independent from legacy WAI and per-local business authorization.
-- A trusted future admin bridge validates administrator and enterprise/local before the private mutations.
create table if not exists gestlok_chat_private.wai_v2_centrales(
 central_id uuid primary key,
 token_hash text not null check(token_hash ~ '^[a-f0-9]{64}$'),
 activa boolean not null default false,
 version bigint not null default 0 check(version>=0)
);
create table if not exists gestlok_chat_private.wai_v2_central_locales(
 central_id uuid not null references gestlok_chat_private.wai_v2_centrales(central_id),
 sucursal_id uuid not null,
 equipo_id uuid not null,
 instancia uuid not null,
 linea_id uuid not null,
 numero text not null check(numero ~ '^[1-9][0-9]{7,14}$'),
 tester text not null check(tester ~ '^[1-9][0-9]{7,14}$' and tester<>numero),
 revision bigint not null default 1 check(revision>0),
 habilitada boolean not null default false,
 primary key(central_id,sucursal_id),
 unique(central_id,linea_id),
 unique(central_id,numero),
 foreign key(sucursal_id,equipo_id) references gestlok_chat_private.wai_v2_relevo_equipos(sucursal_id,equipo_id)
);
alter table gestlok_chat_private.wai_v2_centrales enable row level security;
alter table gestlok_chat_private.wai_v2_central_locales enable row level security;
revoke all on gestlok_chat_private.wai_v2_centrales,gestlok_chat_private.wai_v2_central_locales from public,anon,authenticated;
-- New store opt-in only. Registration does not pair WhatsApp or start a motor.
-- Serializes registry writes on the central row, bounds total registered locals to 30.
create or replace function gestlok_chat_private.wai_v2_central_asignar(
 p_central uuid,p_sucursal uuid,p_equipo uuid,p_instancia uuid,p_linea uuid,p_numero text,p_tester text,p_habilitada boolean,p_confirma boolean)
returns boolean language plpgsql set search_path='' as $$
begin
 if p_central is null or p_sucursal is null or p_equipo is null or p_instancia is null or p_linea is null
 or p_numero is null or p_numero !~ '^[1-9][0-9]{7,14}$' or p_tester is null or p_tester !~ '^[1-9][0-9]{7,14}$'
 or p_numero=p_tester or p_habilitada is null or p_confirma is distinct from true then return false;end if;
 -- Match lock order for device revocation: local line, then registry central.
 perform 1 from gestlok_chat_private.wai_v2_relevo_lineas l
 join gestlok_chat_private.wai_v2_relevo_equipos e on e.sucursal_id=l.sucursal_id
 where l.sucursal_id=p_sucursal and l.habilitacion_id=p_linea and e.equipo_id=p_equipo
 and e.tipo='central' and (not p_habilitada or (e.autorizado and e.preparado)) for update of l;
 if not found then return false;end if;
 perform 1 from gestlok_chat_private.wai_v2_centrales where central_id=p_central for update;
 if not found then return false;end if;
 if not exists(select 1 from gestlok_chat_private.wai_v2_central_locales where central_id=p_central and sucursal_id=p_sucursal)
 and (select count(*) from gestlok_chat_private.wai_v2_central_locales where central_id=p_central)>=30 then return false;end if;
 if exists(select 1 from gestlok_chat_private.wai_v2_central_locales where central_id=p_central and sucursal_id<>p_sucursal and (linea_id=p_linea or numero=p_numero)) then return false;end if;
 insert into gestlok_chat_private.wai_v2_central_locales (central_id,sucursal_id,equipo_id,instancia,linea_id,numero,tester,habilitada)
 values(p_central,p_sucursal,p_equipo,p_instancia,p_linea,p_numero,p_tester,p_habilitada)
 on conflict(central_id,sucursal_id) do update set equipo_id=excluded.equipo_id,instancia=excluded.instancia,linea_id=excluded.linea_id,
 numero=excluded.numero,tester=excluded.tester,habilitada=excluded.habilitada,revision=wai_v2_central_locales.revision+1;
 update gestlok_chat_private.wai_v2_centrales set version=version+1 where central_id=p_central;
 return true;
end$$;
revoke all on function gestlok_chat_private.wai_v2_central_asignar(uuid,uuid,uuid,uuid,uuid,text,text,boolean,boolean) from public,anon,authenticated;
-- Revoked/prepared changes advance only affected registry version, not another store's epoch.
-- Callers never issue a new registry version just to poll.
create or replace function gestlok_chat_private.wai_v2_central_actualizar_version()
returns trigger language plpgsql set search_path='' as $$
begin
 if old.autorizado is distinct from new.autorizado or old.preparado is distinct from new.preparado then
  update gestlok_chat_private.wai_v2_centrales c set version=version+1
  where exists(select 1 from gestlok_chat_private.wai_v2_central_locales l where l.central_id=c.central_id and l.sucursal_id=new.sucursal_id and l.equipo_id=new.equipo_id);
 end if;
 return new;
end$$;
revoke all on function gestlok_chat_private.wai_v2_central_actualizar_version() from public,anon,authenticated;
drop trigger if exists wai_v2_central_equipo_version on gestlok_chat_private.wai_v2_relevo_equipos;
create trigger wai_v2_central_equipo_version after update of autorizado,preparado on gestlok_chat_private.wai_v2_relevo_equipos
 for each row execute function gestlok_chat_private.wai_v2_central_actualizar_version();

-- Central credential does not grant business permission or expose device tokens.
-- Read-only; unchanged version returns only a tiny marker. Query once per combined batch.
create or replace function gestlok_chat_private.wai_v2_central_registro(p_central uuid,p_token text,p_version bigint)
returns jsonb language plpgsql stable set search_path='' as $$
declare ver bigint; roster jsonb;
begin
 if p_central is null or p_token is null or p_token !~ '^[a-f0-9]{64}$' then return null;end if;
 select c.version into ver from gestlok_chat_private.wai_v2_centrales c
 where c.central_id=p_central and c.activa and c.token_hash=encode(sha256(convert_to(p_token,'UTF8')),'hex');
 if not found then return null;end if;
 if p_version=ver then return jsonb_build_object('central',p_central,'version',ver,'sin_cambios',true);end if;
 select coalesce(jsonb_agg(jsonb_build_object('sucursal',l.sucursal_id,'equipo',l.equipo_id,
 'instancia',l.instancia,'linea',l.linea_id,'number',l.numero,'tester',l.tester,'revision',l.revision,
 'autorizada',l.habilitada and e.autorizado and e.preparado,'revocada',not e.autorizado) order by l.sucursal_id),'[]'::jsonb)
 into roster from gestlok_chat_private.wai_v2_central_locales l join gestlok_chat_private.wai_v2_relevo_equipos e
 on e.sucursal_id=l.sucursal_id and e.equipo_id=l.equipo_id where l.central_id=p_central;
 return jsonb_build_object('central',p_central,'version',ver,'locales',roster);
end$$;
revoke all on function gestlok_chat_private.wai_v2_central_registro(uuid,text,bigint) from public,anon,authenticated;

-- Combined private central endpoint contract. A single DB invocation returns the versioned
-- registry plus due controls. Central membership and per-device token both required.
create or replace function gestlok_chat_private.wai_v2_central_control(
 p_central uuid,p_token text,p_version bigint,p_solicitudes jsonb)
returns jsonb language plpgsql volatile set search_path='' as $$
declare registro jsonb; aceptadas jsonb:='[]'::jsonb; denegadas jsonb:='{}'::jsonb; controles jsonb; q jsonb;
begin
 registro:=gestlok_chat_private.wai_v2_central_registro(p_central,p_token,p_version);
 if registro is null then return null;end if;
 if p_solicitudes is null or jsonb_typeof(p_solicitudes) is distinct from 'array' then return null;end if;
 if jsonb_array_length(p_solicitudes)>30 or octet_length(p_solicitudes::text)>24000 then return null;end if;
 if exists(select 1 from jsonb_array_elements(p_solicitudes) x where jsonb_typeof(x) is distinct from 'object'
 or coalesce(x->>'sucursal','') !~ '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'
 or coalesce(x->>'linea','') !~ '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'
 or coalesce(x->>'equipo','') !~ '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'
 or coalesce(x->>'instancia','') !~ '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$') then return null;end if;
 if (select count(distinct x->>'sucursal') from jsonb_array_elements(p_solicitudes) x)<>jsonb_array_length(p_solicitudes) then return null;end if;
 for q in select x from jsonb_array_elements(p_solicitudes) x order by x->>'sucursal' loop
  if exists(select 1 from gestlok_chat_private.wai_v2_central_locales l where l.central_id=p_central
   and l.sucursal_id=(q->>'sucursal')::uuid and l.equipo_id=(q->>'equipo')::uuid and l.instancia=(q->>'instancia')::uuid
   and l.linea_id=(q->>'linea')::uuid and l.habilitada) then
   aceptadas:=aceptadas||jsonb_build_array(q);
  else
   denegadas:=denegadas||jsonb_build_object(q->>'sucursal',jsonb_build_object('sucursal',q->>'sucursal',
   'linea',q->>'linea','equipo',q->>'equipo','instancia',q->>'instancia','estado','deshabilitado'));
  end if;
 end loop;
 if jsonb_array_length(aceptadas)>0 then
  controles:=gestlok_chat_private.wai_v2_dispositivo_control_lote(aceptadas);
  if controles is null then return null;end if;
 else controles:='{}'::jsonb;end if;
 return jsonb_build_object('registro',registro,'controles',controles||denegadas);
end$$;
revoke all on function gestlok_chat_private.wai_v2_central_control(uuid,text,bigint,jsonb) from public,anon,authenticated;

-- Source: wai-v2-config-real-contract.sql
-- DRAFT: use real existing WAI configuration, without copying it or activating a motor.
-- Private only. Caller must establish fenced inbound or authenticated manager action.
create table if not exists gestlok_chat_private.wai_v2_mensajes_local(
 sucursal_id uuid primary key references gestlok_chat_private.sucursales(id),bienvenida text,aviso_retira text,
 actualizado_por uuid not null,actualizado_at timestamptz not null default now()
);
alter table gestlok_chat_private.wai_v2_mensajes_local enable row level security;
revoke all on gestlok_chat_private.wai_v2_mensajes_local from public,anon,authenticated;
create or replace function public.gestlok_chat_wai_v2_mensajes(p_sucursal uuid,p_accion text default 'obtener',p_bienvenida text default null,p_aviso text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare c gestlok_chat_private.wai_v2_mensajes_local%rowtype;begin
 if auth.uid() is null or coalesce(gestlok_chat_private.wai_portal_nivel(p_sucursal),'')<>'configurar' or p_accion not in ('obtener','guardar') or not exists(select 1 from gestlok_chat_private.sucursales where id=p_sucursal and activa) then return null;end if;
 if p_accion='guardar' then
  if p_bienvenida is not null and(length(btrim(p_bienvenida)) not between 1 and 850 or length(p_bienvenida)-length(replace(p_bienvenida,'{{enlace}}',''))<>length('{{enlace}}') or p_bienvenida~*'https?://') or p_aviso is not null and(length(btrim(p_aviso)) not between 1 and 1000 or p_aviso~*'https?://' or length(p_aviso)-length(replace(p_aviso,'{{resena}}',''))>length('{{resena}}')) then return null;end if;
  insert into gestlok_chat_private.wai_v2_mensajes_local(sucursal_id,bienvenida,aviso_retira,actualizado_por) values(p_sucursal,p_bienvenida,p_aviso,auth.uid()) on conflict(sucursal_id) do update set bienvenida=excluded.bienvenida,aviso_retira=excluded.aviso_retira,actualizado_por=excluded.actualizado_por,actualizado_at=now();
 end if;
 select * into c from gestlok_chat_private.wai_v2_mensajes_local where sucursal_id=p_sucursal;
 return jsonb_build_object('bienvenida',coalesce(c.bienvenida,'¡Hola!  Para consultar nuestra carta, promociones y realizar tu pedido, ingresá a:'||chr(10)||'{{enlace}}'||chr(10)||chr(10)||'Si necesitás atención de una persona, escribinos por acá.'),'aviso_retira',coalesce(c.aviso_retira,public.gestlok_chat_wai_aviso_retira(p_sucursal)),'personalizado_aviso',c.aviso_retira is not null);
end$$;
revoke all on function public.gestlok_chat_wai_v2_mensajes(uuid,text,text,text) from public,anon;
grant execute on function public.gestlok_chat_wai_v2_mensajes(uuid,text,text,text) to authenticated;
create or replace function gestlok_chat_private.wai_v2_config_real(p_sucursal uuid,p_tipo text)
returns jsonb language plpgsql stable set search_path='' as $$
declare s_slug text; u text; plantilla text; texto text; ad record; activo boolean; cantidad int;
begin
 if p_tipo not in ('pedido','enlace_web','aviso_retira','publicidad') then return null;end if;
 -- Scope is checked before touching WAI configuration; no global listings, no catalog reads.
 if gestlok_chat_private.wai_v2_comercial_epoca() is null then return null;end if;
 select s.slug into s_slug from gestlok_chat_private.sucursales s
 join gestlok_chat_private.wai_v2_comercial_locales l on l.sucursal_id=s.id
 where s.id=p_sucursal and s.activa and l.activo and l.hasta>now();
 if not found then return null;end if;
 if p_tipo in ('pedido','enlace_web') then
  -- Existing bot toggle; no legacy agent or queue routines are invoked.
  select c.agente_activo into activo from gestlok_chat_private.wai_atencion_config c where c.sucursal_id=p_sucursal;
  if activo is distinct from true then return null;end if;
  if p_tipo='pedido' then
   select e.url into u from gestlok_chat_private.wai_enlaces_pedidos e where e.sucursal_id=p_sucursal;
   if u is null or length(u)>900 or u!~*'^https://[^/@[:space:]?#]+([/?#][^[:space:]]*)?$' or position(chr(92) in u)>0 then return null;end if;
   plantilla:=gestlok_chat_private.wai_pedido_texto_efectivo(p_sucursal);
   if plantilla is null or length(btrim(plantilla)) not between 1 and 850 or length(plantilla)-length(replace(plantilla,'{{enlace}}',''))<>length('{{enlace}}') or plantilla~*'https?://' then return null;end if;
   texto:=replace(plantilla,'{{enlace}}',u);
  else
   if s_slug is null or s_slug!~'^[a-z0-9]+(-[a-z0-9]+)*$' then return null;end if;
   u:='https://gestlok.com.ar/chat/?s='||s_slug;
   select c.bienvenida into plantilla from gestlok_chat_private.wai_v2_mensajes_local c where c.sucursal_id=p_sucursal;
   texto:=case when plantilla is null then '¡Hola!  Para consultar nuestra carta, promociones y realizar tu pedido, ingresá a:'||chr(10)||u||chr(10)||chr(10)||'Si necesitás atención de una persona, escribinos por acá.' else replace(plantilla,'{{enlace}}',u) end;
  end if;
 else
  -- No authenticated manager means no manual message. Use real branch role.
  if auth.uid() is null or coalesce(gestlok_chat_private.wai_portal_nivel(p_sucursal),'') not in ('gestionar','configurar') then return null;end if;
  if p_tipo='aviso_retira' then
   select c.aviso_retira into plantilla from gestlok_chat_private.wai_v2_mensajes_local c where c.sucursal_id=p_sucursal;
   texto:=case when plantilla is null then public.gestlok_chat_wai_aviso_retira(p_sucursal) else replace(plantilla,'{{resena}}',coalesce(gestlok_chat_private.wai_link_resena_activo(p_sucursal),'')) end;
  else
   select c.texto,c.imagen_url,c.modo,c.version into ad from gestlok_chat_private.wai_publicidad_config c where c.sucursal_id=p_sucursal;
   if not found or ad.modo not in ('publicidad','ambos') then return null;end if;
   if coalesce(ad.imagen_url,'')<>'' then
    if not gestlok_chat_private.wai_publicidad_imagen_valida(p_sucursal,ad.imagen_url) then return null;end if;
    select case when(o.metadata->>'size')~'^[0-9]{1,7}$' then (o.metadata->>'size')::int end into cantidad from storage.objects o where o.bucket_id='gestlok-chat-cartas' and o.name=split_part(ad.imagen_url,'/gestlok-chat-cartas/',2);
    if cantidad is null or cantidad not between 1 and 409600 then return null;end if;
    return jsonb_build_object('texto',case when btrim(ad.texto)='' then 'Publicidad · imagen' else ad.texto end,'version',ad.version,'media',jsonb_build_object('url',ad.imagen_url,'bytes',cantidad,'caption',ad.texto));
   end if;
   texto:=ad.texto;
   if length(btrim(coalesce(texto,''))) not between 1 and 2048 then return null;end if;
   return jsonb_build_object('texto',texto,'version',ad.version);
  end if;
 end if;
 if length(btrim(coalesce(texto,''))) not between 1 and 2048 then return null;end if;
 return jsonb_build_object('texto',texto);
end$$;
revoke all on function gestlok_chat_private.wai_v2_config_real(uuid,text) from public,anon,authenticated;

-- Source: wai-v2-business-contract.sql
-- DRAFT: real branch and settings sources, new scoped business ledger. Never installed automatically.
create table if not exists gestlok_chat_private.wai_v2_contactos(
 sucursal_id uuid not null references gestlok_chat_private.wai_v2_comercial_locales(sucursal_id),
 clave text not null,telefono text not null check(telefono~'^[1-9][0-9]{7,14}$'),
 manual boolean not null default false,pendiente boolean not null default false,
 publicidad_consentimiento_at timestamptz,ultimo_contacto_at timestamptz,bienvenida_at timestamptz,pedido_at timestamptz,
 actualizado_at timestamptz not null default clock_timestamp(),primary key(sucursal_id,clave)
);
create table if not exists gestlok_chat_private.wai_v2_entradas(
 sucursal_id uuid not null,clave text not null,evento text not null check(evento~'^[a-f0-9]{64}$'),
 texto text not null check(length(texto) between 1 and 4096),creado_at timestamptz not null,
 primary key(sucursal_id,evento),foreign key(sucursal_id,clave) references gestlok_chat_private.wai_v2_contactos(sucursal_id,clave)
);
create index if not exists wai_v2_entradas_hilo on gestlok_chat_private.wai_v2_entradas(sucursal_id,clave,creado_at desc,evento);
create index if not exists wai_v2_contactos_bandeja on gestlok_chat_private.wai_v2_contactos(sucursal_id,actualizado_at desc,clave);
create index if not exists wai_v2_contactos_pendientes on gestlok_chat_private.wai_v2_contactos(sucursal_id,actualizado_at desc,clave) where pendiente;
alter table gestlok_chat_private.wai_v2_comercial_trabajos add column if not exists config_version uuid;
alter table gestlok_chat_private.wai_v2_comercial_trabajos add column if not exists media jsonb;
create index if not exists wai_v2_trabajos_hilo on gestlok_chat_private.wai_v2_comercial_trabajos(sucursal_id,destino,creado_at desc,trabajo_id);
alter table gestlok_chat_private.wai_v2_contactos enable row level security;
alter table gestlok_chat_private.wai_v2_entradas enable row level security;
revoke all on gestlok_chat_private.wai_v2_contactos,gestlok_chat_private.wai_v2_entradas from public,anon,authenticated;
-- Scope both tenant and branch; no calls to old motor/queue.
create or replace function gestlok_chat_private.wai_v2_excluido(p_sucursal uuid,p_telefono text)
returns boolean language sql stable set search_path='' as $$
 select coalesce((select exists(select 1 from gestlok_chat_private.whatsapp_excluidos e
 where e.tenant_id=s.tenant_id and e.sucursal_id=s.id and e.clave=gestlok_chat_private.whatsapp_exclusion_key('+'||p_telefono))
 or gestlok_chat_private.whatsapp_exclusion_key('+'||p_telefono) is null
 or gestlok_chat_private.whatsapp_exclusion_key('+'||p_telefono)=gestlok_chat_private.whatsapp_exclusion_key('+'||l.numero_clave)
 from gestlok_chat_private.sucursales s join gestlok_chat_private.wai_v2_comercial_locales l on l.sucursal_id=s.id
 where s.id=p_sucursal and s.activa),true)
$$;
create or replace function gestlok_chat_private.wai_v2_business_intent(p_texto text)
returns text language sql immutable set search_path='' as $$
 with n as(select btrim(regexp_replace(lower(translate(p_texto,'áéíóúÁÉÍÓÚ','aeiouaeiou')),'[^a-z0-9]+',' ','g')) t)
 select case when t~'\m(humano|persona|gerente|operador|reclamo|problema|queja|ayuda|error|cancelar|devolver|reembolso|no puedo|no funciona|no me deja|ya pague|ya pedi|ya compre|mi pedido|seguimiento|comprobante|cuando llega|cuanto tarda)\M' then 'humano'
 when t~'^(?:(?:hola|buenas|buen dia|buenas tardes|buenas noches)(?: y)? )?(?:el |un |otro )?(pedido|pedir)$'
 or t~'\m((quiero|quisiera|necesito|queria|me gustaria|puedo|podria) (hacer |realizar )?(un |otro )?(pedido|pedir|comprar|encargar)|te pido|les pido|te encargo|les encargo|hacer un pedido|realizar un pedido)\M'
 or(t!~'\m(cuanto (sale|salen|cuesta|cuestan)|que precio|precio de|tienen|hay stock|esta abierto|horario)\M' and(t~'\m([1-9][0-9]?|un|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|doce|media docena|una docena|docena) (de )?(empanadas?|pizzas?|carne|pollo|jamon|queso|verdura|humita|caprese|latas?|bebidas?|gaseosas?|salsas?|combos?|packs?)\M' or t~'\m(quiero|quisiera|queria|necesito|encargar) (un |una |unas |unos )?(empanadas?|pizzas?|combos?|packs?)\M')) then 'pedido'
 when t~'^(hola|buenas|buen dia|buenas tardes|buenas noches|hola como estas|hola buenas)$' then 'enlace_web'
 when t~'^(gracias|muchas gracias|ok|dale|perfecto|listo|genial)$' then 'silencio' else 'humano' end from n
$$;
create or replace function gestlok_chat_private.wai_v2_business_recibir(
 p_sucursal uuid,p_linea uuid,p_equipo uuid,p_instancia uuid,p_generacion uuid,p_token text,
 p_evento text,p_contacto text,p_texto text,p_fecha timestamptz)
returns jsonb language plpgsql volatile set search_path='' as $$
declare k text;c gestlok_chat_private.wai_v2_contactos%rowtype;tipo text;conf jsonb;eg uuid;el uuid;n int;ahora timestamptz:=clock_timestamp();
begin
 if p_evento is null or p_evento!~'^[a-f0-9]{64}$' or p_contacto is null or p_contacto!~'^[1-9][0-9]{7,14}$' or p_texto is null or octet_length(p_texto) not between 1 and 4096 or p_fecha is null or p_fecha<ahora-interval '120 seconds' or p_fecha>ahora+interval '10 seconds' then return null;end if;
 if not gestlok_chat_private.wai_v2_comercial_autorizar(p_sucursal,p_linea,p_equipo,p_instancia,p_generacion,p_token) then return null;end if;
 if gestlok_chat_private.wai_v2_excluido(p_sucursal,p_contacto) then return jsonb_build_object('estado','excluido');end if;
 k:=gestlok_chat_private.whatsapp_exclusion_key('+'||p_contacto);
 insert into gestlok_chat_private.wai_v2_comercial_eventos(sucursal_id,tipo,evento,generacion) values(p_sucursal,'entrada',p_evento,p_generacion) on conflict do nothing;
 get diagnostics n=row_count;if n<>1 then return jsonb_build_object('estado','duplicado');end if;
 insert into gestlok_chat_private.wai_v2_contactos(sucursal_id,clave,telefono,ultimo_contacto_at) values(p_sucursal,k,p_contacto,ahora)
 on conflict(sucursal_id,clave) do update set telefono=excluded.telefono,ultimo_contacto_at=excluded.ultimo_contacto_at,actualizado_at=ahora returning * into c;
 insert into gestlok_chat_private.wai_v2_entradas values(p_sucursal,k,p_evento,p_texto,p_fecha);
 tipo:=gestlok_chat_private.wai_v2_business_intent(p_texto);
 if c.manual then
  if tipo<>'silencio' then update gestlok_chat_private.wai_v2_contactos set pendiente=true where sucursal_id=p_sucursal and clave=k;end if;
  return jsonb_build_object('estado','humano');
 end if;
 if tipo='silencio' or(tipo='pedido' and c.pedido_at>ahora-interval '30 seconds') or(tipo='enlace_web' and c.bienvenida_at>ahora-interval '24 hours') then return jsonb_build_object('estado','sin_respuesta');end if;
 if tipo in ('pedido','enlace_web') then conf:=gestlok_chat_private.wai_v2_config_real(p_sucursal,tipo);end if;
 if conf is null then update gestlok_chat_private.wai_v2_contactos set manual=true,pendiente=true where sucursal_id=p_sucursal and clave=k;return jsonb_build_object('estado','humano');end if;
 select epoca into eg from gestlok_chat_private.wai_v2_comercial_global where id;
 select epoca into el from gestlok_chat_private.wai_v2_comercial_locales where sucursal_id=p_sucursal;
 insert into gestlok_chat_private.wai_v2_comercial_trabajos(sucursal_id,evento,tipo,destino,texto,epoca_global,epoca_local,vence_at) values(p_sucursal,p_evento,tipo,p_contacto,conf->>'texto',eg,el,ahora+interval '5 minutes') on conflict do nothing;
 update gestlok_chat_private.wai_v2_contactos set bienvenida_at=ahora,pedido_at=case when tipo='pedido' then ahora else pedido_at end where sucursal_id=p_sucursal and clave=k;
 return jsonb_build_object('estado','admitido','tipo',tipo);
end$$;
-- Read a bounded page only. Panel role, no automatic query / full inbox from mutations.
create or replace function public.gestlok_chat_wai_v2_bandeja(p_sucursal uuid,p_antes timestamptz default null,p_clave text default null,p_marca text default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare filas jsonb;marca text;senal boolean;
begin
 if auth.uid() is null or coalesce(gestlok_chat_private.wai_portal_nivel(p_sucursal),'') not in ('ver','gestionar','configurar') then return null;end if;
 if gestlok_chat_private.wai_v2_comercial_epoca() is null or not exists(select 1 from gestlok_chat_private.wai_v2_comercial_locales l where l.sucursal_id=p_sucursal and l.activo and l.hasta>now()) then return jsonb_build_object('pausado',true,'chats','[]'::jsonb);end if;
 if (p_antes is null)<>(p_clave is null) or (p_marca is not null and p_marca!~'^[a-f0-9]{64}$') then return null;end if;
 select coalesce(jsonb_agg(to_jsonb(q) order by q.actualizado_at desc,q.clave desc),'[]'::jsonb) into filas from (
 select c.clave,c.telefono,c.manual,c.pendiente,c.actualizado_at from gestlok_chat_private.wai_v2_contactos c where c.sucursal_id=p_sucursal and(p_antes is null or (c.actualizado_at,c.clave)<(p_antes,p_clave)) order by c.actualizado_at desc,c.clave desc limit 25) q;
 select exists(select 1 from gestlok_chat_private.wai_v2_comercial_senales z where z.sucursal_id=p_sucursal and z.verificada_hasta>now()) into senal;
 marca:=encode(sha256(convert_to(jsonb_build_object('chats',filas,'senal',senal)::text,'UTF8')),'hex');
 if marca=p_marca then return jsonb_build_object('pausado',false,'sin_cambios',true,'marca',marca,'senal',senal);end if;
 return jsonb_build_object('pausado',false,'chats',filas,'marca',marca,'senal',senal);
end$$;
-- Manager mutations are single-contact actions, never reload the inbox. The new
-- ledger deliberately does not infer marketing consent from an inbound message.
create or replace function public.gestlok_chat_wai_v2_accion(p_sucursal uuid,p_clave text,p_accion text,p_evento text default null,p_confirma boolean default false,p_version uuid default null)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare c gestlok_chat_private.wai_v2_contactos%rowtype;conf jsonb;eg uuid;el uuid;n int;ahora timestamptz:=clock_timestamp();
begin
 if auth.uid() is null or coalesce(gestlok_chat_private.wai_portal_nivel(p_sucursal),'') not in ('gestionar','configurar') or p_accion not in ('humano','finalizar','consentir_publicidad','revocar_publicidad','aviso_retira','publicidad') then return null;end if;
 eg:=gestlok_chat_private.wai_v2_comercial_epoca();if eg is null then return null;end if;
 select epoca into el from gestlok_chat_private.wai_v2_comercial_locales where sucursal_id=p_sucursal and activo and hasta>ahora for share;if not found then return null;end if;
 select * into c from gestlok_chat_private.wai_v2_contactos where sucursal_id=p_sucursal and clave=p_clave for update;if not found then return null;end if;
 if p_accion in ('humano','finalizar') then
  update gestlok_chat_private.wai_v2_contactos set manual=p_accion='humano',pendiente=false,actualizado_at=ahora where sucursal_id=p_sucursal and clave=p_clave;
  return jsonb_build_object('ok',true);
 elsif p_accion in ('consentir_publicidad','revocar_publicidad') then
  if p_accion='consentir_publicidad' and p_confirma is distinct from true then return null;end if;
  update gestlok_chat_private.wai_v2_contactos set publicidad_consentimiento_at=case when p_accion='consentir_publicidad' then ahora else null end where sucursal_id=p_sucursal and clave=p_clave;
  return jsonb_build_object('ok',true);
 end if;
 if p_confirma is distinct from true or p_evento is null or p_evento!~'^[a-f0-9]{64}$' or gestlok_chat_private.wai_v2_excluido(p_sucursal,c.telefono) then return null;end if;
 conf:=gestlok_chat_private.wai_v2_config_real(p_sucursal,p_accion);if conf is null then return null;end if;
 if p_accion='publicidad' and (c.publicidad_consentimiento_at is null or p_version is null or conf->>'version' is distinct from p_version::text) then return null;end if;
 -- Same click is idempotent; different content/recipient may not reuse an event.
 if exists(select 1 from gestlok_chat_private.wai_v2_comercial_trabajos j where j.sucursal_id=p_sucursal and j.evento=p_evento) then
  return case when exists(select 1 from gestlok_chat_private.wai_v2_comercial_trabajos j where j.sucursal_id=p_sucursal and j.evento=p_evento and j.destino=c.telefono and j.tipo=p_accion and j.texto=conf->>'texto' and j.media is not distinct from conf->'media') then jsonb_build_object('ok',true,'duplicado',true) end;
 end if;
 if exists(select 1 from gestlok_chat_private.wai_v2_comercial_trabajos j where j.sucursal_id=p_sucursal and j.destino=c.telefono and j.tipo=p_accion and j.creado_at>ahora-interval '30 seconds' and j.estado<>'cancelado') then return null;end if;
 insert into gestlok_chat_private.wai_v2_comercial_trabajos(sucursal_id,evento,tipo,destino,texto,epoca_global,epoca_local,vence_at,config_version,media) values(p_sucursal,p_evento,p_accion,c.telefono,conf->>'texto',eg,el,ahora+interval '5 minutes',p_version,conf->'media') on conflict do nothing;
 get diagnostics n=row_count;if n<>1 then return null;end if;
 update gestlok_chat_private.wai_v2_contactos set manual=true,pendiente=false,actualizado_at=ahora where sucursal_id=p_sucursal and clave=p_clave;
 return jsonb_build_object('ok',true);
end$$;
-- Selected thread only. Limit both branches of the UNION using the indexed
-- contact path. Old ledgers remain intact; no global scans or live customer data in QA.
create or replace function public.gestlok_chat_wai_v2_hilo(p_sucursal uuid,p_clave text,p_antes timestamptz default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare c gestlok_chat_private.wai_v2_contactos%rowtype;filas jsonb;promo uuid;
begin
 if auth.uid() is null or coalesce(gestlok_chat_private.wai_portal_nivel(p_sucursal),'') not in ('ver','gestionar','configurar') then return null;end if;
 if gestlok_chat_private.wai_v2_comercial_epoca() is null then return jsonb_build_object('pausado',true,'mensajes','[]'::jsonb);end if;
 select * into c from gestlok_chat_private.wai_v2_contactos where sucursal_id=p_sucursal and clave=p_clave;if not found then return null;end if;
 if not exists(select 1 from gestlok_chat_private.wai_v2_comercial_locales where sucursal_id=p_sucursal and activo and hasta>now()) then return jsonb_build_object('pausado',true,'mensajes','[]'::jsonb);end if;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.creado_at,x.id),'[]'::jsonb) into filas from(
 select * from ((select e.evento id,'entrada' direccion,e.texto,e.creado_at,'recibido' estado from gestlok_chat_private.wai_v2_entradas e where e.sucursal_id=p_sucursal and e.clave=p_clave and(p_antes is null or e.creado_at<p_antes) order by e.creado_at desc,e.evento desc limit 50)
 union all(select j.trabajo_id::text id,'salida' direccion,j.texto,j.creado_at,j.estado from gestlok_chat_private.wai_v2_comercial_trabajos j where j.sucursal_id=p_sucursal and j.destino=c.telefono and(p_antes is null or j.creado_at<p_antes) order by j.creado_at desc,j.trabajo_id desc limit 50)) q order by q.creado_at desc,q.id desc limit 50)x;
 select a.version into promo from gestlok_chat_private.wai_publicidad_config a where a.sucursal_id=p_sucursal and a.modo in ('publicidad','ambos') and(btrim(a.texto)<>'' or a.imagen_url<>'');
 return jsonb_build_object('mensajes',filas,'manual',c.manual,'pendiente',c.pendiente,'publicidad_consentida',c.publicidad_consentimiento_at is not null,'publicidad_version',promo);
end$$;
-- Only the actual first eligible queue row is checked; cancellation and claim
-- retain row lock through the same fenced transaction. No unbounded cleanup.
create or replace function gestlok_chat_private.wai_v2_business_operacion(p_sucursal uuid,p_linea uuid,p_equipo uuid,p_instancia uuid,p_generacion uuid,p_token text,p_operacion text,p_datos jsonb)
returns jsonb language plpgsql volatile set search_path='' as $$
declare t gestlok_chat_private.wai_v2_comercial_trabajos%rowtype;c gestlok_chat_private.wai_v2_contactos%rowtype;eg uuid;el uuid;pet uuid;validar boolean;
begin
 if p_operacion='tomar' then
  if coalesce(p_datos->>'peticion','')!~'^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$' or p_datos<>jsonb_build_object('peticion',p_datos->>'peticion') then return null;end if;
  if not gestlok_chat_private.wai_v2_comercial_autorizar(p_sucursal,p_linea,p_equipo,p_instancia,p_generacion,p_token) then return null;end if;
  select epoca into eg from gestlok_chat_private.wai_v2_comercial_global where id;select epoca into el from gestlok_chat_private.wai_v2_comercial_locales where sucursal_id=p_sucursal;
  pet:=(p_datos->>'peticion')::uuid;
  if exists(select 1 from gestlok_chat_private.wai_v2_comercial_trabajos where sucursal_id=p_sucursal and peticion=pet) then return jsonb_build_object('estado','peticion_repetida');end if;
  select * into t from gestlok_chat_private.wai_v2_comercial_trabajos where sucursal_id=p_sucursal and estado='pendiente' and epoca_global=eg and epoca_local=el and vence_at>clock_timestamp() order by creado_at,trabajo_id limit 1 for update skip locked;
  if not found then return jsonb_build_object('estado','sin_trabajo');end if;
  select * into c from gestlok_chat_private.wai_v2_contactos where sucursal_id=p_sucursal and clave=gestlok_chat_private.whatsapp_exclusion_key('+'||t.destino) for share;
  validar:=found and not gestlok_chat_private.wai_v2_excluido(p_sucursal,t.destino);
  if t.tipo in ('pedido','enlace_web') then validar:=validar and not c.manual and (gestlok_chat_private.wai_v2_config_real(p_sucursal,t.tipo)->>'texto') is not distinct from t.texto;
  elsif t.tipo='publicidad' then validar:=validar and c.publicidad_consentimiento_at is not null and exists(select 1 from gestlok_chat_private.wai_publicidad_config a where a.sucursal_id=p_sucursal and a.version=t.config_version and a.modo in ('publicidad','ambos') and ((t.media is null and a.imagen_url='' and a.texto=t.texto) or (t.media is not null and a.imagen_url=t.media->>'url' and a.texto=t.media->>'caption' and gestlok_chat_private.wai_publicidad_imagen_valida(p_sucursal,a.imagen_url))));end if;
  if validar is distinct from true then
   update gestlok_chat_private.wai_v2_comercial_trabajos set estado='cancelado',equipo_id=p_equipo,instancia=p_instancia,generacion=p_generacion,reserva=gen_random_uuid(),peticion=gen_random_uuid(),resultado_at=clock_timestamp() where sucursal_id=p_sucursal and trabajo_id=t.trabajo_id;
   return jsonb_build_object('estado','sin_trabajo','mas',exists(select 1 from gestlok_chat_private.wai_v2_comercial_trabajos where sucursal_id=p_sucursal and estado='pendiente' and epoca_global=eg and epoca_local=el and vence_at>clock_timestamp()));
  end if;
  -- Claim the exact checked row, not a second queue selection that could race.
  begin
   update gestlok_chat_private.wai_v2_comercial_trabajos set estado='reservado',equipo_id=p_equipo,instancia=p_instancia,generacion=p_generacion,reserva=gen_random_uuid(),peticion=pet where sucursal_id=p_sucursal and trabajo_id=t.trabajo_id and estado='pendiente' and vence_at>clock_timestamp() returning * into t;
   if not found then return jsonb_build_object('estado','sin_trabajo');end if;
  exception when unique_violation then return jsonb_build_object('estado','peticion_repetida');end;
  return jsonb_build_object('estado','reservado','trabajo_id',t.trabajo_id,'reserva',t.reserva,'tipo',t.tipo,'destino',t.destino,'texto',t.texto,'media',t.media,'mas',exists(select 1 from gestlok_chat_private.wai_v2_comercial_trabajos where sucursal_id=p_sucursal and estado='pendiente' and epoca_global=eg and epoca_local=el and vence_at>clock_timestamp()));
 end if;
 if p_operacion not in ('resultado','entrega') then return null;end if;
 return gestlok_chat_private.wai_v2_comercial_operacion(p_sucursal,p_linea,p_equipo,p_instancia,p_generacion,p_token,p_operacion,p_datos);
end$$;
revoke all on function gestlok_chat_private.wai_v2_business_operacion(uuid,uuid,uuid,uuid,uuid,text,text,jsonb) from public,anon,authenticated;
revoke all on function public.gestlok_chat_wai_v2_accion(uuid,text,text,text,boolean,uuid),public.gestlok_chat_wai_v2_hilo(uuid,text,timestamptz) from public,anon;
grant execute on function public.gestlok_chat_wai_v2_accion(uuid,text,text,text,boolean,uuid),public.gestlok_chat_wai_v2_hilo(uuid,text,timestamptz) to authenticated;
revoke all on function gestlok_chat_private.wai_v2_excluido(uuid,text),gestlok_chat_private.wai_v2_business_intent(text),gestlok_chat_private.wai_v2_business_recibir(uuid,uuid,uuid,uuid,uuid,text,text,text,text,timestamptz) from public,anon,authenticated;
revoke all on function public.gestlok_chat_wai_v2_bandeja(uuid,timestamptz,text,text) from public,anon;
grant execute on function public.gestlok_chat_wai_v2_bandeja(uuid,timestamptz,text,text) to authenticated;

-- Source: wai-v2-gateway-commercial.sql
-- DRAFT: commercial gateway, separate from short QA/test endpoints. Default OFF.
-- Only service_role can call machine RPCs; admin enrollment/Edge signature gate still required.
create table if not exists gestlok_chat_private.wai_v2_gateway_comercial_control(
 id boolean primary key default true check(id),habilitado boolean not null default false,
 limite_min int not null default 30 check(limite_min between 1 and 60),limite_dia int not null default 6000 check(limite_dia between 1 and 10000)
);
insert into gestlok_chat_private.wai_v2_gateway_comercial_control(id) values(true) on conflict do nothing;
create table if not exists gestlok_chat_private.wai_v2_gateway_comercial_presupuesto(
 clase text not null check(clase in('central','equipo')),identidad uuid not null,dia date not null,minuto timestamptz not null,n_dia int not null,n_min int not null,
 primary key(clase,identidad)
);
create table if not exists gestlok_chat_private.wai_v2_comercial_central_locales(
 central_id uuid not null references gestlok_chat_private.wai_v2_centrales(central_id),sucursal_id uuid not null,equipo_id uuid not null,instancia uuid not null,linea_id uuid not null,habilitada boolean not null default false,revision bigint not null default 1 check(revision>0),bootstrap_pendiente boolean not null default false,
 primary key(central_id,sucursal_id),unique(sucursal_id),foreign key(sucursal_id,equipo_id) references gestlok_chat_private.wai_v2_relevo_equipos(sucursal_id,equipo_id)
);
alter table gestlok_chat_private.wai_v2_gateway_comercial_control enable row level security;
alter table gestlok_chat_private.wai_v2_gateway_comercial_presupuesto enable row level security;
alter table gestlok_chat_private.wai_v2_comercial_central_locales enable row level security;
revoke all on gestlok_chat_private.wai_v2_gateway_comercial_control,gestlok_chat_private.wai_v2_gateway_comercial_presupuesto,gestlok_chat_private.wai_v2_comercial_central_locales from public,anon,authenticated;
create table if not exists gestlok_chat_private.wai_v2_link_requests(
 sucursal_id uuid not null,equipo_id uuid not null,instancia uuid not null,orden uuid not null unique,
 actor uuid not null,desde timestamptz not null,hasta timestamptz not null,
 estado text not null check(estado in('pendiente','autorizado','qr','confirmado','cancelado')),
 clave_publica jsonb not null,sobre jsonb,revisiones int not null default 0 check(revisiones between 0 and 5),
 primary key(sucursal_id,equipo_id),foreign key(sucursal_id,equipo_id) references gestlok_chat_private.wai_v2_relevo_equipos(sucursal_id,equipo_id)
);
alter table gestlok_chat_private.wai_v2_link_requests enable row level security;
revoke all on gestlok_chat_private.wai_v2_link_requests from public,anon,authenticated;
create or replace function gestlok_chat_private.wai_v2_gateway_comercial_reservar(p_central uuid,p_sucursal uuid,p_equipo uuid,p_token text,p_control boolean default false)
returns boolean language plpgsql volatile set search_path='' as $$
declare control gestlok_chat_private.wai_v2_gateway_comercial_control%rowtype;h text;v_clase text;v_identidad uuid;ahora timestamptz:=clock_timestamp();v_dia date:=(ahora at time zone 'UTC')::date;v_minuto timestamptz:=date_trunc('minute',ahora);n int;
begin
 if p_token is null or p_token!~'^[a-f0-9]{64}$' or (gestlok_chat_private.wai_v2_comercial_epoca() is null and not(p_control and p_central is not null)) then return false;end if;
 select * into control from gestlok_chat_private.wai_v2_gateway_comercial_control where id and habilitado for share;if not found then return false;end if;
 h:=encode(sha256(convert_to(p_token,'UTF8')),'hex');
 if p_central is not null then
  if p_sucursal is not null or p_equipo is not null or not exists(select 1 from gestlok_chat_private.wai_v2_centrales c where c.central_id=p_central and c.activa and c.token_hash=h) then return false;end if;
  v_clase:='central';v_identidad:=p_central;
 else
  if p_sucursal is null or p_equipo is null or not exists(select 1 from gestlok_chat_private.wai_v2_relevo_equipos e where e.sucursal_id=p_sucursal and e.equipo_id=p_equipo and e.token_hash=h and(e.autorizado or(p_control and exists(select 1 from gestlok_chat_private.wai_v2_dispositivo_retiro r where r.sucursal_id=e.sucursal_id and r.equipo_id=e.equipo_id and r.estado='solicitado')))) then return false;end if;
  v_clase:='equipo';v_identidad:=p_equipo;
 end if;
 insert into gestlok_chat_private.wai_v2_gateway_comercial_presupuesto(clase,identidad,dia,minuto,n_dia,n_min) values(v_clase,v_identidad,v_dia,v_minuto,1,1)
 on conflict(clase,identidad) do update set dia=excluded.dia,minuto=excluded.minuto,
 n_dia=case when wai_v2_gateway_comercial_presupuesto.dia=excluded.dia then wai_v2_gateway_comercial_presupuesto.n_dia+1 else 1 end,
 n_min=case when wai_v2_gateway_comercial_presupuesto.minuto=excluded.minuto then wai_v2_gateway_comercial_presupuesto.n_min+1 else 1 end
 where (wai_v2_gateway_comercial_presupuesto.dia<>excluded.dia or wai_v2_gateway_comercial_presupuesto.n_dia<control.limite_dia)
 and(wai_v2_gateway_comercial_presupuesto.minuto<>excluded.minuto or wai_v2_gateway_comercial_presupuesto.n_min<case when v_clase='central' then least(control.limite_min,6) else control.limite_min end);
 get diagnostics n=row_count;return n=1;
end$$;
-- Roster version advances only on explicit change or device/local state change.
create or replace function gestlok_chat_private.wai_v2_comercial_roster_version()
returns trigger language plpgsql set search_path='' as $$
begin
 if tg_table_name='wai_v2_comercial_central_locales' then
  if tg_op<>'DELETE' then update gestlok_chat_private.wai_v2_centrales set version=version+1 where central_id=new.central_id;end if;
  if tg_op='DELETE' then update gestlok_chat_private.wai_v2_centrales set version=version+1 where central_id=old.central_id;end if;
 elsif tg_table_name='wai_v2_relevo_equipos' then
  if(old.autorizado,old.preparado) is distinct from (new.autorizado,new.preparado) then update gestlok_chat_private.wai_v2_centrales c set version=version+1 where exists(select 1 from gestlok_chat_private.wai_v2_comercial_central_locales l where l.central_id=c.central_id and l.sucursal_id=new.sucursal_id and l.equipo_id=new.equipo_id);end if;
 elsif (old.activo,old.hasta) is distinct from (new.activo,new.hasta) then
  update gestlok_chat_private.wai_v2_centrales c set version=version+1 where exists(select 1 from gestlok_chat_private.wai_v2_comercial_central_locales l where l.central_id=c.central_id and l.sucursal_id=new.sucursal_id);
 end if;
 return null;
end$$;
drop trigger if exists wai_v2_comercial_roster_scope on gestlok_chat_private.wai_v2_comercial_central_locales;
create trigger wai_v2_comercial_roster_scope after insert or update or delete on gestlok_chat_private.wai_v2_comercial_central_locales for each row execute function gestlok_chat_private.wai_v2_comercial_roster_version();
drop trigger if exists wai_v2_comercial_roster_equipo on gestlok_chat_private.wai_v2_relevo_equipos;
create trigger wai_v2_comercial_roster_equipo after update of autorizado,preparado on gestlok_chat_private.wai_v2_relevo_equipos for each row execute function gestlok_chat_private.wai_v2_comercial_roster_version();
drop trigger if exists wai_v2_comercial_roster_local on gestlok_chat_private.wai_v2_comercial_locales;
create trigger wai_v2_comercial_roster_local after update of activo,hasta on gestlok_chat_private.wai_v2_comercial_locales for each row execute function gestlok_chat_private.wai_v2_comercial_roster_version();
revoke all on function gestlok_chat_private.wai_v2_comercial_roster_version() from public,anon,authenticated;
-- Commercial roster has no test contact and no credentials. Only approved scope;
-- one service call returns roster + combined signal/lease controls, at most 30.
create or replace function public.gestlok_chat_wai_v2_gateway_central(p_central uuid,p_token text,p_version bigint,p_solicitudes jsonb)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare v bigint;reg jsonb;negocio boolean;controles jsonb:='{}'::jsonb;aceptadas jsonb:='[]'::jsonb;q jsonb;denegadas jsonb:='{}'::jsonb;
begin
 if p_solicitudes is null or jsonb_typeof(p_solicitudes) is distinct from 'array' or jsonb_array_length(p_solicitudes)>30 or octet_length(p_solicitudes::text)>24000 then return null;end if;
 if not gestlok_chat_private.wai_v2_gateway_comercial_reservar(p_central,null,null,p_token,true) then return null;end if;
 negocio:=gestlok_chat_private.wai_v2_comercial_epoca() is not null;
 select c.version into v from gestlok_chat_private.wai_v2_centrales c where c.central_id=p_central;
 -- Include a bounded full roster on change; adapter may use its marker; no tester.
 if p_version=v then reg:=jsonb_build_object('central',p_central,'version',v,'sin_cambios',true);
 else select jsonb_build_object('central',p_central,'version',v,'locales',coalesce(jsonb_agg(to_jsonb(t) order by t.sucursal),'[]'::jsonb)) into reg from(
  select l.sucursal_id sucursal,l.equipo_id equipo,l.instancia,l.linea_id linea,b.numero_clave number,l.revision,l.bootstrap_pendiente,e.token_hash,
  (negocio and l.habilitada and e.autorizado and e.preparado and b.activo and b.hasta>now()) autorizada,not e.autorizado revocada,
  case when r.estado='pendiente' and r.hasta>now() and e.autorizado and not e.preparado then jsonb_build_object('orden',r.orden,'vence_ms',floor(extract(epoch from r.hasta)*1000)::bigint) end pareo
  from gestlok_chat_private.wai_v2_comercial_central_locales l join gestlok_chat_private.wai_v2_relevo_equipos e on e.sucursal_id=l.sucursal_id and e.equipo_id=l.equipo_id join gestlok_chat_private.wai_v2_comercial_locales b on b.sucursal_id=l.sucursal_id and b.linea_id=l.linea_id left join gestlok_chat_private.wai_v2_link_requests r on r.sucursal_id=l.sucursal_id and r.equipo_id=l.equipo_id and r.instancia=l.instancia where l.central_id=p_central order by l.sucursal_id limit 30)t;end if;
 for q in select value from jsonb_array_elements(p_solicitudes) loop
  if jsonb_typeof(q) is distinct from 'object' or coalesce(q->>'sucursal','')!~'^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$' then return null;end if;
  if negocio and exists(select 1 from gestlok_chat_private.wai_v2_comercial_central_locales l where l.central_id=p_central and l.habilitada and l.sucursal_id::text=q->>'sucursal' and l.equipo_id::text=q->>'equipo' and l.linea_id::text=q->>'linea' and l.instancia::text=q->>'instancia') then aceptadas:=aceptadas||jsonb_build_array(q);
  else denegadas:=denegadas||jsonb_build_object(q->>'sucursal',jsonb_build_object('estado','deshabilitado','sucursal',q->>'sucursal','equipo',q->>'equipo','linea',q->>'linea','instancia',q->>'instancia'));end if;
 end loop;
 if jsonb_array_length(aceptadas)>0 then controles:=gestlok_chat_private.wai_v2_dispositivo_control_lote(aceptadas);if controles is null then return null;end if;end if;
 return jsonb_build_object('registro',reg,'controles',controles||denegadas);
end$$;
-- Called once by the trusted Edge after verifying a central ticket; the local
-- derived token's hash is stored only for an explicitly assigned, inactive, unpaired device.
create or replace function public.gestlok_chat_wai_v2_gateway_bootstrap(p_central uuid,p_token text,p_sucursal uuid,p_equipo uuid,p_instancia uuid,p_hash text)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if p_token is null or p_token!~'^[a-f0-9]{64}$' or p_hash is null or p_hash!~'^[a-f0-9]{64}$' or not gestlok_chat_private.wai_v2_gateway_comercial_reservar(p_central,null,null,p_token,true) then return false;end if;
 perform 1 from gestlok_chat_private.wai_v2_comercial_locales where sucursal_id=p_sucursal and not(activo and hasta>clock_timestamp()) for update;if not found then return false;end if;
 perform 1 from gestlok_chat_private.wai_v2_relevo_lineas where sucursal_id=p_sucursal for update;if not found then return false;end if;
 perform 1 from gestlok_chat_private.wai_v2_comercial_central_locales where central_id=p_central and sucursal_id=p_sucursal and equipo_id=p_equipo and instancia=p_instancia and bootstrap_pendiente for update;if not found then return false;end if;
 update gestlok_chat_private.wai_v2_relevo_equipos set token_hash=p_hash where sucursal_id=p_sucursal and equipo_id=p_equipo and tipo='central' and autorizado and not preparado;if not found then return false;end if;
 update gestlok_chat_private.wai_v2_comercial_central_locales set bootstrap_pendiente=false,revision=revision+1 where central_id=p_central and sucursal_id=p_sucursal and equipo_id=p_equipo;
 return true;
end$$;
revoke all on function public.gestlok_chat_wai_v2_gateway_bootstrap(uuid,text,uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.gestlok_chat_wai_v2_gateway_bootstrap(uuid,text,uuid,uuid,uuid,text) to service_role;
create or replace function public.gestlok_chat_wai_v2_gateway_operacion(p_sucursal uuid,p_linea uuid,p_equipo uuid,p_instancia uuid,p_generacion uuid,p_token text,p_operacion text,p_datos jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if p_operacion not in ('recibir','tomar','resultado','entrega') or p_datos is null or jsonb_typeof(p_datos) is distinct from 'object' or octet_length(p_datos::text)>6000 then return null;end if;
 if not gestlok_chat_private.wai_v2_gateway_comercial_reservar(null,p_sucursal,p_equipo,p_token) then return null;end if;
 if p_operacion='recibir' then
  if coalesce(p_datos->>'fecha','')!~'^[0-9]{13}$' or p_datos<>jsonb_build_object('evento',p_datos->>'evento','contacto',p_datos->>'contacto','texto',p_datos->>'texto','fecha',p_datos->'fecha') then return null;end if;
  return gestlok_chat_private.wai_v2_business_recibir(p_sucursal,p_linea,p_equipo,p_instancia,p_generacion,p_token,p_datos->>'evento',p_datos->>'contacto',p_datos->>'texto',to_timestamp((p_datos->>'fecha')::double precision/1000));
 end if;
 return gestlok_chat_private.wai_v2_business_operacion(p_sucursal,p_linea,p_equipo,p_instancia,p_generacion,p_token,p_operacion,p_datos);
end$$;
-- Device control accepts one exact PC scope; central roster uses preceding route.
create or replace function public.gestlok_chat_wai_v2_gateway_equipo(p_solicitudes jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare q jsonb;
begin
 if p_solicitudes is null or jsonb_typeof(p_solicitudes) is distinct from 'array' or jsonb_array_length(p_solicitudes)<>1 or octet_length(p_solicitudes::text)>2000 then return null;end if;
 q:=p_solicitudes->0;if coalesce(q->>'sucursal','')!~'^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$' or coalesce(q->>'equipo','')!~'^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$' then return null;end if;
 if not gestlok_chat_private.wai_v2_gateway_comercial_reservar(null,(q->>'sucursal')::uuid,(q->>'equipo')::uuid,q->>'token',true) then return null;end if;
 return gestlok_chat_private.wai_v2_dispositivo_control_lote(p_solicitudes);
end$$;
create or replace function public.gestlok_chat_wai_v2_gateway_confirmar(p_sucursal uuid,p_equipo uuid,p_orden uuid,p_secuencia bigint,p_token text,p_estado text)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if not gestlok_chat_private.wai_v2_gateway_comercial_reservar(null,p_sucursal,p_equipo,p_token,true) then return false;end if;
 return gestlok_chat_private.wai_v2_dispositivo_confirmar(p_sucursal,p_equipo,p_orden,p_secuencia,p_token,p_estado);
end$$;
revoke all on function public.gestlok_chat_wai_v2_gateway_confirmar(uuid,uuid,uuid,bigint,text,text) from public,anon,authenticated;
grant execute on function public.gestlok_chat_wai_v2_gateway_confirmar(uuid,uuid,uuid,bigint,text,text) to service_role;
revoke all on function gestlok_chat_private.wai_v2_gateway_comercial_reservar(uuid,uuid,uuid,text,boolean) from public,anon,authenticated;
revoke all on function public.gestlok_chat_wai_v2_gateway_central(uuid,text,bigint,jsonb),public.gestlok_chat_wai_v2_gateway_operacion(uuid,uuid,uuid,uuid,uuid,text,text,jsonb),public.gestlok_chat_wai_v2_gateway_equipo(jsonb) from public,anon,authenticated;
grant execute on function public.gestlok_chat_wai_v2_gateway_central(uuid,text,bigint,jsonb),public.gestlok_chat_wai_v2_gateway_operacion(uuid,uuid,uuid,uuid,uuid,text,text,jsonb),public.gestlok_chat_wai_v2_gateway_equipo(jsonb) to service_role;

-- Source: wai-v2-commercial-enrollment.sql
-- DRAFT: account-scoped installer enrollment. Credentials are generated on device;
-- only hashes arrive through the authorized portal, never service keys or raw secrets.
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

-- Source: wai-v2-commercial-pairing.sql
-- DRAFT: one branch, one explicitly requested, short-lived QR grant.
-- Encrypted QR envelope only; no plaintext QR, no customer data, no global activation.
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

-- Source: wai-v2-commercial-panel-admin.sql
-- DRAFT: bounded portal directory and manual actions. No old queue, no real messages.
create or replace function public.gestlok_chat_wai_v2_locales(p_slug text default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare filas jsonb;begin
 if auth.uid() is null or(p_slug is not null and(p_slug!~'^[a-z0-9]+(-[a-z0-9]+)*$' or length(p_slug)>60))then return null;end if;
 select coalesce(jsonb_agg(to_jsonb(q) order by q.slug),'[]'::jsonb) into filas from(
 select s.id,s.slug,s.nombre,gestlok_chat_private.wai_portal_nivel(s.id) nivel,l.central_id central,l.equipo_id equipo,l.instancia,e.preparado,
 coalesce(b.activo and b.hasta>now(),false) activo,coalesce(e.autorizado,false) autorizado,pc.equipo_id pc_equipo,pc.instancia pc_instancia,pe.preparado pc_preparado
 from gestlok_chat_private.sucursales s join gestlok_chat_private.whatsapp_premium_habilitaciones h on h.tenant_id=s.tenant_id and h.local_id=s.local_id and h.habilitada
 left join gestlok_chat_private.wai_v2_comercial_central_locales l on l.sucursal_id=s.id left join gestlok_chat_private.wai_v2_comercial_locales b on b.sucursal_id=s.id left join gestlok_chat_private.wai_v2_relevo_equipos e on e.sucursal_id=s.id and e.equipo_id=l.equipo_id
 left join gestlok_chat_private.wai_v2_comercial_pc pc on pc.sucursal_id=s.id left join gestlok_chat_private.wai_v2_relevo_equipos pe on pe.sucursal_id=s.id and pe.equipo_id=pc.equipo_id
 where s.activa and (select count(*) from gestlok_chat_private.whatsapp_premium_habilitaciones hx where hx.tenant_id=s.tenant_id and hx.local_id=s.local_id and hx.habilitada)=1 and(p_slug is null or s.slug=p_slug) and gestlok_chat_private.wai_portal_nivel(s.id) in ('gestionar','configurar') order by s.slug limit 30)q;
 return jsonb_build_object('locales',filas,'administradora',gestlok_chat_private.wai_v2_admin_ok());
end$$;
-- New private ledger only; preserve all existing conversation tables.
alter table gestlok_chat_private.wai_v2_contactos add column if not exists inicio_manual_at timestamptz;
alter table gestlok_chat_private.wai_v2_contactos add column if not exists inicio_actor uuid;
alter table gestlok_chat_private.wai_v2_comercial_trabajos add column if not exists actor uuid;
alter table gestlok_chat_private.wai_v2_comercial_trabajos drop constraint if exists wai_v2_comercial_trabajos_tipo_check;
alter table gestlok_chat_private.wai_v2_comercial_trabajos add constraint wai_v2_comercial_trabajos_tipo_check check(tipo in('enlace_web','pedido','aviso_retira','publicidad','texto','nuevo_chat'));
create index if not exists wai_v2_inicio_manual_local on gestlok_chat_private.wai_v2_contactos(sucursal_id,inicio_manual_at) where inicio_manual_at is not null;
create or replace function public.gestlok_chat_wai_v2_enviar_texto(p_sucursal uuid,p_clave text,p_numero text,p_texto text,p_evento text,p_confirma boolean,p_consentimiento boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
declare k text;n text;c gestlok_chat_private.wai_v2_contactos%rowtype;eg uuid;el uuid;tipo text;ahora timestamptz:=clock_timestamp();u uuid:=auth.uid();viejo record;
begin
 if u is null or coalesce(gestlok_chat_private.wai_portal_nivel(p_sucursal),'') not in ('gestionar','configurar') or p_evento is null or p_evento!~'^[a-f0-9]{64}$' or length(btrim(coalesce(p_texto,''))) not between 1 and 1000 or p_confirma is distinct from true or (p_clave is null)=(p_numero is null) then return null;end if;
 eg:=gestlok_chat_private.wai_v2_comercial_epoca();if eg is null then return null;end if;
 -- Branch write lock serializes new-chat cap; no scanning other stores.
 select epoca into el from gestlok_chat_private.wai_v2_comercial_locales where sucursal_id=p_sucursal and activo and hasta>ahora for update;if not found then return null;end if;
 if p_numero is not null then
  if p_consentimiento is distinct from true or p_numero!~'^\+?[1-9][0-9]{7,14}$' then return null;end if;
  n:=regexp_replace(p_numero,'[^0-9]','','g');k:=gestlok_chat_private.whatsapp_exclusion_key('+'||n);tipo:='nuevo_chat';
 else k:=p_clave;tipo:='texto';select telefono into n from gestlok_chat_private.wai_v2_contactos where sucursal_id=p_sucursal and clave=k;if not found then return null;end if;end if;
 if k is null or gestlok_chat_private.wai_v2_excluido(p_sucursal,n) then return null;end if;
 select j.destino,j.tipo,j.texto,j.actor into viejo from gestlok_chat_private.wai_v2_comercial_trabajos j where j.sucursal_id=p_sucursal and j.evento=p_evento;
 if found then return case when viejo.destino=n and viejo.tipo=tipo and viejo.texto=btrim(p_texto) and viejo.actor=u then jsonb_build_object('ok',true,'duplicado',true,'clave',k) end;end if;
 select * into c from gestlok_chat_private.wai_v2_contactos where sucursal_id=p_sucursal and clave=k for update;
 if tipo='nuevo_chat' then
  if found or(select count(*) from gestlok_chat_private.wai_v2_contactos where sucursal_id=p_sucursal and inicio_manual_at>ahora-interval '1 hour')>=5 or(select count(*) from gestlok_chat_private.wai_v2_contactos where sucursal_id=p_sucursal and inicio_manual_at>ahora-interval '1 day')>=20 then return null;end if;
  insert into gestlok_chat_private.wai_v2_contactos(sucursal_id,clave,telefono,manual,pendiente,inicio_manual_at,inicio_actor) values(p_sucursal,k,n,true,false,ahora,u);
 elsif not found then return null;end if;
 insert into gestlok_chat_private.wai_v2_comercial_trabajos(sucursal_id,evento,tipo,destino,texto,epoca_global,epoca_local,vence_at,actor) values(p_sucursal,p_evento,tipo,n,btrim(p_texto),eg,el,ahora+interval '5 minutes',u);
 update gestlok_chat_private.wai_v2_contactos set manual=true,pendiente=false,actualizado_at=ahora where sucursal_id=p_sucursal and clave=k;
 return jsonb_build_object('ok',true,'clave',k);
end$$;
revoke all on function public.gestlok_chat_wai_v2_locales(text),public.gestlok_chat_wai_v2_enviar_texto(uuid,text,text,text,text,boolean,boolean) from public,anon;
grant execute on function public.gestlok_chat_wai_v2_locales(text),public.gestlok_chat_wai_v2_enviar_texto(uuid,text,text,text,text,boolean,boolean) to authenticated;
-- Explicit administrator action only, one installed PC for the chosen branch.
create or replace function public.gestlok_chat_wai_v2_admin_pc_estado(p_sucursal uuid,p_equipo uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare r record;begin
 if not gestlok_chat_private.wai_v2_admin_ok() then return null;end if;
 select e.autorizado,e.preparado,o.accion,o.estado,o.orden into r
 from gestlok_chat_private.wai_v2_comercial_pc p
 join gestlok_chat_private.wai_v2_relevo_equipos e on e.sucursal_id=p.sucursal_id and e.equipo_id=p.equipo_id and e.tipo='pc'
 left join gestlok_chat_private.wai_v2_dispositivo_retiro o on o.sucursal_id=e.sucursal_id and o.equipo_id=e.equipo_id
 where p.sucursal_id=p_sucursal and p.equipo_id=p_equipo;
 if not found then return null;end if;
 return jsonb_build_object('sucursal',p_sucursal,'equipo',p_equipo,'autorizado',r.autorizado,'preparado',r.preparado,'accion',r.accion,'orden',r.orden,'estado',coalesce(r.estado,case when r.autorizado then 'autorizado' else 'revocado' end));
end$$;
create or replace function public.gestlok_chat_wai_v2_admin_pc_retirar(p_sucursal uuid,p_equipo uuid,p_orden uuid,p_accion text,p_confirma boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r jsonb;begin
 if not gestlok_chat_private.wai_v2_admin_ok() or p_confirma is distinct from true or p_accion not in ('apagar','desinstalar') then return null;end if;
 if not exists(select 1 from gestlok_chat_private.wai_v2_comercial_pc p where p.sucursal_id=p_sucursal and p.equipo_id=p_equipo) then return null;end if;
 r:=gestlok_chat_private.wai_v2_dispositivo_solicitar(p_sucursal,p_equipo,p_orden,auth.uid(),p_accion,true);
 if r is null then return null;end if;
 return r||jsonb_build_object('sucursal',p_sucursal,'equipo',p_equipo);
end$$;
revoke all on function public.gestlok_chat_wai_v2_admin_pc_estado(uuid,uuid),public.gestlok_chat_wai_v2_admin_pc_retirar(uuid,uuid,uuid,text,boolean) from public,anon;
grant execute on function public.gestlok_chat_wai_v2_admin_pc_estado(uuid,uuid),public.gestlok_chat_wai_v2_admin_pc_retirar(uuid,uuid,uuid,text,boolean) to authenticated;
do $$begin if exists(select 1 from gestlok_chat_private.wai_v2_comercial_global where id and activo) or exists(select 1 from gestlok_chat_private.wai_v2_gateway_comercial_control where id and habilitado) then raise exception 'El despliegue debe quedar apagado';end if;end$$;
commit;
