begin;
create or replace function gestlok_chat_private.wai_recepcion_activa(p_id uuid)
returns boolean language sql stable set search_path='' as $$
 select coalesce(
 (select activo from gestlok_chat_private.wai_recepcion_prueba r where r.habilitacion_id=p_id),
 exists(select 1 from gestlok_chat_private.wai_central_lineas() a
 join gestlok_chat_private.wai_local_exclusivo e on e.sucursal_id=a.sucursal and e.activo where a.id=p_id)
 )
 and coalesce((select habilitado from gestlok_chat_private.wai_piloto_entorno where id),false)
 and exists(select 1 from gestlok_chat_private.wai_central_lineas() a where a.id=p_id)
 and exists(select 1 from gestlok_chat_private.wai_sesiones w where w.habilitacion_id=p_id
 and gestlok_chat_private.wai_turno_vigente(p_id,w.central_instancia)
 and w.estado='conectado' and w.senal_at>now()-interval '30 seconds'
 and w.wa_verificada_at>now()-interval '35 seconds')
$$;
commit;
