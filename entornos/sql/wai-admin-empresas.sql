-- Alta exclusiva de la creadora desde WAI. Las empresas sin locales no tienen
-- cuentas ni permisos hasta que se crea el primer local real.
create table if not exists gestlok_chat_private.wai_empresas_nuevas (
 id uuid primary key default gen_random_uuid(),
 nombre text not null check(length(btrim(nombre)) between 2 and 80),
 rubro text not null check(rubro in ('gastronomia','cafeteria','almacen','perfumeria','ferreteria','mascotas','servicios','otro')),
 raiz uuid unique references gestlok_tenancy.tenants(id),
 creado_por uuid not null, creado_at timestamptz not null default now()
);
alter table gestlok_chat_private.wai_empresas_nuevas enable row level security;
revoke all on gestlok_chat_private.wai_empresas_nuevas from public,anon,authenticated;
create unique index if not exists wai_empresas_nuevas_nombre on gestlok_chat_private.wai_empresas_nuevas(lower(btrim(nombre)));

create or replace function public.gestlok_chat_wai_admin_empresas(p_accion text default 'listar',p_nombre text default null,p_rubro text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare nuevo uuid;
begin
 if auth.uid() is null or not gestlok_chat_private.es_creadora_chat() then raise exception 'Solo administradora' using errcode='42501';end if;
 perform gestlok_platform.require_admin();
 if p_accion='crear' then
  if length(btrim(coalesce(p_nombre,''))) not between 2 and 80 or p_rubro is null or p_rubro not in ('gastronomia','cafeteria','almacen','perfumeria','ferreteria','mascotas','servicios','otro') then
   raise exception 'Ingresá nombre y rubro de la empresa' using errcode='22023';end if;
  perform pg_advisory_xact_lock(hashtextextended('wai-empresa:'||lower(btrim(p_nombre)),0));
  if exists(select 1 from gestlok_platform.brand_memberships where lower(btrim(brand_name))=lower(btrim(p_nombre)))
   or exists(select 1 from gestlok_platform.companies where lower(btrim(name))=lower(btrim(p_nombre)))
   or exists(select 1 from gestlok_chat_private.empresas where lower(btrim(nombre_publico))=lower(btrim(p_nombre))) then
   raise exception 'Ya existe una empresa con ese nombre' using errcode='23505';end if;
  insert into gestlok_chat_private.wai_empresas_nuevas(nombre,rubro,creado_por) values(btrim(p_nombre),p_rubro,auth.uid()) returning id into nuevo;
  return jsonb_build_object('ok',true,'company_id',nuevo);
 elsif p_accion is distinct from 'listar' then raise exception 'Acción inválida' using errcode='22023';end if;
 return coalesce((select jsonb_agg(to_jsonb(x)) from (
  select distinct l.tenant_id as tenant,coalesce(m.root_tenant,l.tenant_id) as root,
   coalesce(m.brand_name,e.nombre_publico,b.name,'Empresa') as nombre,
   d.rubro, false as nueva
  from public.docs l left join gestlok_platform.brand_memberships m on m.tenant_id=l.tenant_id
  left join gestlok_chat_private.empresas e on e.tenant_id=l.tenant_id
  left join gestlok_platform.companies b on b.tenant_id=l.tenant_id
  left join gestlok_chat_private.wai_empresas_nuevas d on d.raiz=coalesce(m.root_tenant,l.tenant_id)
  where l.col='locales'
  union all
  select id,id,nombre,rubro,true from gestlok_chat_private.wai_empresas_nuevas where raiz is null
 ) x),'[]'::jsonb);
end$$;
revoke all on function public.gestlok_chat_wai_admin_empresas(text,text,text) from public,anon,authenticated;
grant execute on function public.gestlok_chat_wai_admin_empresas(text,text,text) to authenticated;

-- El alta reutiliza la cuenta administrada existente y el aislamiento de
-- franquicias. No reasigna ni cambia permisos a los dueños previos.
create or replace function public.gestlok_chat_wai_admin_alta(p_empresa uuid,p_user uuid,p_username text,p_nombre_local text,p_dueno text,p_numero text,p_plan text,p_rubro text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare borrador gestlok_chat_private.wai_empresas_nuevas; raiz uuid; nombre text; rubro text; resultado jsonb; t uuid; loc text; equipo text; alias text:=lower(btrim(coalesce(p_username,'')));
begin
 if auth.uid() is null or not gestlok_chat_private.es_creadora_chat() then raise exception 'Solo administradora' using errcode='42501';end if;
 perform gestlok_platform.require_admin();
 if p_empresa is null or length(btrim(coalesce(p_dueno,''))) not between 2 and 100
  or length(btrim(coalesce(p_nombre_local,''))) not between 2 and 80
  or (nullif(btrim(p_numero),'') is not null and btrim(p_numero) !~ '^\+[1-9][0-9]{7,14}$')
  or p_plan is null or p_plan not in ('wai','chat') then raise exception 'Revisá los datos del local' using errcode='22023';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_empresa::text,0));
 select * into borrador from gestlok_chat_private.wai_empresas_nuevas where id=p_empresa for update;
 if found then
  raiz:=borrador.raiz;nombre:=borrador.nombre;rubro:=borrador.rubro;
 else
  select coalesce(m.root_tenant,l.tenant_id),coalesce(m.brand_name,e.nombre_publico,c.name,'Empresa') into raiz,nombre
   from public.docs l left join gestlok_platform.brand_memberships m on m.tenant_id=l.tenant_id
   left join gestlok_chat_private.empresas e on e.tenant_id=l.tenant_id
   left join gestlok_platform.companies c on c.tenant_id=l.tenant_id
   where l.col='locales' and coalesce(m.root_tenant,l.tenant_id)=p_empresa limit 1;
  if raiz is null then raise exception 'Empresa inexistente' using errcode='22023';end if;
  select gestlok_chat_private.wai_rubro_declarado(l.tenant_id,l.id) into rubro from public.docs l
   left join gestlok_platform.brand_memberships m on m.tenant_id=l.tenant_id
   where l.col='locales' and coalesce(m.root_tenant,l.tenant_id)=raiz and gestlok_chat_private.wai_rubro_declarado(l.tenant_id,l.id) is not null
   order by (l.tenant_id=raiz) desc,l.id limit 1;
 end if;
 rubro:=coalesce(rubro,p_rubro);
 if rubro is null or rubro not in ('gastronomia','cafeteria','almacen','perfumeria','ferreteria','mascotas','servicios','otro') then raise exception 'Elegí rubro' using errcode='22023';end if;
 if raiz is not null then
  perform pg_advisory_xact_lock(hashtextextended(raiz::text,0));
  if exists(select 1 from public.docs l left join gestlok_platform.brand_memberships m on m.tenant_id=l.tenant_id
   where l.col='locales' and coalesce(m.root_tenant,l.tenant_id)=raiz and lower(btrim(l.data->>'nombre'))=lower(btrim(p_nombre_local))) then
   raise exception 'Ya existe un local con ese nombre en la empresa' using errcode='23505';end if;
 end if;
 -- Prohibir que un alias anterior se use para reasignar un dueño histórico.
 if exists(select 1 from public.docs d where d.col='equipo' and lower(d.data->>'email')=alias||'@accesos.gestlok.invalid') then
  raise exception 'El usuario ya está asignado' using errcode='23505';end if;
 resultado:=public.gestlok_chat_local_account_admin('crear',p_user,alias,raiz,null,nombre,btrim(p_nombre_local),p_plan,rubro,null,nullif(btrim(p_numero),''));
 t:=(resultado->>'tenant_id')::uuid;loc:=resultado->>'local_id';
 if borrador.id is not null and borrador.raiz is null then
  update gestlok_chat_private.wai_empresas_nuevas set raiz=t where id=borrador.id;
  raiz:=t;
 end if;
 update public.docs d set data=d.data||jsonb_build_object('nombre',btrim(p_dueno))
  where d.tenant_id=t and d.col='equipo' and lower(d.data->>'email')=alias||'@accesos.gestlok.invalid' and d.data->>'rol'='dueno'
    and d.data->'locales' ? loc returning d.id into equipo;
 if equipo is null then raise exception 'No se pudo asignar el dueño del nuevo local';end if;
 insert into gestlok_chat_private.wai_responsables(tenant_id,local_id,equipo_id) values(t,loc,equipo);
 return resultado||jsonb_build_object('company_id',raiz,'owner_name',btrim(p_dueno));
