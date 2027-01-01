-- DRAFT isolated SQL wrapper; old RPC untouched. Only verified Edge service role
-- may call. No application/deployment until all scope and concurrency tests pass.
begin;
create or replace function public.gestlok_chat_wai_v2_gateway_central_continuidad(p_central uuid,p_token text,p_version bigint,p_solicitudes jsonb,p_permiso uuid,p_epoca uuid,p_prueba text,p_ticket_hasta timestamptz,p_cred_hasta timestamptz)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare v bigint;reg jsonb;negocio boolean;controles jsonb:='{}'::jsonb;aceptadas jsonb:='[]'::jsonb;q jsonb;denegadas jsonb:='{}'::jsonb;renovacion jsonb;calendario jsonb;
begin
 if p_solicitudes is null or jsonb_typeof(p_solicitudes) is distinct from 'array' or jsonb_array_length(p_solicitudes)>30 or octet_length(p_solicitudes::text)>24000 then return null;end if;
 renovacion:=gestlok_chat_private.wai_v2_continuidad_renovar(p_permiso,p_epoca,p_central,null,null,p_token,p_prueba,p_ticket_hasta,p_cred_hasta);
 if renovacion is null then
  -- Denied renewal, original ticket only. Exactly one normal reservation.
  if not gestlok_chat_private.wai_v2_gateway_comercial_reservar(p_central,null,null,p_token,true) then return null;end if;
 elsif renovacion->>'reservado' is distinct from 'true' then return null;end if;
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
 select jsonb_build_object('dia',dia::text,'servidor_ms',floor(extract(epoch from clock_timestamp())*1000)::bigint) into calendario from gestlok_chat_private.wai_v2_gateway_comercial_presupuesto where clase='central' and identidad=p_central;
 return jsonb_build_object('registro',reg,'controles',controles||denegadas,'renovacion',renovacion,'calendario',calendario);
end$$;
create or replace function public.gestlok_chat_wai_v2_gateway_equipo_continuidad(p_solicitudes jsonb,p_permiso uuid,p_epoca uuid,p_prueba text,p_ticket_hasta timestamptz,p_cred_hasta timestamptz)
returns jsonb language plpgsql security definer set search_path='' as $$
declare q jsonb;renovacion jsonb;controles jsonb;calendario jsonb;
begin
 if p_solicitudes is null or jsonb_typeof(p_solicitudes) is distinct from 'array' or jsonb_array_length(p_solicitudes)<>1 or octet_length(p_solicitudes::text)>2000 then return null;end if;
 q:=p_solicitudes->0;if coalesce(q->>'sucursal','')!~'^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$' or coalesce(q->>'equipo','')!~'^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$' then return null;end if;
 renovacion:=gestlok_chat_private.wai_v2_continuidad_renovar(p_permiso,p_epoca,null,(q->>'sucursal')::uuid,(q->>'equipo')::uuid,q->>'token',p_prueba,p_ticket_hasta,p_cred_hasta);
 if renovacion is null then
  if not gestlok_chat_private.wai_v2_gateway_comercial_reservar(null,(q->>'sucursal')::uuid,(q->>'equipo')::uuid,q->>'token',true) then return null;end if;
 elsif renovacion->>'reservado' is distinct from 'true' then return null;end if;
 controles:=gestlok_chat_private.wai_v2_dispositivo_control_lote(p_solicitudes);if controles is null then return null;end if;select jsonb_build_object('dia',dia::text,'servidor_ms',floor(extract(epoch from clock_timestamp())*1000)::bigint) into calendario from gestlok_chat_private.wai_v2_gateway_comercial_presupuesto where clase='equipo' and identidad=(q->>'equipo')::uuid;return jsonb_build_object('controles',controles,'renovacion',renovacion,'calendario',calendario);
end$$;
revoke all on function public.gestlok_chat_wai_v2_gateway_central_continuidad(uuid,text,bigint,jsonb,uuid,uuid,text,timestamptz,timestamptz),public.gestlok_chat_wai_v2_gateway_equipo_continuidad(jsonb,uuid,uuid,text,timestamptz,timestamptz) from public,anon,authenticated;
grant execute on function public.gestlok_chat_wai_v2_gateway_central_continuidad(uuid,text,bigint,jsonb,uuid,uuid,text,timestamptz,timestamptz),public.gestlok_chat_wai_v2_gateway_equipo_continuidad(jsonb,uuid,uuid,text,timestamptz,timestamptz) to service_role;
commit;
