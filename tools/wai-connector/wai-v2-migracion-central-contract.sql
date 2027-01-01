-- DRAFT central multi-slot freeze. Must follow PC fence; no public RPC,
-- no active token, no SQL applied to production. Existing Windows PCs untouched.
begin;
create table gestlok_chat_private.wai_v2_migracion_central(
 central uuid primary key references gestlok_chat_private.wai_v2_centrales(central_id),
 migracion uuid not null unique,epoca uuid not null unique,actor uuid not null,version_anterior bigint not null,
 token_anterior text not null check(token_anterior~'^[a-f0-9]{64}$'),
 token_nuevo text not null check(token_nuevo~'^[a-f0-9]{64}$' and token_nuevo<>token_anterior),
 tumba text not null check(tumba~'^[a-f0-9]{64}$' and tumba<>token_anterior and tumba<>token_nuevo),
 prueba_hash text not null check(prueba_hash~'^[a-f0-9]{64}$'),desde timestamptz not null,version_congelada bigint
);
create table gestlok_chat_private.wai_v2_migracion_central_slot(
 migracion uuid not null references gestlok_chat_private.wai_v2_migracion_central(migracion),
 sucursal uuid not null,equipo uuid not null,linea uuid not null,instancia uuid not null,
 autorizado boolean not null,habilitado boolean not null,revision bigint not null,
 token_anterior text not null check(token_anterior~'^[a-f0-9]{64}$'),token_nuevo text,tumba text,
 primary key(migracion,sucursal),unique(sucursal,equipo),
 foreign key(sucursal,equipo) references gestlok_chat_private.wai_v2_relevo_equipos(sucursal_id,equipo_id),
 check((not autorizado and token_nuevo is null and tumba is null) or
 (autorizado and token_nuevo is not null and token_nuevo~'^[a-f0-9]{64}$' and token_nuevo<>token_anterior and tumba is not null and tumba~'^[a-f0-9]{64}$' and tumba<>token_anterior and tumba<>token_nuevo))
);
alter table gestlok_chat_private.wai_v2_migracion_central enable row level security;
alter table gestlok_chat_private.wai_v2_migracion_central_slot enable row level security;
revoke all on gestlok_chat_private.wai_v2_migracion_central,gestlok_chat_private.wai_v2_migracion_central_slot from public,anon,authenticated,service_role;
-- Symmetric hash reservations: pending, old and tombstones of PC, root
-- and derived slots are never assigned to a new principal again.
create or replace function gestlok_chat_private.wai_v2_migracion_hash_reservado(p_hash text)
returns boolean language sql stable set search_path='' as $$
 select exists(select 1 from gestlok_chat_private.wai_v2_relevo_equipos where token_hash=p_hash)
 or exists(select 1 from gestlok_chat_private.wai_v2_centrales where token_hash=p_hash)
 or exists(select 1 from gestlok_chat_private.wai_v2_migracion_pc where p_hash in(token_anterior,token_nuevo,tumba))
 or exists(select 1 from gestlok_chat_private.wai_v2_migracion_central where p_hash in(token_anterior,token_nuevo,tumba))
 or exists(select 1 from gestlok_chat_private.wai_v2_migracion_central_slot where p_hash in(token_anterior,token_nuevo,tumba));
$$;
revoke all on function gestlok_chat_private.wai_v2_migracion_hash_reservado(text) from public,anon,authenticated,service_role;
-- Unlike disabled historical slots, each previously authorized slot must still
-- be exactly the current active store, canonical number and unique premium
-- entitlement. Locks are held within the existing migration transaction.
create or replace function gestlok_chat_private.wai_v2_migracion_central_slot_scope(p_sucursal uuid,p_linea uuid)
returns boolean language plpgsql volatile set search_path='' as $$
begin
 perform 1 from gestlok_chat_private.wai_v2_comercial_locales b
 join gestlok_chat_private.sucursales s on s.id=b.sucursal_id and s.activa
 join gestlok_chat_private.whatsapp_premium_habilitaciones h on h.id=b.linea_id and h.tenant_id=s.tenant_id and h.local_id=s.local_id and h.habilitada
 join gestlok_chat_private.wai_v2_relevo_lineas l on l.sucursal_id=b.sucursal_id and l.habilitacion_id=b.linea_id
 where b.sucursal_id=p_sucursal and b.linea_id=p_linea
 and regexp_replace(h.numero,'[^0-9]','','g')=b.numero_clave
 and(select count(*) from gestlok_chat_private.whatsapp_premium_habilitaciones h2 where h2.tenant_id=s.tenant_id and h2.local_id=s.local_id and h2.habilitada)=1
 for share of b,s,h,l;
 return found;
