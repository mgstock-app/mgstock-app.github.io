-- WAI: franquicia opt-in. Una sucursal modelo por raíz de marca, sin copiar identidad local.
-- Aplicar DESPUÉS de wai-respuestas-automaticas.sql. No cambia conexiones ni envía mensajes.
begin;
create table if not exists gestlok_chat_private.wai_franquicia_modelo(
 raiz uuid primary key references gestlok_tenancy.tenants(id),
 fuente uuid not null unique references gestlok_chat_private.sucursales(id)
);
create table if not exists gestlok_chat_private.wai_franquicia_ids(
 destino uuid not null references gestlok_chat_private.sucursales(id),
 tipo text not null check(tipo in ('categoria','producto')),
 origen uuid not null,copia uuid not null,
 primary key(destino,tipo,origen),unique(destino,tipo,copia)
);
alter table gestlok_chat_private.wai_franquicia_modelo enable row level security;
alter table gestlok_chat_private.wai_franquicia_ids enable row level security;
revoke all on gestlok_chat_private.wai_franquicia_modelo,gestlok_chat_private.wai_franquicia_ids from public,anon,authenticated;

create or replace function gestlok_chat_private.wai_franquicia_fuente(s uuid)
returns uuid language sql stable set search_path='' as $f$
 select m.fuente from gestlok_chat_private.sucursales l
 join gestlok_chat_private.wai_franquicia_modelo m on m.raiz=gestlok_chat_private.wai_raiz_empresa(l.tenant_id)
 join gestlok_chat_private.sucursales f on f.id=m.fuente and f.tenant_id=m.raiz
 where l.id=s
$f$;
create or replace function gestlok_chat_private.wai_franquicia_info(s uuid)
returns jsonb language sql stable set search_path='' as $f$
 select coalesce((select jsonb_build_object('modelo',f.id=s,'nombre',f.nombre) from gestlok_chat_private.sucursales f where f.id=gestlok_chat_private.wai_franquicia_fuente(s)),'null'::jsonb)
$f$;
create or replace function gestlok_chat_private.wai_franquicia_editar(s uuid)
returns void language plpgsql set search_path='' as $f$
declare f uuid:=gestlok_chat_private.wai_franquicia_fuente(s);
begin
 if f is null then return;end if;
 if f<>s then raise exception 'Esta configuración se edita en el local modelo de la franquicia' using errcode='42501';end if;
 perform pg_advisory_xact_lock(hashtextextended(f::text,72421));
end$f$;

-- Los textos y menús son una lectura efectiva del modelo; solo cierres excepcionales
-- se conservan por sucursal. No se copia ninguna URL local ni se pisan configuraciones archivadas.
create or replace function gestlok_chat_private.wai_autog_config(s uuid)
returns jsonb language sql stable set search_path='' as $f$
 select case when f is not null and f<>s
 then coalesce((select config-'cierres' from gestlok_chat_private.wai_autogestion where sucursal_id=f),'{}')
       ||coalesce((select jsonb_build_object('cierres',config->'cierres') from gestlok_chat_private.wai_autogestion where sucursal_id=s and config?'cierres'),'{}')
 else coalesce((select config from gestlok_chat_private.wai_autogestion where sucursal_id=s),'{}') end
 from (select gestlok_chat_private.wai_franquicia_fuente(s) f) q
$f$;

-- Solo estos campos de texto son comunes; las claves de links y otros datos no se propagan.
create or replace function gestlok_chat_private.wai_franquicia_mensajes(origen jsonb,destino jsonb)
returns jsonb language sql immutable set search_path='' as $f$
 select coalesce(destino,'{}')-array['cierre','resena','pausado','despedida','rechazado','sugerencia','terminado_envio','terminado_retiro']
 ||coalesce((select jsonb_object_agg(k,v) from jsonb_each(coalesce(origen,'{}')) e(k,v) where k=any(array['cierre','resena','pausado','despedida','rechazado','sugerencia','terminado_envio','terminado_retiro'])),'{}')
$f$;

-- Copia no destructiva: conserva IDs existentes, disponibilidad, datos locales y pedidos.
-- Los productos y botones retirados se archivan, nunca se borran.
create or replace function gestlok_chat_private.wai_franquicia_sync(s uuid)
returns void language plpgsql set search_path='' as $f$
declare f gestlok_chat_private.sucursales; l gestlok_chat_private.sucursales; c gestlok_chat_private.categorias; p gestlok_chat_private.productos;
 dst uuid; cat uuid; idmap jsonb; k text; val text; opts text; rules text; fuente uuid:=gestlok_chat_private.wai_franquicia_fuente(s);
