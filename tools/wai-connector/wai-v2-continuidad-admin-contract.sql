-- DRAFT only. No implicit activation and no policy issuance without exact
-- creator/admin authorization + affirmative opt-in + currently active scopes.
begin;
create or replace function public.gestlok_chat_wai_v2_admin_continuidad_emitir(
 p_central uuid,p_sucursal uuid,p_equipo uuid,p_locales uuid[],p_prueba_hash text,p_dias integer,p_confirma boolean,p_solicitud uuid
) returns jsonb language plpgsql security definer set search_path='' as $$
declare g gestlok_chat_private.wai_v2_comercial_global%rowtype;v_actor uuid:=auth.uid();ahora timestamptz;fin timestamptz;v_clase text;v_identidad uuid;v_hash text;v_permiso uuid:=gen_random_uuid();viejo gestlok_chat_private.wai_v2_continuidad_permiso%rowtype;repetido boolean:=false;r record;scope_count int:=0;filas jsonb:='[]';
begin
 if v_actor is null or gestlok_chat_private.wai_v2_admin_ok() is distinct from true or p_confirma is distinct from true
 or p_solicitud is null or p_prueba_hash is null or p_prueba_hash!~'^[a-f0-9]{64}$' or p_dias is null or p_dias not between 1 and 30
 or p_locales is null or cardinality(p_locales) not between 1 and 30
 or cardinality(p_locales)<>(select count(distinct x) from unnest(p_locales) x)
 or (p_central is null and (p_sucursal is null or p_equipo is null or p_locales<>array[p_sucursal]))
 or (p_central is not null and (p_sucursal is not null or p_equipo is not null)) then return null;end if;
 -- Same lock order as renewal: global, explicit principal policy, locals,
 -- line/equipment/assignment and entitlement. No write to activation flags.
 select * into g from gestlok_chat_private.wai_v2_comercial_global where id for update;
 ahora:=clock_timestamp();if not found or not g.activo or g.hasta<=ahora or not gestlok_chat_private.wai_v2_comercial_piloto_apagado()
 or not exists(select 1 from gestlok_chat_private.wai_v2_gateway_comercial_control where id and habilitado) then return null;end if;
 perform 1 from gestlok_chat_private.wai_v2_continuidad_control where id and habilitada for share;if not found then return null;end if;
 v_clase:=case when p_central is null then 'equipo' else 'central' end;v_identidad:=coalesce(p_central,p_equipo);
 select * into viejo from gestlok_chat_private.wai_v2_continuidad_permiso p where p.actor=v_actor and p.solicitud=p_solicitud for update;
 if found then
  if viejo.revocado or viejo.hasta<=ahora or viejo.epoca_global<>g.epoca or viejo.clase<>v_clase or viejo.identidad<>v_identidad or viejo.sucursal is distinct from p_sucursal or viejo.renovacion_hash<>p_prueba_hash or viejo.dias_autorizados<>p_dias
   or (select count(*) from gestlok_chat_private.wai_v2_continuidad_local l where l.permiso=viejo.permiso and l.sucursal=any(p_locales))<>cardinality(p_locales)
   or (select count(*) from gestlok_chat_private.wai_v2_continuidad_local l where l.permiso=viejo.permiso)<>cardinality(p_locales) then return null;end if;
  repetido:=true;v_permiso:=viejo.permiso;
 elsif exists(select 1 from gestlok_chat_private.wai_v2_continuidad_permiso p where p.clase=v_clase and p.identidad=v_identidad and p.sucursal is not distinct from p_sucursal and not p.revocado and p.hasta>ahora) then return null;end if;
 for r in
  select b.sucursal_id,b.linea_id,b.epoca,c.equipo_id central_equipo,c.instancia central_instancia,pc.equipo_id pc_equipo,pc.instancia pc_instancia
  from gestlok_chat_private.wai_v2_comercial_locales b
  join gestlok_chat_private.sucursales s on s.id=b.sucursal_id and s.activa
  join gestlok_chat_private.whatsapp_premium_habilitaciones h on h.id=b.linea_id and h.tenant_id=s.tenant_id and h.local_id=s.local_id and h.habilitada
  join gestlok_chat_private.wai_v2_relevo_lineas l on l.sucursal_id=b.sucursal_id and l.habilitacion_id=b.linea_id and l.activa
  left join gestlok_chat_private.wai_v2_comercial_central_locales c on c.central_id=p_central and c.sucursal_id=b.sucursal_id and c.linea_id=b.linea_id and c.habilitada and not c.bootstrap_pendiente
  left join gestlok_chat_private.wai_v2_comercial_pc pc on p_central is null and pc.sucursal_id=b.sucursal_id and pc.equipo_id=p_equipo
  where regexp_replace(h.numero,'[^0-9]','','g')=b.numero_clave and (select count(*) from gestlok_chat_private.whatsapp_premium_habilitaciones h2 where h2.tenant_id=s.tenant_id and h2.local_id=s.local_id and h2.habilitada)=1 and b.sucursal_id=any(p_locales) and b.activo and b.desde<=ahora and b.hasta>ahora
  order by b.sucursal_id for update of b for share of s,h,l
 loop
  if p_central is not null then
   perform 1 from gestlok_chat_private.wai_v2_comercial_central_locales c join gestlok_chat_private.wai_v2_relevo_equipos e on e.sucursal_id=c.sucursal_id and e.equipo_id=c.equipo_id and e.tipo='central' and e.autorizado and e.preparado
    where c.central_id=p_central and c.sucursal_id=r.sucursal_id and c.linea_id=r.linea_id and c.equipo_id=r.central_equipo and c.instancia=r.central_instancia and c.habilitada and not c.bootstrap_pendiente for share of c,e;
   if not found then return null;end if;
   filas:=filas||jsonb_build_array(jsonb_build_object('sucursal',r.sucursal_id,'linea',r.linea_id,'equipo',r.central_equipo,'instancia',r.central_instancia,'epoca',r.epoca));
  else
   select e.token_hash into v_hash from gestlok_chat_private.wai_v2_comercial_pc pc join gestlok_chat_private.wai_v2_relevo_equipos e on e.sucursal_id=pc.sucursal_id and e.equipo_id=pc.equipo_id and e.tipo='pc' and e.autorizado and e.preparado
    where pc.sucursal_id=p_sucursal and pc.equipo_id=p_equipo and pc.instancia=r.pc_instancia for share of pc,e;
   if not found then return null;end if;
   filas:=filas||jsonb_build_array(jsonb_build_object('sucursal',r.sucursal_id,'linea',r.linea_id,'equipo',r.pc_equipo,'instancia',r.pc_instancia,'epoca',r.epoca));
  end if;
  scope_count:=scope_count+1;
 end loop;
 if scope_count<>cardinality(p_locales) then return null;end if;
 if p_central is not null then select token_hash into v_hash from gestlok_chat_private.wai_v2_centrales where central_id=p_central and activa for share;if not found then return null;end if;end if;
 ahora:=clock_timestamp();
 if g.hasta<=ahora or exists(select 1 from gestlok_chat_private.wai_v2_comercial_locales where sucursal_id=any(p_locales) and hasta<=ahora) then return null;end if;
 -- Floor to millisecond so signed capability expiry and database limit agree.
 if repetido then
  if viejo.token_hash<>v_hash or viejo.hasta<=ahora or exists(select 1 from jsonb_array_elements(filas) x where not exists(
   select 1 from gestlok_chat_private.wai_v2_continuidad_local l where l.permiso=viejo.permiso and l.sucursal=(x->>'sucursal')::uuid and l.linea=(x->>'linea')::uuid and l.equipo=(x->>'equipo')::uuid and l.instancia=(x->>'instancia')::uuid and l.epoca_local=(x->>'epoca')::uuid)) then return null;end if;
  return jsonb_build_object('permiso',viejo.permiso,'kind',v_clase,'epoca',g.epoca,'hash',v_hash,'proofHash',p_prueba_hash,'expires',floor(extract(epoch from viejo.hasta)*1000)::bigint)||case when p_central is null then jsonb_build_object('sucursal',p_sucursal,'equipo',p_equipo) else jsonb_build_object('central',p_central) end;
 end if;
 -- Retire only an expired grant for this exact principal, under the global
 -- lock and AFTER all selected locals have been validated. Preserve history,
 -- actor and reason; never touch activation or budget.
 update gestlok_chat_private.wai_v2_continuidad_permiso p set revocado=true,revocado_at=ahora,revocado_por=v_actor,revocacion_motivo='vencido_reemplazo'
 where p.clase=v_clase and p.identidad=v_identidad and p.sucursal is not distinct from p_sucursal and not p.revocado and p.hasta<=ahora;
 fin:=date_trunc('milliseconds',ahora+make_interval(days=>p_dias));
 insert into gestlok_chat_private.wai_v2_continuidad_permiso(permiso,clase,identidad,sucursal,token_hash,renovacion_hash,actor,epoca_global,desde,hasta,solicitud,dias_autorizados)
 values(v_permiso,v_clase,v_identidad,p_sucursal,v_hash,p_prueba_hash,v_actor,g.epoca,ahora,fin,p_solicitud,p_dias);
 insert into gestlok_chat_private.wai_v2_continuidad_local(permiso,sucursal,linea,equipo,instancia,epoca_local)
 select v_permiso,(x->>'sucursal')::uuid,(x->>'linea')::uuid,(x->>'equipo')::uuid,(x->>'instancia')::uuid,(x->>'epoca')::uuid from jsonb_array_elements(filas)x;
 return jsonb_build_object('permiso',v_permiso,'kind',v_clase,'epoca',g.epoca,'hash',v_hash,'proofHash',p_prueba_hash,'expires',floor(extract(epoch from fin)*1000)::bigint)||case when p_central is null then jsonb_build_object('sucursal',p_sucursal,'equipo',p_equipo) else jsonb_build_object('central',p_central) end;
