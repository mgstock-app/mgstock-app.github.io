-- The scope selector also works for ordinary catalogs, not only the 75
-- company-managed availability articles. Match name AND category in the tenant.
create table if not exists gestlok_chat_private.wai_precio_catalogo_empresa(
 tenant_id uuid not null, nombre text not null, categoria text not null, precio numeric(14,2) not null check(precio>0),
 primary key(tenant_id,nombre,categoria)
);
alter table gestlok_chat_private.wai_precio_catalogo_empresa enable row level security;
revoke all on gestlok_chat_private.wai_precio_catalogo_empresa from public,anon,authenticated;

create or replace function gestlok_chat_private.wai_precio_catalogo_objetivos(t uuid,s uuid,n text,c text,alcance text)
returns table(sucursal uuid,producto uuid,precio numeric) language sql stable set search_path='' as $$
 select l.id,p.id,p.precio from gestlok_chat_private.sucursales l join gestlok_chat_private.productos p on p.sucursal_id=l.id and p.tenant_id=l.tenant_id
 left join gestlok_chat_private.categorias k on k.id=p.categoria_id and k.sucursal_id=l.id
 where l.tenant_id=t and (alcance='empresa' or l.id=s) and gestlok_chat_private.wai_normalizar(p.nombre)=n
 and gestlok_chat_private.wai_normalizar(coalesce(k.nombre,''))=c
$$;
revoke all on function gestlok_chat_private.wai_precio_catalogo_objetivos(uuid,uuid,text,text,text) from public,anon,authenticated;

create or replace function gestlok_chat_private.wai_precio_catalogo_guardar(s uuid,accion text,d jsonb)
returns jsonb language plpgsql set search_path='' as $$
declare t uuid; n text; c text; a uuid; valor numeric; alcance text; fotos jsonb; foto jsonb; cargada jsonb; esperado text; r record;
begin
 -- Defense in depth; this helper is also revoked from all client roles.
 if auth.uid() is null or not gestlok_chat_private.es_creadora_chat() or not coalesce(gestlok_chat_private.wai_portal_nivel(s) in ('gestionar','configurar'),false) then raise exception 'Solo la creadora puede editar precios' using errcode='42501';end if;
 if jsonb_typeof(d->'precio') is distinct from 'number' then raise exception 'Precio inválido';end if;
 a=(d->>'id')::uuid;valor=round((d->>'precio')::numeric,2);alcance=d->>'alcance';
 select p.tenant_id,gestlok_chat_private.wai_normalizar(p.nombre),gestlok_chat_private.wai_normalizar(coalesce(k.nombre,'')) into t,n,c from gestlok_chat_private.productos p left join gestlok_chat_private.categorias k on k.id=p.categoria_id where p.id=a and p.sucursal_id=s;
 if not found or valor<=0 or valor>100000000 or alcance is null or alcance not in ('local','empresa') or exists(select 1 from gestlok_chat_private.wai_menu_filas(s) f where f.producto_id=a and f.visible) then raise exception 'Producto o precio inválido';end if;
 if exists(select 1 from gestlok_chat_private.wai_precio_catalogo_objetivos(t,s,n,c,alcance) x group by x.sucursal having count(*)>1) then raise exception 'Hay productos duplicados con el mismo nombre y categoría. Revisá el catálogo antes de cambiar el precio';end if;
 if accion='guardar' then perform 1 from gestlok_chat_private.sucursales l where l.tenant_id=t and (alcance='empresa' or l.id=s) order by l.id for update;end if;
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
  values(t,foto->>'clave',cargada->>'url',foto->>'titulo',(foto->>'orden')::int,array(select jsonb_array_elements_text(foto->'categorias')),foto->'productos') on conflict do nothing;
 end loop;
 for r in select * from gestlok_chat_private.wai_precio_catalogo_objetivos(t,s,n,c,alcance) loop
  update gestlok_chat_private.productos set precio=valor,actualizado_at=now() where id=r.producto and sucursal_id=r.sucursal and tenant_id=t;
  perform gestlok_chat_private.auditar(r.sucursal,'wai_precio_catalogo',jsonb_build_object('producto',r.producto,'precio',valor,'alcance',alcance));
 end loop;
 if alcance='empresa' then insert into gestlok_chat_private.wai_precio_catalogo_empresa values(t,n,c,valor) on conflict(tenant_id,nombre,categoria) do update set precio=excluded.precio;end if;
 return jsonb_build_object('ok',true);
