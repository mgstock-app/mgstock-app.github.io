-- DRAFT one-time baseline for an old installation with no durable local
-- ledger. No allowance is reset by issuing/reissuing this attestation.
-- Requires exact device(s) OFF, no live lease, and zero server-budget activity
-- for their principal and equipment in current UTC day. Existing controller
-- must be physically stopped; do not run old/new versions together.
begin;
create or replace function public.gestlok_chat_wai_v2_admin_continuidad_baseline(
 p_central uuid,p_sucursal uuid,p_equipo uuid,p_prueba_hash text,p_confirma boolean
) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_hash text;ahora timestamptz;dia_utc date;ids uuid[];locales uuid[];v_clase text;v_identidad uuid;
begin
 if auth.uid() is null or gestlok_chat_private.wai_v2_admin_ok() is distinct from true or p_confirma is distinct from true or p_prueba_hash is null or p_prueba_hash!~'^[a-f0-9]{64}$'
 or (p_central is null and (p_sucursal is null or p_equipo is null)) or (p_central is not null and (p_sucursal is not null or p_equipo is not null)) then return null;end if;
 perform 1 from gestlok_chat_private.wai_v2_comercial_global where id for update;if not found then return null;end if;
 perform 1 from gestlok_chat_private.wai_v2_continuidad_control where id and habilitada for share;if not found then return null;end if;
 -- Serialize with ALL commercial reservations (including idle central with
 -- business global OFF). No existing budget row can change during attestation.
 perform 1 from gestlok_chat_private.wai_v2_gateway_comercial_control where id for update;if not found then return null;end if;
 ahora:=clock_timestamp();dia_utc:=(ahora at time zone 'UTC')::date;
 if p_central is not null then
  v_clase:='central';v_identidad:=p_central;
  select token_hash into v_hash from gestlok_chat_private.wai_v2_centrales where central_id=p_central for share;if not found then return null;end if;
  select coalesce(array_agg(sucursal_id),'{}') into locales from gestlok_chat_private.wai_v2_comercial_central_locales where central_id=p_central;
 else
  v_clase:='equipo';v_identidad:=p_equipo;locales:=array[p_sucursal];
  select e.token_hash into v_hash from gestlok_chat_private.wai_v2_comercial_pc p join gestlok_chat_private.wai_v2_relevo_equipos e on e.sucursal_id=p.sucursal_id and e.equipo_id=p.equipo_id and e.tipo='pc' and e.autorizado where p.sucursal_id=p_sucursal and p.equipo_id=p_equipo for share of p,e;if not found then return null;end if;
 end if;
 if cardinality(locales)>30 or exists(select 1 from gestlok_chat_private.wai_v2_comercial_locales b where b.sucursal_id=any(locales) and b.activo and b.hasta>ahora)
 or exists(select 1 from gestlok_chat_private.wai_v2_relevo_turnos t where t.sucursal_id=any(locales) and t.vence_at>ahora) then return null;end if;
 select coalesce(array_agg(equipo_id),'{}') into ids from gestlok_chat_private.wai_v2_relevo_equipos where sucursal_id=any(locales);
 if exists(select 1 from gestlok_chat_private.wai_v2_gateway_comercial_presupuesto p where ((p.clase=v_clase and p.identidad=v_identidad) or (p.clase='equipo' and p.identidad=any(ids))) and (p.dia>dia_utc or p.dia=dia_utc and p.n_dia>0)) then return null;end if;
 return jsonb_build_object('kind',v_clase,'hash',v_hash,'proofHash',p_prueba_hash,'day',dia_utc::text,'issued',floor(extract(epoch from ahora)*1000)::bigint)||case when p_central is null then jsonb_build_object('sucursal',p_sucursal,'equipo',p_equipo) else jsonb_build_object('central',p_central) end;
end$$;
revoke all on function public.gestlok_chat_wai_v2_admin_continuidad_baseline(uuid,uuid,uuid,text,boolean) from public,anon,service_role;
grant execute on function public.gestlok_chat_wai_v2_admin_continuidad_baseline(uuid,uuid,uuid,text,boolean) to authenticated;
commit;
