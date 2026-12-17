-- Los locales Mi Gusto con enlace externo no generan comandas internas por mensajes sueltos.
create or replace function gestlok_chat_private.wai_pedidos_internos(s uuid)
returns boolean language sql stable set search_path='' as $$
 select coalesce((gestlok_chat_private.wai_atencion_ajustes(s)->>'pedidos')::boolean,false)
   and not (gestlok_chat_private.wai_migusto_enlace(s) is not null and gestlok_chat_private.wai_link_pedido_activo(s))
$$;
create or replace function gestlok_chat_private.wai_promociones_opciones(paginas jsonb, texto text)
returns jsonb language sql stable set search_path='' as $$
 select case when gestlok_chat_private.wai_normalizar(texto) ~ '\m(promo|promos|promocion|promociones|oferta|ofertas|descuento|descuentos|combo|combos|almuerzo|almuerzos)\M'
  and gestlok_chat_private.wai_normalizar(texto) !~ '\m(reclamo|problema|queja|cancelar|cancelo|devolucion|devolver|error|me cobraron|no me|mi pedido)\M'
  then coalesce((select jsonb_agg(jsonb_build_object('id',v->>'id','label',v->>'label') order by ord)
   from (select v,ord from jsonb_array_elements(coalesce(paginas,'[]'::jsonb)) with ordinality z(v,ord)
     where gestlok_chat_private.wai_normalizar(v->>'label') ~ '\m(promo|promos|promocion|promociones|oferta|ofertas|almuerzo|almuerzos|combo|combos)\M' order by ord limit 6) q),'[]'::jsonb)
  else '[]'::jsonb end
$$;
-- Una respuesta manual confirmada retira el aviso; publicidad, invitaciones y
-- mensajes fallidos no cuentan. Los reclamos conservan su aviso.
create or replace function gestlok_chat_private.wai_respuesta_humana_confirmada(m gestlok_chat_private.wai_mensajes)
returns boolean language sql stable set search_path='' as $$
 select coalesce(m.direccion='salida' and m.estado='aceptado' and m.cancelada_at is null and m.eliminado_at is null
 and ((m.origen='wai' and m.creado_por is not null and m.evento ~ '^[a-f0-9-]{36}$')
 or (m.origen='telefono' and not exists(
 select 1 from gestlok_chat_private.wai_mensajes x join gestlok_chat_private.wai_pilotos q on q.id=x.piloto_id
 join gestlok_chat_private.wai_pilotos p on p.id=m.piloto_id
 where x.id<>m.id and x.direccion='salida' and x.origen='wai' and (x.wa_id=m.wa_id or x.wa_accion_id=m.wa_id)
 and q.habilitacion_id=p.habilitacion_id and gestlok_chat_private.whatsapp_exclusion_key(q.tester)=gestlok_chat_private.whatsapp_exclusion_key(p.tester)
 ))),false)
$$;
create or replace function gestlok_chat_private.wai_limpiar_atencion_confirmada()
returns trigger language plpgsql set search_path='' as $$
begin
 if not gestlok_chat_private.wai_respuesta_humana_confirmada(new) then return new;end if;
 update gestlok_chat_private.wai_atencion_hilos a
 set pendiente=false
 where a.ciclo_id=(select m.ciclo_id from gestlok_chat_private.wai_mensajes m where m.id=new.id)
 and a.pendiente and a.manual
 and not exists(select 1 from gestlok_chat_private.wai_mensajes x where x.ciclo_id=a.ciclo_id and x.direccion='entrada' and x.creado_at>new.creado_at and not gestlok_chat_private.wai_acuse_simple(x.texto))
 and not exists(select 1 from gestlok_chat_private.wai_pedidos o where o.hilo_id=a.hilo_id and o.valoracion='problema' and o.resuelto_at is null);
 return new;
end$$;
drop trigger if exists wai_z_atencion_confirmada on gestlok_chat_private.wai_mensajes;
create trigger wai_z_atencion_confirmada after insert or update of estado on gestlok_chat_private.wai_mensajes
for each row when (new.direccion='salida' and new.estado='aceptado') execute function gestlok_chat_private.wai_limpiar_atencion_confirmada();
revoke all on function gestlok_chat_private.wai_pedidos_internos(uuid),gestlok_chat_private.wai_promociones_opciones(jsonb,text),gestlok_chat_private.wai_respuesta_humana_confirmada(gestlok_chat_private.wai_mensajes),gestlok_chat_private.wai_limpiar_atencion_confirmada() from public,anon,authenticated;

CREATE OR REPLACE FUNCTION gestlok_chat_private.wai_agente_tick(p gestlok_chat_private.wai_pilotos)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare a gestlok_chat_private.wai_atencion_hilos%rowtype; s gestlok_chat_private.sucursales%rowtype; m gestlok_chat_private.wai_mensajes%rowtype;
 c jsonb; t text; n text; opciones jsonb; respuesta text; pregunta text; e text; ok boolean; modo text; handoff boolean; paginas jsonb; pagina jsonb; pedido boolean; pagina_id text; n_paginas int; reciente gestlok_chat_private.wai_pedidos%rowtype; saludo_tipo_mg text; pedidos_internos boolean; promos jsonb;
