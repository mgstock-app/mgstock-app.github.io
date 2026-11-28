-- WAI: precios administrados por la creadora. Stock e historial nunca se copian.
create table if not exists gestlok_chat_private.wai_menu_precios_empresa(
 tenant_id uuid not null, articulo_id uuid not null references gestlok_chat_private.wai_menu_articulos(id),
 precio numeric(14,2) not null check(precio>0), primary key(tenant_id,articulo_id)
);
alter table gestlok_chat_private.wai_menu_precios_empresa enable row level security;
revoke all on gestlok_chat_private.wai_menu_precios_empresa from public,anon,authenticated;

create table if not exists gestlok_chat_private.wai_precio_foto_hist(
 tenant_id uuid not null, clave text not null, url text not null, titulo text not null, orden int not null,
 categorias text[] not null, productos jsonb not null, revisada_at timestamptz not null default now(),
 primary key(tenant_id,clave,url)
);
alter table gestlok_chat_private.wai_precio_foto_hist enable row level security;
revoke all on gestlok_chat_private.wai_precio_foto_hist from public,anon,authenticated;
-- Permit previously generated company photos for new outlets in THAT company.
-- Keep the host allow-list of each environment unchanged.
do $$ declare d text; begin
 d=pg_get_functiondef('gestlok_chat_private.wai_imagen_permitida(uuid,text)'::regprocedure);
 if position('wai_precio_foto_hist' in d)=0 then
  if position(',false)' in d)=0 then raise exception 'Revisar la validación de imágenes';end if;
  execute replace(d,',false)',' or exists(select 1 from gestlok_chat_private.wai_precio_foto_hist h join gestlok_chat_private.sucursales l on l.tenant_id=h.tenant_id where l.id=p_sucursal and h.url=u),false)');
 end if;
end$$;

create or replace function gestlok_chat_private.wai_menu_fotos_nueva_sucursal(s uuid,t uuid)
returns void language plpgsql set search_path='' as $$
declare x record;
begin
 -- A source outlet's special price must not leak to future outlets. Choose the
 -- latest registered photo whose complete set of prices matches the NEW local.
 for x in select distinct on(h.clave) h.*
  from gestlok_chat_private.wai_precio_foto_hist h where h.tenant_id=t
  and not exists(select 1 from jsonb_array_elements(h.productos) v where not exists(
   select 1 from gestlok_chat_private.productos p where p.sucursal_id=s and p.activo and p.nombre=v->>'nombre' and p.precio=(v->>'precio')::numeric))
  order by h.clave,h.revisada_at desc,h.url loop
  insert into gestlok_chat_private.wai_carta_paginas(sucursal_id,clave,titulo,imagen_url,orden,categorias,productos_nombres)
  values(s,x.clave,x.titulo,x.url,x.orden,x.categorias,array(select v->>'nombre' from jsonb_array_elements(x.productos) v))
  on conflict(sucursal_id,clave) do update set imagen_url=excluded.imagen_url,productos_nombres=excluded.productos_nombres,editada_at=now();
 end loop;
 -- No stale image is shown if a template has different prices.
 update gestlok_chat_private.wai_carta_paginas w set activa=false where w.sucursal_id=s and exists(select 1 from gestlok_chat_private.wai_precio_foto_hist h where h.tenant_id=t and h.clave=w.clave)
 and not exists(select 1 from gestlok_chat_private.wai_precio_foto_hist h where h.tenant_id=t and h.clave=w.clave and h.url=w.imagen_url
 and not exists(select 1 from jsonb_array_elements(h.productos) v where not exists(select 1 from gestlok_chat_private.productos p where p.sucursal_id=s and p.activo and p.nombre=v->>'nombre' and p.precio=(v->>'precio')::numeric)));
