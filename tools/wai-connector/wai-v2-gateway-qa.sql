-- DRAFT QA ONLY. DO NOT APPLY TO PRODUCTION. The first physical trial is a single
-- authorized store/device, maximum five minutes and 60 authenticated calls.
-- The public machine RPCs are executable ONLY by service_role in an isolated project;
-- all underlying functions/tables remain private. User JWT admin routes are separate.
begin;
create table if not exists gestlok_chat_private.wai_v2_gateway_qa(
 id boolean primary key default true check(id),
 sucursal_id uuid, equipo_id uuid, central_id uuid,
 desde timestamptz, hasta timestamptz,
 llamadas integer not null default 0 check(llamadas between 0 and 60),
 check((hasta is null and desde is null) or (sucursal_id is not null and equipo_id is not null and desde is not null and hasta>desde and hasta-desde<=interval '5 minutes'))
);
insert into gestlok_chat_private.wai_v2_gateway_qa(id) values(true) on conflict do nothing;
alter table gestlok_chat_private.wai_v2_gateway_qa enable row level security;
revoke all on gestlok_chat_private.wai_v2_gateway_qa from public,anon,authenticated;
-- Private machine budget, exact scoped IDs and hashes. No auth/user queries.
create or replace function gestlok_chat_private.wai_v2_gateway_qa_reserva(
 p_sucursal uuid,p_equipo uuid,p_central uuid,p_token text)
returns boolean language plpgsql volatile set search_path='' as $$
declare g gestlok_chat_private.wai_v2_gateway_qa%rowtype;
begin
 if p_token is null or p_token !~ '^[a-f0-9]{64}$' then return false;end if;
 select * into g from gestlok_chat_private.wai_v2_gateway_qa where id and desde<=clock_timestamp() and hasta>clock_timestamp() and llamadas<60 for update;
 if not found then return false;end if;
 if p_central is not null then
  if g.central_id is distinct from p_central or not exists(select 1 from gestlok_chat_private.wai_v2_centrales c where c.central_id=p_central and c.activa and c.token_hash=encode(sha256(convert_to(p_token,'UTF8')),'hex')) then return false;end if;
 else
  if g.sucursal_id is distinct from p_sucursal or g.equipo_id is distinct from p_equipo
   or not exists(select 1 from gestlok_chat_private.wai_v2_relevo_equipos e where e.sucursal_id=p_sucursal and e.equipo_id=p_equipo
    and e.token_hash=encode(sha256(convert_to(p_token,'UTF8')),'hex')) then return false;end if;
 end if;
 update gestlok_chat_private.wai_v2_gateway_qa set llamadas=llamadas+1 where id;
 return true;