end$$;
revoke all on function gestlok_chat_private.wai_v2_migracion_central_slot_scope(uuid,uuid) from public,anon,authenticated,service_role;
-- Match existing retirement ordering (line -> equipment -> roster -> root).
-- Root version is rechecked AFTER acquiring these locks; new assignment
-- changes cannot be silently inherited by the frozen snapshot.
create or replace function gestlok_chat_private.wai_v2_migracion_central_prelock(p_central uuid)
returns boolean language plpgsql volatile set search_path='' as $$
declare r record;
begin
 for r in select sucursal_id,equipo_id from gestlok_chat_private.wai_v2_comercial_central_locales where central_id=p_central order by sucursal_id loop
  perform 1 from gestlok_chat_private.wai_v2_relevo_lineas where sucursal_id=r.sucursal_id for update;if not found then return false;end if;
  perform 1 from gestlok_chat_private.wai_v2_relevo_equipos where sucursal_id=r.sucursal_id and equipo_id=r.equipo_id for update;if not found then return false;end if;
  perform 1 from gestlok_chat_private.wai_v2_comercial_central_locales where central_id=p_central and sucursal_id=r.sucursal_id and equipo_id=r.equipo_id for update;if not found then return false;end if;
 end loop;
 return true;
end$$;
revoke all on function gestlok_chat_private.wai_v2_migracion_central_prelock(uuid) from public,anon,authenticated,service_role;
-- Central-root and all historical derived principal fences, plus any slot
-- later mistakenly added to this frozen root. No extra RPC, no cap changes.
create or replace function gestlok_chat_private.wai_v2_gateway_comercial_reservar(p_central uuid,p_sucursal uuid,p_equipo uuid,p_token text,p_control boolean default false)
returns boolean language plpgsql volatile set search_path='' as $$
declare control gestlok_chat_private.wai_v2_gateway_comercial_control%rowtype;h text;v_clase text;v_identidad uuid;ahora timestamptz:=clock_timestamp();v_dia date:=(ahora at time zone 'UTC')::date;v_minuto timestamptz:=date_trunc('minute',ahora);n int;saldo gestlok_chat_private.wai_v2_gateway_comercial_presupuesto%rowtype;
begin
 if p_token is null or p_token!~'^[a-f0-9]{64}$' or (gestlok_chat_private.wai_v2_comercial_epoca() is null and not(p_control and p_central is not null)) then return false;end if;
 select * into control from gestlok_chat_private.wai_v2_gateway_comercial_control where id and habilitado for share;if not found then return false;end if;
 h:=encode(sha256(convert_to(p_token,'UTF8')),'hex');
 if p_central is not null then
  if p_sucursal is not null or p_equipo is not null or exists(select 1 from gestlok_chat_private.wai_v2_migracion_central m where m.central=p_central) or not exists(select 1 from gestlok_chat_private.wai_v2_centrales c where c.central_id=p_central and c.activa and c.token_hash=h) then return false;end if;
  v_clase:='central';v_identidad:=p_central;
 else
  if p_sucursal is null or p_equipo is null or exists(select 1 from gestlok_chat_private.wai_v2_migracion_pc m where m.sucursal=p_sucursal and m.equipo=p_equipo)
  or exists(select 1 from gestlok_chat_private.wai_v2_migracion_central_slot x where x.sucursal=p_sucursal and x.equipo=p_equipo)
  or exists(select 1 from gestlok_chat_private.wai_v2_comercial_central_locales x join gestlok_chat_private.wai_v2_migracion_central m on m.central=x.central_id where x.sucursal_id=p_sucursal and x.equipo_id=p_equipo) or not exists(select 1 from gestlok_chat_private.wai_v2_relevo_equipos e where e.sucursal_id=p_sucursal and e.equipo_id=p_equipo and e.token_hash=h and(e.autorizado or(p_control and exists(select 1 from gestlok_chat_private.wai_v2_dispositivo_retiro r where r.sucursal_id=e.sucursal_id and r.equipo_id=e.equipo_id and r.estado='solicitado')))) then return false;end if;
  v_clase:='equipo';v_identidad:=p_equipo;
 end if;
 -- Serialize on exact principal first. Never compare captured old time
 -- against a newer row: re-read actual server clock after acquiring lock.
 insert into gestlok_chat_private.wai_v2_gateway_comercial_presupuesto(clase,identidad,dia,minuto,n_dia,n_min)
 values(v_clase,v_identidad,v_dia,v_minuto,0,0) on conflict(clase,identidad) do nothing;
 select * into saldo from gestlok_chat_private.wai_v2_gateway_comercial_presupuesto where clase=v_clase and identidad=v_identidad for update;
 if not found then return false;end if;
 ahora:=clock_timestamp();v_dia:=(ahora at time zone 'UTC')::date;v_minuto:=date_trunc('minute',ahora);
 -- Clock rollback (including a prior row with future date/minute) fails
 -- closed. Neither direction can accidentally reset an already spent day.
 if v_dia<saldo.dia or v_minuto<saldo.minuto then return false;end if;
 if (v_dia=saldo.dia and saldo.n_dia>=control.limite_dia)
 or (v_minuto=saldo.minuto and saldo.n_min>=case when v_clase='central' then least(control.limite_min,6) else control.limite_min end) then return false;end if;
 update gestlok_chat_private.wai_v2_gateway_comercial_presupuesto set dia=v_dia,minuto=v_minuto,
 n_dia=case when v_dia=saldo.dia then saldo.n_dia+1 else 1 end,
 n_min=case when v_minuto=saldo.minuto then saldo.n_min+1 else 1 end
 where clase=v_clase and identidad=v_identidad;
 return found;
