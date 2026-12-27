-- WAI Web: menu de bienvenida del modelo y adjuntos identificados por el cliente.
-- No activa WhatsApp, no modifica configuración existente ni inicia consultas periódicas.
begin;
create or replace function public.gestlok_chat_panel_web_menu(p_sucursal uuid,p_inicio jsonb default null,p_version integer default null)
returns jsonb language plpgsql security definer set search_path='' as $f$
declare s gestlok_chat_private.sucursales; f uuid; g jsonb; v integer; editable boolean; r jsonb;
begin
 if auth.uid() is null then raise exception 'Sin permiso' using errcode='42501';end if;
 perform gestlok_chat_private.exigir(p_sucursal,'ver');
 select * into s from gestlok_chat_private.sucursales where id=p_sucursal and activa;
 if not found or s.slug not in ('mi-gusto-munro','mi-gusto-torcuato') or not gestlok_chat_private.es_marca_mi_gusto(s.tenant_id) then raise exception 'Local no disponible' using errcode='42501';end if;
 f:=coalesce(gestlok_chat_private.wai_franquicia_fuente(s.id),s.id);
 editable:=f=s.id and gestlok_chat_private.es_creadora_chat() and gestlok_chat_private.wai_portal_nivel(s.id)='configurar';
 if p_inicio is not null then
   if not coalesce(editable,false) then raise exception 'Solo la administradora puede cambiar el menú modelo' using errcode='42501';end if;
   if p_version is null or jsonb_typeof(p_inicio) not in ('object','null') then raise exception 'Menú inválido' using errcode='22023';end if;
   if jsonb_typeof(p_inicio)='object' then
    if jsonb_typeof(p_inicio->'opciones') is distinct from 'array' then raise exception 'Menú inválido' using errcode='22023';end if;
    if not exists(select 1 from jsonb_array_elements(p_inicio->'opciones') o where o->>'id'='pedido') then raise exception 'Conservá el botón para realizar un pedido' using errcode='22023';end if;
   end if;
   -- Existing writer checks revision, permissions, valid action IDs and records history.
   select coalesce(config,'{}') into g from gestlok_chat_private.wai_autogestion where sucursal_id=s.id;
   r:=public.gestlok_chat_wai_autogestion(s.id,'guardar',jsonb_set(coalesce(g,'{}'),'{inicio}',p_inicio),p_version,null);
 end if;
 select version into v from gestlok_chat_private.wai_autogestion where sucursal_id=f;
 return jsonb_build_object('sucursal_id',s.id,'editable',coalesce(editable,false),'franquicia',gestlok_chat_private.wai_franquicia_info(s.id),
  'version',coalesce(v,0),'inicio',gestlok_chat_private.wai_autog_config(s.id)->'inicio',
  'inicio_actual',gestlok_chat_private.wai_autog_inicio(s.id),'inicio_default',gestlok_chat_private.wai_autog_default(s.id),'paginas',gestlok_chat_private.wai_menu_paginas(s.id));
end$f$;
revoke all on function public.gestlok_chat_panel_web_menu(uuid,jsonb,integer) from public,anon;
grant execute on function public.gestlok_chat_panel_web_menu(uuid,jsonb,integer) to authenticated;

create or replace function public.gestlok_chat_srv_adjunto_web(p_conversacion uuid,p_token_hash bytea,p_ip_hash text,p_path text,p_mime text,p_bytes integer,p_tipo text)
returns jsonb language plpgsql security definer set search_path='' as $f$
declare c gestlok_chat_private.conversaciones;s gestlok_chat_private.sucursales;r jsonb;mid bigint;etiqueta text;clave text;respuesta text;
begin
 if p_tipo is null or p_tipo not in ('comprobante','reclamo','otro') then raise exception 'Tipo de imagen inválido' using errcode='22023';end if;
 c:=gestlok_chat_private.conversacion_de(p_conversacion,p_token_hash);
 select * into s from gestlok_chat_private.sucursales where id=c.sucursal_id and activa;
 if not found or s.slug not in ('mi-gusto-munro','mi-gusto-torcuato') or not gestlok_chat_private.es_marca_mi_gusto(s.tenant_id) then raise exception 'Local no disponible' using errcode='42501';end if;
 -- The existing endpoint validates hash, path, storage object, limit, cycle and queue.
 r:=public.gestlok_chat_srv_adjunto(p_conversacion,p_token_hash,p_ip_hash,p_path,p_mime,p_bytes);
 select * into c from gestlok_chat_private.conversaciones where id=p_conversacion for update;
 mid:=(r->>'mensaje_id')::bigint;
 etiqueta:=case p_tipo when 'comprobante' then 'Comprobante enviado · pago pendiente de verificación'
 when 'reclamo' then 'Imagen de reclamo · pendiente de revisión' else 'Foto enviada al gerente' end;
 update gestlok_chat_private.mensajes set texto=etiqueta where id=mid and conversacion_id=c.id and rol='cliente';
 -- Do not overwrite an existing real complaint with payment or new details.
 if p_tipo in ('comprobante','reclamo') then
  update gestlok_chat_private.reclamos set detalle=etiqueta where conversacion_id=c.id and ciclo=c.ciclo and estado='pendiente' and tipo='otro' and detalle='El cliente envió una foto o comprobante';
 end if;
 clave:=case p_tipo when 'comprobante' then 'imagen_comprobante' when 'reclamo' then 'imagen_reclamo' else 'imagen_desconocida' end;
 respuesta:=gestlok_chat_private.wai_respuesta_texto(s.id,clave,'{}');
 -- No artificial payment confirmation; configured ack just acknowledges the image.
 if respuesta is not null and length(btrim(respuesta))>0 and exists(select 1 from gestlok_chat_private.conversaciones where id=c.id and mensajes<400) then
  insert into gestlok_chat_private.mensajes(conversacion_id,rol,texto) values(c.id,'asistente',respuesta);
  update gestlok_chat_private.conversaciones set mensajes=mensajes+1,ultima_at=now() where id=c.id;
 else respuesta:=null;end if;
 return r||jsonb_build_object('etiqueta',etiqueta,'respuesta',respuesta);
end$f$;
revoke all on function public.gestlok_chat_srv_adjunto_web(uuid,bytea,text,text,text,integer,text) from public,anon,authenticated;
grant execute on function public.gestlok_chat_srv_adjunto_web(uuid,bytea,text,text,text,integer,text) to service_role;
commit;
