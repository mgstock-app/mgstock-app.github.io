-- No change to WhatsApp pairing, auto-reply pacing, or at-most-once reservation.
begin;
do $patch$
declare f regprocedure:='public.gestlok_chat_wai_piloto_motor(uuid,text,uuid,text,uuid,text,text,text,uuid,text)'::regprocedure;
 d text; old_condition constant text:=$x$if m.origen='wai' and m.creado_at>clock_timestamp()-interval '4 seconds' then$x$;
 new_condition constant text:=$x$if m.origen='wai' and m.creado_por is null and m.creado_at>clock_timestamp()-interval '4 seconds' then$x$;
begin
 select pg_get_functiondef(f) into d;
 if strpos(d,new_condition)>0 then return;end if;
 if strpos(d,old_condition)=0 then raise exception 'Motor WAI distinto: revisar pausa antes de actualizar';end if;
 execute replace(d,old_condition,new_condition);
end $patch$;
-- A tiny read-only work signal: no message bodies, phones, or routing keys.
-- The existing motor performs the authoritative, atomic claim and rechecks consent.
create or replace function public.gestlok_chat_wai_trabajo_pendiente(p_id uuid,p_clave text,p_revision uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare w gestlok_chat_private.wai_sesiones; ids jsonb;
begin
 if p_clave is null or p_clave !~ '^[a-f0-9]{64}$' or not coalesce((select habilitado from gestlok_chat_private.wai_piloto_entorno where id),false) then return null;end if;
 select x.* into w from gestlok_chat_private.wai_sesiones x join gestlok_chat_private.whatsapp_premium_habilitaciones h on h.id=x.habilitacion_id and h.habilitada
 where x.habilitacion_id=p_id and x.clave_hash=encode(sha256(convert_to(p_clave,'UTF8')),'hex') and x.revision=p_revision and x.estado='conectado' and x.senal_at>=h.actualizada_at and x.senal_at>now()-interval '30 seconds' and x.wa_verificada_at>now()-interval '35 seconds';
 if not found then return null;end if;
 if w.central_instancia is not null and not gestlok_chat_private.wai_turno_vigente(p_id,w.central_instancia) then return null;end if;
 select coalesce(jsonb_agg(q.id order by q.id),'[]'::jsonb) into ids from (
  select p.id from gestlok_chat_private.wai_pilotos p
  where p.habilitacion_id=p_id and not p.cancelado and p.vence_at>now()
  and exists(select 1 from gestlok_chat_private.wai_mensajes m where m.piloto_id=p.id and m.direccion='salida' and (
    (m.estado='pendiente' and m.cancelada_at is null and m.evento not like 'pedido:%:consulta' and m.creado_por is not null)
    or (m.accion_estado='pendiente' and m.accion_solicitada_at>now()-interval '60 seconds' and m.interaccion is null and m.wa_id is not null)))
  and gestlok_chat_private.wai_piloto_vigente(p) limit 30
 ) q;
 return ids;
end$$;
revoke all on function public.gestlok_chat_wai_trabajo_pendiente(uuid,text,uuid) from public,anon,authenticated;
grant execute on function public.gestlok_chat_wai_trabajo_pendiente(uuid,text,uuid) to anon;
commit;
