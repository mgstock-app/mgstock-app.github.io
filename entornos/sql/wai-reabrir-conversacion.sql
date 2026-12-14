-- Reabrir un contacto que ya escribió en la línea, sin inventar entradas,
-- enviar avisos, borrar historial ni modificar las comandas anteriores.
create or replace function gestlok_chat_private.wai_reabrir_conversacion(s uuid,h uuid,actor uuid)
returns boolean language plpgsql set search_path='' as $f$
declare a gestlok_chat_private.wai_pilotos%rowtype; p gestlok_chat_private.wai_pilotos%rowtype;
 linea gestlok_chat_private.whatsapp_premium_habilitaciones%rowtype; atencion gestlok_chat_private.wai_atencion_hilos%rowtype;
 c uuid; telefono text;
begin
 select * into a from gestlok_chat_private.wai_pilotos where id=h and sucursal_id=s;
 if not found or a.id is distinct from gestlok_chat_private.wai_hilo(a) or actor is null then raise exception 'Conversación no disponible';end if;
 -- Serializar con la admisión de mensajes entrantes de esta línea.
 select * into linea from gestlok_chat_private.whatsapp_premium_habilitaciones where id=a.habilitacion_id and habilitada for update;
 if not found or not gestlok_chat_private.wai_recepcion_activa(a.habilitacion_id)
 or not exists(select 1 from gestlok_chat_private.wai_central_lineas() x where x.id=a.habilitacion_id and x.sucursal=s)
 then raise exception 'Esperá una conexión activa de WhatsApp';end if;
 if public.gestlok_chat_srv_whatsapp_excluido(s,a.tester) or gestlok_chat_private.whatsapp_exclusion_key(a.tester)=gestlok_chat_private.whatsapp_exclusion_key(linea.numero) then raise exception 'El contacto está excluido';end if;
 -- Sólo contactos que efectivamente escribieron por WhatsApp a este local.
 select '+'||split_part(m.jid,'@',1) into telefono
 from gestlok_chat_private.wai_mensajes m join gestlok_chat_private.wai_pilotos q on q.id=m.piloto_id
 where q.sucursal_id=s and q.habilitacion_id=a.habilitacion_id and q.entrada_automatica
 and gestlok_chat_private.whatsapp_exclusion_key(q.tester)=gestlok_chat_private.whatsapp_exclusion_key(a.tester)
 and m.direccion='entrada' and m.jid ~ '^[1-9][0-9]{7,14}@s\.whatsapp\.net$'
 and gestlok_chat_private.whatsapp_exclusion_key('+'||split_part(m.jid,'@',1))=gestlok_chat_private.whatsapp_exclusion_key(a.tester)
 order by m.creado_at desc,m.id desc limit 1;
 if telefono is null then raise exception 'El contacto todavía no escribió por WhatsApp';end if;
 select q.* into p from gestlok_chat_private.wai_pilotos q
 where q.sucursal_id=s and q.habilitacion_id=a.habilitacion_id
 and gestlok_chat_private.whatsapp_exclusion_key(q.tester)=gestlok_chat_private.whatsapp_exclusion_key(a.tester)
 and gestlok_chat_private.wai_piloto_vigente(q) order by q.creado_at desc,q.id desc limit 1 for update;
 if not found then
  if (select count(*) from gestlok_chat_private.wai_pilotos q where q.habilitacion_id=a.habilitacion_id and not q.cancelado and q.vence_at>now())>=200 then raise exception 'Se alcanzó el límite de conversaciones activas';end if;
  insert into gestlok_chat_private.wai_pilotos(habilitacion_id,sucursal_id,tester,creado_at,vence_at,creado_por,entrada_automatica)
  values(a.habilitacion_id,s,telefono,clock_timestamp(),clock_timestamp()+interval '6 hours',actor,true) returning * into p;
 end if;
 if not coalesce(gestlok_chat_private.wai_piloto_vigente(p),false) then raise exception 'No se pudo habilitar la conversación';end if;
 select * into atencion from gestlok_chat_private.wai_atencion_hilos where hilo_id=h for update;
 if not exists(select 1 from gestlok_chat_private.wai_ciclos ci where ci.id=atencion.ciclo_id and ci.cerrado_at is null) then
  if atencion.pendiente or atencion.pedido_solicitado_at is not null then raise exception 'Hay una atención pendiente que debe conservarse';end if;
  insert into gestlok_chat_private.wai_ciclos(hilo_id) values(h) returning id into c;
  insert into gestlok_chat_private.wai_atencion_hilos(hilo_id,ciclo_id,manual,manual_explicito,pendiente,actualizado_at)
  values(h,c,false,false,false,clock_timestamp())
  on conflict(hilo_id) do update set ciclo_id=excluded.ciclo_id,manual=false,manual_explicito=false,pendiente=false,modalidad=null,espera_modalidad=false,pedido_solicitado_at=null,pedido_texto=null,ficha=null,ultima_carta=null,actualizado_at=clock_timestamp();
 else
  update gestlok_chat_private.wai_atencion_hilos set actualizado_at=clock_timestamp() where hilo_id=h;
 end if;
 return true;
end$f$;
revoke all on function gestlok_chat_private.wai_reabrir_conversacion(uuid,uuid,uuid) from public,anon,authenticated;

do $patch$
declare d text; a text; b text;
begin
 d=pg_get_functiondef('public.gestlok_chat_wai_atencion_accion(uuid,uuid,text,uuid)'::regprocedure);
 if strpos(d,'wai_reabrir_conversacion(')=0 then
  a=$old$ if p_accion='sync_revisado' then$old$;
  b=$new$ if p_accion='reabrir' then
  if coalesce(gestlok_chat_private.wai_portal_nivel(p_sucursal),'') not in ('gestionar','configurar') then raise exception 'Sin permiso' using errcode='42501';end if;
  return gestlok_chat_private.wai_reabrir_conversacion(p_sucursal,p_hilo,auth.uid());
 end if;
 if p_accion='sync_revisado' then$new$;
  if (length(d)-length(replace(d,a,'')))/length(a)<>1 then raise exception 'Revisar acción de atención WAI';end if;
  execute replace(d,a,b);
 end if;
end$patch$;
