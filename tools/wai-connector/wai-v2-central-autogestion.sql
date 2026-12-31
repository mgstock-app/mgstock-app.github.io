-- Optional Windows installation: an explicitly prepared central can pair a
-- premium local directly from its portal. No central is started by deploying.
begin;
-- An existing central registration is never replaced. A unique active central
-- can accept a new eligible store, bounded by the existing 30-device capacity.
create or replace function public.gestlok_chat_wai_v2_central_qr_pedir(p_sucursal uuid,p_clave jsonb,p_confirma boolean) returns jsonb language plpgsql security definer set search_path='' as $$
declare h record;c record;b record;v_central uuid;v_equipo uuid;v_instancia uuid;r jsonb;ahora timestamptz:=clock_timestamp();fin timestamptz;
begin
 if auth.uid() is null or coalesce(gestlok_chat_private.wai_portal_nivel(p_sucursal),'')<>'configurar' or p_confirma is distinct from true or not gestlok_chat_private.wai_v2_qr_public_key(p_clave) then return null;end if;
 -- Serialize rare enrollments, not recurring motor traffic.
 perform 1 from gestlok_chat_private.wai_v2_comercial_global where id for update;
 if not gestlok_chat_private.wai_v2_comercial_piloto_apagado() or not exists(select 1 from gestlok_chat_private.wai_v2_gateway_comercial_control where id and autogestion and habilitado) then return null;end if;
 select a.id,regexp_replace(a.numero,'[^0-9]','','g') numero into h from gestlok_chat_private.whatsapp_premium_habilitaciones a join gestlok_chat_private.sucursales s on s.tenant_id=a.tenant_id and s.local_id=a.local_id where s.id=p_sucursal and s.activa and a.habilitada and (select count(*) from gestlok_chat_private.whatsapp_premium_habilitaciones x where x.tenant_id=s.tenant_id and x.local_id=s.local_id and x.habilitada)=1 for update of s;
 if not found or h.numero!~'^[1-9][0-9]{7,14}$' then return null;end if;
 select l.linea_id,l.numero_clave,l.activo,l.hasta into b from gestlok_chat_private.wai_v2_comercial_locales l where l.sucursal_id=p_sucursal for update;
 if found and (b.linea_id<>h.id or b.numero_clave<>h.numero or (b.activo and b.hasta>ahora)) then return null;end if;
 if exists(select 1 from gestlok_chat_private.wai_v2_relevo_turnos where sucursal_id=p_sucursal and vence_at>ahora) then return null;end if;
 if exists(select 1 from gestlok_chat_private.wai_v2_pc_arranques where sucursal_id=p_sucursal and not consumido and hasta>ahora and (modo='manual' or exists(select 1 from gestlok_chat_private.wai_v2_link_requests x where x.orden=wai_v2_pc_arranques.orden and x.estado in ('pendiente','autorizado','qr','confirmado')))) then return null;end if;
 select central_id,equipo_id,instancia,linea_id into c from gestlok_chat_private.wai_v2_comercial_central_locales where sucursal_id=p_sucursal;
 if found then
  v_central:=c.central_id;v_equipo:=c.equipo_id;v_instancia:=c.instancia;
  if c.linea_id<>h.id or not exists(select 1 from gestlok_chat_private.wai_v2_centrales where central_id=v_central and activa) or not exists(select 1 from gestlok_chat_private.wai_v2_relevo_equipos where sucursal_id=p_sucursal and equipo_id=v_equipo and autorizado and not preparado and tipo='central') then return null;end if;
 else
  if (select count(*) from gestlok_chat_private.wai_v2_centrales where activa)<>1 then return null;end if;
  select central_id into v_central from gestlok_chat_private.wai_v2_centrales where activa for update;
  if not found or (select count(*) from gestlok_chat_private.wai_v2_comercial_central_locales where central_id=v_central)>=30 or exists(select 1 from gestlok_chat_private.wai_v2_relevo_equipos where sucursal_id=p_sucursal and tipo='central' and autorizado) then return null;end if;
  v_equipo:=gen_random_uuid();v_instancia:=gen_random_uuid();
  insert into gestlok_chat_private.wai_v2_relevo_lineas(sucursal_id,habilitacion_id,activa) values(p_sucursal,h.id,true) on conflict do nothing;
  if not exists(select 1 from gestlok_chat_private.wai_v2_relevo_lineas where sucursal_id=p_sucursal and habilitacion_id=h.id and activa) then return null;end if;
  if not gestlok_chat_private.wai_v2_comercial_config_local(p_sucursal,h.id,h.numero,false,null) then return null;end if;
  insert into gestlok_chat_private.wai_v2_relevo_equipos(sucursal_id,equipo_id,tipo,token_hash,autorizado,preparado) values(p_sucursal,v_equipo,'central',encode(sha256(convert_to(gen_random_uuid()::text||gen_random_uuid()::text,'UTF8')),'hex'),true,false);
  insert into gestlok_chat_private.wai_v2_comercial_central_locales(central_id,sucursal_id,equipo_id,instancia,linea_id,habilitada,bootstrap_pendiente) values(v_central,p_sucursal,v_equipo,v_instancia,h.id,false,true);
 end if;
 if not exists(select 1 from gestlok_chat_private.wai_v2_relevo_lineas where sucursal_id=p_sucursal and habilitacion_id=h.id and activa) then return null;end if;
 r:=public.gestlok_chat_wai_v2_qr_pedir(p_sucursal,v_equipo,v_instancia,p_clave,true);
 if r is null then return null;end if;
 fin:=to_timestamp((r->>'vence_ms')::double precision/1000);
 insert into gestlok_chat_private.wai_v2_pc_arranques(sucursal_id,equipo_id,instancia,orden,actor,modo,hasta,consumido)
 values(p_sucursal,v_equipo,v_instancia,(r->>'orden')::uuid,auth.uid(),'qr',fin,false)
 on conflict(sucursal_id) do update set equipo_id=excluded.equipo_id,instancia=excluded.instancia,orden=excluded.orden,actor=excluded.actor,modo=excluded.modo,hasta=excluded.hasta,consumido=false;
 return r||jsonb_build_object('sucursal',p_sucursal,'equipo',v_equipo,'instancia',v_instancia);
