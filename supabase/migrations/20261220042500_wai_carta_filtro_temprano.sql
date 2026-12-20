-- La carta fuera de horario reutiliza ofertas elegibles dentro de la misma solicitud.
do $preflight$
declare d text;
begin
 d:=pg_get_functiondef('gestlok_chat_private.wai_fuera_horario(gestlok_chat_private.wai_pilotos,gestlok_chat_private.wai_mensajes)'::regprocedure);
 if md5(d)<>'25c29a2b6085265a849b9f35784ed744' and position('wai_catalogo_filtra_antes_v1' in d)=0 then raise exception 'Revisar versión de wai_fuera_horario';end if;
 if md5(pg_get_functiondef('gestlok_chat_private.wai_ofertas(uuid,text,text)'::regprocedure))<>'32017d003c952fdc074f7aede9cb0235' then raise exception 'Revisar versión de wai_ofertas';end if;
end $preflight$;
create or replace function gestlok_chat_private.wai_carta_paginas_con_oferta(s uuid)
returns jsonb language sql stable set search_path='' as $wai$
 -- Evalúa promociones, opciones y stock una sola vez por producto, aunque
 -- un mismo producto figure en varias fotos/páginas del local.
 with paginas as materialized (
  select w.clave,w.titulo,w.orden,w.categorias,w.productos_nombres
  from gestlok_chat_private.wai_carta_paginas w
  where w.sucursal_id=s and w.activa and ('programar_cc_'||w.clave) ~ '^[-a-z0-9_]{1,40}$'
   and length(trim(coalesce(w.titulo,'')))>0
 ), candidatos as materialized (
  select p.*,c.nombre as categoria_nombre
  from gestlok_chat_private.productos p join gestlok_chat_private.categorias c on c.id=p.categoria_id
  where p.sucursal_id=s and p.activo and p.disponible and c.activa
   and exists(select 1 from paginas w where c.nombre=any(w.categorias) and
      (cardinality(w.productos_nombres)=0 or p.nombre=any(w.productos_nombres)))
 ), ofertas as materialized (
  select p.nombre,p.categoria_nombre from candidatos p
  cross join lateral (select case when gestlok_chat_private.wai_menu_gestionado(s)
   then gestlok_chat_private.wai_menu_opciones(s,p.opciones) else p.opciones end as valores offset 0) op
  where gestlok_chat_private.wai_autog_promo_visible(s,p.reglas)
 and (not exists(select 1 from gestlok_chat_private.wai_menu_articulos a where a.tenant_id=p.tenant_id and a.producto_nombre is not null and gestlok_chat_private.wai_normalizar(a.producto_nombre)=gestlok_chat_private.wai_normalizar(p.nombre))
       or exists(select 1 from gestlok_chat_private.wai_menu_articulos a join gestlok_chat_private.wai_menu_categorias k on k.id=a.categoria_id
          where a.tenant_id=p.tenant_id and a.visible and k.visible and a.producto_nombre is not null and gestlok_chat_private.wai_normalizar(a.producto_nombre)=gestlok_chat_private.wai_normalizar(p.nombre)))
 and not exists(select 1 from jsonb_array_elements(op.valores) g where coalesce((g->>'obligatorio')::boolean,false) and jsonb_array_length(g->'valores')=0)
 )
 select jsonb_agg(jsonb_build_object('id','programar_cc_'||w.clave,'label',left(w.titulo,60)) order by w.orden,w.clave)
 from (select w.clave,w.titulo,w.orden from paginas w
  where exists(select 1 from ofertas p where p.categoria_nombre=any(w.categorias) and
     (cardinality(w.productos_nombres)=0 or p.nombre=any(w.productos_nombres)))
  order by w.orden,w.clave limit 6) w
 $wai$;
