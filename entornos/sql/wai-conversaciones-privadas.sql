-- Soft deletion affects only the local operator inbox, never WhatsApp or orders.
create table if not exists gestlok_chat_private.wai_conversacion_visibilidad (
 sucursal_id uuid not null references gestlok_chat_private.sucursales(id),
 hilo_id uuid primary key references gestlok_chat_private.wai_pilotos(id),
 estado text not null check (estado in ('archivada','eliminada')),
 hasta timestamptz not null, usuario_id uuid not null
);
alter table gestlok_chat_private.wai_conversacion_visibilidad enable row level security;
revoke all on gestlok_chat_private.wai_conversacion_visibilidad from public,anon,authenticated;

create or replace function public.gestlok_chat_wai_conversacion(p_sucursal uuid,p_hilo uuid,p_accion text)
returns boolean language plpgsql security definer set search_path='' as $$
declare p gestlok_chat_private.wai_pilotos; h uuid;
begin
 -- Solo quien gestiona o configura la sucursal; el nivel de consulta no oculta conversaciones.
 if auth.uid() is null or coalesce(gestlok_chat_private.wai_portal_nivel(p_sucursal),'') not in ('gestionar','configurar') then
  raise exception 'Sin permiso' using errcode='42501';end if;
 if p_accion not in ('archivar','eliminar','restaurar') or p_accion is null then raise exception 'Acción inválida';end if;
 select * into p from gestlok_chat_private.wai_pilotos where id=p_hilo and sucursal_id=p_sucursal for update;
 if not found then raise exception 'Conversación no disponible';end if;
 h:=gestlok_chat_private.wai_hilo(p);
 if h is distinct from p_hilo then raise exception 'Conversación no disponible';end if;
 -- Lock every incarnation, as order acceptance uses the newest pilot.
 perform 1 from gestlok_chat_private.wai_pilotos q where q.sucursal_id=p_sucursal
  and q.habilitacion_id=p.habilitacion_id
  and gestlok_chat_private.whatsapp_exclusion_key(q.tester)=gestlok_chat_private.whatsapp_exclusion_key(p.tester)
  order by q.id for update;
 if p_accion='restaurar' then
  delete from gestlok_chat_private.wai_conversacion_visibilidad where hilo_id=h and sucursal_id=p_sucursal;
  return true;
 end if;
 if exists(select 1 from gestlok_chat_private.wai_pedidos o where o.hilo_id=h
   and (o.estado<>'entregado' or (o.valoracion='problema' and o.resuelto_at is null)))
  or exists(select 1 from gestlok_chat_private.wai_atencion_hilos a where a.hilo_id=h and a.pedido_solicitado_at is not null)
 then raise exception 'Finalizá el pedido o resolvé el reclamo antes de ocultar la conversación';end if;
 insert into gestlok_chat_private.wai_conversacion_visibilidad(sucursal_id,hilo_id,estado,hasta,usuario_id)
 values(p_sucursal,h,case p_accion when 'archivar' then 'archivada' else 'eliminada' end,clock_timestamp(),auth.uid())
 on conflict(hilo_id) do update set estado=excluded.estado,hasta=excluded.hasta,usuario_id=excluded.usuario_id;
 return true;
end$$;
revoke all on function public.gestlok_chat_wai_conversacion(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.gestlok_chat_wai_conversacion(uuid,uuid,text) to authenticated;

-- Decorate the existing authorized snapshot without losing commercial history.
do $patch$
declare d text; marker text:=$m$'id',d.id,'linea',d.habilitacion_id$m$;
begin
 d:=pg_get_functiondef('public.gestlok_chat_wai_bandeja(uuid,text,uuid,text,text)'::regprocedure);
 if strpos(d,'wai_conversacion_visibilidad')=0 then
  if strpos(d,marker)=0 then raise exception 'Bandeja incompatible: revisar antes de aplicar';end if;
  d:=replace(d,marker,$new$'visibilidad',(select v.estado from gestlok_chat_private.wai_conversacion_visibilidad v
   where v.sucursal_id=p_sucursal and v.hilo_id=d.id and not exists(
    select 1 from candidatos q join gestlok_chat_private.wai_mensajes m on m.piloto_id=q.id
    where q.habilitacion_id=d.habilitacion_id and q.numero_clave=d.numero_clave
      and m.direccion='entrada' and m.creado_at>v.hasta)),
   'id',d.id,'linea',d.habilitacion_id$new$);
  execute d;
 end if;
end $patch$;
