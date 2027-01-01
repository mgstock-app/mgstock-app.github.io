-- DRAFT: first individual PC migration fence. No service/admin endpoint, no
-- production migration, no new runtime permission. A metered gateway is a later
-- contract; all machine requests to a fenced PC remain denied in this stage.
begin;
create table gestlok_chat_private.wai_v2_migracion_control(id boolean primary key default true check(id),habilitada boolean not null default false);
insert into gestlok_chat_private.wai_v2_migracion_control(id) values(true);
create table gestlok_chat_private.wai_v2_migracion_pc(
 sucursal uuid not null,equipo uuid not null unique,linea uuid not null,instancia uuid not null,
 migracion uuid not null unique,epoca uuid not null unique,actor uuid not null,
 token_anterior text not null check(token_anterior~'^[a-f0-9]{64}$'),
 token_nuevo text not null check(token_nuevo~'^[a-f0-9]{64}$' and token_nuevo<>token_anterior),
 tumba text not null check(tumba~'^[a-f0-9]{64}$' and tumba<>token_anterior and tumba<>token_nuevo),
 prueba_hash text not null check(prueba_hash~'^[a-f0-9]{64}$'),desde timestamptz not null,
 estado text not null default 'congelado' check(estado in ('congelado','baseline_emitido','baseline_confirmado')),
 nonce uuid unique,dia date,emitido timestamptz,vence timestamptz,confirmado timestamptz,ledger_hash text,
 primary key(sucursal,equipo),foreign key(sucursal,equipo) references gestlok_chat_private.wai_v2_relevo_equipos(sucursal_id,equipo_id),
 check((estado='congelado' and nonce is null and dia is null and emitido is null and vence is null and confirmado is null and ledger_hash is null)
 or (estado='baseline_emitido' and nonce is not null and dia is not null and emitido is not null and vence>emitido and vence-emitido<=interval '5 minutes' and confirmado is null and ledger_hash is null)
 or (estado='baseline_confirmado' and nonce is not null and dia is not null and emitido is not null and vence>emitido and vence-emitido<=interval '5 minutes' and confirmado between emitido and vence and ledger_hash~'^[a-f0-9]{64}$'))
);
alter table gestlok_chat_private.wai_v2_migracion_control enable row level security;
alter table gestlok_chat_private.wai_v2_migracion_pc enable row level security;
revoke all on gestlok_chat_private.wai_v2_migracion_control,gestlok_chat_private.wai_v2_migracion_pc from public,anon,authenticated,service_role;
-- Existing control operations reserve under gateway shared lock. Migration
-- takes global then the gateway exclusive lock before any scope row locks.
-- No old operation can commit after the fence; migrated PC is blocked even if
-- legacy enrollment mistakenly restores its token/authorization later.
create or replace function gestlok_chat_private.wai_v2_gateway_comercial_reservar(p_central uuid,p_sucursal uuid,p_equipo uuid,p_token text,p_control boolean default false)
returns boolean language plpgsql volatile set search_path='' as $$
declare control gestlok_chat_private.wai_v2_gateway_comercial_control%rowtype;h text;v_clase text;v_identidad uuid;ahora timestamptz:=clock_timestamp();v_dia date:=(ahora at time zone 'UTC')::date;v_minuto timestamptz:=date_trunc('minute',ahora);n int;saldo gestlok_chat_private.wai_v2_gateway_comercial_presupuesto%rowtype;
begin
 if p_token is null or p_token!~'^[a-f0-9]{64}$' or (gestlok_chat_private.wai_v2_comercial_epoca() is null and not(p_control and p_central is not null)) then return false;end if;
 select * into control from gestlok_chat_private.wai_v2_gateway_comercial_control where id and habilitado for share;if not found then return false;end if;
 h:=encode(sha256(convert_to(p_token,'UTF8')),'hex');
 if p_central is not null then
  if p_sucursal is not null or p_equipo is not null or not exists(select 1 from gestlok_chat_private.wai_v2_centrales c where c.central_id=p_central and c.activa and c.token_hash=h) then return false;end if;
  v_clase:='central';v_identidad:=p_central;
 else
  if p_sucursal is null or p_equipo is null or exists(select 1 from gestlok_chat_private.wai_v2_migracion_pc m where m.sucursal=p_sucursal and m.equipo=p_equipo) or not exists(select 1 from gestlok_chat_private.wai_v2_relevo_equipos e where e.sucursal_id=p_sucursal and e.equipo_id=p_equipo and e.token_hash=h and(e.autorizado or(p_control and exists(select 1 from gestlok_chat_private.wai_v2_dispositivo_retiro r where r.sucursal_id=e.sucursal_id and r.equipo_id=e.equipo_id and r.estado='solicitado')))) then return false;end if;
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