revoke all on function gestlok_chat_private.wai_carta_paginas_con_oferta(uuid) from PUBLIC, anon, authenticated;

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
 if a.ficha is null and (n ~ '^(hola|buen[ao]s? (dias|tardes|noches)|buenas|hey|holaa+)[ !.]*$' or
  (exists(select 1 from gestlok_chat_private.sucursales g where g.id=p.sucursal_id and g.tenant_id in ('cb0dc04a-9a13-434f-a3d0-47f1d8f39670','e5de1eed-15be-4409-bd2f-fd83d814811d','7e570000-0000-4000-8000-00000000000a')) and gestlok_chat_private.wai_migusto_saludo_tipo(m.texto) is not null)) and (gestlok_chat_private.wai_pedido_reciente(p)).id is not null then return false;end if;
 -- Do not intercept complaints or human support, including a recent order.
 if n ~ '\m(problema|reclamo|queja|gerente|humano|persona)\M' or m.evento like 'agente-voto:%:reciente_%' then return false;end if;
 select * into s from gestlok_chat_private.sucursales where id=p.sucursal_id;
 v=gestlok_chat_private.wai_autog_horario(s);
 cerrado=coalesce((v->>'habilitado')::boolean,false) and not coalesce((v->>'abierto')::boolean,false);
 select * into z from gestlok_chat_private.wai_programaciones where ciclo_id=a.ciclo_id for update;
 existe=found;
 if m.evento like 'agente-voto:%:programar_%' then
  voto=split_part(m.evento,':',3);
  select evento into actual from gestlok_chat_private.wai_mensajes where id::text=split_part(m.evento,':',2) and piloto_id=p.id;
  if not existe or z.estado<>'ofrecido' or actual is distinct from z.pregunta_evento then return true;end if;
 end if;
 -- wai_catalogo_filtra_antes_v1: calcular categorías solo si se pueden mostrar.
 if cerrado and (v->>'proxima_apertura') is not null then
  opciones=gestlok_chat_private.wai_carta_paginas_con_oferta(s.id);
 end if;
 if existe and z.estado='ofrecido' then
  si=coalesce(voto='programar_si',false) or n in ('si','si quiero','si programar','programar','dejar pedido','si, programar pedido','si programar pedido','programar pedido');
  no=coalesce(voto='programar_no',false) or n in ('no','no gracias','ahora no','no por ahora');
  if no then
   if not gestlok_chat_private.wai_encolar_respuesta_automatica(p,e,'no_programar') then raise exception 'No se pudo responder';end if;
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
   if not gestlok_chat_private.wai_encolar_texto_opcional(p.id,e,left(gestlok_chat_private.wai_respuesta_texto(s.id,'sin_horario')||coalesce(chr(10)||nullif(gestlok_chat_private.wai_autog_mensaje(s.id,'cerrado',''),''),''),1000)) then raise exception 'No se pudo responder';end if;
   update gestlok_chat_private.wai_atencion_hilos set manual=true,pendiente=true where hilo_id=a.hilo_id;
   return true;
  end if;
  if existe and z.estado='aceptado' and z.apertura=apertura then return false;end if;
  if not si or z.apertura is distinct from apertura then
   select coalesce(nullif(trim(x.nombre_publico),''),s.nombre) into empresa from gestlok_chat_private.empresas x where x.tenant_id=s.tenant_id;
   cuando=coalesce(v->>'proximo_texto','pronto');
   if cuando ~ '[0-9]{1,2}:[0-9]{2}$' then cuando=cuando||' hs';end if;
   texto=gestlok_chat_private.wai_respuesta_texto(s.id,'local_cerrado',jsonb_build_object('empresa',coalesce(empresa,s.nombre,'nosotros'),'apertura',cuando));
   texto=left(texto||coalesce(chr(10)||nullif(gestlok_chat_private.wai_autog_mensaje(s.id,'cerrado',''),''),''),1000);
   if not gestlok_chat_private.wai_encolar_texto_opcional(p.id,e||':aviso',texto)
    or not gestlok_chat_private.wai_agente_poll(p,e,gestlok_chat_private.wai_autog_menu(s.id,'cerrado')->>'pregunta',
      (select coalesce(jsonb_agg(x order by q),'[]'::jsonb) from jsonb_array_elements(gestlok_chat_private.wai_autog_menu(s.id,'cerrado')->'opciones') with ordinality w(x,q)
       where x->>'id'<>'programar_carta' or coalesce(jsonb_array_length(opciones),0)>0)) then raise exception 'No se pudo ofrecer programación';end if;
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
 if not gestlok_chat_private.wai_encolar_respuesta_automatica(p,e,case when apertura is null then 'ya_abrio' else 'programacion_aceptada' end,case when apertura is null then '{}'::jsonb else jsonb_build_object('fecha',gestlok_chat_private.wai_fecha_programada(apertura)) end) then raise exception 'No se pudo confirmar programación';end if;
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
