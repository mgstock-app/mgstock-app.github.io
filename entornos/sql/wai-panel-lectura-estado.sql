-- Caja 1B: ventana de lectura controlada exclusivamente por el servidor. No habilita el motor.
begin;
create or replace function public.gestlok_chat_wai_panel_lectura_estado()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare suc uuid; restante integer;
begin
 if auth.uid() is null
    or exists(select 1 from gestlok_chat_private.wai_piloto_entorno where habilitado)
    or exists(select 1 from gestlok_chat_private.wai_piloto_consumo where habilitado)
    or gestlok_chat_private.wai_respaldo_habilitado() then
  raise exception 'Sin permiso' using errcode='42501';
 end if;
 select c.sucursal_id, floor(extract(epoch from (c.hasta-statement_timestamp()))*1000)::integer
 into suc,restante
 from gestlok_chat_private.wai_panel_lectura_munro_control c
 join gestlok_chat_private.sucursales s on s.id=c.sucursal_id and s.slug='mi-gusto-munro'
 where c.id and c.usuario_id=auth.uid()
  and c.desde<=statement_timestamp() and c.hasta>statement_timestamp()
  and c.hasta-c.desde<=interval '15 minutes'
  and coalesce(gestlok_chat_private.wai_portal_nivel(c.sucursal_id),'') in ('gestionar','configurar');
 if not found or restante is null or restante<=0 or restante>900000 then
  raise exception 'Sin permiso' using errcode='42501';
 end if;
 return jsonb_build_object('sucursal_id',suc,'restante_ms',restante);
end$$;
revoke all on function public.gestlok_chat_wai_panel_lectura_estado() from public,anon,authenticated;
grant execute on function public.gestlok_chat_wai_panel_lectura_estado() to authenticated;
create or replace function public.gestlok_chat_wai_historial_munro_lectura(
 p_sucursal uuid,p_antes timestamptz default null,p_antes_id uuid default null,p_limite integer default 25)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare salida jsonb; cantidad integer;
begin
 if auth.uid() is null
    or exists(select 1 from gestlok_chat_private.wai_piloto_entorno where habilitado)
    or exists(select 1 from gestlok_chat_private.wai_piloto_consumo where habilitado)
    or gestlok_chat_private.wai_respaldo_habilitado()
    or not exists(select 1 from gestlok_chat_private.sucursales s where s.id=p_sucursal and s.slug='mi-gusto-munro')
    or coalesce(gestlok_chat_private.wai_portal_nivel(p_sucursal),'') not in ('gestionar','configurar')
    or not exists(select 1 from gestlok_chat_private.wai_panel_lectura_munro_control c
       where c.id and c.sucursal_id=p_sucursal and c.usuario_id=auth.uid()
         and c.desde<=statement_timestamp() and c.hasta>statement_timestamp()
         and c.hasta-c.desde<=interval '15 minutes') then
  raise exception 'Sin permiso' using errcode='42501';
 end if;
 if (p_antes is null) <> (p_antes_id is null) then raise exception 'Cursor inválido' using errcode='22023'; end if;
 cantidad:=least(50,greatest(1,coalesce(p_limite,25)));
 -- Sólo mensajes recientes paginados; sin adjuntos, sincronización, cambio de leído o cierre de ciclo.
 select coalesce(jsonb_agg(to_jsonb(x) order by x.fecha desc,x.id desc),'[]'::jsonb) into salida
 from (select m.id,m.creado_at as fecha,m.direccion,left(m.texto,1000) as texto,
             m.estado,p.tester as cliente,gestlok_chat_private.wai_hilo(p) as hilo
       from gestlok_chat_private.wai_pilotos p
       join gestlok_chat_private.wai_mensajes m on m.piloto_id=p.id
       where p.sucursal_id=p_sucursal and m.eliminado_at is null
        and not exists (
          select 1 from gestlok_chat_private.wai_conversacion_visibilidad v
          where v.sucursal_id=p_sucursal and v.hilo_id=gestlok_chat_private.wai_hilo(p)
            and not exists (
              select 1 from gestlok_chat_private.wai_pilotos q
              join gestlok_chat_private.wai_mensajes n on n.piloto_id=q.id
              where q.sucursal_id=p_sucursal and q.habilitacion_id=p.habilitacion_id
                and gestlok_chat_private.whatsapp_exclusion_key(q.tester)=gestlok_chat_private.whatsapp_exclusion_key(p.tester)
                and n.direccion='entrada' and n.creado_at>v.hasta
            )
        )
        and (p_antes is null or (m.creado_at,m.id)<(p_antes,p_antes_id))
       order by m.creado_at desc,m.id desc limit cantidad) x;
 return salida;
end$$;
revoke all on function public.gestlok_chat_wai_historial_munro_lectura(uuid,timestamptz,uuid,integer) from public,anon,authenticated;
grant execute on function public.gestlok_chat_wai_historial_munro_lectura(uuid,timestamptz,uuid,integer) to authenticated;
commit;
