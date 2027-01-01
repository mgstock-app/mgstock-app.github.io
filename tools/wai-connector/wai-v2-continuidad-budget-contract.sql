-- DRAFT monotonic reservation correction. No changed cap or authorization.
begin;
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
  if p_sucursal is null or p_equipo is null or not exists(select 1 from gestlok_chat_private.wai_v2_relevo_equipos e where e.sucursal_id=p_sucursal and e.equipo_id=p_equipo and e.token_hash=h and(e.autorizado or(p_control and exists(select 1 from gestlok_chat_private.wai_v2_dispositivo_retiro r where r.sucursal_id=e.sucursal_id and r.equipo_id=e.equipo_id and r.estado='solicitado')))) then return false;end if;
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
commit;
