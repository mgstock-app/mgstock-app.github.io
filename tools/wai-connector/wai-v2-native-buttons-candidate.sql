-- Candidate native buttons, opt-in per branch OFF by default. Requires menu migration.
begin;
alter table gestlok_chat_private.wai_v2_menu_whatsapp_config add column if not exists botones_nativos boolean not null default false;
create or replace function public.gestlok_chat_wai_v2_botones_config(p_sucursal uuid,p_activa boolean default null)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or coalesce(gestlok_chat_private.wai_portal_nivel(p_sucursal),'')<>'configurar'
 or not exists(select 1 from gestlok_chat_private.sucursales where id=p_sucursal and activa) then return null;end if;
 if p_activa is not null then
  insert into gestlok_chat_private.wai_v2_menu_whatsapp_config(sucursal_id,botones_nativos) values(p_sucursal,p_activa)
  on conflict(sucursal_id) do update set botones_nativos=excluded.botones_nativos,actualizado_at=clock_timestamp();
 end if;
 return jsonb_build_object('activa',coalesce((select botones_nativos from gestlok_chat_private.wai_v2_menu_whatsapp_config where sucursal_id=p_sucursal),false));
end$$;
revoke all on function public.gestlok_chat_wai_v2_botones_config(uuid,boolean) from public,anon;
grant execute on function public.gestlok_chat_wai_v2_botones_config(uuid,boolean) to authenticated;
create or replace function gestlok_chat_private.wai_v2_menu_interaccion(p_sucursal uuid,p_consulta text)
returns jsonb language plpgsql volatile set search_path='' as $$
declare categorias jsonb;filas jsonb;n int;
begin
 if p_consulta not in ('inicio','carta','promos') or not exists(select 1 from gestlok_chat_private.wai_v2_menu_whatsapp_config where sucursal_id=p_sucursal and activa and botones_nativos) then return null;end if;
 if p_consulta='carta' then
  filas:=gestlok_chat_private.wai_v2_menu_filas_snapshot(p_sucursal);if filas is null then return null;end if;
  select count(*),jsonb_agg(q.categoria order by q.co,q.categoria) into n,categorias from(select x.categoria,min(x.co) co from jsonb_to_recordset(filas) as x(categoria text,co int) group by x.categoria limit 9) q;
  if n not between 1 and 8 then return null;end if;
  return jsonb_build_object('interaccion',jsonb_build_object('consulta','carta','categorias',categorias));
 end if;
 return jsonb_build_object('interaccion',jsonb_build_object('consulta',p_consulta));
