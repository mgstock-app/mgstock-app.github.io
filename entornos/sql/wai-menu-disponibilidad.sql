-- GESTLOK WAI · catálogo visual por empresa; disponibilidad independiente por local.
-- Los productos existentes conservan sus precios, opciones, IDs y estado real.
create table if not exists gestlok_chat_private.wai_menu_categorias (
 id uuid primary key default gen_random_uuid(),
 tenant_id uuid not null,
 clave text not null,
 nombre text not null check (length(btrim(nombre)) between 1 and 80),
 color text not null check (color in ('azul','celeste','naranja','brillante','rojo','verde','violeta')),
 orden integer not null check (orden between 0 and 10000),
 visible boolean not null default true,
 unique(tenant_id,clave), unique(tenant_id,id)
);
create table if not exists gestlok_chat_private.wai_menu_articulos (
 id uuid primary key default gen_random_uuid(),
 tenant_id uuid not null,
 categoria_id uuid not null,
 clave text not null,
 nombre text not null check (length(btrim(nombre)) between 1 and 160),
 nota text not null default '' check (length(nota)<=160),
 producto_nombre text,
 grupo_id text,
 valor_id text,
 orden integer not null check (orden between 0 and 10000),
 visible boolean not null default true,
 foreign key(tenant_id,categoria_id) references gestlok_chat_private.wai_menu_categorias(tenant_id,id),
 check ((grupo_id is null)=(valor_id is null)),
 check (grupo_id is null or producto_nombre is null),
 unique(tenant_id,clave), unique(tenant_id,id)
);
create table if not exists gestlok_chat_private.wai_menu_estado (
 tenant_id uuid not null,
 sucursal_id uuid not null references gestlok_chat_private.sucursales(id),
 articulo_id uuid not null,
 disponible boolean not null,
 actualizado_at timestamptz not null default now(),
 primary key(sucursal_id,articulo_id),
 foreign key(tenant_id,articulo_id) references gestlok_chat_private.wai_menu_articulos(tenant_id,id)
);
alter table gestlok_chat_private.wai_menu_categorias enable row level security;
alter table gestlok_chat_private.wai_menu_articulos enable row level security;
alter table gestlok_chat_private.wai_menu_estado enable row level security;
revoke all on gestlok_chat_private.wai_menu_categorias,gestlok_chat_private.wai_menu_articulos,gestlok_chat_private.wai_menu_estado from public,anon,authenticated;
create index if not exists wai_menu_articulos_categoria_idx on gestlok_chat_private.wai_menu_articulos(tenant_id,categoria_id,orden);
create index if not exists wai_menu_estado_articulo_idx on gestlok_chat_private.wai_menu_estado(tenant_id,articulo_id);