end$$;
create or replace function public.gestlok_chat_wai_v2_admin_continuidad_revocar(p_permiso uuid,p_confirma boolean)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or gestlok_chat_private.wai_v2_admin_ok() is distinct from true or p_confirma is distinct from true or p_permiso is null then return false;end if;
 -- Revocation stops future extension; never activates, stops or deletes other data.
 update gestlok_chat_private.wai_v2_continuidad_permiso set revocado=true,revocado_at=clock_timestamp(),revocado_por=auth.uid(),revocacion_motivo='manual' where permiso=p_permiso and not revocado;
 if found then return true;end if;return exists(select 1 from gestlok_chat_private.wai_v2_continuidad_permiso where permiso=p_permiso and revocado);
end$$;
create or replace function public.gestlok_chat_wai_v2_admin_continuidad_listar()
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or gestlok_chat_private.wai_v2_admin_ok() is distinct from true then return null;end if;
 return (select coalesce(jsonb_agg(to_jsonb(q) order by q.hasta desc),'[]') from(
 select p.permiso,p.clase,p.identidad,p.sucursal,p.hasta,(select jsonb_agg(l.sucursal order by l.sucursal) from gestlok_chat_private.wai_v2_continuidad_local l where l.permiso=p.permiso) locales
 from gestlok_chat_private.wai_v2_continuidad_permiso p where not p.revocado and p.hasta>now() order by p.hasta desc limit 60)q);
end$$;
revoke all on function public.gestlok_chat_wai_v2_admin_continuidad_emitir(uuid,uuid,uuid,uuid[],text,integer,boolean,uuid),public.gestlok_chat_wai_v2_admin_continuidad_revocar(uuid,boolean),public.gestlok_chat_wai_v2_admin_continuidad_listar() from public,anon,service_role;
grant execute on function public.gestlok_chat_wai_v2_admin_continuidad_emitir(uuid,uuid,uuid,uuid[],text,integer,boolean,uuid),public.gestlok_chat_wai_v2_admin_continuidad_revocar(uuid,boolean),public.gestlok_chat_wai_v2_admin_continuidad_listar() to authenticated;
commit;
