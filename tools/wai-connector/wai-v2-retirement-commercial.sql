-- Explicit administrator action only, one installed PC for the chosen branch.
begin;
create or replace function public.gestlok_chat_wai_v2_admin_pc_estado(p_sucursal uuid,p_equipo uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare r record;begin
 if not gestlok_chat_private.wai_v2_admin_ok() then return null;end if;
 select e.autorizado,e.preparado,o.accion,o.estado,o.orden into r
 from gestlok_chat_private.wai_v2_comercial_pc p
 join gestlok_chat_private.wai_v2_relevo_equipos e on e.sucursal_id=p.sucursal_id and e.equipo_id=p.equipo_id and e.tipo='pc'
 left join gestlok_chat_private.wai_v2_dispositivo_retiro o on o.sucursal_id=e.sucursal_id and o.equipo_id=e.equipo_id
 where p.sucursal_id=p_sucursal and p.equipo_id=p_equipo;
 if not found then return null;end if;
 return jsonb_build_object('sucursal',p_sucursal,'equipo',p_equipo,'autorizado',r.autorizado,'preparado',r.preparado,'accion',r.accion,'orden',r.orden,'estado',coalesce(r.estado,case when r.autorizado then 'autorizado' else 'revocado' end));
end$$;
create or replace function public.gestlok_chat_wai_v2_admin_pc_retirar(p_sucursal uuid,p_equipo uuid,p_orden uuid,p_accion text,p_confirma boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r jsonb;begin
 if not gestlok_chat_private.wai_v2_admin_ok() or p_confirma is distinct from true or p_accion not in ('apagar','desinstalar') then return null;end if;
 if not exists(select 1 from gestlok_chat_private.wai_v2_comercial_pc p where p.sucursal_id=p_sucursal and p.equipo_id=p_equipo) then return null;end if;
 r:=gestlok_chat_private.wai_v2_dispositivo_solicitar(p_sucursal,p_equipo,p_orden,auth.uid(),p_accion,true);
 if r is null then return null;end if;
 return r||jsonb_build_object('sucursal',p_sucursal,'equipo',p_equipo);
end$$;
revoke all on function public.gestlok_chat_wai_v2_admin_pc_estado(uuid,uuid),public.gestlok_chat_wai_v2_admin_pc_retirar(uuid,uuid,uuid,text,boolean) from public,anon;
grant execute on function public.gestlok_chat_wai_v2_admin_pc_estado(uuid,uuid),public.gestlok_chat_wai_v2_admin_pc_retirar(uuid,uuid,uuid,text,boolean) to authenticated;
commit;
