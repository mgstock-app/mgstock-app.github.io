-- WAI · Local cerrado con carta y pedido programado (29/11/2026).
-- Cuando el local está cerrado, el cliente recibe:
--   1) «¡Hola! 👋 Gracias por comunicarte con <empresa>. En este momento estamos cerrados.
--      Volvemos a abrir <cuándo> hs.» + encuesta «¿En qué podemos ayudarte?»:
--      Ver carta · Programar pedido · No, gracias
--   2) Ver carta → «¿Qué te gustaría conocer?» con las páginas activas de la carta de
--      ESA sucursal (máx. 6, las mismas que configura el local en Botones y respuestas).
--   3) Categoría → foto de la página + productos y precios + «¿Querés dejar un pedido
--      programado para cuando abramos?»: Sí, programar pedido · Seguir viendo la carta · No, gracias
-- Reemplaza solo gestlok_chat_private.wai_fuera_horario. Programar pedido, «No, gracias»,
-- reclamos, atención manual y la reapertura mientras se pregunta siguen igual que antes.
-- Los mensajes de cada paso se ordenan explícitamente (creado_at es la hora de la transacción).
begin;
create or replace function gestlok_chat_private.wai_fuera_horario(p gestlok_chat_private.wai_pilotos, m gestlok_chat_private.wai_mensajes)
 returns boolean
 language plpgsql
 set search_path to ''
as $function$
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
     elsif not gestlok_chat_private.wai_pedido_encolar(p.id,ef||':foto',left('Carta: '||pagina.titulo||chr(10)||pagina.imagen_url,1000)) then raise exception 'No se pudo enviar la carta';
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
end$function$;
commit;
