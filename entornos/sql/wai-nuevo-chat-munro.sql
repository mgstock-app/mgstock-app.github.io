-- GESTLOK WAI: first direct message only, with confirmed contact authorization.
-- No artificial incoming message; no permission for subsequent replies until real inbound.
create table if not exists gestlok_chat_private.wai_inicio_manual (
 mensaje_id uuid primary key references gestlok_chat_private.wai_mensajes(id) on delete cascade,
 habilitacion_id uuid not null references gestlok_chat_private.whatsapp_premium_habilitaciones(id),
 sucursal_id uuid not null references gestlok_chat_private.sucursales(id),
 operador_id uuid not null,
 evento uuid not null,
 jid text not null check(jid ~ '^[1-9][0-9]{7,14}@s[.]whatsapp[.]net$'),
 consentimiento_at timestamptz not null default clock_timestamp(),
 unique(habilitacion_id,evento)
);
alter table gestlok_chat_private.wai_inicio_manual enable row level security;
revoke all on table gestlok_chat_private.wai_inicio_manual from public, anon, authenticated;
create index if not exists wai_inicio_manual_linea_fecha_idx on gestlok_chat_private.wai_inicio_manual(habilitacion_id,consentimiento_at);

create or replace function public.gestlok_chat_wai_nuevo_chat(p_sucursal uuid,p_numero text,p_texto text,p_evento uuid,p_consentimiento boolean)
returns jsonb language plpgsql security definer set search_path to '' as $new$
declare u uuid:=auth.uid(); n text; canon text; h gestlok_chat_private.whatsapp_premium_habilitaciones; p gestlok_chat_private.wai_pilotos; m uuid; antiguo record;
begin
 if u is null or coalesce(gestlok_chat_private.wai_portal_nivel(p_sucursal),'') not in ('gestionar','configurar') then raise exception 'Sin permiso' using errcode='42501'; end if;
 if p_consentimiento is distinct from true then raise exception 'Confirmá la autorización del contacto' using errcode='22023';end if;
 n=regexp_replace(btrim(coalesce(p_numero,'')),'[[:space:]()-]','','g');
 canon=gestlok_chat_private.whatsapp_exclusion_key(n);
 if length(coalesce(p_numero,''))>40 or canon is null or p_evento is null or length(btrim(coalesce(p_texto,''))) not between 1 and 1000 then
  raise exception 'Número internacional o mensaje inválido' using errcode='22023';end if;
 -- Lock the same line row used by fresh inbound admission, avoiding duplicate active grants.
 select x.* into h from gestlok_chat_private.whatsapp_premium_habilitaciones x
 join gestlok_chat_private.sucursales s on s.tenant_id=x.tenant_id and s.local_id=x.local_id
 where s.id=p_sucursal and s.slug='mi-gusto-munro' and x.habilitada for update of x;
 if not found then raise exception 'Nuevo chat disponible únicamente en Munro' using errcode='22023';end if;
 select im.operador_id,im.jid,im.sucursal_id,wm.texto,wm.piloto_id,wm.id into antiguo
 from gestlok_chat_private.wai_inicio_manual im join gestlok_chat_private.wai_mensajes wm on wm.id=im.mensaje_id
 where im.habilitacion_id=h.id and im.evento=p_evento;
 if found then
  if antiguo.operador_id is distinct from u or antiguo.sucursal_id is distinct from p_sucursal or antiguo.jid is distinct from substring(n from 2)||'@s.whatsapp.net' or antiguo.texto is distinct from btrim(p_texto) then
   raise exception 'Solicitud duplicada con otros datos' using errcode='22023';end if;
  select x.* into strict p from gestlok_chat_private.wai_pilotos x where x.id=antiguo.piloto_id and x.sucursal_id=p_sucursal;
  return jsonb_build_object('hilo',gestlok_chat_private.wai_hilo(p),'mensaje',antiguo.id,'registrado',true);
 end if;
 if not gestlok_chat_private.wai_recepcion_activa(h.id) then raise exception 'Esperá una conexión activa de este local' using errcode='22023';end if;
 if canon=gestlok_chat_private.whatsapp_exclusion_key(h.numero) or public.gestlok_chat_srv_whatsapp_excluido(p_sucursal,n) then
  raise exception 'Número no disponible para iniciar chat' using errcode='22023';end if;
 if exists(select 1 from gestlok_chat_private.wai_pilotos q where q.habilitacion_id=h.id and q.sucursal_id=p_sucursal
  and gestlok_chat_private.whatsapp_exclusion_key(q.tester)=canon
  and (not q.cancelado and q.vence_at>now() or exists(select 1 from gestlok_chat_private.wai_mensajes x where x.piloto_id=q.id))) then
  raise exception 'Ya existe una conversación con este número. Buscala en la bandeja o el historial.' using errcode='22023';end if;
 if (select count(*) from gestlok_chat_private.wai_pilotos q where q.habilitacion_id=h.id and not q.cancelado and q.vence_at>now())>=30
  or (select count(*) from gestlok_chat_private.wai_inicio_manual im where im.habilitacion_id=h.id and im.consentimiento_at>now()-interval '1 hour')>=5
  or (select count(*) from gestlok_chat_private.wai_inicio_manual im where im.habilitacion_id=h.id and im.consentimiento_at>now()-interval '1 day')>=20 then
  raise exception 'Límite temporal de chats nuevos alcanzado. Usá conversaciones existentes.' using errcode='22023';end if;
 insert into gestlok_chat_private.wai_pilotos(habilitacion_id,sucursal_id,tester,creado_por,entrada_automatica)
 values(h.id,p_sucursal,n,u,true) returning * into p;
 insert into gestlok_chat_private.wai_mensajes(piloto_id,direccion,texto,estado,evento,creado_por,origen)
 values(p.id,'salida',btrim(p_texto),'pendiente',p_evento::text,u,'wai') returning id into m;
 insert into gestlok_chat_private.wai_inicio_manual(mensaje_id,habilitacion_id,sucursal_id,operador_id,evento,jid)
 values(m,h.id,p_sucursal,u,p_evento,substring(n from 2)||'@s.whatsapp.net');
 return jsonb_build_object('hilo',gestlok_chat_private.wai_hilo(p),'mensaje',m,'registrado',true);