create or replace function gestlok_chat_private.wai_v2_migracion_pc_scope(p_sucursal uuid,p_equipo uuid,p_linea uuid,p_instancia uuid)
returns boolean language plpgsql volatile set search_path='' as $$
begin
 perform 1 from gestlok_chat_private.wai_v2_comercial_pc p
 join gestlok_chat_private.wai_v2_relevo_equipos e on e.sucursal_id=p.sucursal_id and e.equipo_id=p.equipo_id
 join gestlok_chat_private.wai_v2_comercial_locales b on b.sucursal_id=p.sucursal_id and b.linea_id=p_linea
 join gestlok_chat_private.sucursales s on s.id=p.sucursal_id and s.activa
 join gestlok_chat_private.whatsapp_premium_habilitaciones h on h.id=b.linea_id and h.tenant_id=s.tenant_id and h.local_id=s.local_id and h.habilitada
 where p.sucursal_id=p_sucursal and p.equipo_id=p_equipo and p.instancia=p_instancia and e.tipo='pc' and e.preparado
 and regexp_replace(h.numero,'[^0-9]','','g')=b.numero_clave
 and (select count(*) from gestlok_chat_private.whatsapp_premium_habilitaciones h2 where h2.tenant_id=s.tenant_id and h2.local_id=s.local_id and h2.habilitada)=1
 for share of p,b,s,h;
 if not found then return false;end if;
 perform 1 from gestlok_chat_private.wai_v2_relevo_lineas where sucursal_id=p_sucursal and habilitacion_id=p_linea for update;
 if not found then return false;end if;
 perform 1 from gestlok_chat_private.wai_v2_relevo_equipos where sucursal_id=p_sucursal and equipo_id=p_equipo and tipo='pc' for update;
 if not found then return false;end if;
 -- The target's physical stop must be attested separately. Never delete a
 -- live turn or displace the central alternate to make the migration succeed.
 return not exists(select 1 from gestlok_chat_private.wai_v2_relevo_turnos where sucursal_id=p_sucursal and equipo_id=p_equipo and vence_at>clock_timestamp())
 and not exists(select 1 from gestlok_chat_private.wai_v2_dispositivo_retiro where sucursal_id=p_sucursal and equipo_id=p_equipo and estado='solicitado');
