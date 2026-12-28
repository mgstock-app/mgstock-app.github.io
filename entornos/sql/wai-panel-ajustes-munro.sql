-- Caja 3: ajustes de Munro aislados, cerrados por defecto.
begin;
create table if not exists gestlok_chat_private.wai_panel_ajustes_munro_control (
 id boolean primary key default true check(id),
 sucursal_id uuid, usuario_id uuid, desde timestamptz, hasta timestamptz,
 check ((sucursal_id is null and usuario_id is null and desde is null and hasta is null)
 or (sucursal_id is not null and usuario_id is not null and desde is not null and hasta is not null
 and hasta>desde and hasta-desde<=interval '15 minutes'))
);
alter table gestlok_chat_private.wai_panel_ajustes_munro_control enable row level security;
revoke all on gestlok_chat_private.wai_panel_ajustes_munro_control from public,anon,authenticated;
insert into gestlok_chat_private.wai_panel_ajustes_munro_control(id) values(true) on conflict do nothing;
create or replace function public.gestlok_chat_wai_panel_ajustes_estado()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare suc uuid; restante integer;
begin
 if auth.uid() is null or exists(select 1 from gestlok_chat_private.wai_piloto_entorno where habilitado)
 or exists(select 1 from gestlok_chat_private.wai_piloto_consumo where habilitado)
 or gestlok_chat_private.wai_respaldo_habilitado()
 or exists(select 1 from gestlok_chat_private.wai_panel_lectura_munro_control where desde<=statement_timestamp() and hasta>statement_timestamp())
 then raise exception 'Sin permiso' using errcode='42501'; end if;
 select c.sucursal_id,floor(extract(epoch from(c.hasta-statement_timestamp()))*1000)::integer into suc,restante
 from gestlok_chat_private.wai_panel_ajustes_munro_control c
 join gestlok_chat_private.sucursales s on s.id=c.sucursal_id and s.slug='mi-gusto-munro'
 where c.id and c.usuario_id=auth.uid() and c.desde<=statement_timestamp() and c.hasta>statement_timestamp()
 and c.hasta-c.desde<=interval '15 minutes'
 and coalesce(gestlok_chat_private.wai_portal_nivel(c.sucursal_id),'')='configurar';
 if not found or restante is null or restante<=0 or restante>900000 then raise exception 'Sin permiso' using errcode='42501'; end if;
 return jsonb_build_object('sucursal_id',suc,'restante_ms',restante);
end$$;
revoke all on function public.gestlok_chat_wai_panel_ajustes_estado() from public,anon,authenticated;
grant execute on function public.gestlok_chat_wai_panel_ajustes_estado() to authenticated;
create or replace function public.gestlok_chat_wai_panel_ajustes_munro(p_seccion text,p_accion text default 'obtener',p_texto text default null,p_url text default null,p_modo text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare suc uuid; actual jsonb;
begin
 suc:=(public.gestlok_chat_wai_panel_ajustes_estado()->>'sucursal_id')::uuid;
 if p_accion not in ('obtener','guardar') or p_accion is null then raise exception 'Acción inválida' using errcode='22023';end if;
 if p_seccion='canal' then
  return public.gestlok_chat_wai_canal_config(suc,p_accion,p_url,p_texto);
 elsif p_seccion='publicidad' then
  -- Preserve the stored image, never download, replace or delete it in this box.
  if p_accion='guardar' then
   actual:=public.gestlok_chat_wai_publicidad_config(suc,'obtener',null,null,null);
   return public.gestlok_chat_wai_publicidad_config(suc,'guardar',p_texto,actual->>'imagen_url',p_modo);
  end if;
  return public.gestlok_chat_wai_publicidad_config(suc,'obtener',null,null,null);
 elsif p_seccion='enlaces' and p_accion='obtener' then
  return jsonb_build_object('sucursal_id',suc,'pedido',gestlok_chat_private.wai_migusto_enlace(suc),'web','https://gestlok.com.ar/chat/?s=mi-gusto-munro');
 end if;
 raise exception 'Sección inválida' using errcode='22023';
end$$;
revoke all on function public.gestlok_chat_wai_panel_ajustes_munro(text,text,text,text,text) from public,anon,authenticated;
grant execute on function public.gestlok_chat_wai_panel_ajustes_munro(text,text,text,text,text) to authenticated;
commit;