end$$;
revoke all on function gestlok_chat_private.wai_v2_menu_interaccion(uuid,text) from public,anon,authenticated;
create or replace function gestlok_chat_private.wai_v2_business_operacion(p_sucursal uuid,p_linea uuid,p_equipo uuid,p_instancia uuid,p_generacion uuid,p_token text,p_operacion text,p_datos jsonb)
returns jsonb language plpgsql volatile set search_path='' as $$
declare t gestlok_chat_private.wai_v2_comercial_trabajos%rowtype;c gestlok_chat_private.wai_v2_contactos%rowtype;eg uuid;el uuid;pet uuid;validar boolean;
begin
 if p_operacion='tomar' then
  if coalesce(p_datos->>'peticion','')!~'^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$' or p_datos<>jsonb_build_object('peticion',p_datos->>'peticion') then return null;end if;
  if not gestlok_chat_private.wai_v2_comercial_autorizar(p_sucursal,p_linea,p_equipo,p_instancia,p_generacion,p_token) then return null;end if;
  select epoca into eg from gestlok_chat_private.wai_v2_comercial_global where id;select epoca into el from gestlok_chat_private.wai_v2_comercial_locales where sucursal_id=p_sucursal;
  pet:=(p_datos->>'peticion')::uuid;
  if exists(select 1 from gestlok_chat_private.wai_v2_comercial_trabajos where sucursal_id=p_sucursal and peticion=pet) then return jsonb_build_object('estado','peticion_repetida');end if;
  select * into t from gestlok_chat_private.wai_v2_comercial_trabajos where sucursal_id=p_sucursal and estado='pendiente' and epoca_global=eg and epoca_local=el and vence_at>clock_timestamp() order by creado_at,trabajo_id limit 1 for update skip locked;
  if not found then return jsonb_build_object('estado','sin_trabajo');end if;
  select * into c from gestlok_chat_private.wai_v2_contactos where sucursal_id=p_sucursal and clave=gestlok_chat_private.whatsapp_exclusion_key('+'||t.destino) for share;
  validar:=found and not gestlok_chat_private.wai_v2_excluido(p_sucursal,t.destino);
  if t.menu_consulta is not null then validar:=validar and not c.manual and (gestlok_chat_private.wai_v2_menu_responder(p_sucursal,t.menu_consulta)->>'texto') is not distinct from t.texto;
  elsif t.tipo in ('pedido','enlace_web') then validar:=validar and not c.manual and (gestlok_chat_private.wai_v2_config_real(p_sucursal,t.tipo)->>'texto') is not distinct from t.texto;
  elsif t.tipo='publicidad' then validar:=validar and c.publicidad_consentimiento_at is not null and exists(select 1 from gestlok_chat_private.wai_publicidad_config a where a.sucursal_id=p_sucursal and a.version=t.config_version and a.modo in ('publicidad','ambos') and ((t.media is null and a.imagen_url='' and a.texto=t.texto) or (t.media is not null and a.imagen_url=t.media->>'url' and a.texto=t.media->>'caption' and gestlok_chat_private.wai_publicidad_imagen_valida(p_sucursal,a.imagen_url))));end if;
  if validar is distinct from true then
   update gestlok_chat_private.wai_v2_comercial_trabajos set estado='cancelado',equipo_id=p_equipo,instancia=p_instancia,generacion=p_generacion,reserva=gen_random_uuid(),peticion=gen_random_uuid(),resultado_at=clock_timestamp() where sucursal_id=p_sucursal and trabajo_id=t.trabajo_id;
   return jsonb_build_object('estado','sin_trabajo','mas',exists(select 1 from gestlok_chat_private.wai_v2_comercial_trabajos where sucursal_id=p_sucursal and estado='pendiente' and epoca_global=eg and epoca_local=el and vence_at>clock_timestamp()));
  end if;
  -- Claim the exact checked row, not a second queue selection that could race.
  begin
   update gestlok_chat_private.wai_v2_comercial_trabajos set estado='reservado',equipo_id=p_equipo,instancia=p_instancia,generacion=p_generacion,reserva=gen_random_uuid(),peticion=pet where sucursal_id=p_sucursal and trabajo_id=t.trabajo_id and estado='pendiente' and vence_at>clock_timestamp() returning * into t;
   if not found then return jsonb_build_object('estado','sin_trabajo');end if;
  exception when unique_violation then return jsonb_build_object('estado','peticion_repetida');end;
  return jsonb_build_object('estado','reservado','trabajo_id',t.trabajo_id,'reserva',t.reserva,'tipo',t.tipo,'destino',t.destino,'texto',t.texto,'media',t.media,'mas',exists(select 1 from gestlok_chat_private.wai_v2_comercial_trabajos where sucursal_id=p_sucursal and estado='pendiente' and epoca_global=eg and epoca_local=el and vence_at>clock_timestamp())) || case when t.tipo='texto' and t.menu_consulta is not null and t.media is null then coalesce(gestlok_chat_private.wai_v2_menu_interaccion(p_sucursal,t.menu_consulta),'{}'::jsonb) else '{}'::jsonb end;
 end if;
 if p_operacion not in ('resultado','entrega') then return null;end if;
 return gestlok_chat_private.wai_v2_comercial_operacion(p_sucursal,p_linea,p_equipo,p_instancia,p_generacion,p_token,p_operacion,p_datos);
end$$;
-- A directed manager menu explicitly returns the chat to automatic attention.
-- No legacy enqueue, no broadcast, no silent manual-state mismatch.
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
