-- WhatsApp de Mi Gusto = puerta de entrada a WAI Web y respuestas manuales.
-- No reactivar el piloto, no borrar conversaciones, sesiones ni pedidos históricos.
begin;
create or replace function gestlok_chat_private.wai_web_ligero(s uuid)
returns boolean language sql stable set search_path='' as $f$
 select exists(select 1 from gestlok_chat_private.sucursales x where x.id=s
  and x.slug in ('mi-gusto-munro','mi-gusto-torcuato') and gestlok_chat_private.es_marca_mi_gusto(x.tenant_id))
$f$;
create or replace function gestlok_chat_private.wai_web_ligero_envio(m gestlok_chat_private.wai_mensajes,p gestlok_chat_private.wai_pilotos)
returns boolean language sql stable set search_path='' as $f$
 select not gestlok_chat_private.wai_web_ligero(p.sucursal_id) or (
   m.creado_at>=(select desde from gestlok_chat_private.wai_piloto_consumo where id)
   and m.interaccion is null and not coalesce(m.canal_invitacion,false)
   and (m.creado_por is not null or m.evento like 'ligero:web:%'))
$f$;

create or replace function gestlok_chat_private.wai_web_ligero_entrada(p gestlok_chat_private.wai_pilotos,entrada uuid)
returns void language plpgsql set search_path='' as $f$
declare h uuid;c uuid;a gestlok_chat_private.wai_atencion_hilos;m gestlok_chat_private.wai_mensajes;
 s gestlok_chat_private.sucursales;ultimo timestamptz;ev text;texto text;n text;pedido boolean;url text;