end$$;
revoke all on function gestlok_chat_private.wai_menu_fotos_nueva_sucursal(uuid,uuid) from public,anon,authenticated;
-- Only this internal function can introduce a price-backed product into a local.
-- For a known INDI combination, clone local option references, never another branch's.
create or replace function gestlok_chat_private.wai_menu_aplicar_precio(s uuid,a uuid,valor numeric)
returns void language plpgsql set search_path='' as $$
declare f record; l gestlok_chat_private.sucursales; cat uuid; catnombre text; base gestlok_chat_private.productos;
 opts jsonb:='[]'; nbase text; creado boolean; k record;
begin
 select * into l from gestlok_chat_private.sucursales where id=s;
 select * into f from gestlok_chat_private.wai_menu_filas(s) where id=a and visible;
 if not found or f.grupo_id is not null or f.producto_nombre is null or valor is null or valor<=0 or valor>100000000 then
  raise exception 'Producto o precio inválido';
 end if;
 if f.producto_id is not null then
  update gestlok_chat_private.productos set precio=round(valor,2),actualizado_at=now() where id=f.producto_id and sucursal_id=s and precio is distinct from round(valor,2);
  return;
 end if;
 catnombre=f.categoria;
 if f.categoria='Promos Individuales' and f.producto_nombre like 'Pizza Individual % + Bebida 354ml' then
  nbase=replace(f.producto_nombre,' + Bebida 354ml','');
  select * into base from gestlok_chat_private.productos p where p.sucursal_id=s and gestlok_chat_private.wai_normalizar(p.nombre)=gestlok_chat_private.wai_normalizar(nbase) and p.activo limit 1;
  if base.id is null or not exists(select 1 from jsonb_array_elements(base.opciones) g where g->>'id'='bebida_indi') then
   raise exception 'Falta la receta de la promoción de pizza en este local';
  end if;
  -- Selecting a fixed pizza also makes the promo respect its ingredient stock.
  opts=jsonb_build_array(jsonb_build_object('id','pizza_indi_base','nombre','Pizza incluida','tipo','una','obligatorio',true,'valores',
   jsonb_build_array(jsonb_build_object('id','pizza','nombre',base.nombre,'extra',0,'producto_id',base.id))));
  for k in select g from jsonb_array_elements(base.opciones) g loop
   if k.g->>'id'='bebida_indi' then
    opts=opts||jsonb_build_array(k.g||jsonb_build_object('nombre','Elegí tu bebida','obligatorio',true,'valores',
      (select jsonb_agg(v||jsonb_build_object('extra',0)) from jsonb_array_elements(k.g->'valores') v)));
   else opts=opts||jsonb_build_array(k.g);end if;
  end loop;
  catnombre='Pizzas individuales';
 elsif f.categoria like 'Promos%' then
  raise exception 'La promoción necesita su receta antes de cargar un precio';
 end if;
 select id into cat from gestlok_chat_private.categorias c where c.sucursal_id=s and c.nombre=catnombre order by c.activa desc,c.id limit 1;
 if cat is null then
  insert into gestlok_chat_private.categorias(tenant_id,sucursal_id,nombre,orden) values(l.tenant_id,s,catnombre,f.categoria_orden) returning id into cat;
 end if;
 insert into gestlok_chat_private.productos(tenant_id,sucursal_id,categoria_id,nombre,precio,activo,disponible,orden,opciones)
 values(l.tenant_id,s,cat,f.producto_nombre,round(valor,2),true,f.disponible,f.orden,opts);
end$$;
revoke all on function gestlok_chat_private.wai_menu_aplicar_precio(uuid,uuid,numeric) from public,anon,authenticated;

-- Only the shared price defaults are inherited. The existing company template's
-- settings, recipes and IDs stay untouched; this runs AFTER its copy trigger.
create or replace function gestlok_chat_private.wai_menu_heredar_precios()
returns trigger language plpgsql security definer set search_path='' as $$
declare r record;
begin
 for r in select p.articulo_id,p.precio from gestlok_chat_private.wai_menu_precios_empresa p
 join gestlok_chat_private.wai_menu_articulos a on a.tenant_id=p.tenant_id and a.id=p.articulo_id
 join gestlok_chat_private.wai_menu_categorias c on c.id=a.categoria_id and c.tenant_id=p.tenant_id
 where p.tenant_id=new.tenant_id and a.visible and c.visible order by a.orden loop
  perform gestlok_chat_private.wai_menu_aplicar_precio(new.id,r.articulo_id,r.precio);
 end loop;
 perform gestlok_chat_private.wai_menu_fotos_nueva_sucursal(new.id,new.tenant_id);
 return new;
