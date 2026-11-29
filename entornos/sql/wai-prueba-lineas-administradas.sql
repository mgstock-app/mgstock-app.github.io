-- SOLO PRUEBA: respetar el modo manual de la línea de ensayo histórica.
-- Las cuentas administradas, en cambio, solo pueden usar su único número activo.
-- Nunca se permite una empresa que no esté identificada expresamente como '(prueba)'.
do $$ begin
 if to_regclass('public.gestlok_tiendas') is not null or to_regclass('gestlok_chat_private.wai_respaldo_turnos') is null then
  raise exception 'Esta reparación corresponde únicamente a Prueba';
 end if;
end $$;
CREATE OR REPLACE FUNCTION gestlok_chat_private.wai_central_lineas()
 RETURNS TABLE(id uuid, numero text, sucursal uuid)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select h.id,h.numero,s.id from gestlok_chat_private.whatsapp_premium_habilitaciones h
 join gestlok_chat_private.sucursales s on s.tenant_id=h.tenant_id and s.local_id=h.local_id
 join gestlok_chat_private.empresas e on e.tenant_id=h.tenant_id and e.habilitada
 join public.docs d on d.tenant_id=h.tenant_id and d.id=h.local_id and d.col='locales'
 left join gestlok_chat_private.wai_recepcion_prueba r on r.habilitacion_id=h.id
 where h.habilitada and e.nombre_publico ilike '%(prueba)%' and (not exists(select 1 from gestlok_chat_private.local_accounts la where la.sucursal_id=s.id) or coalesce(r.activo,false))
 and gestlok_chat_private.wai_rubro_activo(s.id) and gestlok_chat_private.wai_riesgo_ok(s.id)