begin
 if not gestlok_chat_private.wai_web_ligero(p.sucursal_id) then return;end if;
 select * into m from gestlok_chat_private.wai_mensajes where id=entrada and piloto_id=p.id and direccion='entrada' and agente_procesado_at is null for update;
 if not found then return;end if;
 h:=gestlok_chat_private.wai_hilo(p);
 select * into a from gestlok_chat_private.wai_atencion_hilos where hilo_id=h for update;
 c:=a.ciclo_id;
 if c is null or not exists(select 1 from gestlok_chat_private.wai_ciclos where id=c and cerrado_at is null) then
  select id into c from gestlok_chat_private.wai_ciclos where hilo_id=h and cerrado_at is null for update;
  if c is null then insert into gestlok_chat_private.wai_ciclos(hilo_id) values(h) returning id into c;end if;
  insert into gestlok_chat_private.wai_atencion_hilos(hilo_id,ciclo_id,manual,pendiente,modalidad,espera_modalidad,actualizado_at)
  values(h,c,false,false,null,false,clock_timestamp())
  on conflict(hilo_id) do update set ciclo_id=excluded.ciclo_id,manual=false,manual_explicito=false,pendiente=false,modalidad=null,espera_modalidad=false,pedido_solicitado_at=null,pedido_texto=null,ficha=null,ultima_carta=null,actualizado_at=clock_timestamp();
  select * into a from gestlok_chat_private.wai_atencion_hilos where hilo_id=h;
 end if;
 update gestlok_chat_private.wai_mensajes set ciclo_id=c,agente_procesado_at=clock_timestamp() where id=m.id;
 -- Old orders and genuine ongoing human attention remain with the manager.
 if a.ficha is not null or exists(select 1 from gestlok_chat_private.wai_pedidos o where o.hilo_id=h and (o.estado<>'entregado' or o.valoracion='problema' and o.resuelto_at is null)) then
  update gestlok_chat_private.wai_atencion_hilos set manual=true,pendiente=true,actualizado_at=clock_timestamp() where hilo_id=h;
  return;
 end if;
 if gestlok_chat_private.wai_contacto_humano_reciente(p) then
  update gestlok_chat_private.wai_atencion_hilos set manual=true,pendiente=not gestlok_chat_private.wai_acuse_simple(m.texto),actualizado_at=clock_timestamp() where hilo_id=h;return;
 end if;
 if a.manual and (a.pendiente or a.manual_explicito) and a.actualizado_at>now()-interval '4 hours' then
  if not gestlok_chat_private.wai_acuse_simple(m.texto) then update gestlok_chat_private.wai_atencion_hilos set pendiente=true,actualizado_at=clock_timestamp() where hilo_id=h;end if;return;
 end if;
 if m.texto like '[Adjunto recibido en WhatsApp]%' or gestlok_chat_private.wai_migusto_pide_ayuda(m.texto) or gestlok_chat_private.wai_regreso_problema(m.texto) then
  update gestlok_chat_private.wai_atencion_hilos set manual=true,pendiente=true,actualizado_at=clock_timestamp() where hilo_id=h;return;
 end if;
 if gestlok_chat_private.wai_acuse_simple(m.texto) then return;end if;
 if not coalesce((gestlok_chat_private.wai_atencion_ajustes(p.sucursal_id)->>'agente_activo')::boolean,false) then
  update gestlok_chat_private.wai_atencion_hilos set manual=true,pendiente=true,actualizado_at=clock_timestamp() where hilo_id=h;return;
 end if;
 -- Reuse the existing deterministic intent recognizer; no catalog scan, AI or legacy order flow.
 n:=gestlok_chat_private.wai_normalizar(m.texto);
 pedido:=coalesce(gestlok_chat_private.wai_migusto_intencion(m.texto,false),false)
   or n ~ '^(hola|buenas|buen dia|buenas tardes|buenas noches)( y)? (el |un )?(pedido|pedir)$'
   or n ~ '^(hola |buenas |buen dia |buenas tardes |buenas noches )?(quiero|quisiera|necesito|queria) (hacer |realizar )?(un |otro )?pedido$';
 -- An initial invitation must not block a subsequent explicit order. Repeated order fragments should not spam.
 select max(x.creado_at) into ultimo from gestlok_chat_private.wai_mensajes x where x.ciclo_id=c and x.direccion='salida' and x.evento like 'ligero:web:%' and x.cancelada_at is null
   and (not pedido or x.evento like 'ligero:web:pedido:%');
 if ultimo is not null and ultimo>clock_timestamp()-interval '5 minutes' then
  if ultimo>clock_timestamp()-interval '30 seconds' or n !~ '\m(link|enlace)\M' then return;end if;
 end if;
 select * into s from gestlok_chat_private.sucursales where id=p.sucursal_id and activa;
 if s.id is null then return;end if;
 if pedido then
  url:=gestlok_chat_private.wai_migusto_enlace(s.id);
  if url is null or url !~* '^https://[^[:space:]]+$' then
   update gestlok_chat_private.wai_atencion_hilos set manual=true,pendiente=true,actualizado_at=clock_timestamp() where hilo_id=h;return;
  end if;
  texto:='¡Hola! Para realizar tu pedido, ingresá a nuestra tienda online.'||chr(10)||'*'||url||'*';
  ev:='ligero:web:pedido:'||m.id::text;
 else
  texto:='¡Hola!  Para consultar nuestra carta, promociones y realizar tu pedido, ingresá a:'||chr(10)||'https://gestlok.com.ar/chat/?s='||s.slug||chr(10)||chr(10)||'Si necesitás atención de una persona, escribinos por acá.';
  ev:='ligero:web:'||m.id::text;
 end if;
 if gestlok_chat_private.wai_pedido_encolar(p.id,ev,texto) then
  update gestlok_chat_private.wai_atencion_hilos set manual=false,manual_explicito=false,pendiente=false,actualizado_at=clock_timestamp() where hilo_id=h;
 end if;
end$f$;
revoke all on function gestlok_chat_private.wai_web_ligero(uuid),gestlok_chat_private.wai_web_ligero_envio(gestlok_chat_private.wai_mensajes,gestlok_chat_private.wai_pilotos),gestlok_chat_private.wai_web_ligero_entrada(gestlok_chat_private.wai_pilotos,uuid) from public,anon,authenticated;