begin
 if fuente is null then return;end if;
 if fuente<>s then raise exception 'Solo se sincroniza desde el modelo' using errcode='42501';end if;
 perform gestlok_chat_private.wai_franquicia_editar(s);
 select * into strict f from gestlok_chat_private.sucursales where id=fuente;
 if not exists(select 1 from gestlok_chat_private.productos where sucursal_id=fuente) then raise exception 'El modelo no tiene catálogo';end if;
 -- Una invitación local no debe convertirse en un texto común.
 if f.bienvenida ~* 'https?://' or exists(select 1 from jsonb_each_text(f.mensajes) e(k,v) where e.k in ('cierre','resena','pausado','despedida','rechazado','sugerencia','terminado_envio','terminado_retiro') and e.v~*'https?://') then
  raise exception 'Usá los campos de enlace de cada local, no enlaces en los textos comunes';
 end if;
 -- Refresca plantilla para futuras altas. La identidad y horarios se preservan al crear.
 perform gestlok_chat_private.wai_capturar_plantilla(f.tenant_id,f.id);
 for l in select * from gestlok_chat_private.sucursales x where x.id<>f.id and gestlok_chat_private.wai_franquicia_fuente(x.id)=f.id order by x.id loop
  idmap='{}';
  for c in select * from gestlok_chat_private.categorias where sucursal_id=f.id order by id loop
   select copia into dst from gestlok_chat_private.wai_franquicia_ids where destino=l.id and tipo='categoria' and origen=c.id;
   if dst is null then
    select id into dst from gestlok_chat_private.categorias where sucursal_id=l.id and nombre=c.nombre;
    if dst is null then
     insert into gestlok_chat_private.categorias(tenant_id,sucursal_id,nombre,orden,activa) values(l.tenant_id,l.id,c.nombre,c.orden,c.activa) returning id into dst;
    end if;
    insert into gestlok_chat_private.wai_franquicia_ids values(l.id,'categoria',c.id,dst);
   end if;
   update gestlok_chat_private.categorias set nombre=c.nombre,orden=c.orden,activa=c.activa where id=dst and sucursal_id=l.id;
   if not found then raise exception 'Falta una categoría vinculada de franquicia';end if;
   idmap=idmap||jsonb_build_object(c.id,dst);
  end loop;
  -- Crear todos los IDs primero para remapear referencias entre productos y categorías.
  for p in select * from gestlok_chat_private.productos where sucursal_id=f.id order by id loop
   select copia into dst from gestlok_chat_private.wai_franquicia_ids where destino=l.id and tipo='producto' and origen=p.id;
   if dst is null then
    select id into dst from gestlok_chat_private.productos where sucursal_id=l.id and nombre=p.nombre;
    if dst is null then
     insert into gestlok_chat_private.productos(tenant_id,sucursal_id,categoria_id,nombre,descripcion,precio,activo,disponible,orden)
     values(l.tenant_id,l.id,(idmap->>p.categoria_id::text)::uuid,p.nombre,p.descripcion,p.precio,p.activo,true,p.orden) returning id into dst;
    end if;
    insert into gestlok_chat_private.wai_franquicia_ids values(l.id,'producto',p.id,dst);
   end if;
   idmap=idmap||jsonb_build_object(p.id,dst);
  end loop;
  for p in select * from gestlok_chat_private.productos where sucursal_id=f.id order by id loop
   dst=(idmap->>p.id::text)::uuid;cat=(idmap->>p.categoria_id::text)::uuid;opts=p.opciones::text;rules=p.reglas::text;
   for k,val in select key,value from jsonb_each_text(idmap) loop opts=replace(opts,k,val);rules=replace(rules,k,val);end loop;
   if not exists(select 1 from gestlok_chat_private.productos x where x.id=dst and x.sucursal_id=l.id) then raise exception 'Falta un producto vinculado de franquicia';end if;
   update gestlok_chat_private.productos x set categoria_id=cat,nombre=p.nombre,descripcion=p.descripcion,precio=p.precio,activo=p.activo,orden=p.orden,opciones=opts::jsonb,reglas=rules::jsonb,actualizado_at=now()
    where x.id=dst and x.sucursal_id=l.id and (x.categoria_id,x.nombre,x.descripcion,x.precio,x.activo,x.orden,x.opciones,x.reglas) is distinct from (cat,p.nombre,p.descripcion,p.precio,p.activo,p.orden,opts::jsonb,rules::jsonb);
  end loop;
  update gestlok_chat_private.productos x set activo=false where x.sucursal_id=l.id and x.activo and not exists(select 1 from jsonb_each_text(idmap) z where z.value=x.id::text);
  update gestlok_chat_private.categorias x set activa=false where x.sucursal_id=l.id and x.activa and not exists(select 1 from jsonb_each_text(idmap) z where z.value=x.id::text);
  -- Para marcas con locales de otra empresa afiliada se sincronizan también las filas de Menú por clave.
  if l.tenant_id<>f.tenant_id then
   insert into gestlok_chat_private.wai_menu_categorias(tenant_id,clave,nombre,color,orden,visible)
    select l.tenant_id,clave,nombre,color,orden,visible from gestlok_chat_private.wai_menu_categorias where tenant_id=f.tenant_id
    on conflict(tenant_id,clave) do update set nombre=excluded.nombre,color=excluded.color,orden=excluded.orden,visible=excluded.visible;
   insert into gestlok_chat_private.wai_menu_articulos(tenant_id,categoria_id,clave,nombre,nota,producto_nombre,grupo_id,valor_id,orden,visible)
    select l.tenant_id,n.id,a.clave,a.nombre,a.nota,a.producto_nombre,a.grupo_id,a.valor_id,a.orden,a.visible
    from gestlok_chat_private.wai_menu_articulos a join gestlok_chat_private.wai_menu_categorias c0 on c0.id=a.categoria_id and c0.tenant_id=f.tenant_id
    join gestlok_chat_private.wai_menu_categorias n on n.tenant_id=l.tenant_id and n.clave=c0.clave where a.tenant_id=f.tenant_id
    on conflict(tenant_id,clave) do update set categoria_id=excluded.categoria_id,nombre=excluded.nombre,nota=excluded.nota,producto_nombre=excluded.producto_nombre,grupo_id=excluded.grupo_id,valor_id=excluded.valor_id,orden=excluded.orden,visible=excluded.visible;
   update gestlok_chat_private.wai_menu_articulos a set visible=false where a.tenant_id=l.tenant_id and a.visible and not exists(select 1 from gestlok_chat_private.wai_menu_articulos x where x.tenant_id=f.tenant_id and x.clave=a.clave);
   update gestlok_chat_private.wai_menu_categorias a set visible=false where a.tenant_id=l.tenant_id and a.visible and not exists(select 1 from gestlok_chat_private.wai_menu_categorias x where x.tenant_id=f.tenant_id and x.clave=a.clave);
  end if;
  insert into gestlok_chat_private.wai_carta_paginas(sucursal_id,clave,titulo,imagen_url,orden,categorias,detalle_clave,detalle_grupo,productos_nombres,activa)
   select l.id,clave,titulo,imagen_url,orden,categorias,detalle_clave,detalle_grupo,productos_nombres,activa from gestlok_chat_private.wai_carta_paginas where sucursal_id=f.id
   on conflict(sucursal_id,clave) do update set titulo=excluded.titulo,imagen_url=excluded.imagen_url,orden=excluded.orden,categorias=excluded.categorias,detalle_clave=excluded.detalle_clave,detalle_grupo=excluded.detalle_grupo,productos_nombres=excluded.productos_nombres,activa=excluded.activa,editada_at=now()
   where (wai_carta_paginas.titulo,wai_carta_paginas.imagen_url,wai_carta_paginas.orden,wai_carta_paginas.categorias,wai_carta_paginas.detalle_clave,wai_carta_paginas.detalle_grupo,wai_carta_paginas.productos_nombres,wai_carta_paginas.activa) is distinct from (excluded.titulo,excluded.imagen_url,excluded.orden,excluded.categorias,excluded.detalle_clave,excluded.detalle_grupo,excluded.productos_nombres,excluded.activa);
  update gestlok_chat_private.wai_carta_paginas x set activa=false,editada_at=now() where x.sucursal_id=l.id and x.activa and not exists(select 1 from gestlok_chat_private.wai_carta_paginas w where w.sucursal_id=f.id and w.clave=x.clave);
  update gestlok_chat_private.sucursales x set bienvenida=f.bienvenida,mensajes=gestlok_chat_private.wai_franquicia_mensajes(f.mensajes,x.mensajes),carta_texto=f.carta_texto,carta_imagen_url=f.carta_imagen_url,descuento_efectivo_pct=f.descuento_efectivo_pct,descuento_efectivo_entrega=f.descuento_efectivo_entrega,precio_efectivo_en_carta=f.precio_efectivo_en_carta,menu_interactivo=f.menu_interactivo,version=x.version+1
   where x.id=l.id and (x.bienvenida,x.mensajes,x.carta_texto,x.carta_imagen_url,x.descuento_efectivo_pct,x.descuento_efectivo_entrega,x.precio_efectivo_en_carta,x.menu_interactivo) is distinct from (f.bienvenida,gestlok_chat_private.wai_franquicia_mensajes(f.mensajes,x.mensajes),f.carta_texto,f.carta_imagen_url,f.descuento_efectivo_pct,f.descuento_efectivo_entrega,f.precio_efectivo_en_carta,f.menu_interactivo);
  update gestlok_chat_private.wai_atencion_config x set pregunta=y.pregunta,opciones=y.opciones from gestlok_chat_private.wai_atencion_config y where x.sucursal_id=l.id and y.sucursal_id=f.id;
 end loop;
