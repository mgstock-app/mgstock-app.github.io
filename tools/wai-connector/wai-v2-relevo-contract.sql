-- Draft only / offline QA. No public RPC, no legacy callers, no activation.
-- One line per local until a future version defines multi-line ownership.
begin;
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
commit;

