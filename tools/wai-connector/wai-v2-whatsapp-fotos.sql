-- Draft helper only: no public RPC, no activation, no migration runner.
begin;
alter table gestlok_chat_private.wai_v2_menu_whatsapp_config add column if not exists fotos boolean not null default false;
create or replace function gestlok_chat_private.wai_v2_menu_fotos_habilitado(p_sucursal uuid)
returns boolean language sql volatile set search_path='' as $$
 select gestlok_chat_private.wai_v2_menu_habilitado(p_sucursal) and coalesce((select fotos from gestlok_chat_private.wai_v2_menu_whatsapp_config where sucursal_id=p_sucursal),false)
$$;
revoke all on function gestlok_chat_private.wai_v2_menu_fotos_habilitado(uuid) from public,anon,authenticated;
create or replace function gestlok_chat_private.wai_v2_menu_fotos_consulta(p_texto text,p_base text)
returns text language sql immutable set search_path='' as $$
 with n as(select gestlok_chat_private.wai_v2_menu_normalizar(p_texto) t)
 select case when p_base in ('pedido','silencio') or t~'(^| )(humano|persona|gerente|operador|reclamo|problema|queja|ayuda|error|cancelar|devolver|reembolso|no puedo|no funciona|no me deja|ya pague|ya pedi|ya compre|mi pedido|seguimiento|comprobante|cuando llega|cuanto tarda)( |$)' then null
 when t~'^(hola )?(ver carta con fotos|carta con fotos|fotos de la carta)$' then 'carta'
 when t~'^(foto|precios) [a-z0-9 ]{1,90}$' then t else null end from n
$$;
create or replace function gestlok_chat_private.wai_v2_menu_fotos_media(p_sucursal uuid,p_clave text,p_caption text)
returns jsonb language plpgsql volatile set search_path='' as $$
declare u text;n int;obj text;mime text;sz text;prefix constant text:='https://vgsepaaewbctjsjcpeta.supabase.co/storage/v1/object/public/gestlok-chat-cartas/';
begin
 if not gestlok_chat_private.wai_v2_menu_fotos_habilitado(p_sucursal) or p_caption is null or length(p_caption)>2048 then return null;end if;
 select imagen_url into u from gestlok_chat_private.wai_carta_paginas where sucursal_id=p_sucursal and clave=p_clave and activa;
 if not found or u is null then return null;end if;
 -- Exact configured public static URL; no fallback to unconfigured photos.
 select v.bytes into n from(values
 ('https://gestlok.com.ar/chat/carta-wai/almuerzos.jpg',275482),
 ('https://gestlok.com.ar/chat/carta-wai/empanadas-promos.jpg',286209),
 ('https://gestlok.com.ar/chat/carta-wai/pizzas-family.jpg',275544),
 ('https://gestlok.com.ar/chat/carta-wai/pizzas-indi-promos.jpg',324945))v(url,bytes) where v.url=u;
 if n is null then
  if left(u,length(prefix))<>prefix then return null;end if;
  obj:=substr(u,length(prefix)+1);
  if obj!~('^'||p_sucursal::text||'/[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}[.](jpg|jpeg|png|webp)$') then return null;end if;
  select o.metadata->>'size',o.metadata->>'mimetype' into sz,mime
   from storage.objects o join storage.buckets b on b.id=o.bucket_id and b.public
   where o.bucket_id='gestlok-chat-cartas' and o.name=obj;
  if sz is null or sz!~'^[0-9]{1,9}$' or mime is null or mime not in ('image/jpeg','image/png','image/webp') then return null;end if;
  n:=sz::int;
 end if;
 if n not between 1 and 409600 then return null;end if;
 return jsonb_build_object('kind','carta','sucursal',p_sucursal,'url',u,'bytes',n,'caption',p_caption);