end$$;
-- Private activation of a prepared, exact central slot; no device or tenant
-- spillover. Existing global emergency switch and rate/byte budgets unchanged.
create or replace function gestlok_chat_private.wai_v2_central_habilitar(p_sucursal uuid,p_equipo uuid,p_instancia uuid) returns boolean language plpgsql volatile set search_path='' as $$
declare g record;b record;ahora timestamptz:=clock_timestamp();fin timestamptz;
begin
 select activo,hasta into g from gestlok_chat_private.wai_v2_comercial_global where id for update;
 if not found or not gestlok_chat_private.wai_v2_comercial_piloto_apagado() or not exists(select 1 from gestlok_chat_private.wai_v2_gateway_comercial_control where id and autogestion and habilitado for share) then return false;end if;
 select l.central_id,l.linea_id,cl.numero_clave,cl.activo,cl.hasta,l.habilitada into b from gestlok_chat_private.wai_v2_comercial_central_locales l join gestlok_chat_private.wai_v2_centrales c on c.central_id=l.central_id and c.activa join gestlok_chat_private.wai_v2_comercial_locales cl on cl.sucursal_id=l.sucursal_id and cl.linea_id=l.linea_id join gestlok_chat_private.wai_v2_relevo_equipos e on e.sucursal_id=l.sucursal_id and e.equipo_id=l.equipo_id join gestlok_chat_private.sucursales s on s.id=l.sucursal_id and s.activa join gestlok_chat_private.whatsapp_premium_habilitaciones h on h.id=l.linea_id and h.tenant_id=s.tenant_id and h.local_id=s.local_id and h.habilitada
 where l.sucursal_id=p_sucursal and l.equipo_id=p_equipo and l.instancia=p_instancia and not l.bootstrap_pendiente and e.autorizado and e.preparado and e.tipo='central' and regexp_replace(h.numero,'[^0-9]','','g')=cl.numero_clave and (select count(*) from gestlok_chat_private.whatsapp_premium_habilitaciones x where x.tenant_id=s.tenant_id and x.local_id=s.local_id and x.habilitada)=1 for update of cl;
 if not found or not exists(select 1 from gestlok_chat_private.wai_v2_relevo_lineas where sucursal_id=p_sucursal and habilitacion_id=b.linea_id and activa) then return false;end if;
 if b.activo and b.hasta>ahora then return b.habilitada and g.activo and g.hasta>ahora;end if;
 if exists(select 1 from gestlok_chat_private.wai_v2_relevo_turnos where sucursal_id=p_sucursal and vence_at>ahora) then return false;end if;
 if g.activo is not true or g.hasta<=ahora then
  update gestlok_chat_private.wai_v2_comercial_locales set activo=false,desde=null,hasta=null,epoca=gen_random_uuid() where activo and sucursal_id<>p_sucursal;
  update gestlok_chat_private.wai_v2_comercial_central_locales set habilitada=false where habilitada;
  fin:=ahora+interval '24 hours';if not gestlok_chat_private.wai_v2_comercial_config_global(true,fin) then raise exception 'Servicio no habilitado';end if;
 else fin:=g.hasta;end if;
 if fin<=ahora+interval '1 minute' then return false;end if;
 if not gestlok_chat_private.wai_v2_comercial_config_local(p_sucursal,b.linea_id,b.numero_clave,true,fin) then raise exception 'Local no habilitado';end if;
 update gestlok_chat_private.wai_v2_comercial_central_locales set habilitada=true where sucursal_id=p_sucursal and central_id=b.central_id and equipo_id=p_equipo and instancia=p_instancia;
 return found;