-- Seed only the verified Mi Gusto tenant, and inherit by tenant for future locals.
-- No availability copied from the screenshot: the actual branch state is authoritative.
do $$
declare t uuid;
begin
 select e.tenant_id into strict t from gestlok_chat_private.empresas e where lower(btrim(e.nombre_publico)) in ('mi gusto','mi gusto (prueba)') and exists(select 1 from gestlok_chat_private.sucursales s where s.tenant_id=e.tenant_id and s.slug='mi-gusto-munro') and exists(select 1 from gestlok_chat_private.sucursales s where s.tenant_id=e.tenant_id and s.slug='mi-gusto-torcuato');
 insert into gestlok_chat_private.wai_menu_categorias(tenant_id,clave,nombre,color,orden) values
 (t,'compartir','Promos para Compartir','azul',10),
 (t,'individuales','Promos Individuales','azul',20),
 (t,'indi','Pizzas INDI','azul',30),
 (t,'family','Pizzas family 8 porciones','celeste',40),
 (t,'empanadas','Empanadas','naranja',50),
 (t,'adicionales','Adicionales','azul',60),
 (t,'postres','Postres','brillante',70),
 (t,'bebidas','Bebidas','rojo',80)
 on conflict(tenant_id,clave) do nothing;
 insert into gestlok_chat_private.wai_menu_articulos(tenant_id,categoria_id,clave,nombre,nota,producto_nombre,grupo_id,valor_id,orden)
 select t,c.id,v.clave,v.nombre,coalesce(v.nota,''),v.producto,v.grupo,v.valor,v.orden from (values
 ('compartir','compartir-1','6 Empanadas + 2 Salsas','Pack 6 Empanadas','Pack 6 empanadas + 2 salsas',null,null,10),
 ('compartir','compartir-2','12 Empanadas + 3 salsas','Pack 12 Empanadas','Pack 12 empanadas + 3 salsas',null,null,20),
 ('compartir','compartir-3','8 Empanadas + 2 Salsas','Pack 8 Empanadas','Pack 8 empanadas + 2 salsas',null,null,30),
 ('compartir','compartir-4','1/2 Muzza Gde 1/2 Jamón y Morrón Gde + 2 Empanadas','Promo Pareja','Promo Pareja · ½ Muzzarella + ½ Jamón y morrón + 2 empanadas',null,null,40),
 ('compartir','compartir-5','1 Pizza Muzzarella Gde + 6 Empanadas + 2 Salsas','Promo Clásica','Promo Clásica · Muzzarella grande + 6 empanadas + 2 salsas',null,null,50),
 ('compartir','compartir-6','18 empanadas + 5 salsas','Pack 18 Empanadas','Pack 18 empanadas + 5 salsas',null,null,60),
 ('individuales','individuales-1','Pizza Individual Napolitana + Bebida 354ml','Pizza INDI Napo + Gaseosa','Pizza Individual Napolitana + Bebida 354ml',null,null,10),
 ('individuales','individuales-2','Pizza Individual Jamón y Morrón + Bebida 354ml','Pizza INDI Jamón y Morrón + Gaseosa','Pizza Individual Jamón y Morrón + Bebida 354ml',null,null,20),
 ('individuales','individuales-3','Pizza Individual Muzza + Bebida 354ml','Pizza INDI Muzza + Gaseosa','Pizza Individual Muzza + Bebida 354ml',null,null,30),
 ('individuales','individuales-4','Pizza Individual Pepperoni + Bebida 354ml','Pizza INDI Pepperoni + Gaseosa','Pizza Individual Pepperoni + Bebida 354ml',null,null,40),
 ('individuales','individuales-5','3 Empanadas + 1 Bebida 354ml + Salsa','Promo Sugerida','Pack 3 empanadas + lata 354 ml + 1 salsa',null,null,50),
 ('individuales','individuales-6','2 Empanadas + 1 Bebida 354ml + salsa','Promo Ideal','Pack 2 empanadas + lata 354 ml + 1 salsa',null,null,60),
 ('individuales','individuales-7','3 Empanadas + 1 Salsa','Pack de 3 Empanadas','Pack 3 empanadas + 1 salsa',null,null,70),
 ('individuales','individuales-8','2 Empanadas + 1 Salsa','2 Empanadas + 1 Salsa','Pack 2 empanadas + 1 salsa',null,null,80),
 ('indi','indi-1','Muzza INDI',null,'Pizza individual Muzza',null,null,10),
 ('indi','indi-2','Napolitana INDI',null,'Pizza individual Napolitana',null,null,20),
 ('indi','indi-3','Jamón y morrón INDI',null,'Pizza individual Jamón y morrón',null,null,30),
 ('indi','indi-4','Pepperoni INDI',null,'Pizza individual Pepperoni',null,null,40),
 ('family','family-1','Muzzarella',null,'Pizza 8 porciones · Muzzarella',null,null,10),
 ('family','family-2','Jamón con morrón',null,'Pizza 8 porciones · Jamón y morrón',null,null,20),
 ('family','family-3','Napolitana',null,'Pizza 8 porciones · Napolitana',null,null,30),
 ('family','family-4','Provolone',null,'Pizza 8 porciones · Provolone',null,null,40),
 ('family','family-5','Panceta',null,'Pizza 8 porciones · Panceta',null,null,50),
 ('family','family-6','Roquefort',null,'Pizza 8 porciones · Roquefort',null,null,60),
 ('family','family-7','Cuatro quesos',null,'Pizza 8 porciones · Cuatro quesos',null,null,70),
 ('family','family-8','Fugazzeta',null,'Pizza 8 porciones · Fugazzeta',null,null,80),
 ('family','family-9','Pepperoni',null,'Pizza 8 porciones · Pepperoni',null,null,90),
 ('empanadas','empanadas-1','CP - Carne Picante',null,'Carne Picante',null,null,10),
 ('empanadas','empanadas-2','CS - Carne Suave',null,'Carne Suave',null,null,20),
 ('empanadas','empanadas-3','CC - Carne al Cuchillo',null,'Carne a Cuchillo',null,null,30),
 ('empanadas','empanadas-4','CA - Carne con Aceituna',null,'Carne con Aceitunas',null,null,40),
 ('empanadas','empanadas-5','PO - Pollo',null,'Pollo',null,null,50),
 ('empanadas','empanadas-6','PC - Pollo al Champignon',null,'Pollo al Champignon',null,null,60),
 ('empanadas','empanadas-7','JQ - Jamón y Queso',null,'Jamón y Queso',null,null,70),
 ('empanadas','empanadas-8','QC - Queso y Cebolla',null,'Cebolla y Queso',null,null,80),
 ('empanadas','empanadas-9','RJ - Roquefort con Jamón',null,'Roquefort con Jamón',null,null,90),
 ('empanadas','empanadas-10','CH - Choclo',null,'Choclo',null,null,100),
 ('empanadas','empanadas-11','V - Verdura',null,'Verdura',null,null,110),
 ('empanadas','empanadas-12','JH - Jamón, Huevo y Queso',null,'Jamón, Huevo y Queso',null,null,120),
 ('empanadas','empanadas-13','4Q - Cuatro Quesos',null,'Cuatro Quesos',null,null,130),
 ('empanadas','empanadas-14','CZ - Calabaza',null,'Calabaza',null,null,140),
 ('empanadas','empanadas-15','BU - Doble Bacon Cheese Burger',null,'Doble Bacon Cheeseburger',null,null,150),
 ('empanadas','empanadas-16','VP - Vacío y Provoleta',null,'Vacío y Provoleta',null,null,160),
 ('empanadas','empanadas-17','AC - American Chicken',null,'American Chicken',null,null,170),
 ('empanadas','empanadas-18','MT - Matambre a la Pizza',null,'Matambre a la Pizza',null,null,180),
 ('empanadas','empanadas-19','BB - Big Burger',null,'Big Burger',null,null,190),
 ('empanadas','empanadas-20','MPP - Mexican Pibil Pork',null,'Mexican Pibil Pork',null,null,200),
 ('empanadas','empanadas-21','SGR - La Sagrada',null,'La Sagrada',null,null,210),
 ('adicionales','adicionales-1','American Ketchup',null,null,'salsas','american_ketchup',10),
 ('adicionales','adicionales-2','Cheddar',null,null,'salsas','cheddar',20),
 ('adicionales','adicionales-3','Chimi',null,null,'salsas','chimichurri',30),
 ('adicionales','adicionales-4','Crema de Ajo',null,null,'salsas','crema_de_ajo',40),
 ('adicionales','adicionales-5','Barbacoa',null,null,'salsas','barbacoa',50),
 ('adicionales','adicionales-6','Criolla',null,null,'salsas','criolla',60),
 ('postres','postres-1','Franui Chocolate Amargo',null,'Franui Chocolate amargo',null,null,10),
 ('postres','postres-2','Franui Chocolate con Leche',null,'Franui Chocolate con leche',null,null,20),
 ('postres','postres-3','Franui Pink',null,'Franui Pink',null,null,30),
 ('postres','postres-4','Franui FREE',null,'Franui FREE',null,null,40),
 ('postres','postres-5','LE BANANA BITES - Chocolate con Leche',null,'LE BANANA BITES - Chocolate con Leche',null,null,50),
 ('postres','postres-6','LE BANANA BITES - Chocolate Semiamargo',null,'LE BANANA BITES - Chocolate Semiamargo',null,null,60),
 ('bebidas','bebidas-1','Coca Cola 2,25 Lts',null,'Coca-Cola 2,25 L',null,null,10),
 ('bebidas','bebidas-2','Coca Cola 354cc',null,'Coca-Cola lata 354 ml',null,null,20),
 ('bebidas','bebidas-3','Coca Cola Zero 354cc',null,'Coca-Cola Zero lata 354 ml',null,null,30),
 ('bebidas','bebidas-4','Sprite 354cc',null,'Sprite lata 354 ml',null,null,40),
 ('bebidas','bebidas-5','Coca Cola 1,75 Lts',null,'Coca-Cola 1,75 L',null,null,50),
 ('bebidas','bebidas-6','Sprite 1,75 Lts',null,'Sprite 1,75 L',null,null,60),
 ('bebidas','bebidas-7','Cerveza Corona 710ml',null,'Cerveza Corona 710ml',null,null,70),
 ('bebidas','bebidas-8','Cerveza Corona 330ml',null,'Cerveza Corona 330ml',null,null,80),
 ('bebidas','bebidas-9','Fanta 1,75 Lts',null,'Fanta 1,75 L',null,null,90),
 ('bebidas','bebidas-10','Coca Cola Zero 2,25 Lts',null,'Coca-Cola Zero 2,25 L',null,null,100),
 ('bebidas','bebidas-11','Agua Smartwater 591cc',null,'Agua sin gas',null,null,110),
 ('bebidas','bebidas-12','Agua con Smartwater Gas 591cc',null,'Agua con gas',null,null,120),
 ('bebidas','bebidas-13','Sprite 2,25 Lts',null,'Sprite 2,25 L',null,null,130),
 ('bebidas','bebidas-14','Coca Cola Zero 1,75 Lts',null,'Coca-Cola Zero 1,75 L',null,null,140),
 ('bebidas','bebidas-15','Fanta 2,25 Lts',null,'Fanta 2,25 L',null,null,150)
 ) v(categoria,clave,nombre,nota,producto,grupo,valor,orden) join gestlok_chat_private.wai_menu_categorias c on c.tenant_id=t and c.clave=v.categoria
 on conflict(tenant_id,clave) do nothing;