end$$;
create or replace function gestlok_chat_private.wai_v2_migracion_pc_congelar(p_sucursal uuid,p_equipo uuid,p_linea uuid,p_instancia uuid,p_migracion uuid,p_viejo text,p_nuevo text,p_prueba text,p_cierre_fisico boolean)
returns jsonb language plpgsql volatile set search_path='' as $$
declare a uuid:=auth.uid();m gestlok_chat_private.wai_v2_migracion_pc%rowtype;t text;ep uuid:=gen_random_uuid();
begin
 if a is null or gestlok_chat_private.wai_v2_admin_ok() is distinct from true or p_cierre_fisico is distinct from true or p_migracion is null
 or p_viejo is null or p_viejo!~'^[a-f0-9]{64}$' or p_nuevo is null or p_nuevo!~'^[a-f0-9]{64}$' or p_nuevo=p_viejo or p_prueba is null or p_prueba!~'^[a-f0-9]{64} then return null;end if;
 perform 1 from gestlok_chat_private.wai_v2_comercial_global where id for update;if not found then return null;end if;
 perform 1 from gestlok_chat_private.wai_v2_gateway_comercial_control where id for update;if not found then return null;end if;
 perform 1 from gestlok_chat_private.wai_v2_migracion_control where id and habilitada for share;if not found then return null;end if;
 if not gestlok_chat_private.wai_v2_migracion_pc_scope(p_sucursal,p_equipo,p_linea,p_instancia) then return null;end if;
 select * into m from gestlok_chat_private.wai_v2_migracion_pc where sucursal=p_sucursal and equipo=p_equipo for update;
 if found then
  if m.migracion=p_migracion and m.actor=a and m.linea=p_linea and m.instancia=p_instancia and m.token_anterior=p_viejo and m.token_nuevo=p_nuevo and m.prueba_hash=p_prueba and exists(select 1 from gestlok_chat_private.wai_v2_relevo_equipos where sucursal_id=p_sucursal and equipo_id=p_equipo and not autorizado and token_hash=m.tumba) then
   return jsonb_build_object('migracion',m.migracion,'epoca',m.epoca,'estado',m.estado);
  end if;return null;
 end if;
 if exists(select 1 from gestlok_chat_private.wai_v2_migracion_pc where migracion=p_migracion or equipo=p_equipo or token_nuevo=p_nuevo or token_anterior=p_nuevo)
 or exists(select 1 from gestlok_chat_private.wai_v2_relevo_equipos where token_hash=p_nuevo)
 or exists(select 1 from gestlok_chat_private.wai_v2_centrales where token_hash=p_nuevo)
 or not exists(select 1 from gestlok_chat_private.wai_v2_relevo_equipos where sucursal_id=p_sucursal and equipo_id=p_equipo and autorizado and preparado and token_hash=p_viejo)
 or exists(select 1 from gestlok_chat_private.wai_v2_continuidad_permiso where clase='equipo' and sucursal=p_sucursal and identidad=p_equipo and not revocado) then return null;end if;
 t:=encode(sha256(convert_to(gen_random_uuid()::text||gen_random_uuid()::text,'UTF8')),'hex');
 if t in(p_viejo,p_nuevo) then return null;end if;
 insert into gestlok_chat_private.wai_v2_migracion_pc(sucursal,equipo,linea,instancia,migracion,epoca,actor,token_anterior,token_nuevo,tumba,prueba_hash,desde)
 values(p_sucursal,p_equipo,p_linea,p_instancia,p_migracion,ep,a,p_viejo,p_nuevo,t,p_prueba,clock_timestamp());
 update gestlok_chat_private.wai_v2_relevo_equipos set autorizado=false,token_hash=t where sucursal_id=p_sucursal and equipo_id=p_equipo;
 delete from gestlok_chat_private.wai_v2_relevo_interes_pc where sucursal_id=p_sucursal and equipo_id=p_equipo;
 update gestlok_chat_private.wai_v2_link_requests set estado='cancelado',sobre=null where sucursal_id=p_sucursal and equipo_id=p_equipo and estado in ('pendiente','autorizado','qr');
 return jsonb_build_object('migracion',p_migracion,'epoca',ep,'estado','congelado');
end$$;
-- Baseline metadata to be signed by future trusted admin Edge. Persist one
-- nonce forever, same request returns the exact same unexpired metadata.
create or replace function gestlok_chat_private.wai_v2_migracion_pc_baseline(p_migracion uuid,p_epoca uuid,p_nonce uuid,p_prueba text)
returns jsonb language plpgsql volatile set search_path='' as $$
declare a uuid:=auth.uid();m gestlok_chat_private.wai_v2_migracion_pc%rowtype;t timestamptz;d date;
begin
 if a is null or gestlok_chat_private.wai_v2_admin_ok() is distinct from true or p_nonce is null or p_prueba is null then return null;end if;
 perform 1 from gestlok_chat_private.wai_v2_comercial_global where id for update;if not found then return null;end if;
 perform 1 from gestlok_chat_private.wai_v2_gateway_comercial_control where id for update;if not found then return null;end if;
 perform 1 from gestlok_chat_private.wai_v2_migracion_control where id and habilitada for share;if not found then return null;end if;
 select * into m from gestlok_chat_private.wai_v2_migracion_pc where migracion=p_migracion and epoca=p_epoca and actor=a and prueba_hash=p_prueba for update;
 if not found or not gestlok_chat_private.wai_v2_migracion_pc_scope(m.sucursal,m.equipo,m.linea,m.instancia) then return null;end if;
 t:=clock_timestamp();d:=(t at time zone 'UTC')::date;
 if not exists(select 1 from gestlok_chat_private.wai_v2_relevo_equipos where sucursal_id=m.sucursal and equipo_id=m.equipo and not autorizado and token_hash=m.tumba)
 or exists(select 1 from gestlok_chat_private.wai_v2_gateway_comercial_presupuesto where clase='equipo' and identidad=m.equipo and (dia>d or dia=d and n_dia>0)) then return null;end if;
 if m.estado='congelado' then
  if exists(select 1 from gestlok_chat_private.wai_v2_migracion_pc where nonce=p_nonce) then return null;end if;
  update gestlok_chat_private.wai_v2_migracion_pc set estado='baseline_emitido',nonce=p_nonce,dia=d,emitido=t,vence=t+interval '5 minutes' where migracion=m.migracion returning * into m;
 elsif m.estado<>'baseline_emitido' or m.nonce<>p_nonce or m.dia<>d or m.vence<=t then return null;end if;
 return jsonb_build_object('kind','equipo','sucursal',m.sucursal,'equipo',m.equipo,'instancia',m.instancia,'linea',m.linea,'migracion',m.migracion,'epoca',m.epoca,'protocol',2,'nonce',m.nonce,'tokenHash',m.token_nuevo,'proofHash',m.prueba_hash,'day',m.dia::text,'issued',floor(extract(epoch from m.emitido)*1000)::bigint,'expires',floor(extract(epoch from m.vence)*1000)::bigint);