end$new$;
revoke all on function public.gestlok_chat_wai_nuevo_chat(uuid,text,text,uuid,boolean) from public,anon;
grant execute on function public.gestlok_chat_wai_nuevo_chat(uuid,text,text,uuid,boolean) to authenticated;

-- Preserve the current installed motor, changing only the two claim anchors.
do $patch$
declare d text; a text:=$a$  if jid is null then return null;end if;
  update gestlok_chat_private.wai_mensajes x set cancelada_at=$a$; b text:=$b$  if not found then return null;end if;
  if m.origen='wai' and m.creado_por is null$b$;
begin
 select pg_get_functiondef('public.gestlok_chat_wai_piloto_motor(uuid,text,uuid,text,uuid,text,text,text,uuid,text)'::regprocedure) into strict d;
 if strpos(d,'A missing inbound route is allowed only for one explicitly authorized new-chat message.')>0 then return;end if;
 if (length(d)-length(replace(d,a,'')))/length(a)<>1 or (length(d)-length(replace(d,b,'')))/length(b)<>1 then raise exception 'El motor WAI cambió: revisión manual requerida'; end if;
 execute replace(replace(d,a,$newa$  -- A missing inbound route is allowed only for one explicitly authorized new-chat message.
  update gestlok_chat_private.wai_mensajes x set cancelada_at=$newa$),b,$newb$  if not found then return null;end if;
  if exists(select 1 from gestlok_chat_private.wai_inicio_manual im where im.mensaje_id=m.id) then
   -- Recheck the active line and exclusions at claim time. Expired jobs are never sent late.
   if not gestlok_chat_private.wai_recepcion_activa(p.habilitacion_id)
     or public.gestlok_chat_srv_whatsapp_excluido(p.sucursal_id,p.tester)
     or not exists(select 1 from gestlok_chat_private.wai_inicio_manual im where im.mensaje_id=m.id
       and im.habilitacion_id=p.habilitacion_id and im.sucursal_id=p.sucursal_id and im.operador_id=m.creado_por
       and im.consentimiento_at>clock_timestamp()-interval '15 minutes'
       and im.jid=substring(p.tester from 2)||'@s.whatsapp.net') then
    update gestlok_chat_private.wai_mensajes set cancelada_at=clock_timestamp() where id=m.id;
    return null;
   end if;
   if jid is null then select im.jid into jid from gestlok_chat_private.wai_inicio_manual im where im.mensaje_id=m.id; end if;
  end if;
  if jid is null then return null;end if;
  if m.origen='wai' and m.creado_por is null$newb$);
end$patch$;