end $$;

create or replace function gestlok_chat_private.wai_menu_gestionado(s uuid)
returns boolean language sql stable set search_path='' as $$
 select exists(select 1 from gestlok_chat_private.sucursales l join gestlok_chat_private.wai_menu_categorias c on c.tenant_id=l.tenant_id where l.id=s)
$$;
-- Join on exact normalized name, scoped to the local; never copy catalog data
-- or stock from another branch. Existing product IDs are not changed.
create or replace function gestlok_chat_private.wai_menu_filas(s uuid)
returns table(id uuid,categoria_id uuid,categoria text,color text,categoria_orden int,nombre text,nota text,orden int,
 producto_nombre text,grupo_id text,valor_id text,producto_id uuid,precio numeric,disponible boolean,publicable boolean,visible boolean)
language sql stable set search_path='' as $$
 select a.id,c.id,c.nombre,c.color,c.orden,a.nombre,a.nota,a.orden,a.producto_nombre,a.grupo_id,a.valor_id,p.id,p.precio,
 case when p.id is not null then p.disponible
      when a.grupo_id is not null then coalesce(os.disponible,st.disponible,exists(
       select 1 from gestlok_chat_private.productos op
       cross join lateral jsonb_array_elements(op.opciones) g
       cross join lateral jsonb_array_elements(g->'valores') v
       where op.sucursal_id=s and op.activo and g->>'id'=a.grupo_id and v->>'id'=a.valor_id))
      else coalesce(st.disponible,false) end,
 coalesce(p.activo and pc.activa,true) and p.id is not null,
 a.visible and c.visible
 from gestlok_chat_private.sucursales l
 join gestlok_chat_private.wai_menu_categorias c on c.tenant_id=l.tenant_id
 join gestlok_chat_private.wai_menu_articulos a on a.tenant_id=l.tenant_id and a.categoria_id=c.id
 left join lateral (select q.* from gestlok_chat_private.productos q where q.sucursal_id=s
    and a.producto_nombre is not null and gestlok_chat_private.wai_normalizar(q.nombre)=gestlok_chat_private.wai_normalizar(a.producto_nombre)
    order by q.activo desc,q.id limit 1) p on true
 left join gestlok_chat_private.categorias pc on pc.id=p.categoria_id and pc.sucursal_id=s
 left join gestlok_chat_private.opciones_stock os on os.sucursal_id=s and os.grupo_id=a.grupo_id and os.valor_id=a.valor_id
 left join gestlok_chat_private.wai_menu_estado st on st.sucursal_id=s and st.articulo_id=a.id and st.tenant_id=l.tenant_id
 where l.id=s
