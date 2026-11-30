-- Human attention takes precedence over the assistant. This migration never
-- sends messages, enrolls new contacts, imports prior chats or modifies orders.
begin;
create table if not exists gestlok_chat_private.wai_contactos_humanos(
 habilitacion_id uuid not null references gestlok_chat_private.whatsapp_premium_habilitaciones(id) on delete cascade,
 contacto_hash text not null check(contacto_hash ~ '^[0-9a-f]{64}$'),
 ultimo_at timestamptz not null,
 reanudado_at timestamptz not null default '-infinity',
 primary key(habilitacion_id,contacto_hash)
);
alter table gestlok_chat_private.wai_contactos_humanos enable row level security;
revoke all on gestlok_chat_private.wai_contactos_humanos from public,anon,authenticated;
-- Only a line-scoped digest and time are retained, no phone, external message ID
-- or text of outbound-only contacts. Expired hints are removed on the next event.
create or replace function gestlok_chat_private.wai_contacto_humano_hash(h uuid,t text)
returns text language sql immutable strict set search_path='' as $$
 select encode(sha256(convert_to(h::text||':'||gestlok_chat_private.whatsapp_exclusion_key(t),'UTF8')),'hex')
$$;
create or replace function gestlok_chat_private.wai_contacto_humano_reciente(p gestlok_chat_private.wai_pilotos)
returns boolean language sql stable set search_path='' as $$
 select exists(select 1 from gestlok_chat_private.wai_contactos_humanos x
  where x.habilitacion_id=p.habilitacion_id and x.contacto_hash=gestlok_chat_private.wai_contacto_humano_hash(p.habilitacion_id,p.tester)
  and x.ultimo_at>x.reanudado_at and x.ultimo_at>now()-interval '4 hours')
$$;
create or replace function gestlok_chat_private.wai_registrar_humano(h uuid,t text,momento timestamptz)
returns boolean language plpgsql set search_path='' as $$
begin
 delete from gestlok_chat_private.wai_contactos_humanos where habilitacion_id=h and greatest(ultimo_at,reanudado_at)<=now()-interval '4 hours';
 insert into gestlok_chat_private.wai_contactos_humanos as x(habilitacion_id,contacto_hash,ultimo_at)
 values(h,gestlok_chat_private.wai_contacto_humano_hash(h,t),momento)
 on conflict(habilitacion_id,contacto_hash) do update set ultimo_at=excluded.ultimo_at
 where excluded.ultimo_at>x.ultimo_at and excluded.ultimo_at>x.reanudado_at;
 return found;
end$$;
create or replace function gestlok_chat_private.wai_priorizar_humano(p gestlok_chat_private.wai_pilotos)
returns void language plpgsql set search_path='' as $$
declare h uuid:=gestlok_chat_private.wai_hilo(p);
begin
 -- Do not create a visible chat/cycle on an outbound-only notice.
 update gestlok_chat_private.wai_atencion_hilos a set manual=true,actualizado_at=clock_timestamp()
 where a.hilo_id=h and exists(select 1 from gestlok_chat_private.wai_ciclos ci where ci.id=a.ciclo_id and ci.cerrado_at is null);
 -- Cancel only unreserved assistant replies, not manual messages, orders or
 -- transfer/status notices. Never retry or cancel a send already in flight.
 update gestlok_chat_private.wai_mensajes m set cancelada_at=clock_timestamp() from gestlok_chat_private.wai_pilotos q
 where m.piloto_id=q.id and q.sucursal_id=p.sucursal_id and q.habilitacion_id=p.habilitacion_id
 and gestlok_chat_private.whatsapp_exclusion_key(q.tester)=gestlok_chat_private.whatsapp_exclusion_key(p.tester)
 and m.direccion='salida' and m.estado='pendiente' and m.cancelada_at is null and m.creado_por is null
 and (m.evento like 'agente:%' or m.evento like 'menu:auto:%' or m.evento like 'menu:respuesta:%');
 update gestlok_chat_private.wai_mensajes set agente_procesado_at=clock_timestamp()
 where ciclo_id=(select ciclo_id from gestlok_chat_private.wai_atencion_hilos where hilo_id=h)
 and direccion='entrada' and agente_procesado_at is null;