begin
 c=gestlok_chat_private.wai_atencion_ajustes(p.sucursal_id);
 if not (c->>'agente_activo')::boolean then return;end if;
 select * into a from gestlok_chat_private.wai_atencion_hilos where hilo_id=gestlok_chat_private.wai_hilo(p);
 if not found or a.manual or a.ciclo_id is null or not exists(select 1 from gestlok_chat_private.wai_ciclos where id=a.ciclo_id and cerrado_at is null) then return;end if;
 if exists(select 1 from gestlok_chat_private.wai_pedidos where hilo_id=a.hilo_id and valoracion='problema' and resuelto_at is null) then return;end if;
 select * into s from gestlok_chat_private.sucursales where id=p.sucursal_id;
 paginas=gestlok_chat_private.wai_menu_paginas(s.id);n_paginas=jsonb_array_length(paginas);
 -- Incoming events are processed once, in order, only for the current authorized trial and cycle.
 for m in select x.* from gestlok_chat_private.wai_mensajes x where x.piloto_id=p.id and x.ciclo_id=a.ciclo_id and x.direccion='entrada' and x.jid is not null and x.agente_procesado_at is null and x.evento not like 'pedido:%' and x.evento not like 'voto:%' order by x.creado_at,x.id for update loop
  select * into a from gestlok_chat_private.wai_atencion_hilos where hilo_id=a.hilo_id;
  -- A bare acknowledgement outside a guided order is not a new request.
  if m.evento not like 'agente-voto:%' and a.ficha is null and a.pedido_solicitado_at is null and not coalesce(a.espera_modalidad,false)
     and gestlok_chat_private.wai_acuse_simple(m.texto)
     and not exists(select 1 from gestlok_chat_private.wai_programaciones z where z.ciclo_id=a.ciclo_id and z.estado in ('ofrecido','aceptado')) then
   update gestlok_chat_private.wai_mensajes set agente_procesado_at=clock_timestamp() where id=m.id;
   continue;
  end if;
  pedidos_internos=(gestlok_chat_private.wai_pedidos_internos(s.id) or ((c->>'pedidos')::boolean and (a.ficha is not null or exists(select 1 from gestlok_chat_private.wai_programaciones z where z.ciclo_id=a.ciclo_id and z.estado='aceptado')))) and not (gestlok_chat_private.wai_migusto_enlace(s.id) is not null and gestlok_chat_private.wai_link_pedido_activo(s.id));
  -- Text history remains the original selected label; dispatch uses immutable action IDs.
  if m.evento like 'agente-voto:%:resp_%' and a.ficha is null then
   respuesta=gestlok_chat_private.wai_autog_respuesta(p,m);
   if respuesta is not null then
    if not gestlok_chat_private.wai_encolar_boton(p,'agente:'||m.id,gestlok_chat_private.wai_autog_opcion(p,m)) then exit;end if;
    update gestlok_chat_private.wai_mensajes set agente_procesado_at=clock_timestamp() where id=m.id;
    continue;
   end if;
  end if;
  if m.evento like 'agente-voto:%' and exists(select 1 from gestlok_chat_private.wai_mensajes z
   where z.id::text=split_part(m.evento,':',2) and z.ciclo_id=m.ciclo_id and z.interaccion->>'tipo'='agente') then
   m.texto=case split_part(m.evento,':',3) when 'catalogo' then 'Ver carta' when 'horario' then 'Horarios y ubicación' when 'humano' then 'Hablar con una persona' when 'pedido' then 'Hacer un pedido' when 'inicio' then 'hola' else m.texto end;
  end if;
  -- La solicitud de ayuda gana prioridad sobre el enlace, la carta y el
  -- horario de cierre. Usar el aviso existente de atención humana (pendiente/manual).
  if not a.manual and gestlok_chat_private.wai_migusto_enlace(s.id) is not null
     and (m.evento like 'agente-voto:%:humano' or m.evento like 'agente-voto:%:reciente_humano'
     or (m.evento not like 'agente-voto:%' and gestlok_chat_private.wai_migusto_pide_ayuda(m.texto))) then
   if not gestlok_chat_private.wai_encolar_respuesta_automatica(p,'agente:'||m.id,'ayuda') then exit;end if;
   -- Cancelar únicamente respuestas automáticas aún sin reservar del mismo ciclo.
   -- Mantener el aviso recién creado, mensajes manuales, estados de pedido y envíos en curso.
   update gestlok_chat_private.wai_mensajes x set cancelada_at=clock_timestamp()
    where x.ciclo_id=a.ciclo_id and x.direccion='salida' and x.estado='pendiente' and x.cancelada_at is null
      and x.creado_por is null and x.evento<>'agente:'||m.id
      and (x.evento like 'agente:%' or x.evento like 'menu:auto:%' or x.evento like 'menu:respuesta:%');
   update gestlok_chat_private.wai_mensajes set agente_procesado_at=clock_timestamp()
    where piloto_id=p.id and ciclo_id=a.ciclo_id and direccion='entrada' and agente_procesado_at is null;
   update gestlok_chat_private.wai_atencion_hilos set pendiente=true,manual=true,actualizado_at=clock_timestamp(),
    pedido_solicitado_at=case when ficha is null then null else pedido_solicitado_at end,
    pedido_texto=case when ficha is null then null else pedido_texto end,
    espera_modalidad=case when ficha is null then false else espera_modalidad end
    where hilo_id=a.hilo_id;
   exit;
  end if;
  -- Consultas de promociones con botones de categorías publicadas.
  if a.ficha is null and m.evento not like 'agente-voto:%'
     and not exists(select 1 from gestlok_chat_private.wai_programaciones z where z.ciclo_id=a.ciclo_id and z.estado='aceptado') then
   promos=gestlok_chat_private.wai_promociones_opciones(paginas,m.texto);
   if jsonb_array_length(promos)>0 then
    if not gestlok_chat_private.wai_agente_poll(p,'agente:'||m.id,'¿Qué promociones querés consultar?',promos) then exit;end if;
    update gestlok_chat_private.wai_mensajes set agente_procesado_at=clock_timestamp() where id=m.id;
    continue;
   end if;
  end if;
  -- Comentarios positivos: una respuesta de agradecimiento, sin menú, carta,
  -- enlace, programación ni cambios en pedidos activos. Ayuda explícita conserva prioridad.
  if m.evento not like 'agente-voto:%' and gestlok_chat_private.wai_elogio(m.texto) then
   if not gestlok_chat_private.wai_encolar_respuesta_automatica(p,'agente:'||m.id||':elogio','elogio') then exit;end if;
   update gestlok_chat_private.wai_mensajes set agente_procesado_at=clock_timestamp() where id=m.id;
   continue;
  end if;
  saludo_tipo_mg:=null;
  if s.tenant_id in ('cb0dc04a-9a13-434f-a3d0-47f1d8f39670','e5de1eed-15be-4409-bd2f-fd83d814811d','7e570000-0000-4000-8000-00000000000a')
     and m.evento not like 'agente-voto:%' and a.ficha is null and not a.pendiente and a.pedido_solicitado_at is null and not coalesce(a.espera_modalidad,false)
     and not exists(select 1 from gestlok_chat_private.wai_programaciones z where z.ciclo_id=a.ciclo_id and z.estado='aceptado') then
   saludo_tipo_mg:=gestlok_chat_private.wai_migusto_saludo_tipo(m.texto);
  end if;
  -- Antes de la bienvenida genérica, de la carta y de la creación de un pedido interno.
  -- Solo Mi Gusto con enlace configurado; mantener atención humana y postventa.
  if a.ficha is null and not a.pendiente and (c->>'pedidos')::boolean
     and gestlok_chat_private.wai_migusto_enlace(s.id) is not null
     and not exists(select 1 from gestlok_chat_private.wai_programaciones z where z.ciclo_id=a.ciclo_id and z.estado='aceptado')
     and not exists(select 1 from gestlok_chat_private.wai_pedidos o where o.hilo_id=a.hilo_id and o.estado<>'entregado' and o.atencion_finalizada_at is null and o.creado_at>clock_timestamp()-interval '4 hours')
     and (m.evento like 'agente-voto:%:pedido' or m.evento like 'agente-voto:%:retiro' or m.evento like 'agente-voto:%:delivery' or (m.evento not like 'agente-voto:%' and (
      (gestlok_chat_private.wai_migusto_intencion(m.texto,false) or gestlok_chat_private.wai_normalizar(m.texto) ~ '^(hola+|buenas|buenos dias|buenas tardes|buenas noches|hey) (pedido|pedir|quiero un pedido|quiero hacer un pedido|hacen delivery|hacen envios)
      or (gestlok_chat_private.wai_migusto_intencion(m.texto,true) and exists(select 1 from gestlok_chat_private.wai_mensajes l where l.ciclo_id=a.ciclo_id and l.direccion='salida' and l.evento like 'agente:%' and l.cancelada_at is null and l.estado in ('pendiente','reservado','aceptado') and (l.tipo_enlace_pedido='mi_gusto' or l.texto like '¡Hola! 👋 Bienvenido a Mi Gusto ❤️%📲 Realizá tu pedido acá:%') and l.creado_at>=clock_timestamp()-interval '2 minutes'))
     ))) then
   -- Si el cliente envía cantidades, dirección y pago en mensajes separados, no inundarlo de enlaces.
   if m.evento like 'agente-voto:%:pedido' or not exists(select 1 from gestlok_chat_private.wai_mensajes l where l.ciclo_id=a.ciclo_id and l.direccion='salida' and l.evento like 'agente:%' and l.cancelada_at is null and l.estado in ('pendiente','reservado','aceptado') and (l.tipo_enlace_pedido='mi_gusto' or l.texto like '¡Hola! 👋 Bienvenido a Mi Gusto ❤️%📲 Realizá tu pedido acá:%') and l.creado_at>=clock_timestamp()-interval '2 minutes') then
    if not gestlok_chat_private.wai_menu_invitar(p,'agente:'||m.id) then exit;end if;
   end if;
   update gestlok_chat_private.wai_mensajes set agente_procesado_at=clock_timestamp() where id=m.id;
   update gestlok_chat_private.wai_atencion_hilos set pedido_solicitado_at=null,pedido_texto=null,espera_modalidad=false,actualizado_at=clock_timestamp() where hilo_id=a.hilo_id and ficha is null and not manual;
   continue;
  end if;
  if a.ficha is null and gestlok_chat_private.wai_regreso_enlace(p,a.ciclo_id)
     and not exists(select 1 from gestlok_chat_private.wai_pedido_reciente(p) r where r.id is not null) then
   if m.evento like 'agente-voto:%:reciente_problema' or (m.evento not like 'agente-voto:%' and gestlok_chat_private.wai_regreso_problema(m.texto)) then
    -- Disculpa, pide el detalle y pasa a una persona del local (aviso de atención humana).
    if not gestlok_chat_private.wai_encolar_respuesta_automatica(p,'agente:'||m.id,'reclamo_regreso') then exit;end if;
    update gestlok_chat_private.wai_mensajes set agente_procesado_at=clock_timestamp() where piloto_id=p.id and ciclo_id=a.ciclo_id and direccion='entrada' and agente_procesado_at is null;
    update gestlok_chat_private.wai_atencion_hilos set pendiente=true,manual=true,actualizado_at=clock_timestamp() where hilo_id=a.hilo_id;
    exit;
   elsif m.evento not like 'agente-voto:%' and not exists(select 1 from gestlok_chat_private.wai_mensajes x where x.ciclo_id=a.ciclo_id and x.direccion='salida' and x.evento like 'agente:%' and x.cancelada_at is null) then
    -- Primer mensaje del regreso: el bot lo reconoce y ofrece el menú de regreso.
     if saludo_tipo_mg='apertura' and not gestlok_chat_private.wai_encolar_texto_opcional(p.id,'agente:'||m.id||':apertura',gestlok_chat_private.wai_migusto_saludo_estado(s)) then exit;end if;
    if not gestlok_chat_private.wai_agente_poll(p,'agente:'||m.id,gestlok_chat_private.wai_autog_menu(s.id,'regreso')->>'pregunta',gestlok_chat_private.wai_autog_menu(s.id,'regreso')->'opciones') then exit;end if;
    update gestlok_chat_private.wai_mensajes set agente_procesado_at=clock_timestamp() where id=m.id;
    continue;
   end if;
  end if;
  if m.evento like 'agente-voto:%:reciente_problema' then
   if gestlok_chat_private.wai_postventa_texto(p,m.id,'Tuve un problema') then perform gestlok_chat_private.wai_pedido_tick(p);exit;end if;
  end if;
  if (c->>'pedidos')::boolean then
   begin
    if (m.evento not like 'agente-voto:%:carta_%' and gestlok_chat_private.wai_fuera_horario(p,m)) or (pedidos_internos and gestlok_chat_private.wai_pedido_guiado(p,m)) then
     update gestlok_chat_private.wai_mensajes set agente_procesado_at=clock_timestamp() where id=m.id;
     if exists(select 1 from gestlok_chat_private.wai_atencion_hilos where hilo_id=a.hilo_id and manual) then exit;end if;
     continue;
    end if;
   exception when raise_exception then
    -- A quota or failed enqueue must not advance the draft.
    exit;
   end;
  end if;
  t=translate(lower(btrim(m.texto)),'áéíóúü','aeiouu'); e='agente:'||m.id; respuesta=null; pregunta=null; opciones=null; handoff=false;
  modo=gestlok_chat_private.wai_modalidad(m.texto);
  pagina=null;pedido=gestlok_chat_private.wai_pedido_texto(s.id,m.texto,a.modalidad);
  pagina_id=case when m.evento like 'agente-voto:%:carta_%' then split_part(m.evento,':',3) end;
  select * into reciente from gestlok_chat_private.wai_pedido_reciente(p);
  if reciente.id is not null and a.ficha is null and (m.evento like 'agente-voto:%:reciente_humano' or t in ('atencion al cliente','selecciono: atencion al cliente')) then
   respuesta=gestlok_chat_private.wai_respuesta_texto(s.id,'reciente_humano');handoff=true;
  elsif reciente.id is not null and a.ficha is null and (saludo_tipo_mg is not null or t ~ '^(hola|buen[ao]s? (dias|tardes|noches)|buenas|hey|holaa+|volver( atras| al inicio)?|atras|ir atras|inicio|volver al principio)[ !.]*$') and not exists(select 1 from gestlok_chat_private.wai_mensajes x where x.ciclo_id=a.ciclo_id and x.direccion='entrada' and x.id<>m.id and x.agente_procesado_at is not null and x.creado_at>coalesce(reciente.atencion_finalizada_at,reciente.creado_at)) then
    if saludo_tipo_mg='apertura' and not gestlok_chat_private.wai_encolar_texto_opcional(p.id,e||':apertura',gestlok_chat_private.wai_migusto_saludo_estado(s)) then exit;end if;
    pregunta=gestlok_chat_private.wai_autog_menu(s.id,'regreso')->>'pregunta';
    opciones=gestlok_chat_private.wai_autog_menu(s.id,'regreso')->'opciones';
   elsif saludo_tipo_mg is not null then
    if saludo_tipo_mg='apertura' and not gestlok_chat_private.wai_encolar_texto_opcional(p.id,e||':apertura',gestlok_chat_private.wai_migusto_saludo_estado(s)) then exit;end if;
    pregunta=gestlok_chat_private.wai_autog_inicio(s.id)->>'pregunta';
    opciones=gestlok_chat_private.wai_autog_inicio(s.id)->'opciones';
   elsif a.ficha is null and a.ultima_carta is null and n_paginas>0 and (m.evento like 'agente-voto:%:pedido' or t ~ '^(quiero |quisiera )?(hacer (un |otro )?pedido|pedir|otro pedido)$') then
   if n_paginas=1 then pagina=paginas->0;else pregunta='¿Qué te gustaría pedir?';select jsonb_agg(jsonb_build_object('id',v->>'id','label',v->>'label')) into opciones from (select v from jsonb_array_elements(paginas) v limit 6) q;end if;
  elsif pagina_id is not null then
   select v into pagina from jsonb_array_elements(paginas) v where v->>'id'=pagina_id;
   if pagina is null then respuesta='La carta cambió. Escribí Menú para consultar las opciones vigentes.';end if;
  elsif t ~ '\m(persona|gerente|humano|reclamo|problema|queja|operador)\M' then
   respuesta=gestlok_chat_private.wai_respuesta_texto(s.id,'derivar');handoff=true;
  elsif pedido and a.modalidad is not null and pedidos_internos then
   respuesta=left('Anoté tu solicitud: '||m.texto||'. El local la va a revisar y confirmar. Te avisamos por acá cuando esté en preparación.',1000);
  elsif modo is not null and pedidos_internos then
   if (modo='retiro' and s.acepta_retiro) or (modo='delivery' and s.acepta_envio) then
    respuesta=case modo when 'retiro' then 'Perfecto, retiro en el local.' else 'Perfecto, delivery. Enviame tu dirección.' end||case when a.pedido_solicitado_at is not null then ' Ya tenemos tu solicitud, el local la va a confirmar.' else ' Contame qué productos o servicios necesitás. El comercio confirmará tu solicitud.' end;
   else respuesta='Esa modalidad no está disponible. Te paso con una persona para ayudarte.';handoff=true;end if;
  elsif t ~ '\m(delivery|envio|domicilio)\M' then
   respuesta=case when s.acepta_envio then 'Contamos con delivery.'||case when length(btrim(s.envio_zona))>0 then ' Zona: '||s.envio_zona else '' end||' Costo configurado: $'||s.envio_costo::text||'.' else 'El comercio no tiene delivery habilitado.' end;
  elsif t ~ '\m(horario|horarios|abierto|abren|cierran|ubicacion|direccion|donde)\M' then
   respuesta=concat_ws(chr(10),nullif('Horarios: '||nullif(s.horario,''),''),nullif('Ubicación: '||nullif(s.direccion,''),''));
   if respuesta='' then respuesta='El comercio todavía no cargó este dato. Te paso con una persona.';handoff=true;end if;
  elsif n_paginas>0 and m.evento not like 'agente-voto:%:catalogo_texto' and (m.evento like 'agente-voto:%:catalogo' or m.evento like 'agente-voto:%:menu_mas' or t ~ '\m(menu|carta|catalogo|productos|servicios|precios|promociones|promocion|promos|promo|ofertas|oferta|almuerzos|almuerzo|sabores)\M' or exists(select 1 from jsonb_array_elements(paginas) v where length(gestlok_chat_private.wai_normalizar(v->>'label'))>3 and strpos(t,gestlok_chat_private.wai_normalizar(v->>'label'))>0)) then
   if n_paginas=1 then pagina=paginas->0;
   else
    pregunta='Elegí qué parte de la carta querés ver';
    select jsonb_agg(jsonb_build_object('id',v->>'id','label',v->>'label')) into opciones from (select v from jsonb_array_elements(paginas) v limit 6) q;
   end if;
  elsif t ~ '\m(menu|carta|catalogo|productos|servicios|precios)\M' then
   -- Only the current business's active, available catalog; no fabricated items or prices.
   select string_agg(v,chr(10)) into respuesta from (select '• '||pr.nombre||' — '||gestlok_chat_private.wai_importe(pr.precio) as v from gestlok_chat_private.productos pr left join gestlok_chat_private.categorias cat on cat.id=pr.categoria_id where pr.sucursal_id=s.id and pr.activo and pr.disponible and coalesce(cat.activa,true) order by pr.orden,pr.nombre limit 12) q;
   if respuesta is null then respuesta='El catálogo todavía no tiene productos disponibles. Te paso con una persona.';handoff=true;
   else respuesta=left('Productos y servicios disponibles (selección):'||chr(10)||respuesta||chr(10)||'Contame qué buscás y el comercio te confirma disponibilidad.',1000);end if;
  elsif pedidos_internos and a.modalidad is not null and (m.evento like 'agente-voto:%:pedido' or t ~ '^(quiero |quisiera )?(hacer un pedido|pedir)$') and a.pedido_solicitado_at is null then
   respuesta='¿Qué te gustaría pedir? Escribí la cantidad y los productos.';
  elsif pedidos_internos and a.modalidad is not null and t ~ '\m(pedido|pedir|quiero|quisiera|comprar|encargar)\M' then
   respuesta='Ya tenemos registrada tu modalidad. El comercio confirmará tu pedido y los detalles.';handoff=true;
  elsif pedidos_internos and (t ~ '\m(pedido|pedir|quiero|quisiera|comprar|encargar)\M' or a.espera_modalidad or pedido) then
   opciones='[]'::jsonb;
   if s.acepta_retiro then opciones=opciones||'[{"id":"retiro","label":"Retiro en el local"}]'::jsonb;end if;
   if s.acepta_envio then opciones=opciones||'[{"id":"delivery","label":"Delivery"}]'::jsonb;end if;
   opciones=opciones||'[{"id":"humano","label":"Hablar con una persona"}]'::jsonb;
   pregunta=gestlok_chat_private.wai_autog_titulo(p.sucursal_id,'entrega','¿Cómo querés recibir tu pedido?');
  elsif t ~ '^(hola|buen[ao]s? (dias|tardes|noches)|buenas|hey|holaa+|volver( atras| al inicio)?|atras|ir atras|inicio|volver al principio)[ !.]*$' then
   pregunta=gestlok_chat_private.wai_autog_inicio(s.id)->>'pregunta';
   opciones=gestlok_chat_private.wai_autog_inicio(s.id)->'opciones';
  elsif reciente.id is not null and a.ficha is null and not exists(select 1 from gestlok_chat_private.wai_mensajes x where x.ciclo_id=a.ciclo_id and x.direccion='entrada' and x.id<>m.id and x.agente_procesado_at is not null and x.creado_at>coalesce(reciente.atencion_finalizada_at,reciente.creado_at)) then
   pregunta=gestlok_chat_private.wai_autog_menu(s.id,'regreso')->>'pregunta';
   opciones=gestlok_chat_private.wai_autog_menu(s.id,'regreso')->'opciones';
  else
   respuesta=gestlok_chat_private.wai_respuesta_texto(s.id,'consulta');handoff=true;
  end if;
  if pagina is not null then ok=gestlok_chat_private.wai_encolar_foto(p,e,pagina);
  elsif pregunta is not null then ok=gestlok_chat_private.wai_agente_poll(p,e,pregunta,opciones);
   if ok and gestlok_chat_private.wai_autog_config(s.id)->'inicio' is not null and jsonb_typeof(gestlok_chat_private.wai_autog_config(s.id)->'inicio')='object'
      and pregunta=gestlok_chat_private.wai_autog_inicio(s.id)->>'pregunta' and opciones=gestlok_chat_private.wai_autog_inicio(s.id)->'opciones' then
    update gestlok_chat_private.wai_mensajes set interaccion=interaccion||'{"personalizada":true}'::jsonb where piloto_id=p.id and evento=e and direccion='salida' and estado='pendiente';
   end if;
  elsif handoff and respuesta is null then ok=true;
  else ok=gestlok_chat_private.wai_pedido_encolar(p.id,e,respuesta);end if;
   if not ok then exit;end if;
   if saludo_tipo_mg='apertura' and pregunta is not null then
    update gestlok_chat_private.wai_mensajes set creado_at=greatest(creado_at,now()+interval '1 millisecond') where piloto_id=p.id and evento=e and direccion='salida' and estado='pendiente';
   end if;
   update gestlok_chat_private.wai_mensajes set agente_procesado_at=clock_timestamp() where id=m.id;
  if pregunta=gestlok_chat_private.wai_autog_titulo(p.sucursal_id,'entrega','¿Cómo querés recibir tu pedido?') then update gestlok_chat_private.wai_atencion_hilos set espera_modalidad=true where hilo_id=a.hilo_id;end if;
  if handoff then update gestlok_chat_private.wai_mensajes set agente_procesado_at=clock_timestamp() where piloto_id=p.id and ciclo_id=a.ciclo_id and direccion='entrada' and agente_procesado_at is null;update gestlok_chat_private.wai_atencion_hilos set pendiente=true,manual=true,actualizado_at=clock_timestamp() where hilo_id=a.hilo_id;exit;end if;
 end loop;
end$function$;

CREATE OR REPLACE FUNCTION gestlok_chat_private.wai_ciclo_entrada(p gestlok_chat_private.wai_pilotos, m uuid, modo text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare h uuid; c uuid; t text; s gestlok_chat_private.sucursales%rowtype;
begin
 h=gestlok_chat_private.wai_hilo(p);
 perform gestlok_chat_private.wai_reanudar_saludo_inactivo(p,m);
 select a.ciclo_id into c from gestlok_chat_private.wai_atencion_hilos a join gestlok_chat_private.wai_ciclos ci on ci.id=a.ciclo_id where a.hilo_id=h and ci.cerrado_at is null;
 -- Un pendiente de atención general no debe bloquear un nuevo día.
 -- La fecha es la de Buenos Aires, no UTC; el mensaje nuevo abre otro ciclo.
 if c is not null and gestlok_chat_private.wai_migusto_enlace(p.sucursal_id) is not null
    and (gestlok_chat_private.wai_atencion_ajustes(p.sucursal_id)->>'agente_activo')::boolean
    and not gestlok_chat_private.wai_contacto_humano_reciente(p)
    and exists(select 1 from gestlok_chat_private.wai_mensajes x
     where x.id=m and x.piloto_id=p.id and x.direccion='entrada' and (x.ciclo_id is null or x.ciclo_id=c) and x.agente_procesado_at is null
       and x.jid is not null and x.evento not like 'pedido:%' and x.evento not like 'voto:%' and x.evento not like 'agente-voto:%'
       and (x.creado_at at time zone 'America/Argentina/Buenos_Aires')::date=(clock_timestamp() at time zone 'America/Argentina/Buenos_Aires')::date)
 then
  -- Lock the attention while checking and retiring the old cycle.
  perform 1 from gestlok_chat_private.wai_atencion_hilos a where a.hilo_id=h for update;
  if exists(select 1 from gestlok_chat_private.wai_atencion_hilos a where a.hilo_id=h and a.ciclo_id=c
   and a.manual and a.ficha is null
   and (a.actualizado_at at time zone 'America/Argentina/Buenos_Aires')::date < (clock_timestamp() at time zone 'America/Argentina/Buenos_Aires')::date
   and not exists(select 1 from gestlok_chat_private.wai_programaciones z where z.ciclo_id=c and z.estado in ('ofrecido','aceptado'))
   and not exists(select 1 from gestlok_chat_private.wai_mensajes x where x.ciclo_id=c and x.direccion='salida' and x.cancelada_at is null
     and (x.estado='reservado' or ((x.creado_por is not null or x.origen='telefono') and (x.estado='pendiente' or (x.creado_at at time zone 'America/Argentina/Buenos_Aires')::date >= (clock_timestamp() at time zone 'America/Argentina/Buenos_Aires')::date))))
   and not exists(select 1 from gestlok_chat_private.wai_pedidos o where o.hilo_id=h and (o.valoracion='problema' and o.resuelto_at is null
      or o.estado<>'entregado' and o.atencion_finalizada_at is null))
   and not coalesce(gestlok_chat_private.wai_postventa_hasta(h,c)>clock_timestamp(),false))
  then
   -- El texto previo queda en el historial; no hay comanda interna activa.
   -- Si cerrar_hilo rechaza el cierre, revertir también las marcas de atención.
   begin
    update gestlok_chat_private.wai_atencion_hilos set pendiente=false,pedido_solicitado_at=null,pedido_texto=null where hilo_id=h and ciclo_id=c;
    if not gestlok_chat_private.wai_cerrar_hilo(h,'inactividad') then
     raise exception using errcode='ZX028',message='Conservar atención pendiente';
    end if;
    c=null;
   exception when sqlstate 'ZX028' then null;end;
  end if;
 end if;
 if c is null then
  insert into gestlok_chat_private.wai_ciclos(hilo_id) values(h) returning id into c;
  insert into gestlok_chat_private.wai_atencion_hilos(hilo_id,ciclo_id,manual,pendiente,modalidad,espera_modalidad,actualizado_at) values(h,c,false,false,null,false,clock_timestamp())
  on conflict(hilo_id) do update set ciclo_id=excluded.ciclo_id,manual=false,manual_explicito=false,pendiente=false,modalidad=null,espera_modalidad=false,pedido_solicitado_at=null,pedido_texto=null,ficha=null,ultima_carta=null,actualizado_at=clock_timestamp();
 end if;
 select texto into t from gestlok_chat_private.wai_mensajes where id=m;
 if modo is null then modo=gestlok_chat_private.wai_modalidad(t);end if;
 select * into s from gestlok_chat_private.sucursales where id=p.sucursal_id;
 update gestlok_chat_private.wai_mensajes set ciclo_id=c where id=m;
 if gestlok_chat_private.wai_contacto_humano_reciente(p) and not coalesce((select manual from gestlok_chat_private.wai_atencion_hilos where hilo_id=h),false) then perform gestlok_chat_private.wai_priorizar_humano(p);end if;
 -- Un elogio no es una modalidad nueva ni un borrador de compra.
 if gestlok_chat_private.wai_elogio(t) then return;end if;
 if not exists(select 1 from gestlok_chat_private.wai_atencion_hilos where hilo_id=h and ficha is not null) and ((modo='retiro' and s.acepta_retiro) or (modo='delivery' and s.acepta_envio)) then
  update gestlok_chat_private.wai_atencion_hilos set modalidad=modo,espera_modalidad=false,actualizado_at=clock_timestamp() where hilo_id=h;
 end if;
 -- Persist a draft even when a manager has manually taken the conversation.
 if not exists(select 1 from gestlok_chat_private.wai_atencion_hilos where hilo_id=h and ficha is not null) and (gestlok_chat_private.wai_pedidos_internos(p.sucursal_id) or ((gestlok_chat_private.wai_atencion_ajustes(p.sucursal_id)->>'pedidos')::boolean and exists(select 1 from gestlok_chat_private.wai_programaciones z where z.ciclo_id=c and z.estado='aceptado'))) and gestlok_chat_private.wai_pedido_texto(p.sucursal_id,t,coalesce(modo,(select a.modalidad from gestlok_chat_private.wai_atencion_hilos a where a.hilo_id=h))) then
  update gestlok_chat_private.wai_atencion_hilos set pedido_solicitado_at=clock_timestamp(),pedido_texto=left(concat_ws(' · ',nullif(pedido_texto,''),t),500),actualizado_at=clock_timestamp() where hilo_id=h;
 end if;
end$function$;

CREATE OR REPLACE FUNCTION public.gestlok_chat_wai_bandeja(p_sucursal uuid, p_accion text DEFAULT 'listar'::text, p_piloto uuid DEFAULT NULL::uuid, p_texto text DEFAULT NULL::text, p_evento text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare p gestlok_chat_private.wai_pilotos%rowtype; a gestlok_chat_private.wai_pilotos%rowtype; resultado jsonb;
begin
 if gestlok_chat_private.wai_portal_nivel(p_sucursal) is null then raise exception 'Sin permiso' using errcode='42501';end if;
 if p_accion='listar' then
  -- Also evaluate inactive cycles when the manager visits while the connector is offline.
  for p in select q.* from gestlok_chat_private.wai_pilotos q where q.sucursal_id=p_sucursal and not exists(select 1 from gestlok_chat_private.wai_pilotos pv where pv.sucursal_id=q.sucursal_id and pv.habilitacion_id=q.habilitacion_id and gestlok_chat_private.whatsapp_exclusion_key(pv.tester)=gestlok_chat_private.whatsapp_exclusion_key(q.tester) and gestlok_chat_private.wai_piloto_vigente(pv)) and q.id=gestlok_chat_private.wai_hilo(q) and exists(select 1 from gestlok_chat_private.wai_atencion_hilos wh join gestlok_chat_private.wai_ciclos ci on ci.id=wh.ciclo_id and ci.cerrado_at is null where wh.hilo_id=gestlok_chat_private.wai_hilo(q)) order by q.id for update skip locked loop
   perform gestlok_chat_private.wai_cierre_tick(p);
  end loop;
 end if;
 if p_accion='responder' then
  select * into a from gestlok_chat_private.wai_pilotos where id=p_piloto and sucursal_id=p_sucursal;
  if not found then raise exception 'Conversación no disponible' using errcode='22023';end if;
  select x.* into p from gestlok_chat_private.wai_pilotos x where x.sucursal_id=a.sucursal_id and x.habilitacion_id=a.habilitacion_id and gestlok_chat_private.whatsapp_exclusion_key(x.tester)=gestlok_chat_private.whatsapp_exclusion_key(a.tester) and not x.cancelado and x.vence_at>now() order by x.creado_at desc,x.id desc limit 1 for update;
  if not found or not coalesce(gestlok_chat_private.wai_piloto_vigente(p),false) then raise exception 'Prueba no disponible' using errcode='22023';end if;
  if exists(select 1 from gestlok_chat_private.wai_atencion_hilos wh join gestlok_chat_private.wai_ciclos ci on ci.id=wh.ciclo_id where wh.hilo_id=gestlok_chat_private.wai_hilo(p) and ci.cerrado_at is not null) then raise exception 'Conversación finalizada. Esperá un mensaje nuevo';end if;
  if p_texto is null or length(btrim(p_texto)) not between 1 and 1000 or p_evento is null or p_evento !~ '^[a-f0-9-]{36}$' then raise exception 'Respuesta inválida' using errcode='22023';end if;
  if not exists(select 1 from gestlok_chat_private.wai_sesiones w join gestlok_chat_private.whatsapp_premium_habilitaciones h on h.id=w.habilitacion_id where w.habilitacion_id=p.habilitacion_id and w.estado='conectado' and w.senal_at>=h.actualizada_at and w.senal_at>now()-interval '30 seconds')
    or not exists(select 1 from gestlok_chat_private.wai_mensajes m join gestlok_chat_private.wai_pilotos q on q.id=m.piloto_id where m.direccion='entrada' and q.sucursal_id=p.sucursal_id and q.habilitacion_id=p.habilitacion_id and gestlok_chat_private.whatsapp_exclusion_key(q.tester)=gestlok_chat_private.whatsapp_exclusion_key(p.tester))
    then raise exception 'Esperá un mensaje de prueba y una conexión activa' using errcode='22023';end if;
  if (select count(*) from gestlok_chat_private.wai_mensajes m where m.piloto_id=p.id and m.direccion='salida' and m.origen is distinct from 'telefono') >=120 then raise exception 'Límite de respuestas de prueba' using errcode='22023';end if;
  insert into gestlok_chat_private.wai_mensajes(piloto_id,direccion,texto,estado,evento,creado_por,origen) values(p.id,'salida',btrim(p_texto),'pendiente',p_evento,auth.uid(),'wai') on conflict(piloto_id,direccion,evento) do nothing;
 elsif p_accion is distinct from 'listar' then raise exception 'Acción inválida' using errcode='22023';end if;
 with candidatos as (
   select x.*,gestlok_chat_private.whatsapp_exclusion_key(x.tester) as numero_clave
   from gestlok_chat_private.wai_pilotos x where x.sucursal_id=p_sucursal
 ), hilos as (
   select x.habilitacion_id,x.numero_clave,(array_agg(x.id order by x.creado_at,x.id))[1] as id,
     (array_agg(x.tester order by x.creado_at desc,x.id desc))[1] as cliente,
     max(x.creado_at) as fecha
   from candidatos x group by x.habilitacion_id,x.numero_clave
   having bool_or(exists(select 1 from gestlok_chat_private.wai_mensajes m where m.piloto_id=x.id)
       or (not x.cancelado and x.vence_at>now() and coalesce((select habilitado from gestlok_chat_private.wai_piloto_entorno where id),false)))
 ), datos as (
   select h.id,h.habilitacion_id,h.numero_clave,h.cliente,h.fecha,cur.id as piloto_activo,cur.vence_at,
       coalesce(cur.vigente,false) as conexion_activa,
       coalesce(cur.vigente,false)
        and exists(select 1 from candidatos q join gestlok_chat_private.wai_mensajes m on m.piloto_id=q.id where q.habilitacion_id=h.habilitacion_id and q.numero_clave=h.numero_clave and m.direccion='entrada')
        and (select count(*) from gestlok_chat_private.wai_mensajes m where m.piloto_id=cur.id and m.direccion='salida' and m.origen is distinct from 'telefono')<120 as puede_responder
   from hilos h left join lateral (
    select q.id,q.vence_at,gestlok_chat_private.wai_piloto_vigente(x) as vigente from candidatos q join gestlok_chat_private.wai_pilotos x on x.id=q.id
    where q.habilitacion_id=h.habilitacion_id and q.numero_clave=h.numero_clave and not q.cancelado and q.vence_at>now()
    order by q.creado_at desc,q.id desc limit 1
   ) cur on true
 )
 select jsonb_build_object('chats',coalesce(jsonb_agg(jsonb_build_object(
   'visibilidad',(select v.estado from gestlok_chat_private.wai_conversacion_visibilidad v
   where v.sucursal_id=p_sucursal and v.hilo_id=d.id and not exists(
    select 1 from candidatos q join gestlok_chat_private.wai_mensajes m on m.piloto_id=q.id
    where q.habilitacion_id=d.habilitacion_id and q.numero_clave=d.numero_clave
      and m.direccion='entrada' and m.creado_at>v.hasta)),
   'id',d.id,'linea',d.habilitacion_id,'cliente',d.cliente,'piloto_activo',d.piloto_activo,'vence_at',d.vence_at,
   'conexion_activa',d.conexion_activa,
   'alerta_sync',(select q.alerta_sync from candidatos q where q.habilitacion_id=d.habilitacion_id and q.numero_clave=d.numero_clave and q.alerta_sync_at is not null order by q.alerta_sync_at desc limit 1),
   'alerta_sync_at',(select max(q.alerta_sync_at) from candidatos q where q.habilitacion_id=d.habilitacion_id and q.numero_clave=d.numero_clave),
   'aviso_cierre',(select ci.aviso_cierre from gestlok_chat_private.wai_atencion_hilos wh join gestlok_chat_private.wai_ciclos ci on ci.id=wh.ciclo_id where wh.hilo_id=d.id),
   'aviso_cierre_estado',(select case when m.estado='aceptado' and m.entregado_at is not null then 'entregado' when m.estado='pendiente' and (q.cancelado or q.vence_at<=now()) then 'incierto' when m.estado='reservado' and m.reservado_at<now()-interval '45 seconds' then 'incierto' else m.estado end from candidatos q join gestlok_chat_private.wai_mensajes m on m.piloto_id=q.id join gestlok_chat_private.wai_atencion_hilos wh on wh.hilo_id=d.id and m.evento='cierre:'||wh.ciclo_id where q.habilitacion_id=d.habilitacion_id and q.numero_clave=d.numero_clave order by m.creado_at desc limit 1),'archivado',d.piloto_activo is null,'puede_operar_pedido',d.puede_responder,'puede_responder',d.puede_responder and not exists(select 1 from gestlok_chat_private.wai_atencion_hilos wh join gestlok_chat_private.wai_ciclos ci on ci.id=wh.ciclo_id where wh.hilo_id=d.id and ci.cerrado_at is not null),
   'agente_activo',(gestlok_chat_private.wai_atencion_ajustes(p_sucursal)->>'agente_activo')::boolean,
   'seguimiento_min',(gestlok_chat_private.wai_atencion_ajustes(p_sucursal)->>'seguimiento_min')::int,
   'pedido_pendiente',exists(select 1 from gestlok_chat_private.wai_atencion_hilos wh where wh.hilo_id=d.id and wh.pedido_solicitado_at is not null and (gestlok_chat_private.wai_pedidos_internos(p_sucursal) or wh.ficha is not null or exists(select 1 from gestlok_chat_private.wai_programaciones z where z.ciclo_id=wh.ciclo_id and z.estado='aceptado'))),
   'pedido_solicitado_at',(select wh.pedido_solicitado_at from gestlok_chat_private.wai_atencion_hilos wh where wh.hilo_id=d.id),
   'ficha',(select wh.ficha from gestlok_chat_private.wai_atencion_hilos wh where wh.hilo_id=d.id),
   'pedido_texto',(select wh.pedido_texto from gestlok_chat_private.wai_atencion_hilos wh where wh.hilo_id=d.id),
   'imagenes_activas',d.conexion_activa and exists(select 1 from gestlok_chat_private.wai_sesiones w where w.habilitacion_id=d.habilitacion_id and w.imagenes_at>now()-interval '30 seconds' and w.imagenes_at>=w.solicitada_at),
   'modalidad_detectada',(select wh.modalidad from gestlok_chat_private.wai_atencion_hilos wh join gestlok_chat_private.wai_ciclos ci on ci.id=wh.ciclo_id and ci.cerrado_at is null where wh.hilo_id=d.id),
   'postventa_hasta',(select gestlok_chat_private.wai_postventa_hasta(d.id,wh.ciclo_id) from gestlok_chat_private.wai_atencion_hilos wh where wh.hilo_id=d.id),
   'ciclo_activo',(select wh.ciclo_id from gestlok_chat_private.wai_atencion_hilos wh join gestlok_chat_private.wai_ciclos ci on ci.id=wh.ciclo_id and ci.cerrado_at is null where wh.hilo_id=d.id),
   'cerrado_at',(select ci.cerrado_at from gestlok_chat_private.wai_atencion_hilos wh join gestlok_chat_private.wai_ciclos ci on ci.id=wh.ciclo_id where wh.hilo_id=d.id),
   'ciclos',coalesce((select jsonb_agg(jsonb_build_object('id',ci.id,'inicio_at',ci.inicio_at,'cerrado_at',ci.cerrado_at,'motivo',ci.motivo) order by ci.inicio_at) from gestlok_chat_private.wai_ciclos ci where ci.hilo_id=d.id),'[]'::jsonb),
   'alias',(select ac.alias from gestlok_chat_private.wai_alias_contactos ac where ac.sucursal_id=p_sucursal and ac.numero_clave=d.numero_clave),
   'nombre_agenda',(select ac.nombre from gestlok_chat_private.wai_nombres_agenda ac where ac.habilitacion_id=d.habilitacion_id and ac.numero_clave=d.numero_clave),
   'opciones_activas',d.conexion_activa and exists(select 1 from gestlok_chat_private.wai_sesiones w where w.habilitacion_id=d.habilitacion_id and w.opciones_at>now()-interval '30 seconds' and w.opciones_at>=w.solicitada_at),
   'atencion_manual',coalesce((select wh.manual from gestlok_chat_private.wai_atencion_hilos wh where wh.hilo_id=d.id),false),
   'atencion_pendiente',coalesce((select wh.pendiente from gestlok_chat_private.wai_atencion_hilos wh where wh.hilo_id=d.id),false),
   'pedidos_habilitados',(gestlok_chat_private.wai_pedidos_internos(p_sucursal) or exists(select 1 from gestlok_chat_private.wai_atencion_hilos wh where wh.hilo_id=d.id and (wh.ficha is not null or exists(select 1 from gestlok_chat_private.wai_programaciones z where z.ciclo_id=wh.ciclo_id and z.estado='aceptado')))),
   'resena_configurada',exists(select 1 from gestlok_chat_private.sucursales s where s.id=p_sucursal and gestlok_chat_private.url_resena_valida(s.mensajes->>'resena_url')),
   'canal_invitacion_estado',gestlok_chat_private.wai_canal_estado(p_sucursal,d.cliente),
   'publicidad',gestlok_chat_private.wai_publicidad_estado(p_sucursal,d.id),
   'transferencia_configurada',exists(select 1 from gestlok_chat_private.sucursales s where s.id=p_sucursal and length(btrim(s.datos_transferencia))>0),
   'reclamo_pendiente',exists(select 1 from gestlok_chat_private.wai_pedidos o where o.hilo_id=d.id and o.valoracion='problema' and o.resuelto_at is null),
   'pedidos',coalesce((select jsonb_agg(jsonb_build_object('id',o.id,'ciclo_id',o.ciclo_id,'ficha',o.ficha,'estado',o.estado,'modalidad',o.modalidad,'demora_min',o.demora_min,'creado_at',o.creado_at,'atencion_finalizada_at',o.atencion_finalizada_at,'consulta_at',o.consulta_at,'consulta_encolada',o.consulta_enviada_at is not null and o.consulta_cancelada_at is null,'consulta_cancelada',o.consulta_cancelada_at is not null,'consulta_vencida',not gestlok_chat_private.wai_pedido_consentimiento(pv),'valoracion',o.valoracion,'resuelto',o.resuelto_at is not null,'detalle',o.detalle,'tiene_foto',o.foto is not null) order by o.creado_at desc,o.id) from gestlok_chat_private.wai_pedidos o join gestlok_chat_private.wai_pilotos pv on pv.id=o.piloto_id where o.hilo_id=d.id),'[]'::jsonb),
   'mensajes',hist.mensajes
 ) order by coalesce(hist.ultima_fecha,d.fecha) desc,d.id),'[]'::jsonb)) into resultado
 from datos d cross join lateral (
   select coalesce(jsonb_agg(jsonb_build_object(
     'id',m.id,'piloto',m.piloto_id,'ciclo_id',m.ciclo_id,'imagen_url',m.imagen_url,'adjunto_estado',m.adjunto_estado,'interaccion',case when m.interaccion is null then null else jsonb_build_object('pregunta',m.interaccion->>'pregunta','opciones',(select jsonb_agg(jsonb_build_object('id',v->>'id','label',v->>'label')) from jsonb_array_elements(m.interaccion->'opciones') v),'seleccion',m.opcion_elegida,'estado_votacion',gestlok_chat_private.wai_votacion_estado(m),'multiple',coalesce((m.interaccion->>'multiple')::boolean,false),'cantidad',m.interaccion->'cantidad') end,'origen',case when m.direccion='entrada' and m.evento like 'pedido:%' then 'valoracion' when m.direccion='entrada' and (m.evento like 'voto:%' or m.evento like 'agente-voto:%') then 'opcion' else m.origen end,'direccion',m.direccion,'texto',m.texto,'entregado',m.entregado_at is not null,'editado',m.editado_at is not null,'eliminado',m.eliminado_at is not null,
     'accion_tipo',m.accion_tipo,'accion_estado',case when m.accion_estado='reservado' and m.accion_reservada_at<now()-interval '45 seconds' then 'incierto' when m.accion_estado='pendiente' and m.accion_solicitada_at<now()-interval '60 seconds' then 'incierto' else m.accion_estado end,'accion_entregada',m.accion_entregada_at is not null,
     'puede_editar',m.interaccion is null and m.imagen_url is null and d.conexion_activa and m.piloto_id=d.piloto_activo and m.direccion='salida' and m.creado_por=auth.uid() and m.wa_id is not null and m.estado='aceptado' and m.eliminado_at is null and m.creado_at>now()-interval '15 minutes' and (m.accion_estado is null or m.accion_estado='enviado'),
     'puede_eliminar',m.interaccion is null and d.conexion_activa and m.piloto_id=d.piloto_activo and m.direccion='salida' and m.creado_por=auth.uid() and m.wa_id is not null and m.estado='aceptado' and m.eliminado_at is null and (m.accion_estado is null or m.accion_estado='enviado'),
     'leido',case when m.direccion='entrada' then exists(select 1 from gestlok_chat_private.wai_lecturas l where l.mensaje_id=m.id and l.usuario_id=auth.uid()) else true end,
     'evento',case when m.direccion='salida' then m.evento end,
     'estado',case when m.cancelada_at is not null then 'cancelado' when m.estado='reservado' and m.reservado_at<now()-interval '45 seconds' then 'incierto' when m.estado='pendiente' and (q.cancelado or q.vence_at<=now()) then 'incierto' else m.estado end,
     'fecha',m.creado_at
   ) order by m.creado_at,(m.direccion<>'entrada'),m.reservado_at nulls last,m.id),'[]'::jsonb) as mensajes,max(m.creado_at) as ultima_fecha
   from candidatos q join gestlok_chat_private.wai_mensajes m on m.piloto_id=q.id
   where q.habilitacion_id=d.habilitacion_id and q.numero_clave=d.numero_clave
 ) hist;
 return resultado||jsonb_build_object('listado_pedidos_habilitado',gestlok_chat_private.wai_pedidos_internos(p_sucursal));
end$function$;
)
      or (gestlok_chat_private.wai_migusto_intencion(m.texto,true) and exists(select 1 from gestlok_chat_private.wai_mensajes l where l.ciclo_id=a.ciclo_id and l.direccion='salida' and l.evento like 'agente:%' and l.cancelada_at is null and l.estado in ('pendiente','reservado','aceptado') and (l.tipo_enlace_pedido='mi_gusto' or l.texto like '¡Hola! 👋 Bienvenido a Mi Gusto ❤️%📲 Realizá tu pedido acá:%') and l.creado_at>=clock_timestamp()-interval '2 minutes'))
     ))) then
   -- Si el cliente envía cantidades, dirección y pago en mensajes separados, no inundarlo de enlaces.
   if m.evento like 'agente-voto:%:pedido' or not exists(select 1 from gestlok_chat_private.wai_mensajes l where l.ciclo_id=a.ciclo_id and l.direccion='salida' and l.evento like 'agente:%' and l.cancelada_at is null and l.estado in ('pendiente','reservado','aceptado') and (l.tipo_enlace_pedido='mi_gusto' or l.texto like '¡Hola! 👋 Bienvenido a Mi Gusto ❤️%📲 Realizá tu pedido acá:%') and l.creado_at>=clock_timestamp()-interval '2 minutes') then
    if not gestlok_chat_private.wai_menu_invitar(p,'agente:'||m.id) then exit;end if;
   end if;
   update gestlok_chat_private.wai_mensajes set agente_procesado_at=clock_timestamp() where id=m.id;
   update gestlok_chat_private.wai_atencion_hilos set pedido_solicitado_at=null,pedido_texto=null,espera_modalidad=false,actualizado_at=clock_timestamp() where hilo_id=a.hilo_id and ficha is null and not manual;
   continue;
  end if;
  if a.ficha is null and gestlok_chat_private.wai_regreso_enlace(p,a.ciclo_id)
     and not exists(select 1 from gestlok_chat_private.wai_pedido_reciente(p) r where r.id is not null) then
   if m.evento like 'agente-voto:%:reciente_problema' or (m.evento not like 'agente-voto:%' and gestlok_chat_private.wai_regreso_problema(m.texto)) then
    -- Disculpa, pide el detalle y pasa a una persona del local (aviso de atención humana).
    if not gestlok_chat_private.wai_encolar_respuesta_automatica(p,'agente:'||m.id,'reclamo_regreso') then exit;end if;
    update gestlok_chat_private.wai_mensajes set agente_procesado_at=clock_timestamp() where piloto_id=p.id and ciclo_id=a.ciclo_id and direccion='entrada' and agente_procesado_at is null;
    update gestlok_chat_private.wai_atencion_hilos set pendiente=true,manual=true,actualizado_at=clock_timestamp() where hilo_id=a.hilo_id;
    exit;
   elsif m.evento not like 'agente-voto:%' and not exists(select 1 from gestlok_chat_private.wai_mensajes x where x.ciclo_id=a.ciclo_id and x.direccion='salida' and x.evento like 'agente:%' and x.cancelada_at is null) then
    -- Primer mensaje del regreso: el bot lo reconoce y ofrece el menú de regreso.
     if saludo_tipo_mg='apertura' and not gestlok_chat_private.wai_encolar_texto_opcional(p.id,'agente:'||m.id||':apertura',gestlok_chat_private.wai_migusto_saludo_estado(s)) then exit;end if;
    if not gestlok_chat_private.wai_agente_poll(p,'agente:'||m.id,gestlok_chat_private.wai_autog_menu(s.id,'regreso')->>'pregunta',gestlok_chat_private.wai_autog_menu(s.id,'regreso')->'opciones') then exit;end if;
    update gestlok_chat_private.wai_mensajes set agente_procesado_at=clock_timestamp() where id=m.id;
    continue;
   end if;
  end if;
  if m.evento like 'agente-voto:%:reciente_problema' then
   if gestlok_chat_private.wai_postventa_texto(p,m.id,'Tuve un problema') then perform gestlok_chat_private.wai_pedido_tick(p);exit;end if;
  end if;
  if (c->>'pedidos')::boolean then
   begin
    if (m.evento not like 'agente-voto:%:carta_%' and gestlok_chat_private.wai_fuera_horario(p,m)) or (pedidos_internos and gestlok_chat_private.wai_pedido_guiado(p,m)) then
     update gestlok_chat_private.wai_mensajes set agente_procesado_at=clock_timestamp() where id=m.id;
     if exists(select 1 from gestlok_chat_private.wai_atencion_hilos where hilo_id=a.hilo_id and manual) then exit;end if;
     continue;
    end if;
   exception when raise_exception then
    -- A quota or failed enqueue must not advance the draft.
    exit;
   end;
  end if;
  t=translate(lower(btrim(m.texto)),'áéíóúü','aeiouu'); e='agente:'||m.id; respuesta=null; pregunta=null; opciones=null; handoff=false;
  modo=gestlok_chat_private.wai_modalidad(m.texto);
  pagina=null;pedido=gestlok_chat_private.wai_pedido_texto(s.id,m.texto,a.modalidad);
  pagina_id=case when m.evento like 'agente-voto:%:carta_%' then split_part(m.evento,':',3) end;
  select * into reciente from gestlok_chat_private.wai_pedido_reciente(p);
  if reciente.id is not null and a.ficha is null and (m.evento like 'agente-voto:%:reciente_humano' or t in ('atencion al cliente','selecciono: atencion al cliente')) then
   respuesta=gestlok_chat_private.wai_respuesta_texto(s.id,'reciente_humano');handoff=true;
  elsif reciente.id is not null and a.ficha is null and (saludo_tipo_mg is not null or t ~ '^(hola|buen[ao]s? (dias|tardes|noches)|buenas|hey|holaa+|volver( atras| al inicio)?|atras|ir atras|inicio|volver al principio)[ !.]*$') and not exists(select 1 from gestlok_chat_private.wai_mensajes x where x.ciclo_id=a.ciclo_id and x.direccion='entrada' and x.id<>m.id and x.agente_procesado_at is not null and x.creado_at>coalesce(reciente.atencion_finalizada_at,reciente.creado_at)) then
    if saludo_tipo_mg='apertura' and not gestlok_chat_private.wai_encolar_texto_opcional(p.id,e||':apertura',gestlok_chat_private.wai_migusto_saludo_estado(s)) then exit;end if;
    pregunta=gestlok_chat_private.wai_autog_menu(s.id,'regreso')->>'pregunta';
    opciones=gestlok_chat_private.wai_autog_menu(s.id,'regreso')->'opciones';
   elsif saludo_tipo_mg is not null then
    if saludo_tipo_mg='apertura' and not gestlok_chat_private.wai_encolar_texto_opcional(p.id,e||':apertura',gestlok_chat_private.wai_migusto_saludo_estado(s)) then exit;end if;
    pregunta=gestlok_chat_private.wai_autog_inicio(s.id)->>'pregunta';
    opciones=gestlok_chat_private.wai_autog_inicio(s.id)->'opciones';
   elsif a.ficha is null and a.ultima_carta is null and n_paginas>0 and (m.evento like 'agente-voto:%:pedido' or t ~ '^(quiero |quisiera )?(hacer (un |otro )?pedido|pedir|otro pedido)$') then
   if n_paginas=1 then pagina=paginas->0;else pregunta='¿Qué te gustaría pedir?';select jsonb_agg(jsonb_build_object('id',v->>'id','label',v->>'label')) into opciones from (select v from jsonb_array_elements(paginas) v limit 6) q;end if;
  elsif pagina_id is not null then
   select v into pagina from jsonb_array_elements(paginas) v where v->>'id'=pagina_id;
   if pagina is null then respuesta='La carta cambió. Escribí Menú para consultar las opciones vigentes.';end if;
  elsif t ~ '\m(persona|gerente|humano|reclamo|problema|queja|operador)\M' then
   respuesta=gestlok_chat_private.wai_respuesta_texto(s.id,'derivar');handoff=true;
  elsif pedido and a.modalidad is not null and pedidos_internos then
   respuesta=left('Anoté tu solicitud: '||m.texto||'. El local la va a revisar y confirmar. Te avisamos por acá cuando esté en preparación.',1000);
  elsif modo is not null and pedidos_internos then
   if (modo='retiro' and s.acepta_retiro) or (modo='delivery' and s.acepta_envio) then
    respuesta=case modo when 'retiro' then 'Perfecto, retiro en el local.' else 'Perfecto, delivery. Enviame tu dirección.' end||case when a.pedido_solicitado_at is not null then ' Ya tenemos tu solicitud, el local la va a confirmar.' else ' Contame qué productos o servicios necesitás. El comercio confirmará tu solicitud.' end;
   else respuesta='Esa modalidad no está disponible. Te paso con una persona para ayudarte.';handoff=true;end if;
  elsif t ~ '\m(delivery|envio|domicilio)\M' then
   respuesta=case when s.acepta_envio then 'Contamos con delivery.'||case when length(btrim(s.envio_zona))>0 then ' Zona: '||s.envio_zona else '' end||' Costo configurado: $'||s.envio_costo::text||'.' else 'El comercio no tiene delivery habilitado.' end;
  elsif t ~ '\m(horario|horarios|abierto|abren|cierran|ubicacion|direccion|donde)\M' then
   respuesta=concat_ws(chr(10),nullif('Horarios: '||nullif(s.horario,''),''),nullif('Ubicación: '||nullif(s.direccion,''),''));
   if respuesta='' then respuesta='El comercio todavía no cargó este dato. Te paso con una persona.';handoff=true;end if;
  elsif n_paginas>0 and m.evento not like 'agente-voto:%:catalogo_texto' and (m.evento like 'agente-voto:%:catalogo' or m.evento like 'agente-voto:%:menu_mas' or t ~ '\m(menu|carta|catalogo|productos|servicios|precios|promociones|promocion|promos|promo|ofertas|oferta|almuerzos|almuerzo|sabores)\M' or exists(select 1 from jsonb_array_elements(paginas) v where length(gestlok_chat_private.wai_normalizar(v->>'label'))>3 and strpos(t,gestlok_chat_private.wai_normalizar(v->>'label'))>0)) then
   if n_paginas=1 then pagina=paginas->0;
   else
    pregunta='Elegí qué parte de la carta querés ver';
    select jsonb_agg(jsonb_build_object('id',v->>'id','label',v->>'label')) into opciones from (select v from jsonb_array_elements(paginas) v limit 6) q;
   end if;
  elsif t ~ '\m(menu|carta|catalogo|productos|servicios|precios)\M' then
   -- Only the current business's active, available catalog; no fabricated items or prices.
   select string_agg(v,chr(10)) into respuesta from (select '• '||pr.nombre||' — '||gestlok_chat_private.wai_importe(pr.precio) as v from gestlok_chat_private.productos pr left join gestlok_chat_private.categorias cat on cat.id=pr.categoria_id where pr.sucursal_id=s.id and pr.activo and pr.disponible and coalesce(cat.activa,true) order by pr.orden,pr.nombre limit 12) q;
   if respuesta is null then respuesta='El catálogo todavía no tiene productos disponibles. Te paso con una persona.';handoff=true;
   else respuesta=left('Productos y servicios disponibles (selección):'||chr(10)||respuesta||chr(10)||'Contame qué buscás y el comercio te confirma disponibilidad.',1000);end if;
  elsif pedidos_internos and a.modalidad is not null and (m.evento like 'agente-voto:%:pedido' or t ~ '^(quiero |quisiera )?(hacer un pedido|pedir)$') and a.pedido_solicitado_at is null then
   respuesta='¿Qué te gustaría pedir? Escribí la cantidad y los productos.';
  elsif pedidos_internos and a.modalidad is not null and t ~ '\m(pedido|pedir|quiero|quisiera|comprar|encargar)\M' then
   respuesta='Ya tenemos registrada tu modalidad. El comercio confirmará tu pedido y los detalles.';handoff=true;
  elsif pedidos_internos and (t ~ '\m(pedido|pedir|quiero|quisiera|comprar|encargar)\M' or a.espera_modalidad or pedido) then
   opciones='[]'::jsonb;
   if s.acepta_retiro then opciones=opciones||'[{"id":"retiro","label":"Retiro en el local"}]'::jsonb;end if;
   if s.acepta_envio then opciones=opciones||'[{"id":"delivery","label":"Delivery"}]'::jsonb;end if;
   opciones=opciones||'[{"id":"humano","label":"Hablar con una persona"}]'::jsonb;
   pregunta=gestlok_chat_private.wai_autog_titulo(p.sucursal_id,'entrega','¿Cómo querés recibir tu pedido?');
  elsif t ~ '^(hola|buen[ao]s? (dias|tardes|noches)|buenas|hey|holaa+|volver( atras| al inicio)?|atras|ir atras|inicio|volver al principio)[ !.]*$' then
   pregunta=gestlok_chat_private.wai_autog_inicio(s.id)->>'pregunta';
   opciones=gestlok_chat_private.wai_autog_inicio(s.id)->'opciones';
  elsif reciente.id is not null and a.ficha is null and not exists(select 1 from gestlok_chat_private.wai_mensajes x where x.ciclo_id=a.ciclo_id and x.direccion='entrada' and x.id<>m.id and x.agente_procesado_at is not null and x.creado_at>coalesce(reciente.atencion_finalizada_at,reciente.creado_at)) then
   pregunta=gestlok_chat_private.wai_autog_menu(s.id,'regreso')->>'pregunta';
   opciones=gestlok_chat_private.wai_autog_menu(s.id,'regreso')->'opciones';
  else
   respuesta=gestlok_chat_private.wai_respuesta_texto(s.id,'consulta');handoff=true;
  end if;
  if pagina is not null then ok=gestlok_chat_private.wai_encolar_foto(p,e,pagina);
  elsif pregunta is not null then ok=gestlok_chat_private.wai_agente_poll(p,e,pregunta,opciones);
   if ok and gestlok_chat_private.wai_autog_config(s.id)->'inicio' is not null and jsonb_typeof(gestlok_chat_private.wai_autog_config(s.id)->'inicio')='object'
      and pregunta=gestlok_chat_private.wai_autog_inicio(s.id)->>'pregunta' and opciones=gestlok_chat_private.wai_autog_inicio(s.id)->'opciones' then
    update gestlok_chat_private.wai_mensajes set interaccion=interaccion||'{"personalizada":true}'::jsonb where piloto_id=p.id and evento=e and direccion='salida' and estado='pendiente';
   end if;
  elsif handoff and respuesta is null then ok=true;
  else ok=gestlok_chat_private.wai_pedido_encolar(p.id,e,respuesta);end if;
   if not ok then exit;end if;
   if saludo_tipo_mg='apertura' and pregunta is not null then
    update gestlok_chat_private.wai_mensajes set creado_at=greatest(creado_at,now()+interval '1 millisecond') where piloto_id=p.id and evento=e and direccion='salida' and estado='pendiente';
   end if;
   update gestlok_chat_private.wai_mensajes set agente_procesado_at=clock_timestamp() where id=m.id;
  if pregunta=gestlok_chat_private.wai_autog_titulo(p.sucursal_id,'entrega','¿Cómo querés recibir tu pedido?') then update gestlok_chat_private.wai_atencion_hilos set espera_modalidad=true where hilo_id=a.hilo_id;end if;
  if handoff then update gestlok_chat_private.wai_mensajes set agente_procesado_at=clock_timestamp() where piloto_id=p.id and ciclo_id=a.ciclo_id and direccion='entrada' and agente_procesado_at is null;update gestlok_chat_private.wai_atencion_hilos set pendiente=true,manual=true,actualizado_at=clock_timestamp() where hilo_id=a.hilo_id;exit;end if;
 end loop;
