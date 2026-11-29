-- Al editar para toda la empresa, incluir todas las franquicias de su raíz.
create or replace function gestlok_chat_private.wai_raiz_empresa(t uuid) returns uuid language sql stable set search_path='' as $$
 select coalesce((select m.root_tenant from gestlok_platform.brand_memberships m where m.tenant_id=t),t)
$$;
revoke all on function gestlok_chat_private.wai_raiz_empresa(uuid) from public,anon,authenticated;
CREATE OR REPLACE FUNCTION public.gestlok_chat_wai_precios(p_sucursal uuid, p_accion text DEFAULT 'ver'::text, p_datos jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare t uuid; a uuid; valor numeric; alcance text; fotos jsonb; foto jsonb; cargada jsonb; loc record; esperado text; precio_actual numeric;
begin
 if auth.uid() is null or not gestlok_chat_private.es_creadora_chat() or not coalesce(gestlok_chat_private.wai_portal_nivel(p_sucursal) in ('gestionar','configurar'),false) then raise exception 'Solo la creadora puede editar precios' using errcode='42501';end if;
 select tenant_id into t from gestlok_chat_private.sucursales where id=p_sucursal;
 if p_accion in ('preparar','guardar') and p_datos->>'tipo'='producto' then
    fotos=gestlok_chat_private.wai_precio_catalogo_guardar(p_sucursal,p_accion,p_datos);
    if p_accion='preparar' then return fotos;end if;
  elsif p_accion in ('preparar','guardar') then
  if jsonb_typeof(p_datos->'precio') is distinct from 'number' then raise exception 'Precio inválido';end if;
  a=(p_datos->>'id')::uuid; valor=round((p_datos->>'precio')::numeric,2); alcance=p_datos->>'alcance';
  if valor<=0 or valor>100000000 or alcance is null or alcance not in ('local','empresa') or not exists(select 1 from gestlok_chat_private.wai_menu_filas(p_sucursal) f where f.id=a and f.visible and f.grupo_id is null and f.producto_nombre is not null) then raise exception 'Precio, alcance o artículo inválido';end if;
  -- Lock all target locals in a deterministic order during apply.
  if p_accion='guardar' then
   perform 1 from gestlok_chat_private.sucursales l where ((alcance='empresa' and gestlok_chat_private.wai_raiz_empresa(l.tenant_id)=gestlok_chat_private.wai_raiz_empresa(t)) or (alcance='local' and l.tenant_id=t and l.id=p_sucursal)) order by l.id for update;
  end if;
  fotos=gestlok_chat_private.wai_precio_fotos(t,p_sucursal,a,valor,alcance);
  esperado=md5(fotos::text||coalesce((select jsonb_agg(jsonb_build_array(l.id,f.precio) order by l.id)::text from gestlok_chat_private.sucursales l cross join lateral gestlok_chat_private.wai_menu_filas(l.id) f where ((alcance='empresa' and gestlok_chat_private.wai_raiz_empresa(l.tenant_id)=gestlok_chat_private.wai_raiz_empresa(t)) or (alcance='local' and l.tenant_id=t and l.id=p_sucursal)) and exists(select 1 from gestlok_chat_private.wai_menu_articulos local_art join gestlok_chat_private.wai_menu_articulos origen_art on origen_art.id=a and origen_art.tenant_id=t and origen_art.clave=local_art.clave where local_art.id=f.id and local_art.tenant_id=l.tenant_id)),''));
  if p_accion='preparar' then return jsonb_build_object('fotos',fotos,'version',esperado);end if;
  if p_datos->>'version' is distinct from esperado then raise exception 'La carta cambió mientras editabas. Volvé a preparar el precio';end if;
  if jsonb_typeof(p_datos->'fotos') is distinct from 'array' or jsonb_array_length(p_datos->'fotos')<>jsonb_array_length(fotos) then raise exception 'Faltan las fotos actualizadas';end if;
  for foto in select value from jsonb_array_elements(fotos) loop
   select value into cargada from jsonb_array_elements(p_datos->'fotos') where value->>'sucursal'=foto->>'sucursal' and value->>'clave'=foto->>'clave';
   if not found or not coalesce(gestlok_chat_private.wai_imagen_permitida((foto->>'sucursal')::uuid,cargada->>'url'),false) or (cargada->>'url') not like '%/gestlok-chat-cartas/'||(foto->>'sucursal')||'/%' then raise exception 'Foto inválida para esta sucursal';end if;
   update gestlok_chat_private.wai_carta_paginas set imagen_url=cargada->>'url',editada_at=now(),
    productos_nombres=array(select v->>'nombre' from jsonb_array_elements(foto->'productos') v)
   where sucursal_id=(foto->>'sucursal')::uuid and clave=foto->>'clave';
   insert into gestlok_chat_private.wai_precio_foto_hist(tenant_id,clave,url,titulo,orden,categorias,productos)
   values((select tenant_id from gestlok_chat_private.sucursales where id=(foto->>'sucursal')::uuid),foto->>'clave',cargada->>'url',foto->>'titulo',(foto->>'orden')::int,array(select jsonb_array_elements_text(foto->'categorias')),foto->'productos')
   on conflict do nothing;
  end loop;
  for loc in select l.id,f.id as articulo from gestlok_chat_private.sucursales l cross join lateral gestlok_chat_private.wai_menu_filas(l.id) f where ((alcance='empresa' and gestlok_chat_private.wai_raiz_empresa(l.tenant_id)=gestlok_chat_private.wai_raiz_empresa(t)) or (alcance='local' and l.tenant_id=t and l.id=p_sucursal)) and f.visible and exists(select 1 from gestlok_chat_private.wai_menu_articulos local_art join gestlok_chat_private.wai_menu_articulos origen_art on origen_art.id=a and origen_art.tenant_id=t and origen_art.clave=local_art.clave where local_art.id=f.id and local_art.tenant_id=l.tenant_id) order by l.id loop
   perform gestlok_chat_private.wai_menu_aplicar_precio(loc.id,loc.articulo,valor);
   perform gestlok_chat_private.auditar(loc.id,'wai_precio_catalogo',jsonb_build_object('articulo',a,'precio',valor,'alcance',alcance));
  end loop;
  if alcance='empresa' then insert into gestlok_chat_private.wai_menu_precios_empresa select target.tenant_id,target.id,valor from gestlok_chat_private.wai_menu_articulos target join gestlok_chat_private.wai_menu_articulos origen on origen.id=a and origen.tenant_id=t and origen.clave=target.clave where gestlok_chat_private.wai_raiz_empresa(target.tenant_id)=gestlok_chat_private.wai_raiz_empresa(t) on conflict(tenant_id,articulo_id) do update set precio=excluded.precio;end if;
 elsif p_accion is distinct from 'ver' then raise exception 'Acción inválida';end if;
 return jsonb_build_object('precios',coalesce((select jsonb_agg(jsonb_build_object('id',f.id,'precio',f.precio,'categoria',f.categoria,'nombre',f.nombre,'empresa',pe.precio) order by f.categoria_orden,f.orden) from gestlok_chat_private.wai_menu_filas(p_sucursal) f left join gestlok_chat_private.wai_menu_precios_empresa pe on pe.tenant_id=t and pe.articulo_id=f.id where f.visible and f.grupo_id is null),'[]')||coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'tipo','producto','precio',p.precio,'categoria',coalesce(c.nombre,'Sin categoría'),'nombre',p.nombre) order by c.orden,p.orden,p.nombre)
    from gestlok_chat_private.productos p left join gestlok_chat_private.categorias c on c.id=p.categoria_id
    where p.sucursal_id=p_sucursal and p.activo and not exists(select 1 from gestlok_chat_private.wai_menu_filas(p_sucursal) f where f.visible and f.producto_id=p.id)),'[]'));
