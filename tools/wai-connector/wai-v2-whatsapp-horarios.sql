-- Horarios y ubicación native choice; apply after wai-v2-whatsapp-menu.sql.
-- No activation, no new public RPC, no periodic reads, no external service.
begin;
create or replace function gestlok_chat_private.wai_v2_menu_consulta(p_texto text,p_base text)
returns text language sql immutable set search_path='' as $$
 with n as(select gestlok_chat_private.wai_v2_menu_normalizar(p_texto) t)
 select case when p_base='pedido' or p_base='silencio' or t~'(^| )(humano|persona|gerente|operador|reclamo|problema|queja|ayuda|error|cancelar|devolver|reembolso|no puedo|no funciona|no me deja|ya pague|ya pedi|ya compre|mi pedido|seguimiento|comprobante|cuando llega|cuanto tarda)( |$)' then null
  when t~'^(hola |buenas |buen dia |buenos dias |buenas tardes |buenas noches )?(3|horario|horarios|horarios y ubicacion|horario y ubicacion|ubicacion|direccion|ver horarios|ver ubicacion|donde estan|donde queda|donde quedan|donde se encuentran|cual es la direccion|cuales son los horarios|que horario tienen|a que hora abren|a que hora cierran|estan abiertos|esta abierto|esta abierta|estan trabajando)$' then 'horarios'
  when p_base='enlace_web' then 'inicio'
  when t~'^(hola )?(1|menu|carta|precios|ver carta|ver menu|ver precios|mostrar carta|mostrar menu)$' then 'carta'
  when t~'^(hola )?(2|promos|promociones|ver promos|ver promociones|que promos tienen|que promociones tienen)$' then 'promos'
  when t~'^(empanadas|pizzas|bebidas|postres|adicionales|pizzas family 8 porciones|pizzas indi|promos individuales|promos para compartir)$' then 'categoria '||t
  when t~'^categoria [a-z0-9 ]{1,90}$' then t else null end from n
$$;
create or replace function gestlok_chat_private.wai_v2_menu_responder(p_sucursal uuid,p_consulta text)
returns jsonb language plpgsql volatile set search_path='' as $$
declare filas jsonb;txt text;linea text;r record;busqueda text;cant int:=0;nombre_local text;horario_local text;direccion_local text;ubicacion_local text;
begin
 if not gestlok_chat_private.wai_v2_menu_habilitado(p_sucursal) then return null;end if;
 if p_consulta='inicio' then
  return jsonb_build_object('texto','¡Hola! ¿Cómo podemos ayudarte?'||chr(10)||'1. Ver carta y precios'||chr(10)||'2. Ver promociones'||chr(10)||'3. Horarios y ubicación'||chr(10)||'Escribí PEDIDO para realizar tu pedido o PERSONA para hablar con nuestro equipo.');
 end if;
 if p_consulta='horarios' then
  -- One branch-scoped row; never load catalog/images or generate a guessed location.
  select nullif(btrim(s.horario),''),nullif(btrim(s.direccion),''),nullif(btrim(s.ubicacion_url),'')
  into horario_local,direccion_local,ubicacion_local
  from gestlok_chat_private.sucursales s where s.id=p_sucursal and s.activa;
  if not found then return null;end if;
  -- Only accept configured HTTPS links with a plain host; do not truncate URLs.
  if ubicacion_local!~*'^https://[a-z0-9]([a-z0-9.-]*[a-z0-9])?(:[0-9]{1,5})?([/?#][^[:space:]<>]*)?$' or length(ubicacion_local)>700 then ubicacion_local:=null;end if;
  if horario_local is null and direccion_local is null and ubicacion_local is null then return null;end if;
  txt:='📍 Horarios y ubicación';
  if horario_local is not null then txt:=txt||chr(10)||'Horarios: '||left(horario_local,480);end if;
  if direccion_local is not null then txt:=txt||chr(10)||'Dirección: '||left(direccion_local,480);end if;
  if ubicacion_local is not null then txt:=txt||chr(10)||'Mapa: '||ubicacion_local;end if;
  return jsonb_build_object('texto',txt||chr(10)||chr(10)||'Escribí PERSONA si necesitás ayuda.');
 end if;
 if p_consulta is null or p_consulta not in ('carta','promos') and p_consulta!~'^categoria [a-z0-9 ]{1,90}$' then return null;end if;
 filas:=gestlok_chat_private.wai_v2_menu_filas_snapshot(p_sucursal);if filas is null then return null;end if;
 if p_consulta='carta' then
  txt:='📋 Carta y precios'||chr(10)||'Elegí una categoría escribiendo CATEGORÍA y su nombre:'||chr(10);
  for r in select x.categoria,min(x.co) co from jsonb_to_recordset(filas) as x(categoria text,co int) group by x.categoria order by co,x.categoria loop
   linea:='• '||r.categoria||chr(10);if length(txt||linea)>1750 then exit;end if;txt:=txt||linea;cant:=cant+1;
  end loop;
 else
  busqueda:=case when p_consulta='promos' then 'promos' else substr(p_consulta,11) end;
  txt:=case when p_consulta='promos' then '🎉 Promociones disponibles' else '📋 '||initcap(busqueda) end||chr(10);
  for r in select x.* from jsonb_to_recordset(filas) as x(categoria text,co int,po int,nombre text,precio numeric,disponible boolean)
   where (busqueda='promos' and gestlok_chat_private.wai_v2_menu_normalizar(x.categoria)~'^promo' and x.disponible)
    or (busqueda<>'promos' and (gestlok_chat_private.wai_v2_menu_normalizar(x.categoria)=busqueda or (busqueda='pizzas' and gestlok_chat_private.wai_v2_menu_normalizar(x.categoria)~'^pizzas ')))
   order by x.co,x.po,x.nombre loop
   linea:='• '||r.nombre||case when not r.disponible then ' · Sin stock' when r.precio is null then ' · Consultar precio' else ' · $'||replace(r.precio::text,'.',',') end||chr(10);
   if length(txt||linea)>1750 then exit;end if;txt:=txt||linea;cant:=cant+1;
  end loop;
 end if;
 if cant=0 then
  txt:=case when p_consulta='promos' then 'No encontramos promociones disponibles en este momento.' else 'No encontramos esa categoría disponible.' end||chr(10);
 end if;
 return jsonb_build_object('texto',txt||chr(10)||'Escribí CARTA para volver o PERSONA si necesitás ayuda.');
end$$;
revoke all on function gestlok_chat_private.wai_v2_menu_consulta(text,text),gestlok_chat_private.wai_v2_menu_responder(uuid,text) from public,anon,authenticated;
commit;