end$$;
create or replace function public.gestlok_chat_wai_v2_central_encender(p_sucursal uuid,p_confirma boolean) returns boolean language plpgsql security definer set search_path='' as $$
declare c record;begin
 if auth.uid() is null or coalesce(gestlok_chat_private.wai_portal_nivel(p_sucursal),'')<>'configurar' or p_confirma is distinct from true then return false;end if;
 select equipo_id,instancia into c from gestlok_chat_private.wai_v2_comercial_central_locales where sucursal_id=p_sucursal;if not found then return false;end if;
 return gestlok_chat_private.wai_v2_central_habilitar(p_sucursal,c.equipo_id,c.instancia);
end$$;
revoke all on function gestlok_chat_private.wai_v2_central_habilitar(uuid,uuid,uuid) from public,anon,authenticated;
revoke all on function public.gestlok_chat_wai_v2_central_qr_pedir(uuid,jsonb,boolean),public.gestlok_chat_wai_v2_central_encender(uuid,boolean) from public,anon;
grant execute on function public.gestlok_chat_wai_v2_central_qr_pedir(uuid,jsonb,boolean),public.gestlok_chat_wai_v2_central_encender(uuid,boolean) to authenticated;
create or replace function public.gestlok_chat_wai_v2_gateway_parear(p_sucursal uuid,p_linea uuid,p_equipo uuid,p_instancia uuid,p_token text,p_accion text,p_orden uuid,p_numero text default null,p_sobre jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r gestlok_chat_private.wai_v2_link_requests%rowtype;esperado text;ahora timestamptz:=clock_timestamp();
begin
 if p_accion='activar' then if p_numero is not null or p_sobre is not null then return null;end if;return gestlok_chat_private.wai_v2_pc_arrancar(p_sucursal,p_linea,p_equipo,p_instancia,p_token,p_orden);end if;
 if p_accion='confirmar' then perform 1 from gestlok_chat_private.wai_v2_comercial_global where id for update;end if;
 if p_accion not in ('solicitar','publicar','confirmar','cancelar') or p_token is null or p_token!~'^[a-f0-9]{64}$' or p_orden is null or not gestlok_chat_private.wai_v2_comercial_piloto_apagado() then return null;end if;
 select l.numero_clave into esperado from gestlok_chat_private.wai_v2_comercial_locales l where l.sucursal_id=p_sucursal and l.linea_id=p_linea and not(l.activo and l.hasta>ahora) for update;if not found then return null;end if;
 perform 1 from gestlok_chat_private.wai_v2_relevo_lineas where sucursal_id=p_sucursal and habilitacion_id=p_linea for update;if not found then return null;end if;
 if exists(select 1 from gestlok_chat_private.wai_v2_relevo_turnos where sucursal_id=p_sucursal and vence_at>ahora) then return null;end if;
 if not exists(select 1 from gestlok_chat_private.wai_v2_relevo_equipos where sucursal_id=p_sucursal and equipo_id=p_equipo and autorizado and not preparado and token_hash=encode(sha256(convert_to(p_token,'UTF8')),'hex')) then return null;end if;
 select * into r from gestlok_chat_private.wai_v2_link_requests where sucursal_id=p_sucursal and equipo_id=p_equipo and instancia=p_instancia and orden=p_orden and hasta>ahora and estado in ('pendiente','autorizado','qr') for update;if not found then return null;end if;
 if p_accion='solicitar' then
  if r.estado<>'pendiente' or p_numero is not null or p_sobre is not null then return null;end if;
  update gestlok_chat_private.wai_v2_link_requests set estado='autorizado' where orden=r.orden;
  return jsonb_build_object('estado','autorizado','orden',r.orden,'numero',esperado,'clave_publica',r.clave_publica,'vence_ms',floor(extract(epoch from r.hasta)*1000)::bigint);
 elsif p_accion='publicar' then
  -- Encrypted hybrid envelope only: 256-byte wrapped AES key, 12-byte IV, bounded ciphertext.
  if r.estado not in ('autorizado','qr') or r.revisiones>=5 or p_numero is not null or jsonb_typeof(p_sobre) is distinct from 'object' or octet_length(p_sobre::text)>4096 or (length(coalesce(p_sobre->>'clave','')) not between 342 and 344 or p_sobre->>'clave'!~'^[A-Za-z0-9_-]+$') or p_sobre->>'iv'!~'^[A-Za-z0-9_-]{16}$' or (length(coalesce(p_sobre->>'cifrado','')) not between 24 and 3500 or p_sobre->>'cifrado'!~'^[A-Za-z0-9_-]+$') or p_sobre<>jsonb_build_object('clave',p_sobre->>'clave','iv',p_sobre->>'iv','cifrado',p_sobre->>'cifrado') then return null;end if;
  update gestlok_chat_private.wai_v2_link_requests set estado='qr',sobre=p_sobre,revisiones=revisiones+1 where orden=r.orden;
  return jsonb_build_object('estado','qr');
 elsif p_accion='confirmar' then
  if r.estado<>'qr' or p_numero is distinct from esperado or p_sobre is not null then return null;end if;
  update gestlok_chat_private.wai_v2_relevo_equipos set preparado=true where sucursal_id=p_sucursal and equipo_id=p_equipo;
  update gestlok_chat_private.wai_v2_link_requests set estado='confirmado',sobre=null where orden=r.orden;
  -- Only a new portal central-QR request authorizes automatic activation.
  -- Existing manual/PC pairing stays unchanged; QR proof was validated above.
  if exists(select 1 from gestlok_chat_private.wai_v2_pc_arranques a join gestlok_chat_private.wai_v2_comercial_central_locales l on l.sucursal_id=a.sucursal_id and l.equipo_id=a.equipo_id and l.instancia=a.instancia where a.sucursal_id=p_sucursal and a.equipo_id=p_equipo and a.instancia=p_instancia and a.orden=p_orden and a.actor=r.actor and a.modo='qr' and a.hasta>ahora and not a.consumido) then
   begin
    if gestlok_chat_private.wai_v2_central_habilitar(p_sucursal,p_equipo,p_instancia) then update gestlok_chat_private.wai_v2_pc_arranques set consumido=true where orden=p_orden;end if;
   exception when others then null;end;
  end if;
  return jsonb_build_object('estado','confirmado');
 end if;
 if p_numero is not null or p_sobre is not null then return null;end if;
 update gestlok_chat_private.wai_v2_link_requests set estado='cancelado',sobre=null where orden=r.orden;
 return jsonb_build_object('estado','cancelado');
end$$;
create or replace function public.gestlok_chat_wai_v2_locales(p_slug text default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare filas jsonb;begin
 if auth.uid() is null or(p_slug is not null and(p_slug!~'^[a-z0-9]+(-[a-z0-9]+)*$' or length(p_slug)>60))then return null;end if;
 select coalesce(jsonb_agg(to_jsonb(q) order by q.slug),'[]'::jsonb) into filas from(
 select s.id,s.slug,s.nombre,gestlok_chat_private.wai_portal_nivel(s.id) nivel,l.central_id central,l.equipo_id equipo,l.instancia,coalesce(e.preparado,false) or coalesce(pe.preparado,false) preparado,
 coalesce(b.activo and b.hasta>now() and exists(select 1 from gestlok_chat_private.wai_v2_comercial_global g where g.id and g.activo and g.hasta>now()),false) activo,coalesce(e.autorizado,false) autorizado,pc.equipo_id pc_equipo,pc.instancia pc_instancia,pe.preparado pc_preparado,coalesce(e.preparado,false) central_preparado,
 (exists(select 1 from gestlok_chat_private.wai_v2_gateway_comercial_control g where g.id and g.habilitado and g.autogestion) and (case when l.central_id is not null then exists(select 1 from gestlok_chat_private.wai_v2_centrales c where c.central_id=l.central_id and c.activa) else (select count(*) from gestlok_chat_private.wai_v2_centrales where activa)=1 end)) central_disponible
 from gestlok_chat_private.sucursales s join gestlok_chat_private.whatsapp_premium_habilitaciones h on h.tenant_id=s.tenant_id and h.local_id=s.local_id and h.habilitada
 left join gestlok_chat_private.wai_v2_comercial_central_locales l on l.sucursal_id=s.id left join gestlok_chat_private.wai_v2_comercial_locales b on b.sucursal_id=s.id left join gestlok_chat_private.wai_v2_relevo_equipos e on e.sucursal_id=s.id and e.equipo_id=l.equipo_id
 left join gestlok_chat_private.wai_v2_comercial_pc pc on pc.sucursal_id=s.id left join gestlok_chat_private.wai_v2_relevo_equipos pe on pe.sucursal_id=s.id and pe.equipo_id=pc.equipo_id
 where s.activa and (select count(*) from gestlok_chat_private.whatsapp_premium_habilitaciones hx where hx.tenant_id=s.tenant_id and hx.local_id=s.local_id and hx.habilitada)=1 and(p_slug is null or s.slug=p_slug) and gestlok_chat_private.wai_portal_nivel(s.id) in ('gestionar','configurar') order by s.slug limit 30)q;
 return jsonb_build_object('locales',filas,'administradora',gestlok_chat_private.wai_v2_admin_ok(),'autogestion',coalesce((select autogestion from gestlok_chat_private.wai_v2_gateway_comercial_control where id),false));
end$$;
revoke all on function public.gestlok_chat_wai_v2_gateway_parear(uuid,uuid,uuid,uuid,text,text,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.gestlok_chat_wai_v2_gateway_parear(uuid,uuid,uuid,uuid,text,text,uuid,text,jsonb) to service_role;
commit;