end$$;
create or replace function gestlok_chat_private.wai_v2_menu_fotos_responder(p_sucursal uuid,p_consulta text)
returns jsonb language plpgsql volatile set search_path='' as $$
declare p record;r record;f jsonb;txt text;linea text;busqueda text;matches int;cant int:=0;cats jsonb:='[]'::jsonb;m jsonb;nav constant text:=E'\nEscribí CARTA para volver, PEDIDO para pedir o PERSONA si necesitás ayuda.';
begin
 if not gestlok_chat_private.wai_v2_menu_fotos_habilitado(p_sucursal) then return null;end if;
 if p_consulta='carta' then
  txt:='📋 Carta con fotos y precios'||chr(10)||'Elegí una categoría:'||chr(10);
  for p in select titulo,clave from gestlok_chat_private.wai_carta_paginas where sucursal_id=p_sucursal and activa and length(titulo) between 1 and 90 order by orden,clave limit 21 loop
   linea:='• '||p.titulo||chr(10);
   if length(txt||linea)>1750 then exit;end if;
   txt:=txt||linea;cats:=cats||jsonb_build_array(p.titulo);cant:=cant+1;
  end loop;
  if cant=0 then return null;end if;
  if cant between 2 and 8 and (select count(distinct gestlok_chat_private.wai_v2_menu_normalizar(t)) from jsonb_array_elements_text(cats) t)=cant then
   return jsonb_build_object('texto',txt||chr(10)||'Escribí CATEGORÍA + nombre, PEDIDO o PERSONA.','categorias',cats);
  end if;
  return jsonb_build_object('texto',txt||chr(10)||'Escribí CATEGORÍA + nombre, PEDIDO o PERSONA.');
 end if;
 if p_consulta is null or p_consulta!~'^(categoria|foto|precios) [a-z0-9 ]{1,90}$' then return null;end if;
 busqueda:=substr(p_consulta,strpos(p_consulta,' ')+1);
 select count(*) into matches from gestlok_chat_private.wai_carta_paginas
 where sucursal_id=p_sucursal and activa and gestlok_chat_private.wai_v2_menu_normalizar(titulo)=busqueda;
 if matches<>1 then return null;end if;
 select clave,titulo,categorias,productos_nombres into p from gestlok_chat_private.wai_carta_paginas
 where sucursal_id=p_sucursal and activa and gestlok_chat_private.wai_v2_menu_normalizar(titulo)=busqueda;
 f:=gestlok_chat_private.wai_v2_menu_filas_snapshot(p_sucursal);if f is null then return null;end if;
 txt:='📋 '||left(p.titulo,90)||chr(10)||'Precios y disponibilidad actuales:'||chr(10);
 for r in select x.* from jsonb_to_recordset(f) x(categoria text,co int,po int,nombre text,precio numeric,disponible boolean)
 where exists(select 1 from unnest(p.categorias) c where gestlok_chat_private.wai_v2_menu_normalizar(c)=gestlok_chat_private.wai_v2_menu_normalizar(x.categoria))
 and (coalesce(cardinality(p.productos_nombres),0)=0 or exists(select 1 from unnest(p.productos_nombres) y where gestlok_chat_private.wai_v2_menu_normalizar(y)=gestlok_chat_private.wai_v2_menu_normalizar(x.nombre)))
 order by x.co,x.po,x.nombre loop
  linea:='• '||r.nombre||case when r.disponible is not true then ' · Sin stock' when r.precio is null then ' · Consultar precio' else ' · $'||replace(r.precio::text,'.',',') end||chr(10);
  if length(txt||linea)>1750 then txt:=txt||'… Consultá al equipo por el resto de la categoría.'||chr(10);exit;end if;
  txt:=txt||linea;cant:=cant+1;
 end loop;
 if cant=0 then return jsonb_build_object('texto','No encontramos productos en esta categoría en este momento.'||nav);end if;
 txt:=txt||nav;
 if p_consulta not like 'precios %' then
  m:=gestlok_chat_private.wai_v2_menu_fotos_media(p_sucursal,p.clave,'Foto ilustrativa.'||chr(10)||txt);
  if m is not null then return jsonb_build_object('texto',txt,'media',m);end if;
 end if;
 return jsonb_build_object('texto',txt);
end$$;
revoke all on function gestlok_chat_private.wai_v2_menu_fotos_consulta(text,text),gestlok_chat_private.wai_v2_menu_fotos_media(uuid,text,text),gestlok_chat_private.wai_v2_menu_fotos_responder(uuid,text) from public,anon,authenticated;
commit;