end$$;
revoke all on function gestlok_chat_private.wai_precio_catalogo_guardar(uuid,text,jsonb) from public,anon,authenticated;
create or replace function gestlok_chat_private.wai_precio_catalogo_heredar()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 update gestlok_chat_private.productos p set precio=e.precio from gestlok_chat_private.wai_precio_catalogo_empresa e
 left join gestlok_chat_private.categorias c on c.sucursal_id=new.id and gestlok_chat_private.wai_normalizar(c.nombre)=e.categoria
 where p.sucursal_id=new.id and p.tenant_id=new.tenant_id and e.tenant_id=new.tenant_id
 and gestlok_chat_private.wai_normalizar(p.nombre)=e.nombre
 and (p.categoria_id=c.id or (p.categoria_id is null and e.categoria=''));
 return new;
end$$;
revoke all on function gestlok_chat_private.wai_precio_catalogo_heredar() from public,anon,authenticated;
drop trigger if exists zz_wai_generales_heredar on gestlok_chat_private.sucursales;
create trigger zz_wai_generales_heredar after insert on gestlok_chat_private.sucursales for each row execute function gestlok_chat_private.wai_precio_catalogo_heredar();
-- Expand the admin list and route ordinary products through the same section.
do $$ declare d text; old text; nuevo text; begin
 d=pg_get_functiondef('public.gestlok_chat_wai_precios(uuid,text,jsonb)'::regprocedure);
 if position('wai_precio_catalogo_guardar' in d)=0 then
  old='if p_accion in (''preparar'',''guardar'') then';
  nuevo='if p_accion in (''preparar'',''guardar'') and p_datos->>''tipo''=''producto'' then
    fotos=gestlok_chat_private.wai_precio_catalogo_guardar(p_sucursal,p_accion,p_datos);
    if p_accion=''preparar'' then return fotos;end if;
  elsif p_accion in (''preparar'',''guardar'') then';
  if position(old in d)=0 then raise exception 'Revisar RPC de precios';end if;
  d=replace(d,old,nuevo);
  old='where f.visible and f.grupo_id is null),''[]''))';
  nuevo='where f.visible and f.grupo_id is null),''[]'')||coalesce((select jsonb_agg(jsonb_build_object(''id'',p.id,''tipo'',''producto'',''precio'',p.precio,''categoria'',coalesce(c.nombre,''Sin categoría''),''nombre'',p.nombre) order by c.orden,p.orden,p.nombre)
    from gestlok_chat_private.productos p left join gestlok_chat_private.categorias c on c.id=p.categoria_id
    where p.sucursal_id=p_sucursal and p.activo and not exists(select 1 from gestlok_chat_private.wai_menu_filas(p_sucursal) f where f.visible and f.producto_id=p.id)),''[]''))';
  if position(old in d)=0 then raise exception 'Revisar lista de precios';end if;
  execute replace(d,old,nuevo);
 end if;
end$$;
-- If an outlet acquires its catalog later, newly created matching products
-- also start with the company-wide default rather than a historical price.
create or replace function gestlok_chat_private.wai_precio_catalogo_insertar()
returns trigger language plpgsql security definer set search_path='' as $$
declare valor numeric; cat text;
begin
 select gestlok_chat_private.wai_normalizar(coalesce(c.nombre,'')) into cat from gestlok_chat_private.categorias c where c.id=new.categoria_id and c.sucursal_id=new.sucursal_id and c.tenant_id=new.tenant_id;
 select e.precio into valor from gestlok_chat_private.wai_precio_catalogo_empresa e where e.tenant_id=new.tenant_id and e.nombre=gestlok_chat_private.wai_normalizar(new.nombre) and e.categoria=coalesce(cat,'');
 if found then new.precio=valor;end if;
 return new;
end$$;
revoke all on function gestlok_chat_private.wai_precio_catalogo_insertar() from public,anon,authenticated;
drop trigger if exists wai_precio_catalogo_insertar on gestlok_chat_private.productos;
create trigger wai_precio_catalogo_insertar before insert on gestlok_chat_private.productos for each row execute function gestlok_chat_private.wai_precio_catalogo_insertar();
