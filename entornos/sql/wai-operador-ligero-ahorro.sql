-- Caja 6/7: handoff del motor ligero y confirmación angosta de escritura.
-- Conserva todos los controles y el historial; no habilita motor, QR, respaldo ni panel.
begin;
do $patch$
declare d text; a text; b text; f regprocedure; n int;
begin
 -- The manual composer and publicity both discard the full inbox returned after
 -- enqueue. Lite-mode writes return just confirmation, without materializing it.
 f:='public.gestlok_chat_wai_bandeja(uuid,text,uuid,text,text)'::regprocedure;
 d:=pg_get_functiondef(f);
 a:=' with candidatos as (';
 b:=' if p_accion=''responder'' and gestlok_chat_private.wai_web_ligero(p_sucursal) then return jsonb_build_object(''ok'',true);end if;'||chr(10)||a;
 if position(b in d)=0 then
  if (length(d)-length(replace(d,a,'')))/length(a)<>1 then raise exception 'Revisar bandeja WAI antes de aplicar confirmación angosta';end if;
  execute replace(d,a,b);
 end if;
 -- The existing handoff functions already serialize on the authorized pilot.
 -- Include only unreserved assistant replies; do not cancel human/manual sends.
 f:='public.gestlok_chat_wai_atencion_accion(uuid,uuid,text,uuid)'::regprocedure;
 d:=pg_get_functiondef(f);
 a:='or m.evento like ''agente:%'');';
 b:='or m.evento like ''agente:%'' or (m.evento like ''ligero:web:%'' and m.creado_por is null));';
 if position(b in d)=0 then
  if (length(d)-length(replace(d,a,'')))/length(a)<>1 then raise exception 'Revisar toma manual WAI';end if;
  execute replace(d,a,b);
 end if;
 f:='gestlok_chat_private.wai_priorizar_humano(gestlok_chat_private.wai_pilotos)'::regprocedure;
 d:=pg_get_functiondef(f);
 a:='or m.evento like ''menu:respuesta:%'');';
 b:='or m.evento like ''menu:respuesta:%'' or m.evento like ''ligero:web:%'');';
 if position(b in d)=0 then
  if (length(d)-length(replace(d,a,'')))/length(a)<>1 then raise exception 'Revisar prioridad humana WAI';end if;
  execute replace(d,a,b);
 end if;
 -- When the customer asks for a human before the previous light reply is sent,
 -- cancel only automatics from the current cycle, not anything reserved/sent.
 f:='gestlok_chat_private.wai_web_ligero_entrada(gestlok_chat_private.wai_pilotos,uuid)'::regprocedure;
 d:=pg_get_functiondef(f);
 a:='update gestlok_chat_private.wai_atencion_hilos set manual=true';
 b:='update gestlok_chat_private.wai_mensajes set cancelada_at=clock_timestamp() where ciclo_id=c and direccion=''salida'' and estado=''pendiente'' and cancelada_at is null and creado_por is null and evento like ''ligero:web:%'';'||chr(10)||a;
 if position(b in d)=0 then
  n:=(length(d)-length(replace(d,a,'')))/length(a);
  if n<>5 then raise exception 'Revisar derivaciones automáticas WAI: %',n;end if;
  d:=replace(d,a,b);
  a:='if a.manual and (a.pendiente or a.manual_explicito) and a.actualizado_at>now()-interval ''4 hours'' then';
  b:=a||chr(10)||'  update gestlok_chat_private.wai_mensajes set cancelada_at=clock_timestamp() where ciclo_id=c and direccion=''salida'' and estado=''pendiente'' and cancelada_at is null and creado_por is null and evento like ''ligero:web:%'';';
  if (length(d)-length(replace(d,a,'')))/length(a)<>1 then raise exception 'Revisar atención ya manual WAI';end if;
  execute replace(d,a,b);
 end if;
 -- The transport and common image permission already support the JPEG extension.
 -- Keep all ownership, bucket, URL and object-existence checks untouched.
 f:='gestlok_chat_private.wai_publicidad_imagen_valida(uuid,text)'::regprocedure;
 d:=pg_get_functiondef(f);
 a:='(jpg|png|webp)';
 b:='(jpg|jpeg|png|webp)';
 if position(b in d)=0 then
  if (length(d)-length(replace(d,a,'')))/length(a)<>1 then raise exception 'Revisar validador de foto de publicidad WAI';end if;
  execute replace(d,a,b);
 end if;
end$patch$;
commit;
