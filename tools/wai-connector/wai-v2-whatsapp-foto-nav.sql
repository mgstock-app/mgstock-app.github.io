-- Candidate continuation after confirmed physical photo; no automatic activation.
begin;
alter table gestlok_chat_private.wai_v2_comercial_trabajos add column if not exists continuacion_de uuid;
create unique index if not exists wai_v2_foto_nav_unica on gestlok_chat_private.wai_v2_comercial_trabajos(sucursal_id,continuacion_de) where continuacion_de is not null;
create or replace function gestlok_chat_private.wai_v2_foto_nav(t gestlok_chat_private.wai_v2_comercial_trabajos)
returns jsonb language plpgsql volatile set search_path='' as $$
declare cat text; conf jsonb;n int;promos boolean;pedido boolean;txt text:='¿Qué te gustaría hacer ahora?';
begin
 if t.estado not in ('enviado','entregado') or t.tipo<>'texto' or t.media->>'kind' is distinct from 'carta' or t.menu_consulta is null or t.menu_consulta!~'^(categoria|foto) [a-z0-9 ]{1,90}$' or t.vence_at<=clock_timestamp() or not exists(select 1 from gestlok_chat_private.wai_v2_menu_whatsapp_config where sucursal_id=t.sucursal_id and activa and fotos and botones_nativos) then return null;end if;
 cat:=substr(t.menu_consulta,strpos(t.menu_consulta,' ')+1);
 conf:=gestlok_chat_private.wai_v2_menu_responder(t.sucursal_id,t.menu_consulta);
 if conf->'media' is distinct from t.media or conf->>'texto' is distinct from t.texto then return null;end if;
 select count(*),coalesce(bool_or(lower(titulo) like '%promo%'),false) into n,promos from (select titulo from gestlok_chat_private.wai_carta_paginas where sucursal_id=t.sucursal_id and activa and length(titulo) between 1 and 90 order by orden,clave limit 21) paginas;
 pedido:=gestlok_chat_private.wai_v2_config_real(t.sucursal_id,'pedido') is not null;
 -- Fallback wording remains usable on a client without poll support.
 txt:=txt||chr(10)||case when n>1 then 'Escribí CARTA para seguir viendo.'||chr(10) else '' end||'Escribí PRECIOS '||cat||' para consultar productos y precios.'||chr(10)||case when pedido then 'Escribí PEDIDO para pedir.'||chr(10) else '' end||'Escribí PERSONA para hablar con nuestro equipo.';
 return jsonb_build_object('texto',txt,'interaccion',jsonb_build_object('consulta','foto_nav','categoria',cat,'otras',n>1,'promos',promos,'pedido',pedido));