$function$;
CREATE OR REPLACE FUNCTION public.gestlok_chat_wai_conexiones(p_sucursal uuid DEFAULT NULL::uuid, p_accion text DEFAULT 'listar'::text, p_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare h gestlok_chat_private.whatsapp_premium_habilitaciones%rowtype;
 a boolean := gestlok_chat_private.es_creadora_chat();
 clave text; resultado jsonb;
begin
 if auth.uid() is null then raise exception 'Sin permiso' using errcode='42501'; end if;
 if a then perform gestlok_platform.require_admin();
 elsif p_sucursal is not null and gestlok_chat_private.wai_portal_nivel(p_sucursal) is not null then null;
 else raise exception 'Sin permiso' using errcode='42501'; end if;
 if p_accion is null or p_accion not in ('listar','preparar','rotar_clave','reconectar','qr','revalidar') then raise exception 'Acción inválida' using errcode='22023'; end if;
 if p_accion<>'listar' then
   select x.* into h from gestlok_chat_private.whatsapp_premium_habilitaciones x
    join gestlok_chat_private.sucursales s on s.tenant_id=x.tenant_id and s.local_id=x.local_id
    join gestlok_chat_private.empresas e on e.tenant_id=x.tenant_id and e.habilitada
    join public.docs d on d.tenant_id=x.tenant_id and d.col='locales' and d.id=x.local_id
    where x.id=p_id and x.habilitada and e.nombre_publico ilike '%(prueba)%' and (not exists(select 1 from gestlok_chat_private.local_accounts la where la.sucursal_id=s.id) or exists(select 1 from gestlok_chat_private.wai_recepcion_prueba r where r.habilitacion_id=x.id and r.activo)) and gestlok_chat_private.wai_rubro_activo(s.id) and (p_sucursal is null or s.id=p_sucursal)
    for update of x;
   if not found then raise exception 'Número no habilitado en este local' using errcode='42501'; end if;
   if p_accion in ('preparar','rotar_clave') then
     if exists(select 1 from gestlok_chat_private.wai_servidor_central where id) then raise exception 'El servidor central administra automáticamente las líneas.';end if;
     if not a then raise exception 'Solo administradora' using errcode='42501'; end if;
     if p_accion='preparar' and exists(select 1 from gestlok_chat_private.wai_sesiones where habilitacion_id=h.id) then
       raise exception 'Conector ya preparado; no se reemplaza su clave' using errcode='22023';
     end if;
     clave:=encode(extensions.gen_random_bytes(32),'hex');
     insert into gestlok_chat_private.wai_sesiones(habilitacion_id,clave_hash)
      values(h.id,encode(sha256(convert_to(clave,'UTF8')),'hex'))
      on conflict(habilitacion_id) do update set clave_hash=excluded.clave_hash,revision=gen_random_uuid(),orden='reconectar',solicitada_at=now(),senal_at=null,estado='sin_senal',qr=null,qr_vence=null,wa_verificada_at=null;
     return jsonb_build_object('id',h.id,'clave',clave);
   elsif p_accion='revalidar' then
     if p_sucursal is null or gestlok_chat_private.wai_portal_nivel(p_sucursal) is null then raise exception 'Sin permiso' using errcode='42501'; end if;
     update gestlok_chat_private.wai_sesiones w set revision=gen_random_uuid(),orden='qr_forzado',solicitada_at=now(),estado='reconectando',qr=null,qr_vence=null,wa_verificada_at=null
      where w.habilitacion_id=h.id and w.senal_at>=h.actualizada_at and w.senal_at>now()-interval '90 seconds' and w.solicitada_at<=now()-interval '10 seconds';
     if not found then raise exception 'Conector sin señal o solicitud reciente. Actualizá el estado.' using errcode='22023'; end if;
     update gestlok_chat_private.wai_pilotos set cancelado=true where habilitacion_id=h.id and not cancelado and vence_at>now();
   else
     -- No desconectar una sesión sana para regenerar un QR; no duplicar solicitudes.
     update gestlok_chat_private.wai_sesiones w set revision=gen_random_uuid(),
      orden=p_accion,solicitada_at=now(),estado='reconectando',qr=null,qr_vence=null,wa_verificada_at=null
     where w.habilitacion_id=h.id and w.senal_at>=h.actualizada_at and w.senal_at>now()-interval '90 seconds'
       and (w.estado<>'conectado' or p_accion='reconectar' and w.senal_at<=now()-interval '45 seconds')
       and w.solicitada_at<=now()-interval '10 seconds';
     if not found then raise exception 'Conector sin señal, recuperándose o ya conectado. Actualizá el estado.' using errcode='22023'; end if;
   end if;
 end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',x.id,'numero',x.numero,'empresa',e.nombre_publico,'local',coalesce(d.data->>'nombre',x.local_id),
  'habilitada',((not exists(select 1 from gestlok_chat_private.local_accounts la where la.sucursal_id=s.id) or coalesce(rp.activo,false))) and x.habilitada and coalesce(e.habilitada,false) and e.nombre_publico ilike '%(prueba)%' and s.id is not null and d.id is not null and gestlok_chat_private.wai_rubro_activo(s.id),'preparada',w.habilitacion_id is not null,
  'centralizada',exists(select 1 from gestlok_chat_private.wai_servidor_central where id),
  'recepcion_prueba',coalesce((select r.activo from gestlok_chat_private.wai_recepcion_prueba r where r.habilitacion_id=x.id),false),
  'multi_ensayos',coalesce(w.multi_at>now()-interval '30 seconds' and w.multi_revision=w.revision,false),'ensayos_activos',(select count(*) from gestlok_chat_private.wai_pilotos p where p.habilitacion_id=x.id and not p.cancelado and p.vence_at>now()),'senal_at',w.senal_at,'wa_verificada_at',w.wa_verificada_at,'estado',case when not ((not exists(select 1 from gestlok_chat_private.local_accounts la where la.sucursal_id=s.id) or coalesce(rp.activo,false))) or not x.habilitada or not coalesce(e.habilitada,false) or e.nombre_publico not ilike '%(prueba)%' or s.id is null or d.id is null or not gestlok_chat_private.wai_rubro_activo(s.id) then 'pausado'
    when w.habilitacion_id is null then 'sin_conector'
    when w.senal_at is null or w.senal_at<x.actualizada_at then 'sin_senal'
    when w.senal_at<=now()-interval '90 seconds' then 'sin_senal'
    when w.estado='qr' and coalesce(w.qr_vence<=now(),true) then 'qr_vencido'
    when w.estado='conectado' and (w.wa_verificada_at is null or w.wa_verificada_at<=now()-interval '35 seconds') then 'verificando'
    else w.estado end,
  'qr',case when ((not exists(select 1 from gestlok_chat_private.local_accounts la where la.sucursal_id=s.id) or coalesce(rp.activo,false))) and x.habilitada and e.habilitada and e.nombre_publico ilike '%(prueba)%' and s.id is not null and d.id is not null and gestlok_chat_private.wai_rubro_activo(s.id) and w.estado='qr' and w.senal_at>=x.actualizada_at and w.senal_at>now()-interval '90 seconds' and w.qr_vence>now() then w.qr end,
  'qr_vence',case when w.estado='qr' then w.qr_vence end
 ) order by e.nombre_publico,x.local_id,x.numero),'[]'::jsonb) into resultado
 from gestlok_chat_private.whatsapp_premium_habilitaciones x
 left join gestlok_chat_private.wai_recepcion_prueba rp on rp.habilitacion_id=x.id
 left join gestlok_chat_private.empresas e on e.tenant_id=x.tenant_id
 left join gestlok_chat_private.sucursales s on s.tenant_id=x.tenant_id and s.local_id=x.local_id
 left join public.docs d on d.tenant_id=x.tenant_id and d.col='locales' and d.id=x.local_id
 left join gestlok_chat_private.wai_sesiones w on w.habilitacion_id=x.id
 where (p_sucursal is null and a) or s.id=p_sucursal;
 return resultado;
end$function$;
