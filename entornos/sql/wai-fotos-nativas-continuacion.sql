-- Native WhatsApp catalog media + unconditional safe navigation after an image outcome.
-- Only the currently authorized path can claim/report; no historical sends or data rewrites.
-- Restore the legacy lab motor to the verified production version before testing.
begin;
do $guard$
begin
 if md5(pg_get_functiondef('public.gestlok_chat_wai_piloto_motor(uuid,text,uuid,text,uuid,text,text,text,uuid,text)'::regprocedure)) not in ('6977af628307da5877a35fd68996c532','cfd00ef4cb37ce8972fd4a46c513faa6')
 and strpos(pg_get_functiondef('public.gestlok_chat_wai_piloto_motor(uuid,text,uuid,text,uuid,text,text,text,uuid,text)'::regprocedure), '''siguiente_v2'',true')=0 then
  raise exception 'WAI: versión del motor distinta; revisar antes de migrar';
 end if;
end $guard$;
CREATE OR REPLACE FUNCTION gestlok_chat_private.wai_encolar_foto(p gestlok_chat_private.wai_pilotos, e text, pagina jsonb)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare u text; t text; ok boolean; paginas jsonb; opciones jsonb; cfg jsonb; precios text;
begin
 
 u=pagina->>'url';
 if u='' and exists(select 1 from gestlok_chat_private.wai_carta_paginas w
   where w.sucursal_id=p.sucursal_id and w.activa and w.imagen_url='' and 'carta_'||w.clave=pagina->>'id') then
  update gestlok_chat_private.wai_atencion_hilos set ultima_carta=pagina->>'id' where hilo_id=gestlok_chat_private.wai_hilo(p);
  return gestlok_chat_private.wai_agente_poll(p,e,'Productos y precios · '||left(pagina->>'label',60),
   gestlok_chat_private.wai_ficha_opciones(p.sucursal_id,pagina->>'id',null,0));
 end if;
 if not gestlok_chat_private.wai_imagen_permitida(p.sucursal_id,u) then return false;end if;
 update gestlok_chat_private.wai_atencion_hilos set ultima_carta=pagina->>'id' where hilo_id=gestlok_chat_private.wai_hilo(p);
 t=left('Carta: '||(pagina->>'label'),1000);
 paginas=gestlok_chat_private.wai_menu_paginas(p.sucursal_id);
 cfg=gestlok_chat_private.wai_atencion_ajustes(p.sucursal_id);
 opciones=case when jsonb_array_length(paginas)>1 then jsonb_build_array(jsonb_build_object('id','menu_mas','label',case when exists(select 1 from jsonb_array_elements(paginas) v where lower(v->>'label') like '%promo%') then 'Ver otras promociones / carta' else 'Ver otras opciones de la carta' end)) else '[]'::jsonb end
 ||'[{"id":"catalogo_texto","label":"Ver productos y precios"}]'::jsonb;
 if (cfg->>'pedidos')::boolean then opciones=opciones||'[{"id":"pedido","label":"Hacer un pedido"}]'::jsonb;end if;
 opciones=opciones||'[{"id":"humano","label":"Hablar con una persona"}]'::jsonb;
 if not exists(select 1 from gestlok_chat_private.wai_sesiones w where w.habilitacion_id=p.habilitacion_id and w.imagenes_at>now()-interval '30 seconds' and w.imagenes_at>=w.solicitada_at) then
  select string_agg('• '||o.nombre||' — $'||o.precio::text,chr(10) order by o.orden,o.nombre) into precios
  from (select * from gestlok_chat_private.wai_ofertas(p.sucursal_id,pagina->>'id') limit 12) o;
  ok=gestlok_chat_private.wai_pedido_encolar(p.id,e,left(t||chr(10)||'La foto no está disponible en este momento.'||coalesce(chr(10)||precios,''),1000));
  if ok then update gestlok_chat_private.wai_mensajes set continuar_carta=opciones where piloto_id=p.id and direccion='salida' and evento=e and estado='pendiente';end if;
  return ok;
 end if;
 ok=gestlok_chat_private.wai_pedido_encolar(p.id,e,t);
 if ok then update gestlok_chat_private.wai_mensajes set imagen_url=u,continuar_carta=opciones where piloto_id=p.id and direccion='salida' and evento=e and estado='pendiente' and imagen_url is null;end if;
 return ok;
end$function$
;
CREATE OR REPLACE FUNCTION gestlok_chat_private.wai_encolar_respuesta_configurada(p gestlok_chat_private.wai_pilotos, e text, o jsonb)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare u text:=o->>'imagen_url'; texto text:=o->>'respuesta'; apto boolean;
begin
 if not gestlok_chat_private.wai_imagen_permitida(p.sucursal_id,u) then u=null;end if;
 apto=u is not null and exists(select 1 from gestlok_chat_private.wai_sesiones w where w.habilitacion_id=p.habilitacion_id and w.imagenes_at>now()-interval '30 seconds' and w.imagenes_at>=w.solicitada_at);
 if not gestlok_chat_private.wai_pedido_encolar(p.id,e,case when u is not null and not apto then left(texto||chr(10)||'La foto no está disponible en este momento.',1000) else texto end) then return false;end if;
 if apto and gestlok_chat_private.wai_pedido_encolar(p.id,e||':foto','Imagen de referencia') then
  update gestlok_chat_private.wai_mensajes set imagen_url=u where piloto_id=p.id and evento=e||':foto' and direccion='salida' and estado='pendiente' and imagen_url is null;
 end if;
 return true;
end$function$
;
CREATE OR REPLACE FUNCTION gestlok_chat_private.wai_fuera_horario(p gestlok_chat_private.wai_pilotos, m gestlok_chat_private.wai_mensajes)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare a gestlok_chat_private.wai_atencion_hilos; s gestlok_chat_private.sucursales; z gestlok_chat_private.wai_programaciones; original gestlok_chat_private.wai_mensajes;
 v jsonb; apertura timestamptz; texto text; e text:='agente:'||m.id||':horario'; n text:=gestlok_chat_private.wai_normalizar(m.texto); voto text; si boolean; no boolean; f jsonb; existe boolean; actual text;
 cerrado boolean; empresa text; cuando text; opciones jsonb; pagina gestlok_chat_private.wai_carta_paginas; precios text; ef text; paso int:=0; carta boolean:=false;
begin
 select * into a from gestlok_chat_private.wai_atencion_hilos where hilo_id=gestlok_chat_private.wai_hilo(p) for update;
 if not found or a.ciclo_id is null or a.manual or a.ficha->>'estado' in ('pendiente','revision') then return false;end if;
 -- A return greeting after purchase presents support/reorder shortcuts, even while closed.
 if a.ficha is null and n ~ '^(hola|buen[ao]s? (dias|tardes|noches)|buenas|hey|holaa+)[ !.]*$' and (gestlok_chat_private.wai_pedido_reciente(p)).id is not null then return false;end if;
 -- Do not intercept complaints or human support, including a recent order.
 if n ~ '\m(problema|reclamo|queja|gerente|humano|persona)\M' or m.evento like 'agente-voto:%:reciente_%' then return false;end if;
 select * into s from gestlok_chat_private.sucursales where id=p.sucursal_id;
 v=gestlok_chat_private.estado_atencion(s);
 cerrado=coalesce((v->>'habilitado')::boolean,false) and not coalesce((v->>'abierto')::boolean,false);
 select * into z from gestlok_chat_private.wai_programaciones where ciclo_id=a.ciclo_id for update;
 existe=found;
 if m.evento like 'agente-voto:%:programar_%' then
  voto=split_part(m.evento,':',3);
  select evento into actual from gestlok_chat_private.wai_mensajes where id::text=split_part(m.evento,':',2) and piloto_id=p.id;
  if not existe or z.estado<>'ofrecido' or actual is distinct from z.pregunta_evento then return true;end if;
 end if;
 -- Active carta pages of THIS branch, ready to be offered as poll options.
 select jsonb_agg(jsonb_build_object('id','programar_cc_'||w.clave,'label',left(w.titulo,60)) order by w.orden,w.clave) into opciones
 from (select * from gestlok_chat_private.wai_carta_paginas w where w.sucursal_id=s.id and w.activa and ('programar_cc_'||w.clave) ~ '^[-a-z0-9_]{1,40}$'
   and length(trim(coalesce(w.titulo,'')))>0 and exists(select 1 from gestlok_chat_private.wai_ofertas(s.id,'carta_'||w.clave)) order by w.orden,w.clave limit 6) w;
 if existe and z.estado='ofrecido' then
  si=coalesce(voto='programar_si',false) or n in ('si','si quiero','si programar','programar','dejar pedido','si, programar pedido','si programar pedido','programar pedido');
  no=coalesce(voto='programar_no',false) or n in ('no','no gracias','ahora no','no por ahora');
  if no then
   if not gestlok_chat_private.wai_pedido_encolar(p.id,e,'¡Gracias por escribirnos! Te esperamos cuando abramos.') then raise exception 'No se pudo responder';end if;
   update gestlok_chat_private.wai_programaciones set estado='rechazado',actualizado_at=clock_timestamp() where ciclo_id=a.ciclo_id;
   update gestlok_chat_private.wai_atencion_hilos set ficha=null,modalidad=null,espera_modalidad=false,pedido_solicitado_at=null,pedido_texto=null,pendiente=false,actualizado_at=clock_timestamp() where hilo_id=a.hilo_id;
   return true;
  end if;
  -- Browse the carta while closed: categories, then photo + prices of the chosen one.
  if cerrado and (v->>'proxima_apertura') is not null and not si then
   select * into pagina from gestlok_chat_private.wai_carta_paginas w
    where w.sucursal_id=s.id and w.activa and exists(select 1 from jsonb_array_elements(coalesce(opciones,'[]'::jsonb)) o where o->>'id'='programar_cc_'||w.clave)
      and (voto='programar_cc_'||w.clave or (voto is null and gestlok_chat_private.wai_normalizar(w.titulo)=n))
    order by w.orden,w.clave limit 1;
   carta=pagina.clave is null and (voto='programar_carta' or (voto is null and n in ('ver carta','carta','la carta','ver la carta','menu','ver menu','seguir viendo la carta')));
   if carta and coalesce(jsonb_array_length(opciones),0)=1 then
    select * into pagina from gestlok_chat_private.wai_carta_paginas w where w.sucursal_id=s.id and 'programar_cc_'||w.clave=opciones->0->>'id';
    carta=false;
   end if;
   if carta then
    ef=e||':categorias';
    if coalesce(jsonb_array_length(opciones),0)=0 then
     if not gestlok_chat_private.wai_pedido_encolar(p.id,ef||':sin_carta','Todavía no tenemos la carta cargada en este canal.')
      or not gestlok_chat_private.wai_agente_poll(p,ef,'¿Querés dejar un pedido programado para cuando abramos?','[{"id":"programar_si","label":"Sí, programar pedido"},{"id":"programar_no","label":"No, gracias"}]'::jsonb) then raise exception 'No se pudo responder';end if;
     update gestlok_chat_private.wai_mensajes set creado_at=now()+interval '1 millisecond' where piloto_id=p.id and direccion='salida' and evento=ef and estado='pendiente';
    elsif not gestlok_chat_private.wai_agente_poll(p,ef,'¿Qué te gustaría conocer?',opciones) then raise exception 'No se pudo mostrar la carta';
    end if;
    update gestlok_chat_private.wai_programaciones set pregunta_evento=ef,actualizado_at=clock_timestamp() where ciclo_id=a.ciclo_id;
    return true;
   end if;
   if pagina.clave is not null then
    ef=e||':cc';
    if pagina.imagen_url is not null and gestlok_chat_private.wai_imagen_permitida(s.id,pagina.imagen_url) then
     if exists(select 1 from gestlok_chat_private.wai_sesiones w where w.habilitacion_id=p.habilitacion_id and w.imagenes_at>now()-interval '30 seconds' and w.imagenes_at>=w.solicitada_at) then
      if not gestlok_chat_private.wai_pedido_encolar(p.id,ef||':foto',left('Carta: '||pagina.titulo,1000)) then raise exception 'No se pudo enviar la carta';end if;
      update gestlok_chat_private.wai_mensajes set imagen_url=pagina.imagen_url where piloto_id=p.id and direccion='salida' and evento=ef||':foto' and estado='pendiente' and imagen_url is null;
     elsif not gestlok_chat_private.wai_pedido_encolar(p.id,ef||':foto',left('Carta: '||pagina.titulo||chr(10)||'La foto no está disponible en este momento.',1000)) then raise exception 'No se pudo enviar la carta';
     end if;
     paso=1;
    end if;
    select string_agg('• '||o.nombre||coalesce(' — $'||replace(to_char(o.precio,'FM999,999,990'),',','.'),''),chr(10) order by o.orden,o.nombre) into precios
    from gestlok_chat_private.wai_ofertas(s.id,'carta_'||pagina.clave) o;
    if precios is not null then
     if not gestlok_chat_private.wai_pedido_encolar(p.id,ef||':precios',left(pagina.titulo||chr(10)||precios,1000)) then raise exception 'No se pudo enviar los precios';end if;
     update gestlok_chat_private.wai_mensajes set creado_at=now()+make_interval(secs=>paso/1000.0) where piloto_id=p.id and direccion='salida' and evento=ef||':precios' and estado='pendiente';
     paso=paso+1;
    end if;
    if not gestlok_chat_private.wai_agente_poll(p,ef,'¿Querés dejar un pedido programado para cuando abramos?','[{"id":"programar_si","label":"Sí, programar pedido"},{"id":"programar_carta","label":"Seguir viendo la carta"},{"id":"programar_no","label":"No, gracias"}]'::jsonb) then raise exception 'No se pudo ofrecer programación';end if;
    update gestlok_chat_private.wai_mensajes set creado_at=now()+make_interval(secs=>paso/1000.0) where piloto_id=p.id and direccion='salida' and evento=ef and estado='pendiente';
    update gestlok_chat_private.wai_atencion_hilos set ultima_carta='carta_'||pagina.clave where hilo_id=a.hilo_id;
    update gestlok_chat_private.wai_programaciones set pregunta_evento=ef,actualizado_at=clock_timestamp() where ciclo_id=a.ciclo_id;
    return true;
   end if;
  end if;
 else si=false;end if;
 if cerrado then
  apertura=(v->>'proxima_apertura')::timestamptz;
  if apertura is null then
   if not gestlok_chat_private.wai_pedido_encolar(p.id,e,'Ahora estamos cerrados. El comercio todavía no indicó su próxima apertura. Una persona revisará tu mensaje.') then raise exception 'No se pudo responder';end if;
   update gestlok_chat_private.wai_atencion_hilos set manual=true,pendiente=true where hilo_id=a.hilo_id;
   return true;
  end if;
  if existe and z.estado='aceptado' and z.apertura=apertura then return false;end if;
  if not si or z.apertura is distinct from apertura then
   select coalesce(nullif(trim(x.nombre_publico),''),s.nombre) into empresa from gestlok_chat_private.empresas x where x.tenant_id=s.tenant_id;
   cuando=coalesce(v->>'proximo_texto','pronto');
   if cuando ~ '[0-9]{1,2}:[0-9]{2}$' then cuando=cuando||' hs';end if;
   texto='¡Hola! 👋 Gracias por comunicarte con '||coalesce(empresa,s.nombre,'nosotros')||'.'||chr(10)||'En este momento estamos cerrados. Volvemos a abrir '||cuando||'.';
   if not gestlok_chat_private.wai_pedido_encolar(p.id,e||':aviso',texto)
    or not gestlok_chat_private.wai_agente_poll(p,e,'¿En qué podemos ayudarte?',
      case when coalesce(jsonb_array_length(opciones),0)>0 then '[{"id":"programar_carta","label":"Ver carta"}]'::jsonb else '[]'::jsonb end
      ||'[{"id":"programar_si","label":"Programar pedido"},{"id":"programar_no","label":"No, gracias"}]'::jsonb) then raise exception 'No se pudo ofrecer programación';end if;
   -- The greeting always arrives before its poll.
   update gestlok_chat_private.wai_mensajes set creado_at=now()+interval '1 millisecond' where piloto_id=p.id and direccion='salida' and evento=e and estado='pendiente';
   insert into gestlok_chat_private.wai_programaciones(ciclo_id,estado,apertura,pregunta_evento,entrada_id) values(a.ciclo_id,'ofrecido',apertura,e,case when existe and z.estado='ofrecido' then z.entrada_id else m.id end)
   on conflict(ciclo_id) do update set estado='ofrecido',apertura=excluded.apertura,pregunta_evento=excluded.pregunta_evento,entrada_id=excluded.entrada_id,actualizado_at=clock_timestamp();
   -- Raw product recognition can create a pending flag before the assistant.
   -- Do not expose this as a manager-ready order until the customer opts in.
   if a.ficha is null then update gestlok_chat_private.wai_atencion_hilos set pedido_solicitado_at=null,pedido_texto=null,pendiente=false where hilo_id=a.hilo_id;end if;
   return true;
  end if;
 elsif not (existe and z.estado='ofrecido' and si) then return false;
 end if;
 -- A valid yes: if the shop opened while asking, continue as an ordinary order.
 if apertura is not null then
  update gestlok_chat_private.wai_programaciones set estado='aceptado',actualizado_at=clock_timestamp() where ciclo_id=a.ciclo_id;
 else
  delete from gestlok_chat_private.wai_programaciones where ciclo_id=a.ciclo_id and estado='ofrecido';
 end if;
 if not gestlok_chat_private.wai_pedido_encolar(p.id,e,case when apertura is null then '¡Ya abrimos! Podés hacer tu pedido.' else '¡Perfecto! Tu pedido quedará programado para el '||gestlok_chat_private.wai_fecha_programada(apertura)||'. El gerente lo confirmará cuando abra el local.' end) then raise exception 'No se pudo confirmar programación';end if;
 f=a.ficha;
 if f is not null and f->>'estado'='cotizacion' then
  f=(f-'programado_para')||case when apertura is not null then jsonb_build_object('programado_para',apertura) else '{}'::jsonb end;
  if not gestlok_chat_private.wai_carrito_mostrar(p,e||':cotizacion',f,true) then raise exception 'No se pudo mostrar el resumen';end if;
  update gestlok_chat_private.wai_atencion_hilos set ficha=f||jsonb_build_object('espera',e||':cotizacion'),actualizado_at=clock_timestamp() where hilo_id=a.hilo_id;
 else
  select * into original from gestlok_chat_private.wai_mensajes where id=z.entrada_id and piloto_id=p.id and ciclo_id=a.ciclo_id;
  if original.id is not null and gestlok_chat_private.wai_pedido_guiado(p,original) then
   -- The confirmation always arrives before the next step of the order.
   update gestlok_chat_private.wai_mensajes set creado_at=now()+interval '1 millisecond' where piloto_id=p.id and direccion='salida' and estado='pendiente' and creado_at=now() and evento<>e;
   return true;
  end if;
  if not gestlok_chat_private.wai_menu_invitar(p,e||':carta') then
   if not gestlok_chat_private.wai_pedido_encolar(p.id,e||':carta','Contame qué querés pedir. El comercio revisará tu solicitud.') then raise exception 'No se pudo continuar';end if;
  end if;
 end if;
 update gestlok_chat_private.wai_mensajes set creado_at=now()+interval '1 millisecond' where piloto_id=p.id and direccion='salida' and estado='pendiente' and creado_at=now() and evento<>e;
 return true;
end$function$
;
CREATE OR REPLACE FUNCTION public.gestlok_chat_wai_piloto_motor(p_id uuid, p_clave text, p_revision uuid, p_accion text, p_piloto uuid DEFAULT NULL::uuid, p_jid text DEFAULT NULL::text, p_evento text DEFAULT NULL::text, p_texto text DEFAULT NULL::text, p_mensaje uuid DEFAULT NULL::uuid, p_estado text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare p gestlok_chat_private.wai_pilotos%rowtype; m gestlok_chat_private.wai_mensajes%rowtype; jid text; entrada uuid; voto jsonb;
begin
 if p_clave is null or p_clave !~ '^[a-f0-9]{64}$' or not exists(
 select 1 from gestlok_chat_private.wai_sesiones w join gestlok_chat_private.whatsapp_premium_habilitaciones h on h.id=w.habilitacion_id
 where w.habilitacion_id=p_id and w.clave_hash=encode(sha256(convert_to(p_clave,'UTF8')),'hex') and w.revision=p_revision and w.estado='conectado' and w.senal_at>=h.actualizada_at and w.senal_at>now()-interval '30 seconds' and w.wa_verificada_at>now()-interval '35 seconds' and h.habilitada) then return null;end if;
 -- Legacy connector must not choose an arbitrary customer if more than one is authorized.
 if p_piloto is null and (select count(*) from gestlok_chat_private.wai_pilotos x where x.habilitacion_id=p_id and gestlok_chat_private.wai_piloto_vigente(x))>1 then return null;end if;
 select x.* into p from gestlok_chat_private.wai_pilotos x where x.habilitacion_id=p_id and (p_piloto is null or x.id=p_piloto) and gestlok_chat_private.wai_piloto_vigente(x) order by x.creado_at desc limit 1 for update;
 if not found then return null;end if;
 if p_accion='control' then
  update gestlok_chat_private.wai_sesiones set opciones_at=case when p_estado in ('opciones_v1','opciones_imagen_v1','opciones_imagen_v2') then now() else null end,imagenes_at=case when p_estado in ('opciones_imagen_v1','opciones_imagen_v2') then now() else null end,salsas_at=case when p_estado='opciones_imagen_v2' then now() else null end where habilitacion_id=p_id;
  perform gestlok_chat_private.wai_pedido_tick(p);
  perform gestlok_chat_private.wai_cierre_tick(p);
  if p_estado in ('opciones_v1','opciones_imagen_v1','opciones_imagen_v2') then perform gestlok_chat_private.wai_atencion_tick(p);perform gestlok_chat_private.wai_agente_tick(p);end if; return jsonb_build_object('id',p.id,'tester',p.tester,'vence_at',p.vence_at,'creado_at',p.creado_at,'hora_servidor',clock_timestamp(),'siguiente_v2',true,'salientes',coalesce((select jsonb_agg(jsonb_build_object('wa_id',sm.wa_id,'ruta',sm.wa_ruta,'accion_id',sm.wa_accion_id)) from gestlok_chat_private.wai_mensajes sm where sm.piloto_id=p.id and sm.direccion='salida' and sm.wa_id is not null),'[]'::jsonb));end if;
 if p_piloto is distinct from p.id then return null;end if;
 if p_accion='alerta' then
  if p_estado not in ('voto_no_descifrado','voto_no_registrado','entrada_no_registrada','cola_llena','sincronizacion_pendiente') or p_estado is null then return null;end if;
  update gestlok_chat_private.wai_pilotos set alerta_sync=p_estado,alerta_sync_at=clock_timestamp() where id=p.id;
  return jsonb_build_object('ok',true);
 elsif p_accion='voto' then
  voto=gestlok_chat_private.wai_recibir_voto(p,p_jid,p_evento,p_texto);
  if coalesce((voto->>'ok')::boolean,false) and not coalesce((voto->>'ignorada')::boolean,false) and coalesce((voto->>'completo')::boolean,true) then
   if not exists(select 1 from gestlok_chat_private.wai_mensajes z where z.piloto_id=p.id and z.wa_id=p_evento and z.interaccion->>'tipo' in ('pedido','resena')) then
    perform gestlok_chat_private.wai_atencion_tick(p);
    perform gestlok_chat_private.wai_agente_tick(p);
   end if;
   begin
    perform gestlok_chat_private.wai_pedido_tick(p);
   exception when others then
    update gestlok_chat_private.wai_pilotos set alerta_sync='sincronizacion_pendiente',alerta_sync_at=now() where id=p.id;
   end;
  end if;
  return voto;
 elsif p_accion='agenda' then
  if p_jid is null or p_jid !~ '^[1-9][0-9]{7,14}@s\.whatsapp\.net$' or gestlok_chat_private.whatsapp_exclusion_key('+'||split_part(p_jid,'@',1)) is distinct from gestlok_chat_private.whatsapp_exclusion_key(p.tester)
   or p_texto is null or length(btrim(p_texto)) not between 1 and 100 or p_texto ~ '[[:cntrl:]]' then return null;end if;
  insert into gestlok_chat_private.wai_nombres_agenda(habilitacion_id,numero_clave,nombre,sincronizado_at)
  values(p.habilitacion_id,gestlok_chat_private.whatsapp_exclusion_key(p.tester),btrim(p_texto),now())
  on conflict(habilitacion_id,numero_clave) do update set nombre=excluded.nombre,sincronizado_at=excluded.sincronizado_at;
  return jsonb_build_object('ok',true);
 elsif p_accion='recibir' then
  if p_jid is null or p_jid !~ '^[1-9][0-9]{7,14}@s\.whatsapp\.net$' or gestlok_chat_private.whatsapp_exclusion_key('+'||split_part(p_jid,'@',1)) is distinct from gestlok_chat_private.whatsapp_exclusion_key(p.tester)
   or p_evento is null or length(p_evento) not between 1 and 200 or p_texto is null or length(btrim(p_texto)) not between 1 and 1000 then return null;end if;
  perform gestlok_chat_private.wai_cierre_tick(p);
  insert into gestlok_chat_private.wai_mensajes(piloto_id,direccion,texto,evento,jid,estado) values(p.id,'entrada',p_texto,p_evento,p_jid,'recibido') on conflict(piloto_id,direccion,evento) do nothing returning id into entrada;
  if entrada is not null then
   if gestlok_chat_private.wai_postventa_texto(p,entrada,p_texto) then
    update gestlok_chat_private.wai_mensajes set ciclo_id=(select ciclo_id from gestlok_chat_private.wai_atencion_hilos where hilo_id=gestlok_chat_private.wai_hilo(p)) where id=entrada;
    perform gestlok_chat_private.wai_pedido_tick(p);
    return jsonb_build_object('ok',true);
   end if;
   perform gestlok_chat_private.wai_ciclo_entrada(p,entrada);
   if not (gestlok_chat_private.wai_atencion_ajustes(p.sucursal_id)->>'agente_activo')::boolean or coalesce((select wh.manual from gestlok_chat_private.wai_atencion_hilos wh where wh.hilo_id=gestlok_chat_private.wai_hilo(p)),false) then update gestlok_chat_private.wai_mensajes set agente_procesado_at=clock_timestamp() where id=entrada;end if;
   if exists(select 1 from gestlok_chat_private.wai_sesiones w where w.habilitacion_id=p_id and w.opciones_at>now()-interval '30 seconds' and w.opciones_at>=w.solicitada_at) then
    perform gestlok_chat_private.wai_atencion_tick(p);
    perform gestlok_chat_private.wai_agente_tick(p);
   end if;
   perform gestlok_chat_private.wai_pedido_tick(p);
  end if;
  return jsonb_build_object('ok',true);
 elsif p_accion='recibir_salida' then
  -- Authenticated fromMe event, mirrored from the linked phone; never enqueue a send.
  if p_jid is null or p_jid !~ '^[1-9][0-9]{7,14}@s\.whatsapp\.net$' or gestlok_chat_private.whatsapp_exclusion_key('+'||split_part(p_jid,'@',1)) is distinct from gestlok_chat_private.whatsapp_exclusion_key(p.tester)
   or p_evento is null or p_evento !~ '^[A-Za-z0-9_-]{1,200}$' or p_texto is null or length(btrim(p_texto)) not between 1 and 1000 or p_estado is null or p_estado not in ('enviado','entregado') then return null;end if;
  insert into gestlok_chat_private.wai_mensajes(piloto_id,direccion,texto,evento,jid,estado,wa_id,wa_ruta,origen,entregado_at)
  values(p.id,'salida',p_texto,p_evento,p_jid,'aceptado',p_evento,p_jid,'telefono',case when p_estado='entregado' then now() end)
  on conflict do nothing;
  return jsonb_build_object('ok',true);
 elsif p_accion='tomar' then
  -- Same authenticated, row-locked claim; a new connector saves a round trip.
  if p_texto='siguiente_v2' then
   select * into m from gestlok_chat_private.wai_mensajes x where x.piloto_id=p.id and x.direccion='salida' and x.accion_estado='pendiente' and x.interaccion is null and x.wa_id is not null order by x.accion_solicitada_at,x.id limit 1 for update;
   if found then
    if (m.accion_tipo='editar' and m.creado_at<=now()-interval '15 minutes') or m.accion_solicitada_at<=now()-interval '60 seconds' then
     update gestlok_chat_private.wai_mensajes set accion_estado='incierto' where id=m.id;
    else
     update gestlok_chat_private.wai_mensajes set accion_estado='reservado',accion_reservada_at=now() where id=m.id;
     return jsonb_build_object('accion',jsonb_build_object('id',m.id,'wa_id',m.wa_id,'ruta',m.wa_ruta,'tipo',m.accion_tipo,'texto',m.accion_texto));
    end if;
   end if;
  end if;
  perform gestlok_chat_private.wai_pedido_tick(p);
  select x.jid into jid from gestlok_chat_private.wai_mensajes x join gestlok_chat_private.wai_pilotos q on q.id=x.piloto_id where x.direccion='entrada' and x.jid is not null and q.sucursal_id=p.sucursal_id and q.habilitacion_id=p.habilitacion_id and gestlok_chat_private.whatsapp_exclusion_key(q.tester)=gestlok_chat_private.whatsapp_exclusion_key(p.tester) order by x.creado_at desc,x.id desc limit 1;
  if jid is null then return null;end if;
  update gestlok_chat_private.wai_mensajes x set cancelada_at=clock_timestamp() where x.piloto_id=p.id and x.direccion='salida' and x.estado='pendiente' and x.cancelada_at is null and x.interaccion is not null and gestlok_chat_private.wai_votacion_estado(x) not in ('pendiente','abierta');
  select * into m from gestlok_chat_private.wai_mensajes x where x.piloto_id=p.id and x.direccion='salida' and x.estado='pendiente' and x.cancelada_at is null and x.evento not like 'pedido:%:consulta' and (x.interaccion is null or p_estado in ('opciones_v1','opciones_imagen_v1','opciones_imagen_v2')) and (x.imagen_url is null or p_estado in ('opciones_imagen_v1','opciones_imagen_v2')) and (x.interaccion->>'tipo' is distinct from 'salsas' or p_estado='opciones_imagen_v2') order by x.creado_at,x.id limit 1 for update;
  if not found then return null;end if;
  if m.origen='wai' and m.creado_at>clock_timestamp()-interval '4 seconds' then
   if p_texto in ('espera_v1','siguiente_v2') then
    return jsonb_build_object('espera_ms',least(4000,greatest(1,ceil(extract(epoch from (m.creado_at+interval '4 seconds'-clock_timestamp()))*1000)::integer)));
   end if;
   return null;
  end if;
  update gestlok_chat_private.wai_mensajes set estado='reservado',reservado_at=now() where id=m.id;
  return jsonb_build_object('id',m.id,'jid',jid,'texto',case when m.imagen_url is not null then '' else m.texto end,'imagen_url',m.imagen_url,'interaccion',case when m.interaccion is null then null else jsonb_build_object('pregunta',m.interaccion->>'pregunta','multiple',coalesce((m.interaccion->>'multiple')::boolean,false),'opciones',(select jsonb_agg(jsonb_build_object('id',v->>'id','label',v->>'label')) from jsonb_array_elements(m.interaccion->'opciones') v)) end);
 elsif p_accion='entrega' then
  if p_evento is null then return null; end if;
  update gestlok_chat_private.wai_mensajes set entregado_at=coalesce(entregado_at,now()) where piloto_id=p.id and direccion='salida' and wa_id=p_evento and estado='aceptado';
  if found then return jsonb_build_object('ok',true); end if;
  update gestlok_chat_private.wai_mensajes set accion_entregada_at=coalesce(accion_entregada_at,now()) where piloto_id=p.id and direccion='salida' and wa_accion_id=p_evento and accion_estado='enviado';
  return jsonb_build_object('ok',found);
 elsif p_accion='tomar_accion' then
  select * into m from gestlok_chat_private.wai_mensajes x where x.piloto_id=p.id and x.direccion='salida' and x.accion_estado='pendiente' and x.interaccion is null and x.wa_id is not null order by x.accion_solicitada_at,x.id limit 1 for update;
  if not found then return null;end if;
  -- No reintentar una corrección vencida ni una acción ya reservada.
  if (m.accion_tipo='editar' and m.creado_at<=now()-interval '15 minutes') or m.accion_solicitada_at<=now()-interval '60 seconds' then
    update gestlok_chat_private.wai_mensajes set accion_estado='incierto' where id=m.id;return null;
  end if;
  update gestlok_chat_private.wai_mensajes set accion_estado='reservado',accion_reservada_at=now() where id=m.id;
  return jsonb_build_object('id',m.id,'wa_id',m.wa_id,'ruta',m.wa_ruta,'tipo',m.accion_tipo,'texto',m.accion_texto);
 elsif p_accion='resultado_accion' then
  if p_estado not in ('aceptado','incierto') or p_estado is null or (p_estado='aceptado' and (p_evento is null or p_evento !~ '^[A-Za-z0-9_-]{1,200}$')) then return null; end if;
  update gestlok_chat_private.wai_mensajes
   set texto=case when p_estado='aceptado' then case when accion_tipo='editar' then accion_texto else 'Mensaje eliminado' end else texto end,
       editado_at=case when p_estado='aceptado' and accion_tipo='editar' then now() else editado_at end,
       eliminado_at=case when p_estado='aceptado' and accion_tipo='eliminar' then now() else eliminado_at end,
       accion_estado=case when p_estado='aceptado' then 'enviado' else 'incierto' end,
       wa_accion_id=case when p_estado='aceptado' then p_evento else null end,accion_texto=null
   where id=p_mensaje and piloto_id=p.id and direccion='salida' and accion_estado='reservado';
  return jsonb_build_object('ok',found);
 elsif p_accion='resultado' then
  if p_estado is null or p_estado not in ('aceptado','incierto') then return null;end if;
  if p_estado='aceptado' and (p_evento is not null or p_jid is not null) then
    if p_evento is null or p_evento !~ '^[A-Za-z0-9_-]{1,200}$' or p_jid is null
      or not (p_jid ~ '^[1-9][0-9]{7,14}@s\.whatsapp\.net$' or p_jid ~ '^[0-9]{1,20}@lid$')
      or (p_jid like '%@s.whatsapp.net' and gestlok_chat_private.whatsapp_exclusion_key('+'||split_part(p_jid,'@',1)) is distinct from gestlok_chat_private.whatsapp_exclusion_key(p.tester))
    then return null;end if;
  end if;
  update gestlok_chat_private.wai_mensajes set estado=p_estado,wa_id=case when p_estado='aceptado' then p_evento end,wa_ruta=case when p_estado='aceptado' then p_jid end where id=p_mensaje and piloto_id=p.id and direccion='salida' and estado='reservado' returning * into m;
  if not found then return jsonb_build_object('ok',false);end if;
  if (p_estado='aceptado' or p_estado='incierto' and m.imagen_url is not null) and m.continuar_texto is not null and m.ciclo_id is not null and exists(select 1 from gestlok_chat_private.wai_atencion_hilos h join gestlok_chat_private.wai_ciclos ci on ci.id=h.ciclo_id where h.hilo_id=gestlok_chat_private.wai_hilo(p) and ci.id=m.ciclo_id and ci.cerrado_at is null and not h.manual) and not exists(select 1 from gestlok_chat_private.wai_mensajes x where x.piloto_id=p.id and x.ciclo_id=m.ciclo_id and x.direccion='entrada' and x.agente_procesado_at is not null and x.creado_at>m.creado_at) then
   perform gestlok_chat_private.wai_pedido_encolar(p.id,'agente:continuar:'||m.id,m.continuar_texto);
  end if;
  if p_estado='aceptado' and m.evento like 'pedido:%:preparacion' then
   perform gestlok_chat_private.wai_resena_invitar(p,o) from gestlok_chat_private.wai_pedidos o where o.hilo_id=gestlok_chat_private.wai_hilo(p) and m.evento in ('pedido:'||o.id||':preparacion','pedido:'||o.id||':entregado') and o.estado in ('preparacion','listo','en_camino','entregado');
  end if;
  if p_estado='aceptado' and (m.evento like 'pedido:%:preparacion' or m.evento like 'pedido:%:resena') then perform gestlok_chat_private.wai_cerrar_tras_resena(p);end if;
  if p_estado='incierto' and m.evento like 'pedido:%:resena' then update gestlok_chat_private.wai_pilotos set alerta_sync='sincronizacion_pendiente',alerta_sync_at=now() where id=p.id;end if;
  -- Failure is not a reason to strand the customer. Never resend the same photo automatically.
  if (p_estado='aceptado' or p_estado='incierto' and m.imagen_url is not null) and m.continuar_carta is not null and m.ciclo_id is not null and exists(select 1 from gestlok_chat_private.wai_atencion_hilos h join gestlok_chat_private.wai_ciclos ci on ci.id=h.ciclo_id where h.hilo_id=gestlok_chat_private.wai_hilo(p) and ci.id=m.ciclo_id and ci.cerrado_at is null and not h.manual) and not exists(select 1 from gestlok_chat_private.wai_mensajes x where x.piloto_id=p.id and x.ciclo_id=m.ciclo_id and x.direccion='entrada' and x.agente_procesado_at is not null and x.creado_at>m.creado_at) then
   perform gestlok_chat_private.wai_agente_poll(p,'agente:continuar:'||m.id,case when p_estado='incierto' then 'No pudimos confirmar el envío de la foto. ¿Qué te gustaría hacer ahora?' else '¿Qué te gustaría hacer ahora?' end,m.continuar_carta);
  end if;
  return jsonb_build_object('ok',true);
 end if;
 return null;
end$function$
;
do $browse$
declare d text; antes text:=$old$n in ('carta','menu','carta interactiva','menu interactivo','hacer un pedido','quiero hacer un pedido','hacer otro pedido','pedido','pedir')$old$;
 despues text:=$new$(n in ('carta interactiva','menu interactivo','hacer un pedido','quiero hacer un pedido','hacer otro pedido','pedido','pedir') or (n in ('carta','menu') and jsonb_array_length(gestlok_chat_private.wai_menu_paginas(p.sucursal_id))=0))$new$;
begin
 select pg_get_functiondef('gestlok_chat_private.wai_pedido_guiado(gestlok_chat_private.wai_pilotos,gestlok_chat_private.wai_mensajes)'::regprocedure) into d;
 if strpos(d,despues)=0 then
  if strpos(d,antes)=0 then raise exception 'WAI: versión de pedido guiado distinta';end if;
  execute replace(d,antes,despues);
 end if;
end $browse$;
revoke all on function gestlok_chat_private.wai_encolar_foto(gestlok_chat_private.wai_pilotos,text,jsonb) from public,anon,authenticated;
revoke all on function gestlok_chat_private.wai_encolar_respuesta_configurada(gestlok_chat_private.wai_pilotos,text,jsonb) from public,anon,authenticated;
commit;