end$$;
revoke all on function public.gestlok_chat_wai_admin_alta(uuid,uuid,text,text,text,text,text,text) from public,anon,authenticated;
grant execute on function public.gestlok_chat_wai_admin_alta(uuid,uuid,text,text,text,text,text,text) to authenticated;

-- Copia solamente catálogo de empresa y precios base; nunca stock, chats,
-- pedidos, QR, credenciales, dirección, cuenta bancaria ni teléfono.
create or replace function gestlok_chat_private.wai_copiar_catalogo_marca(origen uuid,destino uuid)
returns void language plpgsql set search_path='' as $$
begin
 insert into gestlok_chat_private.wai_menu_categorias(tenant_id,clave,nombre,color,orden,visible)
 select destino,clave,nombre,color,orden,visible from gestlok_chat_private.wai_menu_categorias where tenant_id=origen on conflict(tenant_id,clave) do nothing;
 insert into gestlok_chat_private.wai_menu_articulos(tenant_id,categoria_id,clave,nombre,nota,producto_nombre,grupo_id,valor_id,orden,visible)
 select destino,n.id,a.clave,a.nombre,a.nota,a.producto_nombre,a.grupo_id,a.valor_id,a.orden,a.visible
 from gestlok_chat_private.wai_menu_articulos a join gestlok_chat_private.wai_menu_categorias c on c.tenant_id=origen and c.id=a.categoria_id
 join gestlok_chat_private.wai_menu_categorias n on n.tenant_id=destino and n.clave=c.clave
 where a.tenant_id=origen on conflict(tenant_id,clave) do nothing;
 insert into gestlok_chat_private.wai_menu_precios_empresa(tenant_id,articulo_id,precio)
 select destino,n.id,p.precio from gestlok_chat_private.wai_menu_precios_empresa p
 join gestlok_chat_private.wai_menu_articulos a on a.tenant_id=origen and a.id=p.articulo_id
 join gestlok_chat_private.wai_menu_articulos n on n.tenant_id=destino and n.clave=a.clave
 where p.tenant_id=origen on conflict(tenant_id,articulo_id) do nothing;
 insert into gestlok_chat_private.wai_precio_catalogo_empresa(tenant_id,nombre,categoria,precio)
 select destino,nombre,categoria,precio from gestlok_chat_private.wai_precio_catalogo_empresa where tenant_id=origen on conflict do nothing;
 insert into gestlok_chat_private.wai_precio_foto_hist(tenant_id,clave,url,titulo,orden,categorias,productos,revisada_at)
 select destino,clave,url,titulo,orden,categorias,productos,revisada_at from gestlok_chat_private.wai_precio_foto_hist where tenant_id=origen on conflict do nothing;
