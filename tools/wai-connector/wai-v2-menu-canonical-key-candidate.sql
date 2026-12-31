-- Narrow patch: manual menu only. Preserve existing permissions, roles, scope, controls and dedup.
begin;
create or replace function public.gestlok_chat_wai_v2_enviar_menu(p_sucursal uuid,p_clave text,p_evento text,p_confirma boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare c gestlok_chat_private.wai_v2_contactos%rowtype;conf jsonb;eg uuid;el uuid;n int;ahora timestamptz:=clock_timestamp();
begin
 if auth.uid() is null or coalesce(gestlok_chat_private.wai_portal_nivel(p_sucursal),'') not in ('gestionar','configurar') or p_confirma is distinct from true
 or coalesce(p_evento,'')!~'^[a-f0-9]{64}$' or coalesce(p_clave,'')!~'^(AR:[0-9]{10}|[+][1-9][0-9]{7,14}|[0-9]{8,18})$' then return null;end if;
 eg:=gestlok_chat_private.wai_v2_comercial_epoca();if eg is null then return null;end if;
 select epoca into el from gestlok_chat_private.wai_v2_comercial_locales where sucursal_id=p_sucursal and activo and desde<=ahora and hasta>ahora for share;
 if not found then return null;end if;
 select * into c from gestlok_chat_private.wai_v2_contactos where sucursal_id=p_sucursal and clave=p_clave for update;
 if not found or gestlok_chat_private.wai_v2_excluido(p_sucursal,c.telefono) then return null;end if;
 conf:=gestlok_chat_private.wai_v2_menu_responder(p_sucursal,'inicio');if conf is null then return null;end if;
 insert into gestlok_chat_private.wai_v2_comercial_trabajos(sucursal_id,evento,tipo,destino,texto,epoca_global,epoca_local,vence_at,menu_consulta)
 values(p_sucursal,p_evento,'texto',c.telefono,conf->>'texto',eg,el,ahora+interval '5 minutes','inicio') on conflict do nothing;
 get diagnostics n=row_count;
 if n<>1 then return jsonb_build_object('ok',true,'duplicado',true);end if;
 update gestlok_chat_private.wai_v2_contactos set manual=false,pendiente=false,bienvenida_at=ahora,actualizado_at=ahora where sucursal_id=p_sucursal and clave=p_clave;
 return jsonb_build_object('ok',true,'duplicado',false);
end$$;
revoke all on function public.gestlok_chat_wai_v2_enviar_menu(uuid,text,text,boolean) from public,anon;
grant execute on function public.gestlok_chat_wai_v2_enviar_menu(uuid,text,text,boolean) to authenticated;
commit;