end$$;
-- Future private authenticated machine handshake; confirm receipt only, not
-- service activation. Never install the new token or issue a usable ticket.
create or replace function gestlok_chat_private.wai_v2_migracion_pc_confirmar(p_migracion uuid,p_epoca uuid,p_nonce uuid,p_token text,p_prueba text,p_ledger text)
returns boolean language plpgsql volatile set search_path='' as $$
declare m gestlok_chat_private.wai_v2_migracion_pc%rowtype;t timestamptz;d date;
begin
 if p_token is null or p_token!~'^[a-f0-9]{64}$' or p_prueba is null or p_prueba!~'^[a-f0-9]{64}$' or p_ledger is null or p_ledger!~'^[a-f0-9]{64}$' then return false;end if;
 perform 1 from gestlok_chat_private.wai_v2_comercial_global where id for update;if not found then return false;end if;
 perform 1 from gestlok_chat_private.wai_v2_gateway_comercial_control where id for update;if not found then return false;end if;
 perform 1 from gestlok_chat_private.wai_v2_migracion_control where id and habilitada for share;if not found then return false;end if;
 select * into m from gestlok_chat_private.wai_v2_migracion_pc where migracion=p_migracion and epoca=p_epoca and nonce=p_nonce
 and token_nuevo=encode(sha256(convert_to(p_token,'UTF8')),'hex') and prueba_hash=encode(sha256(convert_to(p_prueba,'UTF8')),'hex') for update;
 if not found or not gestlok_chat_private.wai_v2_migracion_pc_scope(m.sucursal,m.equipo,m.linea,m.instancia) then return false;end if;
 t:=clock_timestamp();d:=(t at time zone 'UTC')::date;
 if not exists(select 1 from gestlok_chat_private.wai_v2_relevo_equipos where sucursal_id=m.sucursal and equipo_id=m.equipo and not autorizado and token_hash=m.tumba) then return false;end if;
 if m.estado='baseline_confirmado' then return m.ledger_hash=p_ledger;end if;
 if m.estado<>'baseline_emitido' or m.dia<>d or m.vence<=t or exists(select 1 from gestlok_chat_private.wai_v2_gateway_comercial_presupuesto where clase='equipo' and identidad=m.equipo and(dia>d or dia=d and n_dia>0)) then return false;end if;
 update gestlok_chat_private.wai_v2_migracion_pc set estado='baseline_confirmado',confirmado=t,ledger_hash=p_ledger where migracion=m.migracion;
 return true;
