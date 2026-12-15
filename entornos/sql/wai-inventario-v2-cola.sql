-- Inventory v2: retain consent/line/revision checks, prioritize queued work and keep a bounded snapshot.
-- Legacy clients reject the entire list above 30; return a compatible window without cancelling grants.
create or replace function public.gestlok_chat_wai_ensayos_autorizados_v2(p_id uuid,p_clave text,p_revision uuid,p_activo boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $f$
declare w gestlok_chat_private.wai_sesiones; grants jsonb;
begin
 if p_clave is null or p_clave !~ '^[a-f0-9]{64}$' or not coalesce((select habilitado from gestlok_chat_private.wai_piloto_entorno where id),false) then return null;end if;
 select x.* into w from gestlok_chat_private.wai_sesiones x join gestlok_chat_private.whatsapp_premium_habilitaciones h on h.id=x.habilitacion_id and h.habilitada
 where x.habilitacion_id=p_id and x.clave_hash=encode(sha256(convert_to(p_clave,'UTF8')),'hex') and x.revision=p_revision and (not coalesce(p_activo,false) or x.senal_at>=h.actualizada_at);
 if not found then return null;end if;
 if w.central_instancia is not null and not gestlok_chat_private.wai_turno_vigente(p_id,w.central_instancia) then return null;end if;
 if p_activo then
  if w.estado<>'conectado' or w.senal_at<=now()-interval '30 seconds' or w.wa_verificada_at<=now()-interval '35 seconds' or w.senal_at is null or w.wa_verificada_at is null then return null;end if;
  update gestlok_chat_private.wai_sesiones set multi_at=now(),multi_revision=p_revision where habilitacion_id=p_id and revision=p_revision;
 end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'tester',p.tester,'vence_at',p.vence_at,'creado_at',p.creado_at,'hora_servidor',clock_timestamp()) order by p.trabajo desc,p.creado_at,p.id),'[]'::jsonb)
 into grants from (
  select x.*,exists(select 1 from gestlok_chat_private.wai_mensajes m where m.piloto_id=x.id and m.direccion='salida' and (
   (m.estado='pendiente' and m.cancelada_at is null and m.evento not like 'pedido:%:consulta') or
   (m.accion_estado='pendiente' and m.accion_solicitada_at>now()-interval '60 seconds' and m.interaccion is null and m.wa_id is not null)
  )) as trabajo
  from gestlok_chat_private.wai_pilotos x
  where x.habilitacion_id=p_id and gestlok_chat_private.wai_pedido_consentimiento(x) and (not p_activo or gestlok_chat_private.wai_piloto_vigente(x))
  order by trabajo desc,x.creado_at,x.id limit 200
 ) p;
 return jsonb_build_object('hora_servidor',clock_timestamp(),'ensayos',grants,'recepcion_entrante',gestlok_chat_private.wai_recepcion_activa(p_id));
end$f$;
revoke all on function public.gestlok_chat_wai_ensayos_autorizados_v2(uuid,text,uuid,boolean) from public,anon,authenticated,service_role;
grant execute on function public.gestlok_chat_wai_ensayos_autorizados_v2(uuid,text,uuid,boolean) to anon,authenticated,service_role;

create or replace function public.gestlok_chat_wai_ensayos_autorizados(p_id uuid,p_clave text,p_revision uuid,p_activo boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $f$
declare snapshot jsonb; subset jsonb; max_grants integer;
begin
 snapshot:=public.gestlok_chat_wai_ensayos_autorizados_v2(p_id,p_clave,p_revision,p_activo);
 if snapshot is null then return null;end if;
 max_grants:=case when coalesce((snapshot->>'recepcion_entrante')::boolean,false) then 30 else 5 end;
 if jsonb_array_length(snapshot->'ensayos')<=max_grants then return snapshot;end if;
 select coalesce(jsonb_agg(x.value order by x.ordinality),'[]'::jsonb) into subset
 from jsonb_array_elements(snapshot->'ensayos') with ordinality x(value,ordinality) where x.ordinality<=max_grants;
 return jsonb_set(snapshot,'{ensayos}',subset);
end$f$;
revoke all on function public.gestlok_chat_wai_ensayos_autorizados(uuid,text,uuid,boolean) from public,anon,authenticated,service_role;
grant execute on function public.gestlok_chat_wai_ensayos_autorizados(uuid,text,uuid,boolean) to anon,authenticated,service_role;