end$$;
revoke all on function gestlok_chat_private.wai_copiar_catalogo_marca(uuid,uuid) from public,anon,authenticated;

-- La sucursal nueva se registra tras crear la membresía de marca. Tomar la
-- plantilla vigente desde la raíz y los datos actuales de su fuente.
CREATE OR REPLACE FUNCTION gestlok_chat_private.wai_aplicar_plantilla_nueva()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare t gestlok_chat_private.wai_plantillas_empresa; c gestlok_chat_private.sucursales; a gestlok_chat_private.wai_atencion_config;
 raiz uuid; origen uuid; fuente_tenant uuid; s gestlok_chat_private.sucursales; v jsonb; mapa jsonb:='{}'; nuevo uuid; k text; val text; opts text; rules text;
begin
 select * into t from gestlok_chat_private.wai_plantillas_empresa where tenant_id=new.tenant_id;
 if not found then
  select root_tenant into raiz from gestlok_platform.brand_memberships where tenant_id=new.tenant_id and root_tenant<>new.tenant_id;
  if raiz is null then return new;end if;
  select fuente into origen from gestlok_chat_private.wai_plantillas_empresa where tenant_id=raiz;
  if origen is null then
   select s.id into origen from gestlok_chat_private.sucursales s where s.tenant_id=raiz
    and exists(select 1 from gestlok_chat_private.productos p where p.sucursal_id=s.id and p.tenant_id=s.tenant_id)
    order by s.activa desc,s.id limit 1;
  end if;
  perform gestlok_chat_private.wai_copiar_catalogo_marca(raiz,new.tenant_id);
  if origen is null then return new;end if;
  select tenant_id into fuente_tenant from gestlok_chat_private.sucursales where id=origen;
  if fuente_tenant is distinct from raiz then raise exception 'La plantilla no pertenece a la empresa';end if;
  select * into s from gestlok_chat_private.sucursales where id=origen and tenant_id=raiz;
  select jsonb_build_object('horario',s.horario,'acepta_retiro',s.acepta_retiro,'acepta_envio',s.acepta_envio,'envio_costo',s.envio_costo,'pedido_minimo',s.pedido_minimo,'medios_pago',s.medios_pago,'medios_pago_retiro',s.medios_pago_retiro,'medios_pago_envio',s.medios_pago_envio,'demora_retiro',s.demora_retiro,'demora_envio',s.demora_envio,'turnos_chat',s.turnos_chat,'descuento_efectivo_pct',s.descuento_efectivo_pct,'menu_interactivo',s.menu_interactivo,'descuento_efectivo_entrega',s.descuento_efectivo_entrega,'precio_efectivo_en_carta',s.precio_efectivo_en_carta,'dias_apertura',s.dias_apertura,'carta_texto',s.carta_texto,'carta_imagen_url',s.carta_imagen_url,'ia_activa',s.ia_activa),
 coalesce((select jsonb_agg(to_jsonb(cat)) from gestlok_chat_private.categorias cat where cat.sucursal_id=s.id and cat.tenant_id=raiz),'[]'),
 coalesce((select jsonb_agg(to_jsonb(p)) from gestlok_chat_private.productos p where p.sucursal_id=s.id and p.tenant_id=raiz),'[]'),
 coalesce((select jsonb_agg(to_jsonb(p)) from gestlok_chat_private.wai_carta_paginas p where p.sucursal_id=s.id),'[]'),
 (select to_jsonb(atn)-'sucursal_id'-'actualizado_at' from gestlok_chat_private.wai_atencion_config atn where atn.sucursal_id=s.id)
  into t.config,t.categorias,t.productos,t.paginas,t.atencion;
 end if;
 c=jsonb_populate_record(null::gestlok_chat_private.sucursales,t.config);
 update gestlok_chat_private.sucursales set
 horario=c.horario,acepta_retiro=c.acepta_retiro,acepta_envio=c.acepta_envio,envio_costo=c.envio_costo,pedido_minimo=c.pedido_minimo,
 medios_pago=c.medios_pago,medios_pago_retiro=c.medios_pago_retiro,medios_pago_envio=c.medios_pago_envio,demora_retiro=c.demora_retiro,demora_envio=c.demora_envio,
 turnos_chat=c.turnos_chat,descuento_efectivo_pct=c.descuento_efectivo_pct,menu_interactivo=c.menu_interactivo,descuento_efectivo_entrega=c.descuento_efectivo_entrega,precio_efectivo_en_carta=c.precio_efectivo_en_carta,dias_apertura=c.dias_apertura,carta_texto=c.carta_texto,carta_imagen_url=c.carta_imagen_url,ia_activa=c.ia_activa
 where id=new.id;
 for v in select value from jsonb_array_elements(t.categorias) loop
  nuevo=gen_random_uuid();mapa=mapa||jsonb_build_object(v->>'id',nuevo);
  insert into gestlok_chat_private.categorias(id,tenant_id,sucursal_id,nombre,orden,activa) values(nuevo,new.tenant_id,new.id,v->>'nombre',(v->>'orden')::integer,(v->>'activa')::boolean);
 end loop;
 for v in select value from jsonb_array_elements(t.productos) loop
  mapa=mapa||jsonb_build_object(v->>'id',gen_random_uuid());
 end loop;
 for v in select value from jsonb_array_elements(t.productos) loop
  opts=(v->'opciones')::text;rules=(v->'reglas')::text;
  for k,val in select key,value from jsonb_each_text(mapa) loop
   opts=replace(opts,k,val);rules=replace(rules,k,val);
  end loop;
  insert into gestlok_chat_private.productos(id,tenant_id,sucursal_id,categoria_id,nombre,descripcion,precio,activo,disponible,orden,opciones,reglas)
  values((mapa->>(v->>'id'))::uuid,new.tenant_id,new.id,(mapa->>(v->>'categoria_id'))::uuid,v->>'nombre',v->>'descripcion',(v->>'precio')::numeric,(v->>'activo')::boolean,case when raiz is not null then true else (v->>'disponible')::boolean end,(v->>'orden')::integer,opts::jsonb,rules::jsonb);
 end loop;
 insert into gestlok_chat_private.wai_carta_paginas(sucursal_id,clave,titulo,imagen_url,orden,categorias,detalle_clave,detalle_grupo,productos_nombres,activa)
 select new.id,p.clave,p.titulo,p.imagen_url,p.orden,p.categorias,p.detalle_clave,p.detalle_grupo,p.productos_nombres,coalesce(p.activa,true) from jsonb_populate_recordset(null::gestlok_chat_private.wai_carta_paginas,t.paginas) p;
 if t.atencion is not null then
  a=jsonb_populate_record(null::gestlok_chat_private.wai_atencion_config,t.atencion);
  insert into gestlok_chat_private.wai_atencion_config(sucursal_id,pregunta,opciones,bienvenida_auto,pedidos,agente_activo,seguimiento_min,cierre_auto,cierre_min)
  values(new.id,a.pregunta,a.opciones,a.bienvenida_auto,a.pedidos,a.agente_activo,a.seguimiento_min,a.cierre_auto,a.cierre_min);
 end if;
 return new;
end $function$
;
revoke all on function gestlok_chat_private.wai_aplicar_plantilla_nueva() from public,anon,authenticated;