end$$;
-- Recognize a complete short acknowledgement, never a question, product
-- request, explicit opt-out ('No gracias'), name or a partial substring.
create or replace function gestlok_chat_private.wai_acuse_simple(t text)
returns boolean language sql immutable set search_path='' as $$
 select coalesce(t !~ '[¿?]' and btrim(regexp_replace(translate(lower(t),'áéíóúü','aeiouu'),'[[:space:][:punct:]👍🙏😊🙂👌✅❤️]+',' ','g')) ~
 '^(ok|okay|okey|oki|gracias|muchas gracias|mil gracias|muchisimas gracias|perfecto|genial|entendido|entendida|de acuerdo|dale)( (ok|okay|okey|oki|gracias|muchas gracias|mil gracias|muchisimas gracias|perfecto|genial|entendido|entendida|de acuerdo|dale))*$',false)
$$;
-- Legacy motors already mirror text sent from the phone for known contacts.
-- The authenticated WAI composer also writes an author. Only a newly inserted
-- human message can take over (a duplicate ON CONFLICT does not run this).
create or replace function gestlok_chat_private.wai_humano_insertado()
returns trigger language plpgsql set search_path='' as $$
declare p gestlok_chat_private.wai_pilotos%rowtype; h uuid;
begin
 if new.direccion<>'salida' or not (new.origen='telefono' or (new.origen='wai' and new.creado_por is not null)) then return new;end if;
 select * into p from gestlok_chat_private.wai_pilotos where id=new.piloto_id;
 if not found then return new;end if;
 -- A delayed echo of an earlier bot send is not human activity.
 if new.origen='telefono' and exists(select 1 from gestlok_chat_private.wai_mensajes x join gestlok_chat_private.wai_pilotos q on q.id=x.piloto_id
 where x.id<>new.id and x.direccion='salida' and x.origen='wai' and (x.wa_id=new.wa_id or x.wa_accion_id=new.wa_id)
 and q.habilitacion_id=p.habilitacion_id and gestlok_chat_private.whatsapp_exclusion_key(q.tester)=gestlok_chat_private.whatsapp_exclusion_key(p.tester)) then return new;end if;
 if gestlok_chat_private.wai_registrar_humano(p.habilitacion_id,p.tester,clock_timestamp()) then
  perform gestlok_chat_private.wai_priorizar_humano(p);
 end if;
 h=gestlok_chat_private.wai_hilo(p);
 update gestlok_chat_private.wai_mensajes m set ciclo_id=a.ciclo_id from gestlok_chat_private.wai_atencion_hilos a
 where m.id=new.id and m.ciclo_id is null and a.hilo_id=h and exists(select 1 from gestlok_chat_private.wai_ciclos ci where ci.id=a.ciclo_id and ci.cerrado_at is null);
 return new;
end$$;
drop trigger if exists wai_prioridad_humana_insert on gestlok_chat_private.wai_mensajes;
create trigger wai_prioridad_humana_insert after insert on gestlok_chat_private.wai_mensajes
 for each row when (new.direccion='salida' and (new.origen='telefono' or (new.origen='wai' and new.creado_por is not null)))
 execute function gestlok_chat_private.wai_humano_insertado();