end$$;
revoke all on function gestlok_chat_private.wai_v2_migracion_pc_scope(uuid,uuid,uuid,uuid),gestlok_chat_private.wai_v2_migracion_pc_congelar(uuid,uuid,uuid,uuid,uuid,text,text,text,boolean),gestlok_chat_private.wai_v2_migracion_pc_baseline(uuid,uuid,uuid,text),gestlok_chat_private.wai_v2_migracion_pc_confirmar(uuid,uuid,uuid,text,text,text) from public,anon,authenticated,service_role;
commit;
 or p_prueba in(p_nuevo,p_viejo) then return null;end if;
 perform 1 from gestlok_chat_private.wai_v2_comercial_global where id for update;if not found then return null;end if;
 perform 1 from gestlok_chat_private.wai_v2_gateway_comercial_control where id for update;if not found then return null;end if;
 perform 1 from gestlok_chat_private.wai_v2_migracion_control where id and habilitada for share;if not found then return null;end if;
 if not gestlok_chat_private.wai_v2_migracion_pc_scope(p_sucursal,p_equipo,p_linea,p_instancia) then return null;end if;
 select * into m from gestlok_chat_private.wai_v2_migracion_pc where sucursal=p_sucursal and equipo=p_equipo for update;
 if found then
  if m.migracion=p_migracion and m.actor=a and m.linea=p_linea and m.instancia=p_instancia and m.token_anterior=p_viejo and m.token_nuevo=p_nuevo and m.prueba_hash=p_prueba then
   return jsonb_build_object('migracion',m.migracion,'epoca',m.epoca,'estado',m.estado);
  end if;return null;
 end if;
 if exists(select 1 from gestlok_chat_private.wai_v2_migracion_pc where migracion=p_migracion or equipo=p_equipo)
 or not exists(select 1 from gestlok_chat_private.wai_v2_relevo_equipos where sucursal_id=p_sucursal and equipo_id=p_equipo and autorizado and preparado and token_hash=p_viejo)
 or exists(select 1 from gestlok_chat_private.wai_v2_continuidad_permiso where clase='equipo' and sucursal=p_sucursal and identidad=p_equipo and not revocado) then return null;end if;
 t:=encode(sha256(convert_to(gen_random_uuid()::text||gen_random_uuid()::text,'UTF8')),'hex');
 if t in(p_viejo,p_nuevo) then return null;end if;
 insert into gestlok_chat_private.wai_v2_migracion_pc(sucursal,equipo,linea,instancia,migracion,epoca,actor,token_anterior,token_nuevo,tumba,prueba_hash,desde)
 values(p_sucursal,p_equipo,p_linea,p_instancia,p_migracion,ep,a,p_viejo,p_nuevo,t,p_prueba,clock_timestamp());
 update gestlok_chat_private.wai_v2_relevo_equipos set autorizado=false,token_hash=t where sucursal_id=p_sucursal and equipo_id=p_equipo;
 delete from gestlok_chat_private.wai_v2_relevo_interes_pc where sucursal_id=p_sucursal and equipo_id=p_equipo;
 update gestlok_chat_private.wai_v2_link_requests set estado='cancelado',sobre=null where sucursal_id=p_sucursal and equipo_id=p_equipo and estado in ('pendiente','autorizado','qr');
 return jsonb_build_object('migracion',p_migracion,'epoca',ep,'estado','congelado');
end$$;
-- Baseline metadata to be signed by future trusted admin Edge. Persist one
-- nonce forever, same request returns the exact same unexpired metadata.
create or replace function gestlok_chat_private.wai_v2_migracion_pc_baseline(p_migracion uuid,p_epoca uuid,p_nonce uuid,p_prueba text)
returns jsonb language plpgsql volatile set search_path='' as $$
declare a uuid:=auth.uid();m gestlok_chat_private.wai_v2_migracion_pc%rowtype;t timestamptz;d date;
begin
 if a is null or gestlok_chat_private.wai_v2_admin_ok() is distinct from true or p_nonce is null or p_prueba is null then return null;end if;
 perform 1 from gestlok_chat_private.wai_v2_comercial_global where id for update;if not found then return null;end if;
 perform 1 from gestlok_chat_private.wai_v2_gateway_comercial_control where id for update;if not found then return null;end if;
 perform 1 from gestlok_chat_private.wai_v2_migracion_control where id and habilitada for share;if not found then return null;end if;
 select * into m from gestlok_chat_private.wai_v2_migracion_pc where migracion=p_migracion and epoca=p_epoca and actor=a and prueba_hash=p_prueba for update;
 if not found or not gestlok_chat_private.wai_v2_migracion_pc_scope(m.sucursal,m.equipo,m.linea,m.instancia) then return null;end if;
 t:=clock_timestamp();d:=(t at time zone 'UTC')::date;
 if not exists(select 1 from gestlok_chat_private.wai_v2_relevo_equipos where sucursal_id=m.sucursal and equipo_id=m.equipo and not autorizado and token_hash=m.tumba)
 or exists(select 1 from gestlok_chat_private.wai_v2_gateway_comercial_presupuesto where clase='equipo' and identidad=m.equipo and (dia>d or dia=d and n_dia>0)) then return null;end if;
 if m.estado='congelado' then
  if exists(select 1 from gestlok_chat_private.wai_v2_migracion_pc where nonce=p_nonce) then return null;end if;
  update gestlok_chat_private.wai_v2_migracion_pc set estado='baseline_emitido',nonce=p_nonce,dia=d,emitido=t,vence=t+interval '5 minutes' where migracion=m.migracion returning * into m;
 elsif m.estado<>'baseline_emitido' or m.nonce<>p_nonce or m.dia<>d or m.vence<=t then return null;end if;
 return jsonb_build_object('kind','equipo','sucursal',m.sucursal,'equipo',m.equipo,'instancia',m.instancia,'linea',m.linea,'migracion',m.migracion,'epoca',m.epoca,'protocol',2,'nonce',m.nonce,'tokenHash',m.token_nuevo,'proofHash',m.prueba_hash,'day',m.dia::text,'issued',floor(extract(epoch from m.emitido)*1000)::bigint,'expires',floor(extract(epoch from m.vence)*1000)::bigint);