end$$;
revoke all on function gestlok_chat_private.wai_v2_gateway_qa_reserva(uuid,uuid,uuid,text) from public,anon,authenticated;
create or replace function public.gestlok_chat_wai_v2_qa_gateway_central(p_central uuid,p_token text,p_version bigint,p_solicitudes jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare g gestlok_chat_private.wai_v2_gateway_qa%rowtype;
begin
 if p_solicitudes is null or jsonb_typeof(p_solicitudes) is distinct from 'array' then return null;end if;
 if jsonb_array_length(p_solicitudes)>1 or octet_length(p_solicitudes::text)>24000 then return null;end if;
 if not gestlok_chat_private.wai_v2_gateway_qa_reserva(null,null,p_central,p_token) then return null;end if;
 select * into g from gestlok_chat_private.wai_v2_gateway_qa where id;
 if exists(select 1 from jsonb_array_elements(p_solicitudes) x where x->>'sucursal' is distinct from g.sucursal_id::text or x->>'equipo' is distinct from g.equipo_id::text) then return null;end if;
 -- The central roster must also be exactly the pilot store; never reveal other real branches.
 if exists(select 1 from gestlok_chat_private.wai_v2_central_locales l where l.central_id=p_central and (l.sucursal_id<>g.sucursal_id or l.equipo_id<>g.equipo_id)) then return null;end if;
 return gestlok_chat_private.wai_v2_central_control(p_central,p_token,p_version,p_solicitudes);
end$$;
revoke all on function public.gestlok_chat_wai_v2_qa_gateway_central(uuid,text,bigint,jsonb) from public,anon,authenticated;
grant execute on function public.gestlok_chat_wai_v2_qa_gateway_central(uuid,text,bigint,jsonb) to service_role;
create or replace function public.gestlok_chat_wai_v2_qa_gateway_equipo(p_solicitudes jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare item jsonb;
begin
 if p_solicitudes is null or jsonb_typeof(p_solicitudes) is distinct from 'array' then return null;end if;
 if jsonb_array_length(p_solicitudes)<>1 or octet_length(p_solicitudes::text)>24000 then return null;end if;
 item:=p_solicitudes->0;
 if coalesce(item->>'sucursal','') !~ '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$' or coalesce(item->>'equipo','') !~ '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$' then return null;end if;
 if not gestlok_chat_private.wai_v2_gateway_qa_reserva((item->>'sucursal')::uuid,(item->>'equipo')::uuid,null,item->>'token') then return null;end if;
 return gestlok_chat_private.wai_v2_dispositivo_control_lote(p_solicitudes);
end$$;
revoke all on function public.gestlok_chat_wai_v2_qa_gateway_equipo(jsonb) from public,anon,authenticated;
grant execute on function public.gestlok_chat_wai_v2_qa_gateway_equipo(jsonb) to service_role;
create or replace function public.gestlok_chat_wai_v2_qa_gateway_operacion(
 p_sucursal uuid,p_linea uuid,p_equipo uuid,p_instancia uuid,p_generacion uuid,p_token text,p_operacion text,p_datos jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if p_datos is null or jsonb_typeof(p_datos) is distinct from 'object' or octet_length(p_datos::text)>6000
 or p_operacion is null or p_operacion not in ('recibir','admitir','alerta','tomar','resultado','entrega') then return null;end if;
 if not gestlok_chat_private.wai_v2_gateway_qa_reserva(p_sucursal,p_equipo,null,p_token) then return null;end if;
 if p_operacion='recibir' then
  if coalesce(p_datos->>'fecha','') !~ '^[0-9]{10,13}$' or p_datos<>jsonb_build_object('evento',p_datos->>'evento','contacto',p_datos->>'contacto','texto',p_datos->>'texto','fecha',p_datos->'fecha') then return null;end if;
  return gestlok_chat_private.wai_v2_producer_qa_recibir(p_sucursal,p_linea,p_equipo,p_instancia,p_generacion,p_token,
   p_datos->>'evento',p_datos->>'contacto',p_datos->>'texto',to_timestamp((p_datos->>'fecha')::double precision/1000));
 end if;
 return gestlok_chat_private.wai_v2_producer_qa_operacion(p_sucursal,p_linea,p_equipo,p_instancia,p_generacion,p_token,p_operacion,p_datos);
end$$;
revoke all on function public.gestlok_chat_wai_v2_qa_gateway_operacion(uuid,uuid,uuid,uuid,uuid,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.gestlok_chat_wai_v2_qa_gateway_operacion(uuid,uuid,uuid,uuid,uuid,text,text,jsonb) to service_role;
create or replace function public.gestlok_chat_wai_v2_qa_gateway_confirmar(
 p_sucursal uuid,p_equipo uuid,p_orden uuid,p_secuencia bigint,p_token text,p_estado text)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if not gestlok_chat_private.wai_v2_gateway_qa_reserva(p_sucursal,p_equipo,null,p_token) then return false;end if;
 return gestlok_chat_private.wai_v2_dispositivo_confirmar(p_sucursal,p_equipo,p_orden,p_secuencia,p_token,p_estado);
end$$;
revoke all on function public.gestlok_chat_wai_v2_qa_gateway_confirmar(uuid,uuid,uuid,bigint,text,text) from public,anon,authenticated;
grant execute on function public.gestlok_chat_wai_v2_qa_gateway_confirmar(uuid,uuid,uuid,bigint,text,text) to service_role;
commit;
