-- Permitir la aceptación explícita a una cuenta WAI administrada, únicamente de su local.
create or replace function public.gestlok_chat_wai_riesgo(p_sucursal uuid,p_accion text default 'estado')
returns jsonb language plpgsql security definer set search_path='' as $$
declare n text; puede boolean; r gestlok_chat_private.wai_riesgo_aceptado;
begin
 if auth.uid() is null then raise exception 'Iniciá sesión en GESTLOK' using errcode='42501';end if;
 n=gestlok_chat_private.wai_portal_nivel(p_sucursal);
 if n is null then raise exception 'Sin acceso a este local' using errcode='42501';end if;
 -- Un dueño, la administradora o el usuario WAI explícitamente habilitado para esta sucursal.
 -- Los gerentes históricos sin una cuenta administrada siguen sin poder aceptar.
 puede=n='configurar' and (gestlok_chat_private.es_creadora_chat() or coalesce(public.mi_rol(),'')='dueno');
 if not puede and n='configurar' and to_regclass('gestlok_chat_private.local_accounts') is not null then
  select exists(select 1 from gestlok_chat_private.local_accounts a
   where a.user_id=auth.uid() and a.sucursal_id=p_sucursal and a.plan='wai' and a.enabled) into puede;
 end if;
 if p_accion='aceptar' then
  if not puede then raise exception 'Solo el dueño, la administración o la cuenta WAI habilitada para este local pueden aceptar' using errcode='42501';end if;
  insert into gestlok_chat_private.wai_riesgo_aceptado(sucursal_id,aceptado_por,version)
  values(p_sucursal,auth.uid(),'2026-11-28') on conflict(sucursal_id) do nothing;
 elsif p_accion is distinct from 'estado' then raise exception 'Acción inválida' using errcode='22023';
 end if;
 select * into r from gestlok_chat_private.wai_riesgo_aceptado where sucursal_id=p_sucursal;
 return jsonb_build_object('aceptado',r.sucursal_id is not null,'aceptado_at',r.aceptado_at,'puede_aceptar',puede,'version','2026-11-28');
end$$;
revoke all on function public.gestlok_chat_wai_riesgo(uuid,text) from public,anon;
grant execute on function public.gestlok_chat_wai_riesgo(uuid,text) to authenticated;