end$$;
revoke all on function gestlok_chat_private.wai_menu_heredar_precios() from public,anon,authenticated;
drop trigger if exists zz_wai_menu_heredar_precios on gestlok_chat_private.sucursales;
create trigger zz_wai_menu_heredar_precios after insert on gestlok_chat_private.sucursales for each row execute function gestlok_chat_private.wai_menu_heredar_precios();

-- Freeze existing photo membership: newly priced products don't appear in photos.
-- Each pending photo gets an exact server-side list and version. Prices and photo
-- pointers change atomically, only after the client has produced all new JPEGs.
create or replace function gestlok_chat_private.wai_precio_fotos(t uuid,s uuid,a uuid,valor numeric,alcance text)
returns jsonb language sql stable set search_path='' as $$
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
 where l.tenant_id=t and (alcance='empresa' or l.id=s) and f.id=a and f.visible
 and cat.nombre=any(w.categorias) and (cardinality(w.productos_nombres)=0 or referido.nombre=any(w.productos_nombres))
$$;
revoke all on function gestlok_chat_private.wai_precio_fotos(uuid,uuid,uuid,numeric,text) from public,anon,authenticated;

create or replace function public.gestlok_chat_wai_precios(p_sucursal uuid,p_accion text default 'ver',p_datos jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare t uuid; a uuid; valor numeric; alcance text; fotos jsonb; foto jsonb; cargada jsonb; loc record; esperado text; precio_actual numeric;
begin
 if auth.uid() is null or not gestlok_chat_private.es_creadora_chat() or not coalesce(gestlok_chat_private.wai_portal_nivel(p_sucursal) in ('gestionar','configurar'),false) then raise exception 'Solo la creadora puede editar precios' using errcode='42501';end if;
 select tenant_id into t from gestlok_chat_private.sucursales where id=p_sucursal;
 if p_accion in ('preparar','guardar') then
  if jsonb_typeof(p_datos->'precio') is distinct from 'number' then raise exception 'Precio inválido';end if;
  a=(p_datos->>'id')::uuid; valor=round((p_datos->>'precio')::numeric,2); alcance=p_datos->>'alcance';
  if valor<=0 or valor>100000000 or alcance is null or alcance not in ('local','empresa') or not exists(select 1 from gestlok_chat_private.wai_menu_filas(p_sucursal) f where f.id=a and f.visible and f.grupo_id is null and f.producto_nombre is not null) then raise exception 'Precio, alcance o artículo inválido';end if;
  -- Lock all target locals in a deterministic order during apply.
  if p_accion='guardar' then
   perform 1 from gestlok_chat_private.sucursales l where l.tenant_id=t and (alcance='empresa' or l.id=p_sucursal) order by l.id for update;
  end if;
  fotos=gestlok_chat_private.wai_precio_fotos(t,p_sucursal,a,valor,alcance);
  esperado=md5(fotos::text||coalesce((select jsonb_agg(jsonb_build_array(l.id,f.precio) order by l.id)::text from gestlok_chat_private.sucursales l cross join lateral gestlok_chat_private.wai_menu_filas(l.id) f where l.tenant_id=t and (alcance='empresa' or l.id=p_sucursal) and f.id=a),''));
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
   values(t,foto->>'clave',cargada->>'url',foto->>'titulo',(foto->>'orden')::int,array(select jsonb_array_elements_text(foto->'categorias')),foto->'productos')
   on conflict do nothing;
  end loop;
  for loc in select l.id from gestlok_chat_private.sucursales l where l.tenant_id=t and (alcance='empresa' or l.id=p_sucursal) order by l.id loop
   perform gestlok_chat_private.wai_menu_aplicar_precio(loc.id,a,valor);
   perform gestlok_chat_private.auditar(loc.id,'wai_precio_catalogo',jsonb_build_object('articulo',a,'precio',valor,'alcance',alcance));
  end loop;
  if alcance='empresa' then insert into gestlok_chat_private.wai_menu_precios_empresa values(t,a,valor) on conflict(tenant_id,articulo_id) do update set precio=excluded.precio;end if;
 elsif p_accion is distinct from 'ver' then raise exception 'Acción inválida';end if;
 return jsonb_build_object('precios',coalesce((select jsonb_agg(jsonb_build_object('id',f.id,'precio',f.precio,'categoria',f.categoria,'nombre',f.nombre,'empresa',pe.precio) order by f.categoria_orden,f.orden) from gestlok_chat_private.wai_menu_filas(p_sucursal) f left join gestlok_chat_private.wai_menu_precios_empresa pe on pe.tenant_id=t and pe.articulo_id=f.id where f.visible and f.grupo_id is null),'[]'));
end$$;
revoke all on function public.gestlok_chat_wai_precios(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.gestlok_chat_wai_precios(uuid,text,jsonb) to authenticated;

-- Explicit prices from the user and the four existing photographed INDI deals.
-- Use the company identity, not generated IDs. Keep the real local stock flags.
do $$
declare t uuid; r record; l record; monto numeric;
begin
 select e.tenant_id into strict t from gestlok_chat_private.empresas e where lower(btrim(e.nombre_publico)) in ('mi gusto','mi gusto (prueba)') and exists(select 1 from gestlok_chat_private.sucursales s where s.tenant_id=e.tenant_id and s.slug='mi-gusto-munro') and exists(select 1 from gestlok_chat_private.sucursales s where s.tenant_id=e.tenant_id and s.slug='mi-gusto-torcuato');
 for r in select a.* from gestlok_chat_private.wai_menu_articulos a where a.tenant_id=t and a.visible loop
  monto=case when r.clave in ('bebidas-1','bebidas-10','bebidas-13','bebidas-15') then 7500
   when r.clave in ('bebidas-5','bebidas-6','bebidas-9','bebidas-14') then 6500
   when r.clave in ('bebidas-2','bebidas-3','bebidas-4','bebidas-8') then 3100
   when r.clave in ('postres-1','postres-2','postres-3','postres-4') then 8500
   when r.producto_nombre='Pizza Individual Napolitana + Bebida 354ml' then 13900
   when r.producto_nombre='Pizza Individual Jamón y Morrón + Bebida 354ml' then 14900
   when r.producto_nombre='Pizza Individual Muzza + Bebida 354ml' then 12900
   when r.producto_nombre='Pizza Individual Pepperoni + Bebida 354ml' then 14900
   else null end;
  if monto is not null then
   for l in select id from gestlok_chat_private.sucursales where tenant_id=t loop
    perform gestlok_chat_private.wai_menu_aplicar_precio(l.id,r.id,monto);
   end loop;
   insert into gestlok_chat_private.wai_menu_precios_empresa values(t,r.id,monto) on conflict(tenant_id,articulo_id) do nothing;
  end if;
 end loop;
end$$;

-- Existing photographed pages for Mi Gusto. Keep user uploads; use only the
-- repository's five original pages. The newly priced drinks and desserts never
-- go on these pages. Trial URLs are not used in production.
do $$
declare l record; origen text; pg record; t uuid;
begin
 select e.tenant_id into strict t from gestlok_chat_private.empresas e where lower(btrim(e.nombre_publico)) in ('mi gusto','mi gusto (prueba)') and exists(select 1 from gestlok_chat_private.sucursales s where s.tenant_id=e.tenant_id and s.slug='mi-gusto-munro') and exists(select 1 from gestlok_chat_private.sucursales s where s.tenant_id=e.tenant_id and s.slug='mi-gusto-torcuato');
 for l in select id from gestlok_chat_private.sucursales where tenant_id=t loop
  origen=case when gestlok_chat_private.wai_imagen_permitida(l.id,'https://gestlok.com.ar/chat/carta-wai/almuerzos.jpg') then 'https://gestlok.com.ar' when gestlok_chat_private.wai_imagen_permitida(l.id,'https://gestlok-prueba.vercel.app/chat/carta-wai/almuerzos.jpg') then 'https://gestlok-prueba.vercel.app' end;
  if origen is null then continue;end if;
  if not exists(select 1 from gestlok_chat_private.wai_carta_paginas where sucursal_id=l.id) then
   insert into gestlok_chat_private.wai_carta_paginas(sucursal_id,clave,titulo,imagen_url,orden,categorias,productos_nombres)
   values
    (l.id,'almuerzos','Promociones de almuerzo',origen||'/chat/carta-wai/almuerzos.jpg',10,array['Promociones de empanadas'],array['Pack 2 empanadas + 1 salsa','Pack 2 empanadas + lata 354 ml + 1 salsa','Pack 3 empanadas + 1 salsa','Pack 3 empanadas + lata 354 ml + 1 salsa']),
    (l.id,'empanadas_promos','Promociones de empanadas',origen||'/chat/carta-wai/empanadas-promos.jpg',20,array['Promociones de empanadas'],array['Pack 6 empanadas + 2 salsas','Pack 8 empanadas + 2 salsas','Pack 12 empanadas + 3 salsas','Pack 18 empanadas + 5 salsas']),
    (l.id,'empanadas_sabores','Empanadas clásicas y premium',origen||'/chat/carta-wai/empanadas-sabores.jpg',30,array['Empanadas clásicas','Empanadas premium'],array[]::text[]),
    (l.id,'pizzas_family','Pizzas Family',origen||'/chat/carta-wai/pizzas-family.jpg',40,array['Pizzas de 8 porciones'],array[]::text[]),
    (l.id,'pizzas_indi','Pizzas INDI y promociones',origen||'/chat/carta-wai/pizzas-indi-promos.jpg',50,array['Pizzas individuales','Promociones para compartir'],array[]::text[]);
  end if;
  -- Explicit membership of the known static templates, so future products do
  -- not get inserted into photographs by category alone.
  for pg in select w.clave,w.categorias from gestlok_chat_private.wai_carta_paginas w where w.sucursal_id=l.id and w.imagen_url=origen||'/chat/carta-wai/'||replace(w.clave,'_','-')||case when w.clave='pizzas_indi' then '-promos' else '' end||'.jpg' and cardinality(w.productos_nombres)=0 loop
   update gestlok_chat_private.wai_carta_paginas w set productos_nombres=array(select p.nombre from gestlok_chat_private.productos p join gestlok_chat_private.categorias c on c.id=p.categoria_id where p.sucursal_id=l.id and p.activo and c.nombre=any(pg.categorias) and not(p.reglas?'cuando') order by c.orden,p.orden,p.nombre) where w.sucursal_id=l.id and w.clave=pg.clave;
  end loop;
  insert into gestlok_chat_private.wai_precio_foto_hist(tenant_id,clave,url,titulo,orden,categorias,productos)
  select t,w.clave,w.imagen_url,w.titulo,w.orden,w.categorias,
   (select jsonb_agg(jsonb_build_object('nombre',p.nombre,'precio',p.precio) order by p.orden,p.nombre)
    from gestlok_chat_private.productos p where p.sucursal_id=l.id and p.activo and p.nombre=any(w.productos_nombres))
  from gestlok_chat_private.wai_carta_paginas w where w.sucursal_id=l.id and w.imagen_url=origen||'/chat/carta-wai/'||replace(w.clave,'_','-')||case when w.clave='pizzas_indi' then '-promos' else '' end||'.jpg' and cardinality(w.productos_nombres)>0
  on conflict do nothing;
 end loop;
end$$;

do $$ begin
 if exists(select 1 from pg_catalog.pg_trigger where tgrelid='gestlok_chat_private.sucursales'::regclass and tgname='wai_copiar_plantilla_nueva' and tgenabled<>'D') then
  drop trigger if exists heredar_carta_mi_gusto on gestlok_chat_private.sucursales;
 end if;
end$$;
