-- DRAFT: commercial gateway, separate from short QA/test endpoints. Default OFF.
-- Only service_role can call machine RPCs; admin enrollment/Edge signature gate still required.
begin;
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
commit;
