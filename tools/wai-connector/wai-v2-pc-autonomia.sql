-- Independent PC enrollment. No central, no commercial activation. Only a configuring
-- user of the exact enabled local can enroll or renew their own PC.
begin;
create or replace function public.gestlok_chat_wai_v2_pc_registrar_local(p_sucursal uuid,p_equipo uuid,p_instancia uuid,p_hash text,p_confirma boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare h record; numero text; b record;
begin
 if auth.uid() is null or coalesce(gestlok_chat_private.wai_portal_nivel(p_sucursal),'')<>'configurar' or p_confirma is distinct from true or p_sucursal is null or p_equipo is null or p_instancia is null or p_hash is null or p_hash!~'^[a-f0-9]{64}$' then return null;end if;
 if not gestlok_chat_private.wai_v2_comercial_piloto_apagado() then return null;end if;
 perform 1 from gestlok_chat_private.wai_v2_comercial_global where id for share;
 select a.id,a.numero into h from gestlok_chat_private.whatsapp_premium_habilitaciones a
 join gestlok_chat_private.sucursales s on s.tenant_id=a.tenant_id and s.local_id=a.local_id
 where s.id=p_sucursal and s.activa and a.habilitada and (select count(*) from gestlok_chat_private.whatsapp_premium_habilitaciones x where x.tenant_id=s.tenant_id and x.local_id=s.local_id and x.habilitada)=1 for update of s;
 if not found then return null;end if;
 numero:=regexp_replace(h.numero,'[^0-9]','','g');if numero!~'^[1-9][0-9]{7,14}$' then return null;end if;
 select l.linea_id,l.numero_clave,l.activo,l.hasta into b from gestlok_chat_private.wai_v2_comercial_locales l where l.sucursal_id=p_sucursal for update;
 if found and (b.linea_id<>h.id or b.numero_clave<>numero or (b.activo and b.hasta>clock_timestamp())) then return null;end if;
 insert into gestlok_chat_private.wai_v2_relevo_lineas(sucursal_id,habilitacion_id,activa) values(p_sucursal,h.id,true) on conflict do nothing;
 perform 1 from gestlok_chat_private.wai_v2_relevo_lineas where sucursal_id=p_sucursal and habilitacion_id=h.id for update;if not found then return null;end if;
 if exists(select 1 from gestlok_chat_private.wai_v2_relevo_turnos where sucursal_id=p_sucursal and vence_at>clock_timestamp()) then return null;end if;
 if exists(select 1 from gestlok_chat_private.wai_v2_comercial_pc where sucursal_id=p_sucursal and (equipo_id<>p_equipo or instancia<>p_instancia)) then return null;end if;
 if exists(select 1 from gestlok_chat_private.wai_v2_relevo_equipos where sucursal_id=p_sucursal and tipo='pc' and autorizado and equipo_id<>p_equipo) then return null;end if;
 if not exists(select 1 from gestlok_chat_private.wai_v2_comercial_locales where sucursal_id=p_sucursal) and not gestlok_chat_private.wai_v2_comercial_config_local(p_sucursal,h.id,numero,false,null) then return null;end if;
 insert into gestlok_chat_private.wai_v2_relevo_equipos(sucursal_id,equipo_id,tipo,token_hash,autorizado,preparado) values(p_sucursal,p_equipo,'pc',p_hash,true,false) on conflict do nothing;
 if not exists(select 1 from gestlok_chat_private.wai_v2_relevo_equipos where sucursal_id=p_sucursal and equipo_id=p_equipo and tipo='pc' and autorizado and token_hash=p_hash) then return null;end if;
 insert into gestlok_chat_private.wai_v2_comercial_pc values(p_sucursal,p_equipo,p_instancia) on conflict do nothing;
 return jsonb_build_object('sucursal',p_sucursal,'linea',h.id,'equipo',p_equipo,'instancia',p_instancia,'number',numero,'registrado',true);
end$$;
create or replace function public.gestlok_chat_wai_v2_pc_ticket_local(p_sucursal uuid,p_equipo uuid,p_instancia uuid,p_hash text)
-- VOLATILE forces a writable PostgREST transaction for the fail-closed FOR SHARE guard.
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare r record;
begin
 if auth.uid() is null or coalesce(gestlok_chat_private.wai_portal_nivel(p_sucursal),'')<>'configurar' or p_hash is null or p_hash!~'^[a-f0-9]{64}$' then return null;end if;
 if not gestlok_chat_private.wai_v2_comercial_piloto_apagado() then return null;end if;
 select b.linea_id,b.numero_clave into r from gestlok_chat_private.wai_v2_comercial_pc pc
 join gestlok_chat_private.wai_v2_relevo_equipos e on e.sucursal_id=pc.sucursal_id and e.equipo_id=pc.equipo_id
 join gestlok_chat_private.wai_v2_comercial_locales b on b.sucursal_id=pc.sucursal_id
 join gestlok_chat_private.sucursales s on s.id=b.sucursal_id and s.activa
 join gestlok_chat_private.whatsapp_premium_habilitaciones h on h.id=b.linea_id and h.tenant_id=s.tenant_id and h.local_id=s.local_id and h.habilitada
 where pc.sucursal_id=p_sucursal and pc.equipo_id=p_equipo and pc.instancia=p_instancia
 and e.tipo='pc' and e.autorizado and e.token_hash=p_hash and regexp_replace(h.numero,'[^0-9]','','g')=b.numero_clave
 and (select count(*) from gestlok_chat_private.whatsapp_premium_habilitaciones x where x.tenant_id=s.tenant_id and x.local_id=s.local_id and x.habilitada)=1
 and not (b.activo and b.hasta>now());
 if not found then return null;end if;
 return jsonb_build_object('kind','equipo','sucursal',p_sucursal,'equipo',p_equipo,'hash',p_hash);
end$$;
revoke all on function public.gestlok_chat_wai_v2_pc_registrar_local(uuid,uuid,uuid,text,boolean),public.gestlok_chat_wai_v2_pc_ticket_local(uuid,uuid,uuid,text) from public,anon;
grant execute on function public.gestlok_chat_wai_v2_pc_registrar_local(uuid,uuid,uuid,text,boolean),public.gestlok_chat_wai_v2_pc_ticket_local(uuid,uuid,uuid,text) to authenticated;
commit;