end$function$;

CREATE OR REPLACE FUNCTION gestlok_chat_private.wai_ciclo_entrada(p gestlok_chat_private.wai_pilotos, m uuid, modo text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare h uuid; c uuid; t text; s gestlok_chat_private.sucursales%rowtype;
begin
 h=gestlok_chat_private.wai_hilo(p);
 perform gestlok_chat_private.wai_reanudar_saludo_inactivo(p,m);
 select a.ciclo_id into c from gestlok_chat_private.wai_atencion_hilos a join gestlok_chat_private.wai_ciclos ci on ci.id=a.ciclo_id where a.hilo_id=h and ci.cerrado_at is null;
 -- Un pendiente de atención general no debe bloquear un nuevo día.
 -- La fecha es la de Buenos Aires, no UTC; el mensaje nuevo abre otro ciclo.
 if c is not null and gestlok_chat_private.wai_migusto_enlace(p.sucursal_id) is not null
    and (gestlok_chat_private.wai_atencion_ajustes(p.sucursal_id)->>'agente_activo')::boolean
    and not gestlok_chat_private.wai_contacto_humano_reciente(p)
    and exists(select 1 from gestlok_chat_private.wai_mensajes x
     where x.id=m and x.piloto_id=p.id and x.direccion='entrada' and (x.ciclo_id is null or x.ciclo_id=c) and x.agente_procesado_at is null
       and x.jid is not null and x.evento not like 'pedido:%' and x.evento not like 'voto:%' and x.evento not like 'agente-voto:%'
       and (x.creado_at at time zone 'America/Argentina/Buenos_Aires')::date=(clock_timestamp() at time zone 'America/Argentina/Buenos_Aires')::date)
 then
  -- Lock the attention while checking and retiring the old cycle.
  perform 1 from gestlok_chat_private.wai_atencion_hilos a where a.hilo_id=h for update;
  if exists(select 1 from gestlok_chat_private.wai_atencion_hilos a where a.hilo_id=h and a.ciclo_id=c
   and a.manual and a.ficha is null
   and (a.actualizado_at at time zone 'America/Argentina/Buenos_Aires')::date < (clock_timestamp() at time zone 'America/Argentina/Buenos_Aires')::date
   and not exists(select 1 from gestlok_chat_private.wai_programaciones z where z.ciclo_id=c and z.estado in ('ofrecido','aceptado'))
   and not exists(select 1 from gestlok_chat_private.wai_mensajes x where x.ciclo_id=c and x.direccion='salida' and x.cancelada_at is null
     and (x.estado='reservado' or ((x.creado_por is not null or x.origen='telefono') and (x.estado='pendiente' or (x.creado_at at time zone 'America/Argentina/Buenos_Aires')::date >= (clock_timestamp() at time zone 'America/Argentina/Buenos_Aires')::date))))
   and not exists(select 1 from gestlok_chat_private.wai_pedidos o where o.hilo_id=h and (o.valoracion='problema' and o.resuelto_at is null
      or o.estado<>'entregado' and o.atencion_finalizada_at is null))
   and not coalesce(gestlok_chat_private.wai_postventa_hasta(h,c)>clock_timestamp(),false))
  then
   -- El texto previo queda en el historial; no hay comanda interna activa.
   -- Si cerrar_hilo rechaza el cierre, revertir también las marcas de atención.
   begin
    update gestlok_chat_private.wai_atencion_hilos set pendiente=false,pedido_solicitado_at=null,pedido_texto=null where hilo_id=h and ciclo_id=c;
    if not gestlok_chat_private.wai_cerrar_hilo(h,'inactividad') then
     raise exception using errcode='ZX028',message='Conservar atención pendiente';
    end if;
    c=null;
   exception when sqlstate 'ZX028' then null;end;
  end if;
 end if;
 if c is null then
  insert into gestlok_chat_private.wai_ciclos(hilo_id) values(h) returning id into c;
  insert into gestlok_chat_private.wai_atencion_hilos(hilo_id,ciclo_id,manual,pendiente,modalidad,espera_modalidad,actualizado_at) values(h,c,false,false,null,false,clock_timestamp())
  on conflict(hilo_id) do update set ciclo_id=excluded.ciclo_id,manual=false,manual_explicito=false,pendiente=false,modalidad=null,espera_modalidad=false,pedido_solicitado_at=null,pedido_texto=null,ficha=null,ultima_carta=null,actualizado_at=clock_timestamp();
 end if;
 select texto into t from gestlok_chat_private.wai_mensajes where id=m;
 if modo is null then modo=gestlok_chat_private.wai_modalidad(t);end if;
 select * into s from gestlok_chat_private.sucursales where id=p.sucursal_id;
 update gestlok_chat_private.wai_mensajes set ciclo_id=c where id=m;
 if gestlok_chat_private.wai_contacto_humano_reciente(p) and not coalesce((select manual from gestlok_chat_private.wai_atencion_hilos where hilo_id=h),false) then perform gestlok_chat_private.wai_priorizar_humano(p);end if;
 -- Un elogio no es una modalidad nueva ni un borrador de compra.
 if gestlok_chat_private.wai_elogio(t) then return;end if;
 if not exists(select 1 from gestlok_chat_private.wai_atencion_hilos where hilo_id=h and ficha is not null) and ((modo='retiro' and s.acepta_retiro) or (modo='delivery' and s.acepta_envio)) then
  update gestlok_chat_private.wai_atencion_hilos set modalidad=modo,espera_modalidad=false,actualizado_at=clock_timestamp() where hilo_id=h;
 end if;
 -- Persist a draft even when a manager has manually taken the conversation.
 if not exists(select 1 from gestlok_chat_private.wai_atencion_hilos where hilo_id=h and ficha is not null) and (gestlok_chat_private.wai_pedidos_internos(p.sucursal_id) or ((gestlok_chat_private.wai_atencion_ajustes(p.sucursal_id)->>'pedidos')::boolean and exists(select 1 from gestlok_chat_private.wai_programaciones z where z.ciclo_id=c and z.estado='aceptado'))) and gestlok_chat_private.wai_pedido_texto(p.sucursal_id,t,coalesce(modo,(select a.modalidad from gestlok_chat_private.wai_atencion_hilos a where a.hilo_id=h))) then
  update gestlok_chat_private.wai_atencion_hilos set pedido_solicitado_at=clock_timestamp(),pedido_texto=left(concat_ws(' · ',nullif(pedido_texto,''),t),500),actualizado_at=clock_timestamp() where hilo_id=h;
 end if;
end$function$;

CREATE OR REPLACE FUNCTION public.gestlok_chat_wai_bandeja(p_sucursal uuid, p_accion text DEFAULT 'listar'::text, p_piloto uuid DEFAULT NULL::uuid, p_texto text DEFAULT NULL::text, p_evento text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare p gestlok_chat_private.wai_pilotos%rowtype; a gestlok_chat_private.wai_pilotos%rowtype; resultado jsonb;
begin
 if gestlok_chat_private.wai_portal_nivel(p_sucursal) is null then raise exception 'Sin permiso' using errcode='42501';end if;
 if p_accion='listar' then
  -- Also evaluate inactive cycles when the manager visits while the connector is offline.
  for p in select q.* from gestlok_chat_private.wai_pilotos q where q.sucursal_id=p_sucursal and not exists(select 1 from gestlok_chat_private.wai_pilotos pv where pv.sucursal_id=q.sucursal_id and pv.habilitacion_id=q.habilitacion_id and gestlok_chat_private.whatsapp_exclusion_key(pv.tester)=gestlok_chat_private.whatsapp_exclusion_key(q.tester) and gestlok_chat_private.wai_piloto_vigente(pv)) and q.id=gestlok_chat_private.wai_hilo(q) and exists(select 1 from gestlok_chat_private.wai_atencion_hilos wh join gestlok_chat_private.wai_ciclos ci on ci.id=wh.ciclo_id and ci.cerrado_at is null where wh.hilo_id=gestlok_chat_private.wai_hilo(q)) order by q.id for update skip locked loop
   perform gestlok_chat_private.wai_cierre_tick(p);
  end loop;
 end if;
 if p_accion='responder' then
  select * into a from gestlok_chat_private.wai_pilotos where id=p_piloto and sucursal_id=p_sucursal;
  if not found then raise exception 'Conversación no disponible' using errcode='22023';end if;
  select x.* into p from gestlok_chat_private.wai_pilotos x where x.sucursal_id=a.sucursal_id and x.habilitacion_id=a.habilitacion_id and gestlok_chat_private.whatsapp_exclusion_key(x.tester)=gestlok_chat_private.whatsapp_exclusion_key(a.tester) and not x.cancelado and x.vence_at>now() order by x.creado_at desc,x.id desc limit 1 for update;
  if not found or not coalesce(gestlok_chat_private.wai_piloto_vigente(p),false) then raise exception 'Prueba no disponible' using errcode='22023';end if;
  if exists(select 1 from gestlok_chat_private.wai_atencion_hilos wh join gestlok_chat_private.wai_ciclos ci on ci.id=wh.ciclo_id where wh.hilo_id=gestlok_chat_private.wai_hilo(p) and ci.cerrado_at is not null) then raise exception 'Conversación finalizada. Esperá un mensaje nuevo';end if;
  if p_texto is null or length(btrim(p_texto)) not between 1 and 1000 or p_evento is null or p_evento !~ '^[a-f0-9-]{36}$' then raise exception 'Respuesta inválida' using errcode='22023';end if;
  if not exists(select 1 from gestlok_chat_private.wai_sesiones w join gestlok_chat_private.whatsapp_premium_habilitaciones h on h.id=w.habilitacion_id where w.habilitacion_id=p.habilitacion_id and w.estado='conectado' and w.senal_at>=h.actualizada_at and w.senal_at>now()-interval '30 seconds')
    or not exists(select 1 from gestlok_chat_private.wai_mensajes m join gestlok_chat_private.wai_pilotos q on q.id=m.piloto_id where m.direccion='entrada' and q.sucursal_id=p.sucursal_id and q.habilitacion_id=p.habilitacion_id and gestlok_chat_private.whatsapp_exclusion_key(q.tester)=gestlok_chat_private.whatsapp_exclusion_key(p.tester))
    then raise exception 'Esperá un mensaje de prueba y una conexión activa' using errcode='22023';end if;
  if (select count(*) from gestlok_chat_private.wai_mensajes m where m.piloto_id=p.id and m.direccion='salida' and m.origen is distinct from 'telefono') >=120 then raise exception 'Límite de respuestas de prueba' using errcode='22023';end if;
  insert into gestlok_chat_private.wai_mensajes(piloto_id,direccion,texto,estado,evento,creado_por,origen) values(p.id,'salida',btrim(p_texto),'pendiente',p_evento,auth.uid(),'wai') on conflict(piloto_id,direccion,evento) do nothing;
 elsif p_accion is distinct from 'listar' then raise exception 'Acción inválida' using errcode='22023';end if;
 with candidatos as (
   select x.*,gestlok_chat_private.whatsapp_exclusion_key(x.tester) as numero_clave
   from gestlok_chat_private.wai_pilotos x where x.sucursal_id=p_sucursal
 ), hilos as (
   select x.habilitacion_id,x.numero_clave,(array_agg(x.id order by x.creado_at,x.id))[1] as id,
     (array_agg(x.tester order by x.creado_at desc,x.id desc))[1] as cliente,
     max(x.creado_at) as fecha
   from candidatos x group by x.habilitacion_id,x.numero_clave
   having bool_or(exists(select 1 from gestlok_chat_private.wai_mensajes m where m.piloto_id=x.id)
       or (not x.cancelado and x.vence_at>now() and coalesce((select habilitado from gestlok_chat_private.wai_piloto_entorno where id),false)))
 ), datos as (
   select h.id,h.habilitacion_id,h.numero_clave,h.cliente,h.fecha,cur.id as piloto_activo,cur.vence_at,
       coalesce(cur.vigente,false) as conexion_activa,
       coalesce(cur.vigente,false)
        and exists(select 1 from candidatos q join gestlok_chat_private.wai_mensajes m on m.piloto_id=q.id where q.habilitacion_id=h.habilitacion_id and q.numero_clave=h.numero_clave and m.direccion='entrada')
        and (select count(*) from gestlok_chat_private.wai_mensajes m where m.piloto_id=cur.id and m.direccion='salida' and m.origen is distinct from 'telefono')<120 as puede_responder
   from hilos h left join lateral (
    select q.id,q.vence_at,gestlok_chat_private.wai_piloto_vigente(x) as vigente from candidatos q join gestlok_chat_private.wai_pilotos x on x.id=q.id
    where q.habilitacion_id=h.habilitacion_id and q.numero_clave=h.numero_clave and not q.cancelado and q.vence_at>now()
    order by q.creado_at desc,q.id desc limit 1
   ) cur on true
 )
 select jsonb_build_object('chats',coalesce(jsonb_agg(jsonb_build_object(
   'visibilidad',(select v.estado from gestlok_chat_private.wai_conversacion_visibilidad v
   where v.sucursal_id=p_sucursal and v.hilo_id=d.id and not exists(
    select 1 from candidatos q join gestlok_chat_private.wai_mensajes m on m.piloto_id=q.id
    where q.habilitacion_id=d.habilitacion_id and q.numero_clave=d.numero_clave
      and m.direccion='entrada' and m.creado_at>v.hasta)),
   'id',d.id,'linea',d.habilitacion_id,'cliente',d.cliente,'piloto_activo',d.piloto_activo,'vence_at',d.vence_at,
   'conexion_activa',d.conexion_activa,
   'alerta_sync',(select q.alerta_sync from candidatos q where q.habilitacion_id=d.habilitacion_id and q.numero_clave=d.numero_clave and q.alerta_sync_at is not null order by q.alerta_sync_at desc limit 1),
   'alerta_sync_at',(select max(q.alerta_sync_at) from candidatos q where q.habilitacion_id=d.habilitacion_id and q.numero_clave=d.numero_clave),
   'aviso_cierre',(select ci.aviso_cierre from gestlok_chat_private.wai_atencion_hilos wh join gestlok_chat_private.wai_ciclos ci on ci.id=wh.ciclo_id where wh.hilo_id=d.id),
   'aviso_cierre_estado',(select case when m.estado='aceptado' and m.entregado_at is not null then 'entregado' when m.estado='pendiente' and (q.cancelado or q.vence_at<=now()) then 'incierto' when m.estado='reservado' and m.reservado_at<now()-interval '45 seconds' then 'incierto' else m.estado end from candidatos q join gestlok_chat_private.wai_mensajes m on m.piloto_id=q.id join gestlok_chat_private.wai_atencion_hilos wh on wh.hilo_id=d.id and m.evento='cierre:'||wh.ciclo_id where q.habilitacion_id=d.habilitacion_id and q.numero_clave=d.numero_clave order by m.creado_at desc limit 1),'archivado',d.piloto_activo is null,'puede_operar_pedido',d.puede_responder,'puede_responder',d.puede_responder and not exists(select 1 from gestlok_chat_private.wai_atencion_hilos wh join gestlok_chat_private.wai_ciclos ci on ci.id=wh.ciclo_id where wh.hilo_id=d.id and ci.cerrado_at is not null),
   'agente_activo',(gestlok_chat_private.wai_atencion_ajustes(p_sucursal)->>'agente_activo')::boolean,
   'seguimiento_min',(gestlok_chat_private.wai_atencion_ajustes(p_sucursal)->>'seguimiento_min')::int,
   'pedido_pendiente',exists(select 1 from gestlok_chat_private.wai_atencion_hilos wh where wh.hilo_id=d.id and wh.pedido_solicitado_at is not null and (gestlok_chat_private.wai_pedidos_internos(p_sucursal) or wh.ficha is not null or exists(select 1 from gestlok_chat_private.wai_programaciones z where z.ciclo_id=wh.ciclo_id and z.estado='aceptado'))),
   'pedido_solicitado_at',(select wh.pedido_solicitado_at from gestlok_chat_private.wai_atencion_hilos wh where wh.hilo_id=d.id),
   'ficha',(select wh.ficha from gestlok_chat_private.wai_atencion_hilos wh where wh.hilo_id=d.id),
   'pedido_texto',(select wh.pedido_texto from gestlok_chat_private.wai_atencion_hilos wh where wh.hilo_id=d.id),
   'imagenes_activas',d.conexion_activa and exists(select 1 from gestlok_chat_private.wai_sesiones w where w.habilitacion_id=d.habilitacion_id and w.imagenes_at>now()-interval '30 seconds' and w.imagenes_at>=w.solicitada_at),
   'modalidad_detectada',(select wh.modalidad from gestlok_chat_private.wai_atencion_hilos wh join gestlok_chat_private.wai_ciclos ci on ci.id=wh.ciclo_id and ci.cerrado_at is null where wh.hilo_id=d.id),
   'postventa_hasta',(select gestlok_chat_private.wai_postventa_hasta(d.id,wh.ciclo_id) from gestlok_chat_private.wai_atencion_hilos wh where wh.hilo_id=d.id),
   'ciclo_activo',(select wh.ciclo_id from gestlok_chat_private.wai_atencion_hilos wh join gestlok_chat_private.wai_ciclos ci on ci.id=wh.ciclo_id and ci.cerrado_at is null where wh.hilo_id=d.id),
   'cerrado_at',(select ci.cerrado_at from gestlok_chat_private.wai_atencion_hilos wh join gestlok_chat_private.wai_ciclos ci on ci.id=wh.ciclo_id where wh.hilo_id=d.id),
   'ciclos',coalesce((select jsonb_agg(jsonb_build_object('id',ci.id,'inicio_at',ci.inicio_at,'cerrado_at',ci.cerrado_at,'motivo',ci.motivo) order by ci.inicio_at) from gestlok_chat_private.wai_ciclos ci where ci.hilo_id=d.id),'[]'::jsonb),
   'alias',(select ac.alias from gestlok_chat_private.wai_alias_contactos ac where ac.sucursal_id=p_sucursal and ac.numero_clave=d.numero_clave),
   'nombre_agenda',(select ac.nombre from gestlok_chat_private.wai_nombres_agenda ac where ac.habilitacion_id=d.habilitacion_id and ac.numero_clave=d.numero_clave),
   'opciones_activas',d.conexion_activa and exists(select 1 from gestlok_chat_private.wai_sesiones w where w.habilitacion_id=d.habilitacion_id and w.opciones_at>now()-interval '30 seconds' and w.opciones_at>=w.solicitada_at),
   'atencion_manual',coalesce((select wh.manual from gestlok_chat_private.wai_atencion_hilos wh where wh.hilo_id=d.id),false),
   'atencion_pendiente',coalesce((select wh.pendiente from gestlok_chat_private.wai_atencion_hilos wh where wh.hilo_id=d.id),false),
   'pedidos_habilitados',(gestlok_chat_private.wai_pedidos_internos(p_sucursal) or exists(select 1 from gestlok_chat_private.wai_atencion_hilos wh where wh.hilo_id=d.id and (wh.ficha is not null or exists(select 1 from gestlok_chat_private.wai_programaciones z where z.ciclo_id=wh.ciclo_id and z.estado='aceptado')))),
   'resena_configurada',exists(select 1 from gestlok_chat_private.sucursales s where s.id=p_sucursal and gestlok_chat_private.url_resena_valida(s.mensajes->>'resena_url')),
   'canal_invitacion_estado',gestlok_chat_private.wai_canal_estado(p_sucursal,d.cliente),
   'publicidad',gestlok_chat_private.wai_publicidad_estado(p_sucursal,d.id),
   'transferencia_configurada',exists(select 1 from gestlok_chat_private.sucursales s where s.id=p_sucursal and length(btrim(s.datos_transferencia))>0),
   'reclamo_pendiente',exists(select 1 from gestlok_chat_private.wai_pedidos o where o.hilo_id=d.id and o.valoracion='problema' and o.resuelto_at is null),
   'pedidos',coalesce((select jsonb_agg(jsonb_build_object('id',o.id,'ciclo_id',o.ciclo_id,'ficha',o.ficha,'estado',o.estado,'modalidad',o.modalidad,'demora_min',o.demora_min,'creado_at',o.creado_at,'atencion_finalizada_at',o.atencion_finalizada_at,'consulta_at',o.consulta_at,'consulta_encolada',o.consulta_enviada_at is not null and o.consulta_cancelada_at is null,'consulta_cancelada',o.consulta_cancelada_at is not null,'consulta_vencida',not gestlok_chat_private.wai_pedido_consentimiento(pv),'valoracion',o.valoracion,'resuelto',o.resuelto_at is not null,'detalle',o.detalle,'tiene_foto',o.foto is not null) order by o.creado_at desc,o.id) from gestlok_chat_private.wai_pedidos o join gestlok_chat_private.wai_pilotos pv on pv.id=o.piloto_id where o.hilo_id=d.id),'[]'::jsonb),
   'mensajes',hist.mensajes
 ) order by coalesce(hist.ultima_fecha,d.fecha) desc,d.id),'[]'::jsonb)) into resultado
 from datos d cross join lateral (
   select coalesce(jsonb_agg(jsonb_build_object(
     'id',m.id,'piloto',m.piloto_id,'ciclo_id',m.ciclo_id,'imagen_url',m.imagen_url,'adjunto_estado',m.adjunto_estado,'interaccion',case when m.interaccion is null then null else jsonb_build_object('pregunta',m.interaccion->>'pregunta','opciones',(select jsonb_agg(jsonb_build_object('id',v->>'id','label',v->>'label')) from jsonb_array_elements(m.interaccion->'opciones') v),'seleccion',m.opcion_elegida,'estado_votacion',gestlok_chat_private.wai_votacion_estado(m),'multiple',coalesce((m.interaccion->>'multiple')::boolean,false),'cantidad',m.interaccion->'cantidad') end,'origen',case when m.direccion='entrada' and m.evento like 'pedido:%' then 'valoracion' when m.direccion='entrada' and (m.evento like 'voto:%' or m.evento like 'agente-voto:%') then 'opcion' else m.origen end,'direccion',m.direccion,'texto',m.texto,'entregado',m.entregado_at is not null,'editado',m.editado_at is not null,'eliminado',m.eliminado_at is not null,
     'accion_tipo',m.accion_tipo,'accion_estado',case when m.accion_estado='reservado' and m.accion_reservada_at<now()-interval '45 seconds' then 'incierto' when m.accion_estado='pendiente' and m.accion_solicitada_at<now()-interval '60 seconds' then 'incierto' else m.accion_estado end,'accion_entregada',m.accion_entregada_at is not null,
     'puede_editar',m.interaccion is null and m.imagen_url is null and d.conexion_activa and m.piloto_id=d.piloto_activo and m.direccion='salida' and m.creado_por=auth.uid() and m.wa_id is not null and m.estado='aceptado' and m.eliminado_at is null and m.creado_at>now()-interval '15 minutes' and (m.accion_estado is null or m.accion_estado='enviado'),
     'puede_eliminar',m.interaccion is null and d.conexion_activa and m.piloto_id=d.piloto_activo and m.direccion='salida' and m.creado_por=auth.uid() and m.wa_id is not null and m.estado='aceptado' and m.eliminado_at is null and (m.accion_estado is null or m.accion_estado='enviado'),
     'leido',case when m.direccion='entrada' then exists(select 1 from gestlok_chat_private.wai_lecturas l where l.mensaje_id=m.id and l.usuario_id=auth.uid()) else true end,
     'evento',case when m.direccion='salida' then m.evento end,
     'estado',case when m.cancelada_at is not null then 'cancelado' when m.estado='reservado' and m.reservado_at<now()-interval '45 seconds' then 'incierto' when m.estado='pendiente' and (q.cancelado or q.vence_at<=now()) then 'incierto' else m.estado end,
     'fecha',m.creado_at
   ) order by m.creado_at,(m.direccion<>'entrada'),m.reservado_at nulls last,m.id),'[]'::jsonb) as mensajes,max(m.creado_at) as ultima_fecha
   from candidatos q join gestlok_chat_private.wai_mensajes m on m.piloto_id=q.id
   where q.habilitacion_id=d.habilitacion_id and q.numero_clave=d.numero_clave
 ) hist;
 return resultado||jsonb_build_object('listado_pedidos_habilitado',gestlok_chat_private.wai_pedidos_internos(p_sucursal));
end$function$;