-- New connector: an authenticated fresh fromMe notice with NO content. It
-- cannot admit a contact, read messages, send a reply, or access another line.
create or replace function public.gestlok_chat_wai_aviso_humano(p_id uuid,p_clave text,p_revision uuid,p_jid text,p_evento text,p_fecha bigint)
returns jsonb language plpgsql security definer set search_path='' as $$
declare p gestlok_chat_private.wai_pilotos%rowtype; h gestlok_chat_private.whatsapp_premium_habilitaciones%rowtype; s_id uuid; t text; fecha timestamptz;
begin
 if p_clave is null or p_clave !~ '^[a-f0-9]{64}$' or p_jid is null or p_jid !~ '^[1-9][0-9]{7,14}@s\.whatsapp\.net$' or p_evento is null or p_evento !~ '^[A-Za-z0-9_-]{1,200}$'
 or p_fecha is null or p_fecha not between extract(epoch from clock_timestamp()-interval '60 seconds')::bigint and extract(epoch from clock_timestamp()+interval '10 seconds')::bigint then return null;end if;
 fecha=least(to_timestamp(p_fecha),clock_timestamp());
 -- Lock the same line row as incoming admission, preventing an outbound-first
 -- hint racing that customer's first incoming message on another worker.
 select x.* into h from gestlok_chat_private.whatsapp_premium_habilitaciones x where x.id=p_id and x.habilitada
 and exists(select 1 from gestlok_chat_private.wai_sesiones w where w.habilitacion_id=x.id and w.clave_hash=encode(sha256(convert_to(p_clave,'UTF8')),'hex') and w.revision=p_revision and w.estado='conectado' and w.senal_at>=x.actualizada_at and w.senal_at>now()-interval '30 seconds' and w.wa_verificada_at>now()-interval '35 seconds') for update;
 if not found or not gestlok_chat_private.wai_recepcion_activa(p_id) then return null;end if;
 select a.sucursal into s_id from gestlok_chat_private.wai_central_lineas() a where a.id=p_id;
 if s_id is null or not exists(select 1 from gestlok_chat_private.wai_recepcion_prueba r where r.habilitacion_id=p_id and r.activo and fecha>=date_trunc('second',r.desde)) then return null;end if;
 t='+'||split_part(p_jid,'@',1);
 if gestlok_chat_private.whatsapp_exclusion_key(t)=gestlok_chat_private.whatsapp_exclusion_key(h.numero) or public.gestlok_chat_srv_whatsapp_excluido(s_id,t) then return null;end if;
 if exists(select 1 from gestlok_chat_private.wai_mensajes x join gestlok_chat_private.wai_pilotos q on q.id=x.piloto_id
 where q.habilitacion_id=p_id and q.sucursal_id=s_id and gestlok_chat_private.whatsapp_exclusion_key(q.tester)=gestlok_chat_private.whatsapp_exclusion_key(t)
 and x.direccion='salida' and (x.wa_id=p_evento or x.wa_accion_id=p_evento)) then return jsonb_build_object('ok',true);end if;
 -- Keep the lock order pilot -> marker for both this and the insert trigger.
 select q.* into p from gestlok_chat_private.wai_pilotos q where q.habilitacion_id=p_id and q.sucursal_id=s_id and gestlok_chat_private.whatsapp_exclusion_key(q.tester)=gestlok_chat_private.whatsapp_exclusion_key(t) and gestlok_chat_private.wai_piloto_vigente(q) order by q.creado_at desc,q.id desc limit 1 for update;
 if gestlok_chat_private.wai_registrar_humano(p_id,t,fecha) and p.id is not null then perform gestlok_chat_private.wai_priorizar_humano(p);end if;
 return jsonb_build_object('ok',true);
