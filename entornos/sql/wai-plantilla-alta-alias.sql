-- Corregir la referencia ambigua al buscar la plantilla de una empresa nueva.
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
   select src.id into origen from gestlok_chat_private.sucursales src where src.tenant_id=raiz
    and exists(select 1 from gestlok_chat_private.productos p where p.sucursal_id=src.id and p.tenant_id=src.tenant_id)
    order by src.activa desc,src.id limit 1;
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