$$;

-- Required ingredients and optional extras must follow the same local stock.
-- Keep the original option metadata and price; the agent receives only possible values.
create or replace function gestlok_chat_private.wai_menu_valor_disponible(s uuid,g jsonb,v jsonb)
returns boolean language sql stable set search_path='' as $$
 select (not (v ? 'producto_id') or exists(select 1 from gestlok_chat_private.productos p
    join gestlok_chat_private.categorias c on c.id=p.categoria_id and c.activa
    where p.sucursal_id=s and p.id::text=v->>'producto_id' and p.activo and p.disponible))
 and not exists(select 1 from gestlok_chat_private.opciones_stock os
    where os.sucursal_id=s and os.grupo_id=g->>'id' and os.valor_id=v->>'id' and not os.disponible)
 and not exists(select 1 from gestlok_chat_private.sucursales l join gestlok_chat_private.wai_menu_articulos a on a.tenant_id=l.tenant_id
      join gestlok_chat_private.wai_menu_categorias c on c.id=a.categoria_id and c.tenant_id=a.tenant_id
      where l.id=s and a.grupo_id=g->>'id' and a.valor_id=v->>'id' and (not a.visible or not c.visible))
$$;
create or replace function gestlok_chat_private.wai_menu_opciones(s uuid,opts jsonb,p_mostrar boolean default false)
returns jsonb language sql stable set search_path='' as $$
 select coalesce(jsonb_agg(g || jsonb_build_object('valores',(select coalesce(jsonb_agg(
   case when p_mostrar then v||jsonb_build_object('disponible',gestlok_chat_private.wai_menu_valor_disponible(s,g,v)) else v end order by i),'[]')
   from jsonb_array_elements(g->'valores') with ordinality q(v,i)
   where p_mostrar or gestlok_chat_private.wai_menu_valor_disponible(s,g,v))) order by j),'[]')
 from jsonb_array_elements(opts) with ordinality a(g,j)
$$;

-- Local-only toggle, both one item and an entire visual category. A stock flag
-- cannot change a product's name, price, recipe, active state or another local.
create or replace function gestlok_chat_private.wai_menu_cambiar_stock(s uuid,a uuid,onoff boolean)
returns void language plpgsql set search_path='' as $$
declare f record; t uuid;
begin
 select tenant_id into t from gestlok_chat_private.sucursales where id=s;
 select * into f from gestlok_chat_private.wai_menu_filas(s) x where x.id=a and x.visible;
 if not found or onoff is null then raise exception 'Producto de este local no disponible' using errcode='22023';end if;
 if f.producto_id is not null then
  update gestlok_chat_private.productos set disponible=onoff,actualizado_at=now() where id=f.producto_id and sucursal_id=s;
 elsif f.grupo_id is not null then
  insert into gestlok_chat_private.opciones_stock(tenant_id,sucursal_id,grupo_id,valor_id,disponible)
  values(t,s,f.grupo_id,f.valor_id,onoff) on conflict(sucursal_id,grupo_id,valor_id)
  do update set disponible=excluded.disponible,actualizado_at=now();
 else
  insert into gestlok_chat_private.wai_menu_estado(tenant_id,sucursal_id,articulo_id,disponible)
  values(t,s,a,onoff) on conflict(sucursal_id,articulo_id) do update set disponible=excluded.disponible,actualizado_at=now();
 end if;
end$$;

