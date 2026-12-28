-- Panel austero para el ensayo del nuevo motor, sin acceso general a bandeja.
-- Depende de wai-piloto-ambito-v2.sql (#859) y wai-operador-ligero-ahorro.sql (#860).
-- No abre ventanas, no genera QR, no guarda secretos ni crea una nueva habilitación.
begin;
create or replace function public.gestlok_chat_wai_operador_piloto(
 p_slug text,p_accion text default 'estado',p_evento uuid default null,
 p_version uuid default null,p_texto text default null,p_confirmar boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $f$
declare a gestlok_chat_private.wai_piloto_ambito_v2; s uuid; nombre text; fin timestamptz;
 p gestlok_chat_private.wai_pilotos; h uuid; listo boolean:=false; imagenes boolean:=false;
 cfg gestlok_chat_private.wai_publicidad_config; pub_estado jsonb; pub_ok boolean:=false;
 retira text; manual boolean:=false; pendiente boolean:=false; mensajes jsonb; resultado boolean;
begin
 if auth.uid() is null or p_slug is null or p_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$'
 or length(p_slug) not between 3 and 60
 or p_accion is null or p_accion not in ('estado','mensaje','retira','publicidad','manual','asistido','atendido')
 or not coalesce((select habilitado from gestlok_chat_private.wai_piloto_entorno where id),false)
 or not gestlok_chat_private.wai_piloto_consumo_vigente()
 or gestlok_chat_private.wai_respaldo_habilitado()
 then raise exception 'Ensayo de operador cerrado' using errcode='42501';end if;
 select * into a from gestlok_chat_private.wai_piloto_ambito_v2 where id
 and desde<=statement_timestamp() and hasta>clock_timestamp() and hasta-desde<=interval '5 minutes';
 if not found or not gestlok_chat_private.wai_piloto_ambito_linea(a.habilitacion_id)
 or not gestlok_chat_private.wai_piloto_ambito_instancia(a.instancia)
 then raise exception 'Ensayo de operador cerrado' using errcode='42501';end if;
 select l.sucursal,x.nombre into s,nombre from gestlok_chat_private.wai_central_lineas() l
 join gestlok_chat_private.sucursales x on x.id=l.sucursal and x.activa and x.slug=p_slug
 where l.id=a.habilitacion_id and coalesce(gestlok_chat_private.wai_portal_nivel(x.id),'') in ('gestionar','configurar');
 if not found or not gestlok_chat_private.wai_web_ligero(s)
 then raise exception 'Ensayo de operador cerrado' using errcode='42501';end if;
 fin:=least(a.hasta,(select hasta from gestlok_chat_private.wai_piloto_consumo where id));
 -- A window never exposes old pilots or a different test contact, even on the
 -- same line. The phone is neither accepted from the UI nor returned to it.
 select q.* into p from gestlok_chat_private.wai_pilotos q
 where q.habilitacion_id=a.habilitacion_id and q.sucursal_id=s
 and gestlok_chat_private.wai_piloto_ambito_contacto(q.habilitacion_id,q.tester,q.creado_at)
 and gestlok_chat_private.wai_piloto_vigente(q)
 order by q.creado_at desc,q.id desc limit 1;
 if p.id is not null then h:=gestlok_chat_private.wai_hilo(p);end if;
 listo:=coalesce(p.id is not null and
  exists(select 1 from gestlok_chat_private.wai_mensajes m where m.piloto_id=p.id and m.direccion='entrada' and m.creado_at>=a.desde and m.creado_at<a.hasta)
  and exists(select 1 from gestlok_chat_private.wai_sesiones w
   where w.habilitacion_id=a.habilitacion_id and w.central_instancia=a.instancia and w.estado='conectado'
   and w.wa_verificada_at>=w.solicitada_at and w.wa_verificada_at>clock_timestamp()-interval '35 seconds'
   and w.senal_at>clock_timestamp()-interval '30 seconds'
   and gestlok_chat_private.wai_turno_vigente(w.habilitacion_id,w.central_instancia))
  and not exists(select 1 from gestlok_chat_private.wai_atencion_hilos x join gestlok_chat_private.wai_ciclos c on c.id=x.ciclo_id where x.hilo_id=h and c.cerrado_at is not null),false);
 imagenes:=listo and exists(select 1 from gestlok_chat_private.wai_sesiones w where w.habilitacion_id=a.habilitacion_id
  and w.imagenes_at>=w.solicitada_at and w.imagenes_at>clock_timestamp()-interval '30 seconds'
  and w.motor_fotos='actual' and w.motor_fotos_at>clock_timestamp()-interval '30 seconds');
 -- Preserve the exact approved notice for the model local; other eligible
 -- locations use their existing local-specific notice and review link.
 retira:=case when p_slug='mi-gusto-munro' then '¡Hola Soy de Mi Gusto Munro. ¡Su pedido ya está listo para retirar!'||chr(10)||chr(10)||'Nos ayudarías mucho dejándonos tu reseña y contándonos tu experiencia https://g.page/r/CZKKTkNsZpoiEBM/review'||chr(10)||'*Gracias por elegirnos!* ✨🥰'
 else public.gestlok_chat_wai_aviso_retira(s) end;
 select * into cfg from gestlok_chat_private.wai_publicidad_config where sucursal_id=s;
 if h is not null then pub_estado:=gestlok_chat_private.wai_publicidad_estado(s,h);end if;
 pub_ok:=coalesce(cfg.sucursal_id=s and cfg.modo<>'canal' and (cfg.texto<>'' or cfg.imagen_url<>'')
 and (cfg.imagen_url='' or (imagenes and gestlok_chat_private.wai_publicidad_imagen_valida(s,cfg.imagen_url)))
 and pub_estado is null,false);
 if p_accion='estado' then
  if h is not null then
   select coalesce(x.manual,false),coalesce(x.pendiente,false) into manual,pendiente
   from gestlok_chat_private.wai_atencion_hilos x where x.hilo_id=h;
  end if;
  -- Recent text of the authorized experiment only; no attachments, numbers,
  -- previous windows or other chats. Never invokes legacy inbox/listing.
  select coalesce(jsonb_agg(jsonb_build_object('direccion',z.direccion,'texto',left(z.texto,1000),'estado',z.estado,'entregado',z.entregado_at is not null,'evento',z.evento) order by z.creado_at,z.id),'[]'::jsonb)
  into mensajes from (select m.id,m.direccion,m.texto,m.estado,m.cancelada_at,m.entregado_at,m.evento,m.creado_at
   from gestlok_chat_private.wai_mensajes m where p.id is not null and m.piloto_id=p.id and m.creado_at>=a.desde and m.creado_at<a.hasta and m.cancelada_at is null
   order by m.creado_at desc,m.id desc limit 12) z;
  return jsonb_build_object('nombre',nombre,'restante_ms',greatest(0,floor(extract(epoch from fin-clock_timestamp())*1000)::integer),
   'listo',listo,'imagenes',imagenes,'manual',coalesce(manual,false),'pendiente',coalesce(pendiente,false),
   'retira',retira,'publicidad',jsonb_build_object('lista',pub_ok,'version',cfg.version,'texto',coalesce(cfg.texto,''),'tiene_foto',coalesce(cfg.imagen_url<>'',false),'estado',pub_estado),
   'mensajes',mensajes);
 end if;
 -- Direct RPC callers cannot select a conversation or bypass the fresh-input,
 -- current instance, line, contact, role, and bounded-window requirements.
 if not listo or p_confirmar is distinct from true or p_evento is null or fin<=clock_timestamp()
 then raise exception 'Ensayo cerrado, sin contacto verificado o sin confirmación' using errcode='42501';end if;
 if p_accion='mensaje' then
  if p_texto is null or length(btrim(p_texto)) not between 1 and 1000 then raise exception 'Mensaje inválido' using errcode='22023';end if;
  perform public.gestlok_chat_wai_bandeja(s,'responder',p.id,btrim(p_texto),p_evento::text);
 elsif p_accion='retira' then
  perform public.gestlok_chat_wai_bandeja(s,'responder',p.id,retira,p_evento::text);
 elsif p_accion='publicidad' then
  if not pub_ok or cfg.version is distinct from p_version then raise exception 'Publicidad no habilitada o ya enviada; actualizá el ensayo' using errcode='22023';end if;
  resultado:=public.gestlok_chat_wai_publicidad_enviar(s,p.id,p_evento,p_version);
  if resultado is distinct from true then raise exception 'Publicidad no confirmada';end if;
 else
  resultado:=public.gestlok_chat_wai_atencion_accion(s,h,p_accion,p_evento);
  if resultado is distinct from true then raise exception 'Atención no confirmada';end if;
 end if;
 return jsonb_build_object('ok',true);
end$f$;
revoke all on function public.gestlok_chat_wai_operador_piloto(text,text,uuid,uuid,text,boolean) from public,anon,authenticated;
grant execute on function public.gestlok_chat_wai_operador_piloto(text,text,uuid,uuid,text,boolean) to authenticated;
commit;