end$$;
revoke all on function public.gestlok_chat_wai_aviso_humano(uuid,text,uuid,text,text,bigint) from public,anon,authenticated;
grant execute on function public.gestlok_chat_wai_aviso_humano(uuid,text,uuid,text,text,bigint) to anon;
revoke all on function gestlok_chat_private.wai_contacto_humano_hash(uuid,text),gestlok_chat_private.wai_contacto_humano_reciente(gestlok_chat_private.wai_pilotos),gestlok_chat_private.wai_registrar_humano(uuid,text,timestamptz),gestlok_chat_private.wai_priorizar_humano(gestlok_chat_private.wai_pilotos),gestlok_chat_private.wai_acuse_simple(text),gestlok_chat_private.wai_humano_insertado() from public,anon,authenticated;
-- Surgical patch of the deployed functions. Do not replace their current order,
-- catalog, payment or customer-specific configuration.
do $patch$
declare f regprocedure; d text; old text; new text; expected text;
begin
 for f,old,new,expected in values
 ('gestlok_chat_private.wai_ciclo_entrada(gestlok_chat_private.wai_pilotos,uuid,text)'::regprocedure,
  $old$update gestlok_chat_private.wai_mensajes set ciclo_id=c where id=m;$old$,
  $new$update gestlok_chat_private.wai_mensajes set ciclo_id=c where id=m;
 if gestlok_chat_private.wai_contacto_humano_reciente(p) and not coalesce((select manual from gestlok_chat_private.wai_atencion_hilos where hilo_id=h),false) then perform gestlok_chat_private.wai_priorizar_humano(p);end if;$new$,
  '2c7f0f01870a5fc1d334f443185fa414'),
 ('gestlok_chat_private.wai_agente_tick(gestlok_chat_private.wai_pilotos)'::regprocedure,
  $old$-- Text history remains the original selected label; dispatch uses immutable action IDs.$old$,
  $new$-- A bare acknowledgement outside a guided order is not a new request.
  if m.evento not like 'agente-voto:%' and a.ficha is null and a.pedido_solicitado_at is null and not coalesce(a.espera_modalidad,false)
     and gestlok_chat_private.wai_acuse_simple(m.texto)
     and not exists(select 1 from gestlok_chat_private.wai_programaciones z where z.ciclo_id=a.ciclo_id and z.estado in ('ofrecido','aceptado')) then
   update gestlok_chat_private.wai_mensajes set agente_procesado_at=clock_timestamp() where id=m.id;
   continue;
  end if;
  -- Text history remains the original selected label; dispatch uses immutable action IDs.$new$,
  '7defb1f80ec5e5f44c31d78ec65dc79c'),
 ('gestlok_chat_private.wai_atencion_tick(gestlok_chat_private.wai_pilotos)'::regprocedure,
  $old$x.direccion='entrada' and x.jid is not null and x.interaccion is null)$old$,
  $new$x.direccion='entrada' and x.jid is not null and x.interaccion is null and not gestlok_chat_private.wai_acuse_simple(x.texto))$new$,
  'ec8aa2402d978da25845a587200d508a'),
 ('public.gestlok_chat_wai_atencion_accion(uuid,uuid,text,uuid)'::regprocedure,
  $old$if p_accion in ('manual','asistido','atendido') then$old$,
  $new$if p_accion in ('manual','asistido','atendido') then$new$,
  '5dad574be598865d8a1b74544deb8368')
 loop
  select pg_get_functiondef(f) into d;
  if f='public.gestlok_chat_wai_atencion_accion(uuid,uuid,text,uuid)'::regprocedure then
   old:=$old$if p_accion='manual' then
   update gestlok_chat_private.wai_mensajes$old$;
   new:=$new$if p_accion='asistido' then
   update gestlok_chat_private.wai_contactos_humanos set reanudado_at=clock_timestamp() where habilitacion_id=a.habilitacion_id and contacto_hash=gestlok_chat_private.wai_contacto_humano_hash(a.habilitacion_id,a.tester);
  end if;
  if p_accion='manual' then
   update gestlok_chat_private.wai_mensajes$new$;
  end if;
  if strpos(d,new)>0 and new<>old then continue;end if;
  if md5(d)<>expected or strpos(d,old)=0 or new=old then raise exception 'WAI: versión distinta de %',f;end if;
  d:=replace(d,old,new);
  if f='public.gestlok_chat_wai_atencion_accion(uuid,uuid,text,uuid)'::regprocedure then
   old:=$old$if not gestlok_chat_private.wai_cerrar_hilo(a.id,'manual') then raise exception 'No hay una conversación abierta o quedan pedidos, reclamos o solicitudes pendientes';end if;$old$;
   new:=$new$if not gestlok_chat_private.wai_cerrar_hilo(a.id,'manual') then raise exception 'No hay una conversación abierta o quedan pedidos, reclamos o solicitudes pendientes';end if;
  update gestlok_chat_private.wai_contactos_humanos set reanudado_at=clock_timestamp() where habilitacion_id=a.habilitacion_id and contacto_hash=gestlok_chat_private.wai_contacto_humano_hash(a.habilitacion_id,a.tester);$new$;
   if strpos(d,old)=0 then raise exception 'WAI: cierre manual distinto';end if;
   d:=replace(d,old,new);
  end if;
  execute d;
 end loop;
end $patch$;
commit;