create or replace function public.gestlok_chat_wai_menu_ajustes(p_sucursal uuid,p_accion text default 'ver',p_datos jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare t uuid; adm boolean; r record; a uuid; c uuid; n text; colorin text; pos int; v_nota text; mapping text; onoff boolean;
begin
 if auth.uid() is null or not coalesce(gestlok_chat_private.wai_portal_nivel(p_sucursal) in ('gestionar','configurar'),false) then raise exception 'Sin permiso' using errcode='42501';end if;
 select tenant_id into t from gestlok_chat_private.sucursales where id=p_sucursal;
 adm=gestlok_chat_private.es_creadora_chat();
 if p_accion is distinct from 'ver' then
  if jsonb_typeof(p_datos) is distinct from 'object' or octet_length(p_datos::text)>2000 then raise exception 'Datos inválidos';end if;
  a=case when p_datos ? 'id' then (p_datos->>'id')::uuid end;
  c=case when p_datos ? 'categoria_id' then (p_datos->>'categoria_id')::uuid end;
  if p_accion in ('stock','stock_categoria') then
   if jsonb_typeof(p_datos->'disponible') is distinct from 'boolean' then raise exception 'Disponibilidad inválida';end if;
   onoff=(p_datos->>'disponible')::boolean;
   if p_accion='stock' then perform gestlok_chat_private.wai_menu_cambiar_stock(p_sucursal,a,onoff);
   else
    if not exists(select 1 from gestlok_chat_private.wai_menu_categorias x where x.id=c and x.tenant_id=t and x.visible) then raise exception 'Categoría de otro local' using errcode='42501';end if;
    for r in select f.id from gestlok_chat_private.wai_menu_filas(p_sucursal) f where f.categoria_id=c and f.visible loop
     perform gestlok_chat_private.wai_menu_cambiar_stock(p_sucursal,r.id,onoff);
    end loop;
   end if;
   perform gestlok_chat_private.auditar(p_sucursal,'wai_menu_stock',jsonb_build_object('id',a,'categoria',c,'disponible',onoff));
  else
   if not adm then raise exception 'Solo la creadora puede modificar el catálogo' using errcode='42501';end if;
   if p_accion in ('crear_categoria','editar_categoria','crear_producto','editar_producto') then
    n=btrim(coalesce(p_datos->>'nombre',''));
    pos=coalesce((p_datos->>'orden')::int,0);
    v_nota=left(btrim(coalesce(p_datos->>'nota','')),160);
    colorin=coalesce(p_datos->>'color','azul');
    if length(n) not between 1 and (case when p_accion like '%categoria' then 80 else 160 end) or pos not between 0 and 10000 then raise exception 'Nombre u orden inválido';end if;
   end if;
   if p_accion='crear_categoria' then
    insert into gestlok_chat_private.wai_menu_categorias(tenant_id,clave,nombre,color,orden) values(t,gen_random_uuid()::text,n,colorin,pos);
   elsif p_accion='editar_categoria' then
    update gestlok_chat_private.wai_menu_categorias set nombre=n,color=colorin,orden=pos where tenant_id=t and id=a and visible;
    if not found then raise exception 'Categoría no encontrada';end if;
   elsif p_accion='crear_producto' then
    if not exists(select 1 from gestlok_chat_private.wai_menu_categorias x where x.id=c and x.tenant_id=t and x.visible) then raise exception 'Categoría no encontrada';end if;
    mapping=left(btrim(coalesce(p_datos->>'producto_nombre',n)),160);
    if exists(select 1 from gestlok_chat_private.wai_menu_articulos x join gestlok_chat_private.wai_menu_categorias k on k.id=x.categoria_id
     where x.tenant_id=t and x.visible and k.visible and x.producto_nombre is not null and gestlok_chat_private.wai_normalizar(x.producto_nombre)=gestlok_chat_private.wai_normalizar(mapping)) then raise exception 'Ese producto ya está en el catálogo'; end if;
    insert into gestlok_chat_private.wai_menu_articulos(tenant_id,categoria_id,clave,nombre,nota,producto_nombre,orden) values(t,c,gen_random_uuid()::text,n,v_nota,mapping,pos);
   elsif p_accion='editar_producto' then
    if not exists(select 1 from gestlok_chat_private.wai_menu_categorias x where x.id=c and x.tenant_id=t and x.visible) then raise exception 'Categoría no encontrada';end if;
    update gestlok_chat_private.wai_menu_articulos set nombre=n,nota=v_nota,categoria_id=c,orden=pos where tenant_id=t and id=a and visible;
    if not found then raise exception 'Producto no encontrado';end if;
   elsif p_accion in ('quitar_producto','quitar_categoria') then
    -- Retire from availability and order selection, without deleting real products or orders.
    if not exists(select 1 from gestlok_chat_private.wai_menu_articulos x where x.tenant_id=t and x.id=a and x.visible) and p_accion='quitar_producto' then raise exception 'Producto no encontrado';end if;
    if not exists(select 1 from gestlok_chat_private.wai_menu_categorias x where x.tenant_id=t and x.id=a and x.visible) and p_accion='quitar_categoria' then raise exception 'Categoría no encontrada';end if;
    for r in select l.id as local,f.id as articulo from gestlok_chat_private.sucursales l cross join lateral gestlok_chat_private.wai_menu_filas(l.id) f
      where l.tenant_id=t and f.visible and (case when p_accion='quitar_producto' then f.id=a else f.categoria_id=a end) loop
     perform gestlok_chat_private.wai_menu_cambiar_stock(r.local,r.articulo,false);
    end loop;
    if p_accion='quitar_producto' then update gestlok_chat_private.wai_menu_articulos set visible=false where id=a and tenant_id=t;
    else update gestlok_chat_private.wai_menu_categorias set visible=false where id=a and tenant_id=t;end if;
   else raise exception 'Acción no válida';end if;
   perform gestlok_chat_private.auditar(p_sucursal,'wai_menu_catalogo',jsonb_build_object('accion',p_accion,'id',a));
  end if;
 end if;
 return jsonb_build_object('administradora',adm,'gestionado',gestlok_chat_private.wai_menu_gestionado(p_sucursal),'categorias',coalesce((
   select jsonb_agg(jsonb_build_object('id',k.id,'nombre',k.nombre,'color',k.color,'orden',k.orden,'productos',coalesce((
    select jsonb_agg(jsonb_build_object('id',f.id,'nombre',f.nombre,'nota',f.nota,'orden',f.orden,'disponible',f.disponible,
     'vinculado',f.producto_id is not null or f.grupo_id is not null,'carta',f.publicable,'adicional',f.grupo_id is not null)
     order by f.orden,f.nombre,f.id) from gestlok_chat_private.wai_menu_filas(p_sucursal) f where f.categoria_id=k.id and f.visible),'[]'))
    order by k.orden,k.nombre,k.id) from gestlok_chat_private.wai_menu_categorias k where k.tenant_id=t and k.visible),'[]'));
end$$;

revoke all on function gestlok_chat_private.wai_menu_gestionado(uuid),gestlok_chat_private.wai_menu_filas(uuid),gestlok_chat_private.wai_menu_valor_disponible(uuid,jsonb,jsonb),gestlok_chat_private.wai_menu_opciones(uuid,jsonb,boolean),gestlok_chat_private.wai_menu_cambiar_stock(uuid,uuid,boolean) from public,anon,authenticated;
revoke all on function public.gestlok_chat_wai_menu_ajustes(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.gestlok_chat_wai_menu_ajustes(uuid,text,jsonb) to authenticated;

-- The live ordering engine and legacy editor use this same stock and access model.
CREATE OR REPLACE FUNCTION gestlok_chat_private.wai_ofertas(s uuid, carta text, extra text DEFAULT NULL::text)
 RETURNS TABLE(id uuid, nombre text, precio numeric, opciones jsonb, reglas jsonb, orden integer)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select p.id,p.nombre,p.precio,op.valores,p.reglas,p.orden
 from gestlok_chat_private.productos p join gestlok_chat_private.categorias c on c.id=p.categoria_id
 cross join lateral (select case when gestlok_chat_private.wai_menu_gestionado(s)
    then gestlok_chat_private.wai_menu_opciones(s,p.opciones) else p.opciones end as valores offset 0) op
 where p.sucursal_id=s and p.activo and p.disponible and c.activa and not (p.reglas ? 'cuando')
 and (not exists(select 1 from gestlok_chat_private.wai_menu_articulos a where a.tenant_id=p.tenant_id and a.producto_nombre is not null and gestlok_chat_private.wai_normalizar(a.producto_nombre)=gestlok_chat_private.wai_normalizar(p.nombre))
       or exists(select 1 from gestlok_chat_private.wai_menu_articulos a join gestlok_chat_private.wai_menu_categorias k on k.id=a.categoria_id
          where a.tenant_id=p.tenant_id and a.visible and k.visible and a.producto_nombre is not null and gestlok_chat_private.wai_normalizar(a.producto_nombre)=gestlok_chat_private.wai_normalizar(p.nombre)))
 and not exists(select 1 from jsonb_array_elements(op.valores) g where coalesce((g->>'obligatorio')::boolean,false) and jsonb_array_length(g->'valores')=0)
 and (case when extra is not null then gestlok_chat_private.wai_normalizar(c.nombre)=extra
 when carta='menu_interactivo' then (p.reglas-'compartir')='{}'::jsonb
  and not exists(select 1 from jsonb_array_elements(op.valores) g where coalesce((g->>'obligatorio')::boolean,false)
   and (g->>'tipo' not in ('cantidad','una') or (case when g->>'tipo'='cantidad' then (g->>'total')::int else 1 end) not between 1 and 30 or jsonb_array_length(g->'valores')=0))
 else exists(select 1 from gestlok_chat_private.wai_carta_paginas w where w.sucursal_id=s and w.activa and 'carta_'||w.clave=carta
    and c.nombre=any(w.categorias) and (cardinality(w.productos_nombres)=0 or p.nombre=any(w.productos_nombres))) end)
 order by p.orden,jsonb_array_length(p.opciones),p.precio,p.nombre,p.id
$function$;

CREATE OR REPLACE FUNCTION public.gestlok_chat_wai_menu(p_token uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare p gestlok_chat_private.wai_pilotos; s gestlok_chat_private.sucursales; productos jsonb; numero text;
begin
 p=gestlok_chat_private.wai_menu_piloto(p_token);
 if p.id is null then return jsonb_build_object('ok',false,'error','El acceso venció. Pedí otra carta por WhatsApp.');end if;
 select * into s from gestlok_chat_private.sucursales where id=p.sucursal_id;
 select h.numero into numero from gestlok_chat_private.whatsapp_premium_habilitaciones h where h.id=p.habilitacion_id;
 if gestlok_chat_private.wai_menu_gestionado(s.id) then
  -- Left join: agotados and unpriced products remain visible but cannot be ordered.
  with filas as materialized (select * from gestlok_chat_private.wai_menu_filas(s.id)),
       ofertas as materialized (select * from gestlok_chat_private.wai_ofertas(s.id,'menu_interactivo'))
  select coalesce(jsonb_agg(j order by co,po,nom),'[]') into productos from (
   select f.categoria_orden co,f.orden po,f.nombre nom,
    jsonb_build_object('id',coalesce(pr.id,f.id),'nombre',f.nombre,'precio',f.precio,'categoria',f.categoria,'color',f.color,
     'disponible',f.disponible,'habilitado',o.id is not null,'motivo',case when not f.disponible then 'Sin stock'
       when f.grupo_id is not null then 'Disponible para combinar' when f.precio is null then 'Consultar al local'
       when o.id is null then 'No disponible para pedir' end,
     'grupos',g.grupos,'salsa_precio',case when o.id is not null then gestlok_chat_private.wai_salsa_precio(p,jsonb_build_object('grupos',g.grupos)) end) j
   from filas f
   left join gestlok_chat_private.productos pr on pr.id=f.producto_id and pr.sucursal_id=s.id
   left join ofertas o on o.id=pr.id
   cross join lateral (select coalesce(jsonb_agg(z),'[]'::jsonb) grupos from jsonb_array_elements(gestlok_chat_private.wai_menu_opciones(s.id,coalesce(pr.opciones,'[]'),true)) z where coalesce((z->>'obligatorio')::boolean,false)) g
   where f.visible
   union all
   -- Keep legacy items that are not in the supplied list (e.g. trial fixtures).
   select 10000+c.orden,o.orden,o.nombre,jsonb_build_object('id',o.id,'nombre',o.nombre,'precio',o.precio,'categoria',c.nombre,
    'disponible',true,'habilitado',true,'grupos',g.grupos,'salsa_precio',gestlok_chat_private.wai_salsa_precio(p,jsonb_build_object('grupos',g.grupos)))
   from ofertas o join gestlok_chat_private.productos pr on pr.id=o.id
   join gestlok_chat_private.categorias c on c.id=pr.categoria_id
   cross join lateral (select coalesce(jsonb_agg(z),'[]'::jsonb) grupos from jsonb_array_elements(o.opciones) z where coalesce((z->>'obligatorio')::boolean,false)) g
   where not exists(select 1 from filas f where f.producto_id=o.id)
  ) listado;
 else
 select coalesce(jsonb_agg(jsonb_build_object('id',o.id,'nombre',o.nombre,'precio',o.precio,'categoria',c.nombre,
 'grupos',g.grupos,'salsa_precio',gestlok_chat_private.wai_salsa_precio(p,jsonb_build_object('grupos',g.grupos)))
 order by c.orden,o.orden,o.nombre),'[]') into productos
 from gestlok_chat_private.wai_ofertas(s.id,'menu_interactivo') o
 join gestlok_chat_private.productos pr on pr.id=o.id join gestlok_chat_private.categorias c on c.id=pr.categoria_id
 cross join lateral (select coalesce(jsonb_agg(z),'[]'::jsonb) grupos from jsonb_array_elements(o.opciones) z where coalesce((z->>'obligatorio')::boolean,false)) g;
 end if;
 return jsonb_build_object('ok',true,'local',s.nombre,'productos',productos,
 'paginas',gestlok_chat_private.wai_menu_paginas(s.id),
 'retiro',s.acepta_retiro,'delivery',s.acepta_envio,'envio',s.envio_costo,'minimo',s.pedido_minimo,
 'demora_retiro',s.demora_retiro,'demora_envio',s.demora_envio,'pagos_retiro',s.medios_pago_retiro,
 'pagos_envio',s.medios_pago_envio,'zona',s.envio_zona,'whatsapp',regexp_replace(numero,'[^0-9]','','g'));
end$function$;

CREATE OR REPLACE FUNCTION gestlok_chat_private.wai_salsa_precio(p gestlok_chat_private.wai_pilotos, f jsonb)
 RETURNS numeric
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select c.precio from gestlok_chat_private.wai_salsa_adicional c join gestlok_chat_private.sucursales s on s.tenant_id=c.tenant_id
 where s.id=p.sucursal_id and exists(select 1 from jsonb_array_elements(coalesce(f->'grupos','[]')) g where g->>'id'=c.grupo_id and jsonb_array_length(g->'valores') between (case when gestlok_chat_private.wai_menu_gestionado(p.sucursal_id) then 1 else 2 end) and 6)
$function$;

CREATE OR REPLACE FUNCTION public.gestlok_chat_panel_categoria_guardar(p_sucursal uuid, p_id uuid, p_nombre text, p_orden integer DEFAULT 0, p_activa boolean DEFAULT true)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s gestlok_chat_private.sucursales; v_id uuid;
begin
  perform gestlok_chat_private.nivel_config(p_sucursal, 'gestionar');
  if gestlok_chat_private.wai_menu_gestionado(p_sucursal) and not gestlok_chat_private.es_creadora_chat() then raise exception 'Solo la creadora puede modificar el catálogo' using errcode='42501';end if;
  select * into s from gestlok_chat_private.sucursales where id = p_sucursal;
  if p_id is null then
    insert into gestlok_chat_private.categorias(tenant_id, sucursal_id, nombre, orden, activa)
    values (s.tenant_id, s.id, btrim(p_nombre), coalesce(p_orden, 0), coalesce(p_activa, true)) returning id into v_id;
  else
    update gestlok_chat_private.categorias set nombre = btrim(p_nombre), orden = coalesce(p_orden, 0), activa = coalesce(p_activa, true)
     where id = p_id and sucursal_id = s.id returning id into v_id;
    if v_id is null then raise exception 'Categoría no encontrada' using errcode = 'P0002'; end if;
  end if;
  perform gestlok_chat_private.auditar(s.id, 'categoria_guardar', jsonb_build_object('id', v_id, 'nombre', btrim(p_nombre)));
  return jsonb_build_object('ok', true, 'id', v_id);
end $function$;

CREATE OR REPLACE FUNCTION public.gestlok_chat_panel_producto_guardar(p_sucursal uuid, p_producto jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s gestlok_chat_private.sucursales; v_id uuid; v_cat uuid; v_antes jsonb; v_precio numeric;
begin
  perform gestlok_chat_private.nivel_config(p_sucursal, 'gestionar');
  if gestlok_chat_private.wai_menu_gestionado(p_sucursal) and not gestlok_chat_private.es_creadora_chat() then raise exception 'Solo la creadora puede modificar el catálogo' using errcode='42501';end if;
  select * into s from gestlok_chat_private.sucursales where id = p_sucursal;
  if p_producto is null or jsonb_typeof(p_producto) <> 'object' then raise exception 'Datos inválidos' using errcode = '22023'; end if;
  v_cat := case when coalesce(p_producto->>'categoria_id', '') ~ '^[0-9a-f-]{36}$' then (p_producto->>'categoria_id')::uuid end;
  if v_cat is not null and not exists (select 1 from gestlok_chat_private.categorias where id = v_cat and sucursal_id = s.id) then
    raise exception 'Categoría de otra sucursal' using errcode = '42501';
  end if;
  v_precio := case when jsonb_typeof(p_producto->'precio') = 'number' then (p_producto->>'precio')::numeric end;
  if v_precio is null then raise exception 'Falta el precio' using errcode = '22023'; end if;
  if coalesce(p_producto->>'id', '') ~ '^[0-9a-f-]{36}$' then
    select gestlok_chat_private.producto_json(p) into v_antes from gestlok_chat_private.productos p
     where p.id = (p_producto->>'id')::uuid and p.sucursal_id = s.id;
    if v_antes is null then raise exception 'Producto no encontrado' using errcode = 'P0002'; end if;
    update gestlok_chat_private.productos set categoria_id = v_cat, nombre = btrim(p_producto->>'nombre'),
      descripcion = btrim(coalesce(p_producto->>'descripcion', '')), precio = round(v_precio, 2),
      activo = coalesce((p_producto->>'activo')::boolean, true), disponible = coalesce((p_producto->>'disponible')::boolean, true),
      orden = coalesce((p_producto->>'orden')::integer, 0), opciones = coalesce(p_producto->'opciones', '[]'::jsonb),
      reglas = case when p_producto ? 'reglas' then gestlok_chat_private.reglas_limpias(p_producto->'reglas') else reglas end,
      actualizado_at = now()
     where id = (p_producto->>'id')::uuid and sucursal_id = s.id returning id into v_id;
  else
    insert into gestlok_chat_private.productos(tenant_id, sucursal_id, categoria_id, nombre, descripcion, precio, activo, disponible, orden, opciones, reglas)
    values (s.tenant_id, s.id, v_cat, btrim(p_producto->>'nombre'), btrim(coalesce(p_producto->>'descripcion', '')), round(v_precio, 2),
      coalesce((p_producto->>'activo')::boolean, true), coalesce((p_producto->>'disponible')::boolean, true),
      coalesce((p_producto->>'orden')::integer, 0), coalesce(p_producto->'opciones', '[]'::jsonb),
      gestlok_chat_private.reglas_limpias(p_producto->'reglas'))
    returning id into v_id;
  end if;
  perform gestlok_chat_private.auditar(s.id, 'producto_guardar', jsonb_build_object('id', v_id, 'antes', v_antes,
    'despues', (select gestlok_chat_private.producto_json(p) from gestlok_chat_private.productos p where p.id = v_id)));
  return jsonb_build_object('ok', true, 'id', v_id);
end $function$;

CREATE OR REPLACE FUNCTION public.gestlok_chat_panel_catalogo(p_sucursal uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_nivel text := gestlok_chat_private.nivel_config(p_sucursal, 'ver');
begin
  return gestlok_chat_private.catalogo(p_sucursal, false) || jsonb_build_object('nivel', v_nivel,'catalogo_editar',not gestlok_chat_private.wai_menu_gestionado(p_sucursal) or gestlok_chat_private.es_creadora_chat());
end $function$;


-- An entirely sold-out menu must still be viewable. Preserve the actual
-- environment-specific URL in the installed invitation function.
do $$
declare d text; prior text:='or not exists(select 1 from gestlok_chat_private.wai_ofertas(p.sucursal_id,''menu_interactivo''))';
 nuevo text:='or (not exists(select 1 from gestlok_chat_private.wai_ofertas(p.sucursal_id,''menu_interactivo'')) and not exists(select 1 from gestlok_chat_private.wai_menu_filas(p.sucursal_id) f where f.visible))';
begin
 if to_regprocedure('gestlok_chat_private.wai_menu_invitar(gestlok_chat_private.wai_pilotos,text,text)') is null then return;end if;
 select pg_get_functiondef('gestlok_chat_private.wai_menu_invitar(gestlok_chat_private.wai_pilotos,text,text)'::regprocedure) into d;
 if strpos(d,nuevo)>0 then return;end if;
 if strpos(d,prior)=0 then raise exception 'Revisar la versión de wai_menu_invitar antes de aplicar el catálogo';end if;
 execute replace(d,prior,nuevo);
end$$;