end$function$
;
CREATE OR REPLACE FUNCTION gestlok_chat_private.wai_precio_catalogo_guardar(s uuid, accion text, d jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare t uuid; n text; c text; a uuid; valor numeric; alcance text; fotos jsonb; foto jsonb; cargada jsonb; esperado text; r record;
begin
 -- Defense in depth; this helper is also revoked from all client roles.
 if auth.uid() is null or not gestlok_chat_private.es_creadora_chat() or not coalesce(gestlok_chat_private.wai_portal_nivel(s) in ('gestionar','configurar'),false) then raise exception 'Solo la creadora puede editar precios' using errcode='42501';end if;
 if jsonb_typeof(d->'precio') is distinct from 'number' then raise exception 'Precio inválido';end if;
 a=(d->>'id')::uuid;valor=round((d->>'precio')::numeric,2);alcance=d->>'alcance';
 select p.tenant_id,gestlok_chat_private.wai_normalizar(p.nombre),gestlok_chat_private.wai_normalizar(coalesce(k.nombre,'')) into t,n,c from gestlok_chat_private.productos p left join gestlok_chat_private.categorias k on k.id=p.categoria_id where p.id=a and p.sucursal_id=s;
 if not found or valor<=0 or valor>100000000 or alcance is null or alcance not in ('local','empresa') or exists(select 1 from gestlok_chat_private.wai_menu_filas(s) f where f.producto_id=a and f.visible) then raise exception 'Producto o precio inválido';end if;
 if exists(select 1 from gestlok_chat_private.wai_precio_catalogo_objetivos(t,s,n,c,alcance) x group by x.sucursal having count(*)>1) then raise exception 'Hay productos duplicados con el mismo nombre y categoría. Revisá el catálogo antes de cambiar el precio';end if;
 if accion='guardar' then perform 1 from gestlok_chat_private.sucursales l where ((alcance='empresa' and gestlok_chat_private.wai_raiz_empresa(l.tenant_id)=gestlok_chat_private.wai_raiz_empresa(t)) or (alcance='local' and l.tenant_id=t and l.id=s)) order by l.id for update;end if;
 select coalesce(jsonb_agg(jsonb_build_object('sucursal',l.sucursal,'clave',w.clave,'titulo',w.titulo,'original',w.imagen_url,
  'version',w.editada_at,'orden',w.orden,'categorias',w.categorias,'productos',(
  select coalesce(jsonb_agg(jsonb_build_object('nombre',p.nombre,'precio',case when p.id=l.producto then valor else p.precio end) order by k.orden,p.orden,p.nombre),'[]')
  from gestlok_chat_private.productos p join gestlok_chat_private.categorias k on k.id=p.categoria_id
  where p.sucursal_id=l.sucursal and p.activo and (not(p.reglas?'cuando') or p.id=l.producto) and k.nombre=any(w.categorias) and (cardinality(w.productos_nombres)=0 or p.nombre=any(w.productos_nombres))
 )) order by l.sucursal,w.clave),'[]') into fotos
 from gestlok_chat_private.wai_precio_catalogo_objetivos(t,s,n,c,alcance) l join gestlok_chat_private.wai_carta_paginas w on w.sucursal_id=l.sucursal and w.activa
 join gestlok_chat_private.productos p on p.id=l.producto join gestlok_chat_private.categorias k on k.id=p.categoria_id where k.nombre=any(w.categorias) and (cardinality(w.productos_nombres)=0 or p.nombre=any(w.productos_nombres));
 esperado=md5(fotos::text||coalesce((select jsonb_agg(jsonb_build_array(x.sucursal,x.producto,x.precio) order by x.sucursal,x.producto)::text from gestlok_chat_private.wai_precio_catalogo_objetivos(t,s,n,c,alcance) x),''));
 if accion='preparar' then return jsonb_build_object('fotos',fotos,'version',esperado);end if;
 if accion is distinct from 'guardar' or d->>'version' is distinct from esperado then raise exception 'La carta cambió mientras editabas. Volvé a preparar el precio';end if;
 if jsonb_typeof(d->'fotos') is distinct from 'array' or jsonb_array_length(d->'fotos')<>jsonb_array_length(fotos) then raise exception 'Faltan las fotos actualizadas';end if;
 for foto in select value from jsonb_array_elements(fotos) loop
  select value into cargada from jsonb_array_elements(d->'fotos') where value->>'sucursal'=foto->>'sucursal' and value->>'clave'=foto->>'clave';
  if not found or not coalesce(gestlok_chat_private.wai_imagen_permitida((foto->>'sucursal')::uuid,cargada->>'url'),false) or (cargada->>'url') not like '%/gestlok-chat-cartas/'||(foto->>'sucursal')||'/%' then raise exception 'Foto inválida para esta sucursal';end if;
  update gestlok_chat_private.wai_carta_paginas set imagen_url=cargada->>'url',editada_at=now(),productos_nombres=array(select v->>'nombre' from jsonb_array_elements(foto->'productos') v)
   where sucursal_id=(foto->>'sucursal')::uuid and clave=foto->>'clave';
  insert into gestlok_chat_private.wai_precio_foto_hist(tenant_id,clave,url,titulo,orden,categorias,productos)
  values((select tenant_id from gestlok_chat_private.sucursales where id=(foto->>'sucursal')::uuid),foto->>'clave',cargada->>'url',foto->>'titulo',(foto->>'orden')::int,array(select jsonb_array_elements_text(foto->'categorias')),foto->'productos') on conflict do nothing;
 end loop;
 for r in select * from gestlok_chat_private.wai_precio_catalogo_objetivos(t,s,n,c,alcance) loop
  update gestlok_chat_private.productos set precio=valor,actualizado_at=now() where id=r.producto and sucursal_id=r.sucursal and tenant_id=(select tenant_id from gestlok_chat_private.sucursales where id=r.sucursal);
  perform gestlok_chat_private.auditar(r.sucursal,'wai_precio_catalogo',jsonb_build_object('producto',r.producto,'precio',valor,'alcance',alcance));
 end loop;
 if alcance='empresa' then insert into gestlok_chat_private.wai_precio_catalogo_empresa select tn.id,n,c,valor from gestlok_tenancy.tenants tn where gestlok_chat_private.wai_raiz_empresa(tn.id)=gestlok_chat_private.wai_raiz_empresa(t) on conflict(tenant_id,nombre,categoria) do update set precio=excluded.precio;end if;
 return jsonb_build_object('ok',true);
end$function$
;
CREATE OR REPLACE FUNCTION gestlok_chat_private.wai_precio_catalogo_objetivos(t uuid, s uuid, n text, c text, alcance text)
 RETURNS TABLE(sucursal uuid, producto uuid, precio numeric)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select l.id,p.id,p.precio from gestlok_chat_private.sucursales l join gestlok_chat_private.productos p on p.sucursal_id=l.id and p.tenant_id=l.tenant_id
 left join gestlok_chat_private.categorias k on k.id=p.categoria_id and k.sucursal_id=l.id
 where ((alcance='empresa' and gestlok_chat_private.wai_raiz_empresa(l.tenant_id)=gestlok_chat_private.wai_raiz_empresa(t)) or (alcance='local' and l.tenant_id=t and l.id=s)) and gestlok_chat_private.wai_normalizar(p.nombre)=n
 and gestlok_chat_private.wai_normalizar(coalesce(k.nombre,''))=c
$function$
;
CREATE OR REPLACE FUNCTION gestlok_chat_private.wai_precio_fotos(t uuid, s uuid, a uuid, valor numeric, alcance text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select coalesce(jsonb_agg(jsonb_build_object('sucursal',l.id,'clave',w.clave,'titulo',w.titulo,
 'version',w.editada_at,'original',w.imagen_url,'orden',w.orden,'categorias',w.categorias,'productos',(
 select coalesce(jsonb_agg(jsonb_build_object('nombre',p.nombre,'precio',case when p.id=f.producto_id then valor else p.precio end)
 order by c.orden,p.orden,p.nombre),'[]') from gestlok_chat_private.productos p join gestlok_chat_private.categorias c on c.id=p.categoria_id
 where p.sucursal_id=l.id and p.activo and not (p.reglas ? 'cuando') and c.nombre=any(w.categorias)
 and (cardinality(w.productos_nombres)=0 or p.nombre=any(w.productos_nombres))
 )) order by l.id,w.clave),'[]')
 from gestlok_chat_private.sucursales l
 cross join lateral gestlok_chat_private.wai_menu_filas(l.id) f
 join gestlok_chat_private.wai_carta_paginas w on w.sucursal_id=l.id and w.activa
 join gestlok_chat_private.productos referido on referido.id=f.producto_id
 join gestlok_chat_private.categorias cat on cat.id=referido.categoria_id
 where ((alcance='empresa' and gestlok_chat_private.wai_raiz_empresa(l.tenant_id)=gestlok_chat_private.wai_raiz_empresa(t)) or (alcance='local' and l.tenant_id=t and l.id=s)) and exists(select 1 from gestlok_chat_private.wai_menu_articulos local_art join gestlok_chat_private.wai_menu_articulos origen_art on origen_art.id=a and origen_art.tenant_id=t and origen_art.clave=local_art.clave where local_art.id=f.id and local_art.tenant_id=l.tenant_id) and f.visible
 and cat.nombre=any(w.categorias) and (cardinality(w.productos_nombres)=0 or referido.nombre=any(w.productos_nombres))
$function$
;