-- Preserve every existing authentication, per-contact routing, consent, claim,
-- acknowledgement and manual delivery guard; bypass only legacy automated flows.
create or replace function pg_temp.wai_ligero_patch(d text,a text,b text)
returns text language plpgsql set search_path='' as $f$
begin
 if position(b in d)>0 then return d;end if;
 if (length(d)-length(replace(d,a,'')))/length(a)<>1 then raise exception 'Ancla inesperada WAI ligero: %',left(a,120);end if;
 return replace(d,a,b);
end$f$;
do $patch$
declare d text;f regprocedure;sig text; a text;b text;
begin
 -- Other old entry points must not revive the automatic menu even if invoked.
 foreach sig in array array['wai_agente_tick','wai_atencion_tick','wai_cierre_tick','wai_pedido_tick'] loop
  f:=('gestlok_chat_private.'||sig||'(gestlok_chat_private.wai_pilotos)')::regprocedure;
  d:=pg_get_functiondef(f);
  a:=E'\nbegin\n'; b:=a||E' if gestlok_chat_private.wai_web_ligero(p.sucursal_id) then return;end if;\n';
  execute pg_temp.wai_ligero_patch(d,a,b);
 end loop;
 f:='public.gestlok_chat_wai_piloto_motor(uuid,text,uuid,text,uuid,text,text,text,uuid,text)'::regprocedure;
 d:=pg_get_functiondef(f);
 a:=' if not found then return null;end if;'||chr(10)||' if p_accion=''control'' then';
 b:=' if not found then return null;end if;'||chr(10)||' if gestlok_chat_private.wai_web_ligero(p.sucursal_id) and p_accion in (''voto'',''agenda'',''tomar_accion'',''preparar_invitacion'',''confirmar_invitacion'') then return jsonb_build_object(''ok'',false);end if;'||chr(10)||' if p_accion=''control'' then';
 d:=pg_temp.wai_ligero_patch(d,a,b);
 -- Don't run legacy timers and don't retrieve a customer's full outbound history in lite mode.
 a:='  perform gestlok_chat_private.wai_pedido_tick(p);'||chr(10)||'  perform gestlok_chat_private.wai_cierre_tick(p);'||chr(10)||'  if p_estado in (''opciones_v1'',''opciones_imagen_v1'',''opciones_imagen_v2'') then perform gestlok_chat_private.wai_atencion_tick(p);perform gestlok_chat_private.wai_agente_tick(p);end if; return';
 b:='  if not gestlok_chat_private.wai_web_ligero(p.sucursal_id) then'||chr(10)||left(a,length(a)-7)||' end if; return';
 d:=pg_temp.wai_ligero_patch(d,a,b);
 a:='where sm.piloto_id=p.id and sm.direccion=''salida'' and (sm.wa_id is not null';
 b:='where sm.piloto_id=p.id and sm.direccion=''salida'' and (not gestlok_chat_private.wai_web_ligero(p.sucursal_id) or sm.creado_at>now()-interval ''15 minutes'') and (sm.wa_id is not null';
 d:=pg_temp.wai_ligero_patch(d,a,b);
 a:='  perform gestlok_chat_private.wai_cierre_tick(p);'||chr(10)||'  insert into gestlok_chat_private.wai_mensajes(piloto_id,direccion,texto,evento,jid,estado)';
 b:='  if not gestlok_chat_private.wai_web_ligero(p.sucursal_id) then perform gestlok_chat_private.wai_cierre_tick(p);end if;'||chr(10)||'  insert into gestlok_chat_private.wai_mensajes(piloto_id,direccion,texto,evento,jid,estado)';
 d:=pg_temp.wai_ligero_patch(d,a,b);
 a:='  perform gestlok_chat_private.wai_pedido_tick(p);'||chr(10)||'  select x.jid into jid';
 b:='  if not gestlok_chat_private.wai_web_ligero(p.sucursal_id) then perform gestlok_chat_private.wai_pedido_tick(p);end if;'||chr(10)||'  select x.jid into jid';
 d:=pg_temp.wai_ligero_patch(d,a,b);
 a:='  update gestlok_chat_private.wai_mensajes x set cancelada_at=clock_timestamp() where x.piloto_id=p.id and x.direccion=''salida'' and x.estado=''pendiente'' and x.cancelada_at is null and x.interaccion is not null and gestlok_chat_private.wai_votacion_estado(x) not in (''pendiente'',''abierta'');';
 b:='  if not gestlok_chat_private.wai_web_ligero(p.sucursal_id) then'||chr(10)||a||chr(10)||'  end if;';
 d:=pg_temp.wai_ligero_patch(d,a,b);
 a:='  if entrada is not null then'||chr(10)||'   if gestlok_chat_private.wai_postventa_texto(p,entrada,p_texto) then';
 b:='  if entrada is not null then'||chr(10)||'   if gestlok_chat_private.wai_web_ligero(p.sucursal_id) then perform gestlok_chat_private.wai_web_ligero_entrada(p,entrada); return jsonb_build_object(''ok'',true);end if;'||chr(10)||'   if gestlok_chat_private.wai_postventa_texto(p,entrada,p_texto) then';
 d:=pg_temp.wai_ligero_patch(d,a,b);
 a:='where x.piloto_id=p.id and x.direccion=''salida'' and x.estado=''pendiente'' and x.cancelada_at is null and x.evento not like ''pedido:%:consulta'' and (x.interaccion is null';
 b:='where x.piloto_id=p.id and x.direccion=''salida'' and x.estado=''pendiente'' and x.cancelada_at is null and gestlok_chat_private.wai_web_ligero_envio(x,p) and x.evento not like ''pedido:%:consulta'' and (x.interaccion is null';
 d:=pg_temp.wai_ligero_patch(d,a,b);
 -- On result, only record the manual or redirect send. No old surveys or continuation.
 a:='  if (p_estado=''aceptado'' or p_estado=''incierto'' and m.imagen_url is not null) and m.continuar_texto is not null';
 b:='  if gestlok_chat_private.wai_web_ligero(p.sucursal_id) then return jsonb_build_object(''ok'',true);end if;'||chr(10)||a;
 d:=pg_temp.wai_ligero_patch(d,a,b);
 -- Old outgoing edit requests are not needed by the lite transport.
 a:='where x.piloto_id=p.id and x.direccion=''salida'' and x.accion_estado=''pendiente'' and x.interaccion is null and x.wa_id is not null order by x.accion_solicitada_at,x.id limit 1 for update;';
 b:='where x.piloto_id=p.id and x.direccion=''salida'' and x.accion_estado=''pendiente'' and not gestlok_chat_private.wai_web_ligero(p.sucursal_id) and x.interaccion is null and x.wa_id is not null order by x.accion_solicitada_at,x.id limit 1 for update;';
 -- Two identical occurrences: one for fast take, one for legacy take_action.
 if position(b in d)=0 then
  if (length(d)-length(replace(d,a,'')))/length(a)<>2 then raise exception 'Versión de acciones manuales inesperada';end if;
  d:=replace(d,a,b);
 end if;
 execute d;
 f:='public.gestlok_chat_wai_ensayos_autorizados_v2(uuid,text,uuid,boolean)'::regprocedure;
 d:=pg_get_functiondef(f);
 a:='  order by trabajo desc,x.creado_at,x.id limit 200';
 b:='  and (not gestlok_chat_private.wai_web_ligero(x.sucursal_id) or exists(select 1 from gestlok_chat_private.wai_mensajes m where m.piloto_id=x.id and m.direccion=''salida'' and m.estado=''pendiente'' and m.cancelada_at is null and gestlok_chat_private.wai_web_ligero_envio(m,x)))'||chr(10)||a;
 d:=pg_temp.wai_ligero_patch(d,a,b);
 execute d;
end$patch$;
commit;