end$$;

revoke all on function gestlok_chat_private.wai_v2_gateway_comercial_reservar(uuid,uuid,uuid,text,boolean) from public,anon,authenticated;


create or replace function gestlok_chat_private.wai_v2_migracion_central_congelar(p_central uuid,p_migracion uuid,p_version bigint,p_viejo text,p_nuevo text,p_prueba text,p_slots jsonb,p_cierre_fisico boolean)
returns jsonb language plpgsql volatile set search_path='' as $$
declare a uuid:=auth.uid();c gestlok_chat_private.wai_v2_centrales%rowtype;r record;x jsonb;ep uuid:=gen_random_uuid();t text;seen text[];n int:=0;previous gestlok_chat_private.wai_v2_migracion_central%rowtype;
begin
 if a is null or gestlok_chat_private.wai_v2_admin_ok() is distinct from true or p_cierre_fisico is distinct from true or p_central is null or p_migracion is null or p_version is null
 or p_viejo is null or p_viejo!~'^[a-f0-9]{64}$' or p_nuevo is null or p_nuevo!~'^[a-f0-9]{64}$' or p_nuevo=p_viejo or p_prueba is null or p_prueba!~'^[a-f0-9]{64}$' or p_prueba in(p_viejo,p_nuevo)
 or p_slots is null or jsonb_typeof(p_slots) is distinct from 'array' or jsonb_array_length(p_slots)>30 or octet_length(p_slots::text)>24000 then return null;end if;
 perform 1 from gestlok_chat_private.wai_v2_comercial_global where id for update;if not found then return null;end if;
 perform 1 from gestlok_chat_private.wai_v2_gateway_comercial_control where id for update;if not found then return null;end if;
 perform 1 from gestlok_chat_private.wai_v2_migracion_control where id and habilitada for share;if not found then return null;end if;
 if not gestlok_chat_private.wai_v2_migracion_central_prelock(p_central) then return null;end if;
 select * into c from gestlok_chat_private.wai_v2_centrales where central_id=p_central for update;if not found then return null;end if;
 select * into previous from gestlok_chat_private.wai_v2_migracion_central where central=p_central for update;
 if found then
  if previous.migracion=p_migracion and previous.actor=a and previous.version_anterior=p_version and previous.token_anterior=p_viejo and previous.token_nuevo=p_nuevo and previous.prueba_hash=p_prueba and not c.activa and c.token_hash=previous.tumba and c.version=previous.version_congelada
  and p_slots=(select coalesce(jsonb_agg(jsonb_build_object('sucursal',z.sucursal,'equipo',z.equipo,'linea',z.linea,'instancia',z.instancia,'hashAnterior',z.token_anterior,'hashNuevo',z.token_nuevo) order by z.sucursal),'[]'::jsonb) from gestlok_chat_private.wai_v2_migracion_central_slot z where z.migracion=p_migracion)
  then return jsonb_build_object('migracion',p_migracion,'epoca',previous.epoca,'estado','congelado');end if;
  return null;
 end if;
 if not c.activa or c.version<>p_version or c.token_hash<>p_viejo or exists(select 1 from gestlok_chat_private.wai_v2_migracion_central where migracion=p_migracion)
 or gestlok_chat_private.wai_v2_migracion_hash_reservado(p_nuevo)
 or exists(select 1 from gestlok_chat_private.wai_v2_continuidad_permiso where clase='central' and identidad=p_central and not revocado) then return null;end if;
 if (select count(*) from gestlok_chat_private.wai_v2_comercial_central_locales where central_id=p_central)<>jsonb_array_length(p_slots)
 or (select count(distinct z->>'sucursal') from jsonb_array_elements(p_slots) z)<>jsonb_array_length(p_slots) then return null;end if;
 seen:=array[p_nuevo,p_prueba];
 -- Validate all slots BEFORE mutation. Even disabled slots are explicitly in
 -- the frozen snapshot but have no new secret; their underlying rows untouched.
 for r in select l.*,e.token_hash,e.autorizado,e.tipo from gestlok_chat_private.wai_v2_comercial_central_locales l
 join gestlok_chat_private.wai_v2_relevo_equipos e on e.sucursal_id=l.sucursal_id and e.equipo_id=l.equipo_id
 where l.central_id=p_central order by l.sucursal_id for update of l,e loop
  n:=n+1; x:=p_slots->(n-1);
  if r.tipo<>'central' or x is null or jsonb_typeof(x) is distinct from 'object'
  or x<>jsonb_build_object('sucursal',r.sucursal_id,'equipo',r.equipo_id,'linea',r.linea_id,'instancia',r.instancia,'hashAnterior',r.token_hash,'hashNuevo',x->'hashNuevo')
  or not(x?'hashNuevo') or (r.autorizado and (x->>'hashNuevo' is null or x->>'hashNuevo'!~'^[a-f0-9]{64}$' or x->>'hashNuevo'=any(seen)
   or gestlok_chat_private.wai_v2_migracion_hash_reservado(x->>'hashNuevo')
   or not gestlok_chat_private.wai_v2_migracion_central_slot_scope(r.sucursal_id,r.linea_id)))
  or(not r.autorizado and x->'hashNuevo' is distinct from 'null'::jsonb)
  or exists(select 1 from gestlok_chat_private.wai_v2_migracion_central_slot where sucursal=r.sucursal_id and equipo=r.equipo_id)
  or exists(select 1 from gestlok_chat_private.wai_v2_relevo_turnos where sucursal_id=r.sucursal_id and equipo_id=r.equipo_id and vence_at>clock_timestamp())
  or exists(select 1 from gestlok_chat_private.wai_v2_dispositivo_retiro where sucursal_id=r.sucursal_id and equipo_id=r.equipo_id and estado='solicitado') then return null;end if;
  if r.autorizado then seen:=array_append(seen,x->>'hashNuevo');end if;
 end loop;
 if n<>jsonb_array_length(p_slots) then return null;end if;
 t:=encode(sha256(convert_to(gen_random_uuid()::text||gen_random_uuid()::text,'UTF8')),'hex');
 if t in(p_viejo,p_nuevo) then return null;end if;
 insert into gestlok_chat_private.wai_v2_migracion_central(central,migracion,epoca,actor,version_anterior,token_anterior,token_nuevo,tumba,prueba_hash,desde) values(p_central,p_migracion,ep,a,p_version,p_viejo,p_nuevo,t,p_prueba,clock_timestamp());
 update gestlok_chat_private.wai_v2_centrales set activa=false,token_hash=t,version=version+1 where central_id=p_central;
 n:=0;
 for r in select l.*,e.token_hash,e.autorizado from gestlok_chat_private.wai_v2_comercial_central_locales l
 join gestlok_chat_private.wai_v2_relevo_equipos e on e.sucursal_id=l.sucursal_id and e.equipo_id=l.equipo_id
 where l.central_id=p_central order by l.sucursal_id loop
  n:=n+1;x:=p_slots->(n-1);t:=case when r.autorizado then encode(sha256(convert_to(gen_random_uuid()::text||gen_random_uuid()::text,'UTF8')),'hex') else null end;
  insert into gestlok_chat_private.wai_v2_migracion_central_slot values(p_migracion,r.sucursal_id,r.equipo_id,r.linea_id,r.instancia,r.autorizado,r.habilitada,r.revision,r.token_hash,x->>'hashNuevo',t);
  if r.autorizado then
   update gestlok_chat_private.wai_v2_relevo_equipos set autorizado=false,token_hash=t where sucursal_id=r.sucursal_id and equipo_id=r.equipo_id;
   update gestlok_chat_private.wai_v2_comercial_central_locales set habilitada=false,bootstrap_pendiente=false,revision=revision+1 where central_id=p_central and sucursal_id=r.sucursal_id;
   update gestlok_chat_private.wai_v2_link_requests set estado='cancelado',sobre=null where sucursal_id=r.sucursal_id and equipo_id=r.equipo_id and estado in ('pendiente','autorizado','qr');
  end if;
 end loop;
 update gestlok_chat_private.wai_v2_migracion_central set version_congelada=(select version from gestlok_chat_private.wai_v2_centrales where central_id=p_central) where central=p_central;
 return jsonb_build_object('migracion',p_migracion,'epoca',ep,'estado','congelado');
end$$;
revoke all on function gestlok_chat_private.wai_v2_migracion_central_congelar(uuid,uuid,bigint,text,text,text,jsonb,boolean) from public,anon,authenticated,service_role;
commit;