end$$;
revoke all on function gestlok_chat_private.wai_v2_foto_nav(gestlok_chat_private.wai_v2_comercial_trabajos) from public,anon,authenticated;
-- Surgical patch of current live definition, not an old snapshot replacement.
-- Require the #899 claim access checks and #894 columns. Fail before changing
-- semantics if a later contract no longer has the audited anchors.
do $patch$
declare d text; a text; b text; j int; 
 anchors text[]:=array[$a$interaccion_actual jsonb;$a$,$a$  if t.menu_consulta is not null then
   conf:=$a$,$a$ if p_operacion not in ('resultado','entrega') then return null;end if;
 return gestlok_chat_private.wai_v2_comercial_operacion$a$];
 replacements text[]:=array[$a$interaccion_actual jsonb;primario gestlok_chat_private.wai_v2_comercial_trabajos%rowtype;registrado jsonb;nav jsonb;n int;$a$,$a$  if t.menu_consulta='foto_nav' then
   select * into primario from gestlok_chat_private.wai_v2_comercial_trabajos where sucursal_id=p_sucursal and trabajo_id=t.continuacion_de;
   nav:=case when found then gestlok_chat_private.wai_v2_foto_nav(primario) else null end;
   validar:=validar and not c.manual and c.archivado_at is null and c.telefono=t.destino and c.ultimo_contacto_at<=primario.creado_at and nav is not null and t.destino=primario.destino and t.epoca_global=primario.epoca_global and t.epoca_local=primario.epoca_local and t.texto=nav->>'texto';
   interaccion_actual:=nav-'texto';
  elsif t.menu_consulta is not null then
   conf:=$a$,$a$ if p_operacion not in ('resultado','entrega') then return null;end if;
 if p_operacion='resultado' and p_datos?'media_enviada' then
  if p_datos->'media_enviada'<>'true'::jsonb or p_datos->>'estado'<>'enviado' or p_datos<>jsonb_build_object('trabajo_id',p_datos->>'trabajo_id','reserva',p_datos->>'reserva','estado','enviado','media_enviada',true) then return null;end if;
  -- Underlying exact-scope authorization + result transition holds row and lease locks.
  registrado:=gestlok_chat_private.wai_v2_comercial_operacion(p_sucursal,p_linea,p_equipo,p_instancia,p_generacion,p_token,p_operacion,p_datos-'media_enviada');
  if registrado->>'estado' is distinct from 'registrado' then return registrado;end if;
  select * into t from gestlok_chat_private.wai_v2_comercial_trabajos where sucursal_id=p_sucursal and trabajo_id=(p_datos->>'trabajo_id')::uuid and equipo_id=p_equipo and instancia=p_instancia and generacion=p_generacion and reserva=(p_datos->>'reserva')::uuid;
  if not found then return registrado;end if;
  nav:=gestlok_chat_private.wai_v2_foto_nav(t);if nav is null then return registrado;end if;
  select * into c from gestlok_chat_private.wai_v2_contactos where sucursal_id=p_sucursal and clave=gestlok_chat_private.whatsapp_exclusion_key('+'||t.destino) for share;
  if not found or c.manual or c.archivado_at is not null or c.telefono is distinct from t.destino or c.ultimo_contacto_at is null or c.ultimo_contacto_at>t.creado_at or gestlok_chat_private.wai_v2_excluido(p_sucursal,t.destino) or t.vence_at<=clock_timestamp() then return registrado;end if;
  insert into gestlok_chat_private.wai_v2_comercial_trabajos(sucursal_id,evento,tipo,destino,texto,epoca_global,epoca_local,vence_at,menu_consulta,continuacion_de)
  values(p_sucursal,encode(sha256(convert_to(t.evento||':foto-nav-v1','UTF8')),'hex'),'texto',t.destino,nav->>'texto',t.epoca_global,t.epoca_local,least(t.vence_at,clock_timestamp()+interval '60 seconds'),'foto_nav',t.trabajo_id) on conflict do nothing;
  get diagnostics n=row_count;
  return registrado||jsonb_build_object('mas',n=1);
 end if;
 return gestlok_chat_private.wai_v2_comercial_operacion$a$];
begin
 d:=pg_get_functiondef('gestlok_chat_private.wai_v2_business_operacion(uuid,uuid,uuid,uuid,uuid,text,text,jsonb)'::regprocedure);
 if strpos(d,'t.acceso_tipo is not null')=0 or strpos(d,'t.acceso_clave=c.clave')=0 or strpos(d,'c.publicidad_consentimiento_at is not null')=0 or strpos(d,'gestlok_chat_private.wai_v2_acceso_contenido(p_sucursal,t.acceso_tipo)')=0 then raise exception 'Aplicar primero acceso manual #899';end if;
 if not exists(select 1 from pg_attribute where attrelid='gestlok_chat_private.wai_v2_contactos'::regclass and attname='archivado_at' and not attisdropped) then raise exception 'Aplicar primero organización #894';end if;
 if strpos(d,'t.menu_consulta=''foto_nav''')>0 then
  if strpos(d,'p_datos?''media_enviada''')=0 or strpos(d,'c.archivado_at is null')=0 then raise exception 'Continuación parcial, revisar contrato';end if;
  return;
 end if;
 for j in 1..array_length(anchors,1) loop
  a:=anchors[j];b:=replacements[j];
  if (length(d)-length(replace(d,a,'')))/length(a)<>1 then raise exception 'Revisar contrato de continuación: ancla %',j;end if;
  d:=replace(d,a,b);
 end loop;
 execute d;
end$patch$;
commit;