end$f$;

-- Las nuevas imágenes pertenecientes al modelo pueden verse únicamente en su propia franquicia.
-- Se conserva la comprobación original de URL y de almacenamiento.
create or replace function pg_temp.wai_fr_patch(d text,a text,b text)
returns text language plpgsql set search_path='' as $f$
begin
 if position(b in d)>0 then return d;end if;
 if (length(d)-length(replace(d,a,'')))/length(a)<>1 then raise exception 'Ancla franquicia no encontrada: %',left(a,100);end if;
 return replace(d,a,b);
end$f$;
do $patch$
declare d text; sig text;
begin
 sig='gestlok_chat_private.wai_imagen_permitida(uuid,text)';
 d=pg_get_functiondef(sig::regprocedure);
 d=pg_temp.wai_fr_patch(d,$a$or exists(select 1 from gestlok_chat_private.wai_precio_foto_hist$a$,$b$or case when gestlok_chat_private.wai_franquicia_fuente(p_sucursal) is distinct from p_sucursal and gestlok_chat_private.wai_franquicia_fuente(p_sucursal) is not null then gestlok_chat_private.wai_imagen_permitida(gestlok_chat_private.wai_franquicia_fuente(p_sucursal),u) else false end
  or exists(select 1 from gestlok_chat_private.wai_precio_foto_hist$b$);execute d;
 sig='public.gestlok_chat_wai_autogestion(uuid,text,jsonb,integer,integer)';
 d=pg_get_functiondef(sig::regprocedure);
 d=pg_temp.wai_fr_patch(d,$a$ if p_accion in ('guardar','restaurar') then$a$,$b$ if p_accion in ('guardar','restaurar') then
  if gestlok_chat_private.wai_franquicia_fuente(p_sucursal) is not null then
   if gestlok_chat_private.wai_franquicia_fuente(p_sucursal)=p_sucursal then perform gestlok_chat_private.wai_franquicia_editar(p_sucursal);
   elsif p_accion='restaurar' or p_config-'cierres' is distinct from gestlok_chat_private.wai_autog_config(p_sucursal)-'cierres' then raise exception 'Los textos y botones se editan en el local modelo' using errcode='42501';end if;
  end if;$b$);
 d=pg_temp.wai_fr_patch(d,$a$  d=gestlok_chat_private.wai_autog_validar(p_sucursal,d);$a$,$b$  if gestlok_chat_private.wai_franquicia_fuente(p_sucursal) is not null and gestlok_chat_private.wai_franquicia_fuente(p_sucursal)<>p_sucursal then
   d=coalesce(r.config-'cierres','{}')||gestlok_chat_private.wai_autog_validar(p_sucursal,jsonb_build_object('cierres',coalesce(d->'cierres','[]')));
  else d=gestlok_chat_private.wai_autog_validar(p_sucursal,d);end if;$b$);
 d=pg_temp.wai_fr_patch(d,$a$'config',coalesce(d,'{}'),'version'$a$,$b$'config',gestlok_chat_private.wai_autog_config(p_sucursal),'franquicia',gestlok_chat_private.wai_franquicia_info(p_sucursal),'version'$b$);execute d;
 sig='public.gestlok_chat_wai_carta_editor(uuid,jsonb)';
 d=pg_get_functiondef(sig::regprocedure);
 d=pg_temp.wai_fr_patch(d,$a$ if p_cambio is not null then$a$,$b$ if p_cambio is not null then
  perform gestlok_chat_private.wai_franquicia_editar(p_sucursal);$b$);
 d=pg_temp.wai_fr_patch(d,$a$ end if;
 return jsonb_build_object(
  'paginas'$a$,$b$  perform gestlok_chat_private.wai_franquicia_sync(p_sucursal);
 end if;
 return jsonb_build_object('franquicia',gestlok_chat_private.wai_franquicia_info(p_sucursal),
  'paginas'$b$);execute d;
 sig='public.gestlok_chat_wai_precios(uuid,text,jsonb)';
 d=pg_get_functiondef(sig::regprocedure);
 d=pg_temp.wai_fr_patch(d,$a$ select tenant_id into t from gestlok_chat_private.sucursales where id=p_sucursal;$a$,$b$ if p_accion in ('preparar','guardar') and gestlok_chat_private.wai_franquicia_fuente(p_sucursal) is not null then
  perform gestlok_chat_private.wai_franquicia_editar(p_sucursal);
  if p_datos->>'alcance' is distinct from 'empresa' then raise exception 'Los precios de la franquicia solo se cambian para toda la empresa' using errcode='42501';end if;
 end if;
 select tenant_id into t from gestlok_chat_private.sucursales where id=p_sucursal;$b$);
 d=pg_temp.wai_fr_patch(d,$a$ return jsonb_build_object('precios',$a$,$b$ if p_accion='guardar' then perform gestlok_chat_private.wai_franquicia_sync(p_sucursal);end if;
 return jsonb_build_object('franquicia',gestlok_chat_private.wai_franquicia_info(p_sucursal),'precios',$b$);execute d;
 sig='public.gestlok_chat_wai_menu_ajustes(uuid,text,jsonb)';
 d=pg_get_functiondef(sig::regprocedure);
 d=pg_temp.wai_fr_patch(d,$a$   if not adm then raise exception 'Solo la creadora puede modificar el catálogo'$a$,$b$   perform gestlok_chat_private.wai_franquicia_editar(p_sucursal);
   if not adm then raise exception 'Solo la creadora puede modificar el catálogo'$b$);
 d=pg_temp.wai_fr_patch(d,$a$   perform gestlok_chat_private.auditar(p_sucursal,'wai_menu_catalogo'$a$,$b$   perform gestlok_chat_private.wai_franquicia_sync(p_sucursal);
   perform gestlok_chat_private.auditar(p_sucursal,'wai_menu_catalogo'$b$);
 d=pg_temp.wai_fr_patch(d,$a$'administradora',adm,'gestionado'$a$,$b$'administradora',adm and (gestlok_chat_private.wai_franquicia_fuente(p_sucursal) is null or gestlok_chat_private.wai_franquicia_fuente(p_sucursal)=p_sucursal),'franquicia',gestlok_chat_private.wai_franquicia_info(p_sucursal),'gestionado'$b$);execute d;
 sig='public.gestlok_chat_panel_categoria_guardar(uuid,uuid,text,integer,boolean)';
 d=pg_get_functiondef(sig::regprocedure);
 d=pg_temp.wai_fr_patch(d,$a$  select * into s from gestlok_chat_private.sucursales where id = p_sucursal;$a$,$b$  perform gestlok_chat_private.wai_franquicia_editar(p_sucursal);
  select * into s from gestlok_chat_private.sucursales where id = p_sucursal;$b$);
 d=pg_temp.wai_fr_patch(d,$a$  return jsonb_build_object('ok', true, 'id', v_id);$a$,$b$  perform gestlok_chat_private.wai_franquicia_sync(p_sucursal);
  return jsonb_build_object('ok', true, 'id', v_id);$b$);execute d;
 sig='public.gestlok_chat_panel_producto_guardar(uuid,jsonb)';
 d=pg_get_functiondef(sig::regprocedure);
 d=pg_temp.wai_fr_patch(d,$a$  select * into s from gestlok_chat_private.sucursales where id = p_sucursal;$a$,$b$  perform gestlok_chat_private.wai_franquicia_editar(p_sucursal);
  select * into s from gestlok_chat_private.sucursales where id = p_sucursal;$b$);
 d=pg_temp.wai_fr_patch(d,$a$  return jsonb_build_object('ok', true, 'id', v_id);$a$,$b$  perform gestlok_chat_private.wai_franquicia_sync(p_sucursal);
  return jsonb_build_object('ok', true, 'id', v_id);$b$);execute d;
 -- Panel de datos personales: guarda identidad/horarios/reseña del local; los textos generales
 -- vuelven al modelo si se intenta cambiarlos desde otra tienda.
 sig='public.gestlok_chat_panel_config_guardar(uuid,jsonb,integer)';
 d=pg_get_functiondef(sig::regprocedure);
 d=pg_temp.wai_fr_patch(d,$a$  v_nivel := gestlok_chat_private.nivel_config(p_sucursal, 'gestionar');$a$,$b$  v_nivel := gestlok_chat_private.nivel_config(p_sucursal, 'gestionar');
  if gestlok_chat_private.wai_franquicia_fuente(p_sucursal)=p_sucursal then perform gestlok_chat_private.wai_franquicia_editar(p_sucursal);end if;$b$);
 d=pg_temp.wai_fr_patch(d,$a$  return jsonb_build_object('ok', true, 'version', s.version);$a$,$b$  if gestlok_chat_private.wai_franquicia_fuente(p_sucursal) is not null then
   if gestlok_chat_private.wai_franquicia_fuente(p_sucursal)=p_sucursal then perform gestlok_chat_private.wai_franquicia_sync(p_sucursal);
   else
    if exists(select 1 from gestlok_chat_private.sucursales f where f.id=gestlok_chat_private.wai_franquicia_fuente(p_sucursal) and (s.bienvenida,s.mensajes-'resena_url',s.carta_texto,s.carta_imagen_url,s.descuento_efectivo_pct,s.descuento_efectivo_entrega,s.precio_efectivo_en_carta,s.menu_interactivo) is distinct from (f.bienvenida,gestlok_chat_private.wai_franquicia_mensajes(f.mensajes,s.mensajes)-'resena_url',f.carta_texto,f.carta_imagen_url,f.descuento_efectivo_pct,f.descuento_efectivo_entrega,f.precio_efectivo_en_carta,f.menu_interactivo)) then
     raise exception 'Los mensajes, carta y descuentos se editan en el local modelo' using errcode='42501';
    end if;
   end if;
  end if;
  return jsonb_build_object('ok', true, 'version', s.version);$b$);execute d;
end$patch$;

-- Una nueva sucursal afiliada recibe el catálogo vigente después de heredar su plantilla;
-- se restauran los horarios/identidad declarados al crearla, nunca los de Munro.
create or replace function gestlok_chat_private.wai_franquicia_nueva()
returns trigger language plpgsql security definer set search_path='' as $f$
declare f uuid:=gestlok_chat_private.wai_franquicia_fuente(new.id);
begin
 if f is not null and f<>new.id then
  perform gestlok_chat_private.wai_franquicia_sync(f);
  update gestlok_chat_private.sucursales set horario=new.horario,turnos_chat=new.turnos_chat,dias_apertura=new.dias_apertura where id=new.id;
 end if;
 return new;
end$f$;
drop trigger if exists zzz_wai_franquicia_nueva on gestlok_chat_private.sucursales;
create trigger zzz_wai_franquicia_nueva after insert on gestlok_chat_private.sucursales for each row execute function gestlok_chat_private.wai_franquicia_nueva();

revoke all on function gestlok_chat_private.wai_franquicia_fuente(uuid),gestlok_chat_private.wai_franquicia_info(uuid),gestlok_chat_private.wai_franquicia_editar(uuid),gestlok_chat_private.wai_franquicia_mensajes(jsonb,jsonb),gestlok_chat_private.wai_franquicia_sync(uuid),gestlok_chat_private.wai_franquicia_nueva() from public,anon,authenticated;

-- Opt-in específico de Mi Gusto: exige que Munro sea raíz y Torcuato pertenezca a la misma marca.
do $activar$
declare f record; t record;
begin
 select id,tenant_id into strict f from gestlok_chat_private.sucursales where slug='mi-gusto-munro';
 select id,tenant_id into strict t from gestlok_chat_private.sucursales where slug='mi-gusto-torcuato';
 if f.tenant_id<>gestlok_chat_private.wai_raiz_empresa(f.tenant_id) or f.tenant_id<>gestlok_chat_private.wai_raiz_empresa(t.tenant_id) then raise exception 'Munro y Torcuato no pertenecen a la misma raíz';end if;
 insert into gestlok_chat_private.wai_franquicia_modelo(raiz,fuente) values(f.tenant_id,f.id) on conflict(raiz) do nothing;
 if gestlok_chat_private.wai_franquicia_fuente(f.id) is distinct from f.id then raise exception 'Existe otra sucursal modelo';end if;
 perform gestlok_chat_private.wai_franquicia_sync(f.id);
end$activar$;
commit;