end$$;
-- Future private authenticated machine handshake; confirm receipt only, not
-- service activation. Never install the new token or issue a usable ticket.
create or replace function gestlok_chat_private.wai_v2_migracion_pc_confirmar(p_migracion uuid,p_epoca uuid,p_nonce uuid,p_token text,p_prueba text,p_ledger text)
returns boolean language plpgsql volatile set search_path='' as $$
declare m gestlok_chat_private.wai_v2_migracion_pc%rowtype;t timestamptz;d date;
begin
 if p_token is null or p_token!~'^[a-f0-9]{64}$' or p_prueba is null or p_prueba!~'^[a-f0-9]{64}$' or p_ledger is null or p_ledger!~'^[a-f0-9]{64}$' then return false;end if;
 perform 1 from gestlok_chat_private.wai_v2_comercial_global where id for update;if not found then return false;end if;
 perform 1 from gestlok_chat_private.wai_v2_gateway_comercial_control where id for update;if not found then return false;end if;
 perform 1 from gestlok_chat_private.wai_v2_migracion_control where id and habilitada for share;if not found then return false;end if;
 select * into m from gestlok_chat_private.wai_v2_migracion_pc where migracion=p_migracion and epoca=p_epoca and nonce=p_nonce
 and token_nuevo=encode(sha256(convert_to(p_token,'UTF8')),'hex') and prueba_hash=encode(sha256(convert_to(p_prueba,'UTF8')),'hex') for update;
 if not found or not gestlok_chat_private.wai_v2_migracion_pc_scope(m.sucursal,m.equipo,m.linea,m.instancia) then return false;end if;
 t:=clock_timestamp();d:=(t at time zone 'UTC')::date;
 if not exists(select 1 from gestlok_chat_private.wai_v2_relevo_equipos where sucursal_id=m.sucursal and equipo_id=m.equipo and not autorizado and token_hash=m.tumba) then return false;end if;
 if m.estado='baseline_confirmado' then return m.ledger_hash=p_ledger;end if;
 if m.estado<>'baseline_emitido' or m.dia<>d or m.vence<=t or exists(select 1 from gestlok_chat_private.wai_v2_gateway_comercial_presupuesto where clase='equipo' and identidad=m.equipo and(dia>d or dia=d and n_dia>0)) then return false;end if;
 update gestlok_chat_private.wai_v2_migracion_pc set estado='baseline_confirmado',confirmado=t,ledger_hash=p_ledger where migracion=m.migracion;
 return true;
end$$;
revoke all on function gestlok_chat_private.wai_v2_migracion_pc_scope(uuid,uuid,uuid,uuid),gestlok_chat_private.wai_v2_migracion_pc_congelar(uuid,uuid,uuid,uuid,uuid,text,text,text,boolean),gestlok_chat_private.wai_v2_migracion_pc_baseline(uuid,uuid,uuid,text),gestlok_chat_private.wai_v2_migracion_pc_confirmar(uuid,uuid,uuid,text,text,text) from public,anon,authenticated,service_role;
commit;
