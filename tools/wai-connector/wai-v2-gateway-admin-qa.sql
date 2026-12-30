-- DRAFT QA ONLY. Admin/user calls use their existing JWT, never the service key.
-- Every mutation rechecks actual project permission helpers, exact test scope and fixture.
begin;
create or replace function gestlok_chat_private.wai_v2_gateway_admin_qa_permiso(p_sucursal uuid,p_equipo uuid,p_accion text)
returns boolean language plpgsql security definer set search_path='' as $$
declare u uuid;
begin
 u:=auth.uid();
 if u is null or p_sucursal is null or p_accion is null then return false;end if;
 if not exists(select 1 from gestlok_chat_private.wai_v2_gateway_qa g where g.id and g.sucursal_id=p_sucursal and g.desde<=clock_timestamp() and g.hasta>clock_timestamp()) then return false;end if;
 if p_accion in ('apagar','desinstalar') then
  if p_equipo is null or gestlok_chat_private.es_creadora_chat() is distinct from true then return false;end if;
  if gestlok_platform.require_admin() is distinct from u then return false;end if;
  return exists(select 1 from gestlok_chat_private.wai_v2_gateway_qa where id and sucursal_id=p_sucursal and equipo_id=p_equipo);
 end if;
 if p_accion in ('aviso_retira','publicidad') then
  if not (coalesce(gestlok_chat_private.es_creadora_chat(),false) or coalesce(gestlok_chat_private.nivel(p_sucursal) in ('configurar','gestionar'),false)
   or coalesce(gestlok_chat_private.wai_portal_nivel(p_sucursal) in ('configurar','gestionar'),false)) then return false;end if;
  return exists(select 1 from gestlok_chat_private.wai_v2_policy_qa_manual where sucursal_id=p_sucursal and actor=u);
 end if;
 return false;
end$$;
revoke all on function gestlok_chat_private.wai_v2_gateway_admin_qa_permiso(uuid,uuid,text) from public,anon,authenticated;
create or replace function public.gestlok_chat_wai_v2_qa_admin_permiso(p_sucursal uuid,p_equipo uuid,p_accion text)
returns boolean language sql security definer set search_path='' as $$
 select gestlok_chat_private.wai_v2_gateway_admin_qa_permiso(p_sucursal,p_equipo,p_accion)
$$;
revoke all on function public.gestlok_chat_wai_v2_qa_admin_permiso(uuid,uuid,text) from public,anon;
grant execute on function public.gestlok_chat_wai_v2_qa_admin_permiso(uuid,uuid,text) to authenticated;
create or replace function public.gestlok_chat_wai_v2_qa_admin_retirar(p_sucursal uuid,p_equipo uuid,p_orden uuid,p_accion text,p_confirma boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if p_confirma is distinct from true or not gestlok_chat_private.wai_v2_gateway_admin_qa_permiso(p_sucursal,p_equipo,p_accion) then return null;end if;
 return gestlok_chat_private.wai_v2_dispositivo_solicitar(p_sucursal,p_equipo,p_orden,auth.uid(),p_accion,p_confirma);
end$$;
revoke all on function public.gestlok_chat_wai_v2_qa_admin_retirar(uuid,uuid,uuid,text,boolean) from public,anon;
grant execute on function public.gestlok_chat_wai_v2_qa_admin_retirar(uuid,uuid,uuid,text,boolean) to authenticated;
create or replace function public.gestlok_chat_wai_v2_qa_admin_manual(p_sucursal uuid,p_evento text,p_contacto text,p_tipo text,p_confirma boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if p_confirma is distinct from true or not gestlok_chat_private.wai_v2_gateway_admin_qa_permiso(p_sucursal,null,p_tipo) then return null;end if;
 return gestlok_chat_private.wai_v2_producer_qa_manual(p_sucursal,auth.uid(),p_evento,p_contacto,p_tipo);
end$$;
revoke all on function public.gestlok_chat_wai_v2_qa_admin_manual(uuid,text,text,text,boolean) from public,anon;
grant execute on function public.gestlok_chat_wai_v2_qa_admin_manual(uuid,text,text,text,boolean) to authenticated;
commit;
