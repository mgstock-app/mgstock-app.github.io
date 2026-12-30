-- DRAFT ONLY: private commercial authorization/transport contract, not a migration.
-- Does not alter pilot #859/#866, old WAI endpoints, WAI Web, Gestlok or real sessions.
begin;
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
commit;

