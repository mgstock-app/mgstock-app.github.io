-- DRAFT OFFLINE ONLY. Central registration is independent from legacy WAI and per-local business authorization.
-- A trusted future admin bridge validates administrator and enterprise/local before the private mutations.
begin;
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
commit;
