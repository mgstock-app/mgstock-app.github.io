-- First-stage WhatsApp-native text menu, OFF by default per branch.
-- No legacy motor, no external menu link, no periodic catalog polling.
begin;
create table if not exists gestlok_chat_private.wai_v2_menu_whatsapp_config(
 sucursal_id uuid primary key references gestlok_chat_private.sucursales(id),
 activa boolean not null default false, actualizado_at timestamptz not null default clock_timestamp()
);
create table if not exists gestlok_chat_private.wai_v2_menu_whatsapp_cache(
 sucursal_id uuid primary key references gestlok_chat_private.sucursales(id),
 vence_at timestamptz not null, filas jsonb not null check(jsonb_typeof(filas)='array' and jsonb_array_length(filas)<=200 and octet_length(filas::text)<=65536)
);
alter table gestlok_chat_private.wai_v2_menu_whatsapp_config enable row level security;
alter table gestlok_chat_private.wai_v2_menu_whatsapp_cache enable row level security;
revoke all on gestlok_chat_private.wai_v2_menu_whatsapp_config,gestlok_chat_private.wai_v2_menu_whatsapp_cache from public,anon,authenticated;
alter table gestlok_chat_private.wai_v2_comercial_trabajos add column if not exists menu_consulta text check(length(menu_consulta)<=120);

create or replace function public.gestlok_chat_wai_v2_menu_whatsapp_config(p_sucursal uuid,p_activa boolean default null)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or coalesce(gestlok_chat_private.wai_portal_nivel(p_sucursal),'')<>'configurar'
 or not exists(select 1 from gestlok_chat_private.sucursales where id=p_sucursal and activa) then return null;end if;
 if p_activa is not null then
  insert into gestlok_chat_private.wai_v2_menu_whatsapp_config(sucursal_id,activa) values(p_sucursal,p_activa)
  on conflict(sucursal_id) do update set activa=excluded.activa,actualizado_at=clock_timestamp();
  delete from gestlok_chat_private.wai_v2_menu_whatsapp_cache where sucursal_id=p_sucursal;
 end if;
 return jsonb_build_object('activa',coalesce((select activa from gestlok_chat_private.wai_v2_menu_whatsapp_config where sucursal_id=p_sucursal),false));
end$$;
revoke all on function public.gestlok_chat_wai_v2_menu_whatsapp_config(uuid,boolean) from public,anon;
grant execute on function public.gestlok_chat_wai_v2_menu_whatsapp_config(uuid,boolean) to authenticated;

create or replace function gestlok_chat_private.wai_v2_menu_normalizar(p_texto text)
returns text language sql immutable set search_path='' as $$
 select btrim(regexp_replace(lower(translate(coalesce(p_texto,''),'áéíóúÁÉÍÓÚüÜñÑ','aeiouaeiouuunN')),'[^a-z0-9]+',' ','g'))
$$;
create or replace function gestlok_chat_private.wai_v2_menu_consulta(p_texto text,p_base text)
returns text language sql immutable set search_path='' as $$
 with n as(select gestlok_chat_private.wai_v2_menu_normalizar(p_texto) t)
 select case when p_base='pedido' or p_base='silencio' or t~'(^| )(humano|persona|gerente|operador|reclamo|problema|queja|ayuda|error|cancelar|devolver|reembolso|no puedo|no funciona|no me deja|ya pague|ya pedi|ya compre|mi pedido|seguimiento|comprobante|cuando llega|cuanto tarda)( |$)' then null
  when p_base='enlace_web' then 'inicio'
  when t~'^(hola )?(1|menu|carta|precios|ver carta|ver menu|ver precios|mostrar carta|mostrar menu)$' then 'carta'
  when t~'^(hola )?(2|promos|promociones|ver promos|ver promociones|que promos tienen|que promociones tienen)$' then 'promos'
  when t~'^(empanadas|pizzas|bebidas|postres|adicionales|pizzas family 8 porciones|pizzas indi|promos individuales|promos para compartir)$' then 'categoria '||t
  when t~'^categoria [a-z0-9 ]{1,90}$' then t else null end from n
$$;
create or replace function gestlok_chat_private.wai_v2_menu_habilitado(p_sucursal uuid)
returns boolean language sql volatile set search_path='' as $$
 select coalesce((select m.activa and s.activa and l.activo and l.hasta>clock_timestamp() and a.agente_activo
 from gestlok_chat_private.wai_v2_menu_whatsapp_config m
 join gestlok_chat_private.sucursales s on s.id=m.sucursal_id
 join gestlok_chat_private.wai_v2_comercial_locales l on l.sucursal_id=s.id
 join gestlok_chat_private.wai_atencion_config a on a.sucursal_id=s.id
 where m.sucursal_id=p_sucursal),false) and gestlok_chat_private.wai_v2_comercial_epoca() is not null
$$;
create or replace function gestlok_chat_private.wai_v2_menu_filas_snapshot(p_sucursal uuid)
returns jsonb language plpgsql volatile set search_path='' as $$
declare result jsonb;n int;
begin
 if not gestlok_chat_private.wai_v2_menu_habilitado(p_sucursal) then return null;end if;
 select filas into result from gestlok_chat_private.wai_v2_menu_whatsapp_cache where sucursal_id=p_sucursal and vence_at>clock_timestamp();
 if found then return result;end if;
 -- Single refresh per branch; repeated customers reuse a bounded 60-second snapshot.
 perform pg_advisory_xact_lock(hashtextextended('wai-v2-menu:'||p_sucursal::text,0));
 select filas into result from gestlok_chat_private.wai_v2_menu_whatsapp_cache where sucursal_id=p_sucursal and vence_at>clock_timestamp();
 if found then return result;end if;
 if gestlok_chat_private.wai_menu_gestionado(p_sucursal) then
  select count(*),coalesce(jsonb_agg(to_jsonb(q) order by co,po,nombre),'[]'::jsonb) into n,result from(
   select left(f.categoria,90) categoria,f.categoria_orden co,f.orden po,left(f.nombre,90) nombre,f.precio,f.disponible
   from gestlok_chat_private.wai_menu_filas(p_sucursal) f
   left join gestlok_chat_private.productos p on p.id=f.producto_id and p.sucursal_id=p_sucursal
   where f.visible and (p.id is null or (p.activo and f.publicable and gestlok_chat_private.wai_autog_promo_visible(p_sucursal,p.reglas)))
   order by f.categoria_orden,f.orden,f.nombre limit 201) q;
 else
  select count(*),coalesce(jsonb_agg(to_jsonb(q) order by co,po,nombre),'[]'::jsonb) into n,result from(
   select left(c.nombre,90) categoria,c.orden co,p.orden po,left(p.nombre,90) nombre,p.precio,p.disponible
   from gestlok_chat_private.productos p join gestlok_chat_private.categorias c on c.id=p.categoria_id and c.sucursal_id=p.sucursal_id
   where p.sucursal_id=p_sucursal and p.activo and c.activa and gestlok_chat_private.wai_autog_promo_visible(p_sucursal,p.reglas)
   order by c.orden,p.orden,p.nombre limit 201)q;
 end if;
 if n>200 or octet_length(result::text)>65536 then return null;end if;
 insert into gestlok_chat_private.wai_v2_menu_whatsapp_cache(sucursal_id,vence_at,filas) values(p_sucursal,clock_timestamp()+interval '60 seconds',result)
 on conflict(sucursal_id) do update set vence_at=excluded.vence_at,filas=excluded.filas;
 return result;
end$$;
create or replace function gestlok_chat_private.wai_v2_menu_responder(p_sucursal uuid,p_consulta text)
returns jsonb language plpgsql volatile set search_path='' as $$
declare filas jsonb;txt text;linea text;r record;busqueda text;cant int:=0;nombre_local text;
begin
 if not gestlok_chat_private.wai_v2_menu_habilitado(p_sucursal) then return null;end if;
 if p_consulta='inicio' then
  return jsonb_build_object('texto','¡Hola! ¿Cómo podemos ayudarte?'||chr(10)||'1. Ver carta y precios'||chr(10)||'2. Ver promociones'||chr(10)||'Escribí PEDIDO para realizar tu pedido o PERSONA para hablar con nuestro equipo.');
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
revoke all on function gestlok_chat_private.wai_v2_menu_normalizar(text),gestlok_chat_private.wai_v2_menu_consulta(text,text),gestlok_chat_private.wai_v2_menu_habilitado(uuid),gestlok_chat_private.wai_v2_menu_filas_snapshot(uuid),gestlok_chat_private.wai_v2_menu_responder(uuid,text) from public,anon,authenticated;
create or replace function gestlok_chat_private.wai_v2_business_recibir(
 p_sucursal uuid,p_linea uuid,p_equipo uuid,p_instancia uuid,p_generacion uuid,p_token text,
 p_evento text,p_contacto text,p_texto text,p_fecha timestamptz)
returns jsonb language plpgsql volatile set search_path='' as $$
declare k text;c gestlok_chat_private.wai_v2_contactos%rowtype;tipo text;consulta text;conf jsonb;eg uuid;el uuid;n int;ahora timestamptz:=clock_timestamp();
begin
 if p_evento is null or p_evento!~'^[a-f0-9]{64}$' or p_contacto is null or p_contacto!~'^[1-9][0-9]{7,14}$' or p_texto is null or octet_length(p_texto) not between 1 and 4096 or p_fecha is null or p_fecha<ahora-interval '120 seconds' or p_fecha>ahora+interval '10 seconds' then return null;end if;
 if not gestlok_chat_private.wai_v2_comercial_autorizar(p_sucursal,p_linea,p_equipo,p_instancia,p_generacion,p_token) then return null;end if;
 if gestlok_chat_private.wai_v2_excluido(p_sucursal,p_contacto) then return jsonb_build_object('estado','excluido');end if;
 k:=gestlok_chat_private.whatsapp_exclusion_key('+'||p_contacto);
 insert into gestlok_chat_private.wai_v2_comercial_eventos(sucursal_id,tipo,evento,generacion) values(p_sucursal,'entrada',p_evento,p_generacion) on conflict do nothing;
 get diagnostics n=row_count;if n<>1 then return jsonb_build_object('estado','duplicado');end if;
 insert into gestlok_chat_private.wai_v2_contactos(sucursal_id,clave,telefono,ultimo_contacto_at) values(p_sucursal,k,p_contacto,ahora)
 on conflict(sucursal_id,clave) do update set telefono=excluded.telefono,ultimo_contacto_at=excluded.ultimo_contacto_at,actualizado_at=ahora returning * into c;
 insert into gestlok_chat_private.wai_v2_entradas values(p_sucursal,k,p_evento,p_texto,p_fecha);
 tipo:=gestlok_chat_private.wai_v2_business_intent(p_texto);
 if c.manual then
  if tipo<>'silencio' then update gestlok_chat_private.wai_v2_contactos set pendiente=true where sucursal_id=p_sucursal and clave=k;end if;
  return jsonb_build_object('estado','humano');
 end if;
 if tipo='silencio' or(tipo='pedido' and c.pedido_at>ahora-interval '30 seconds') or(tipo='enlace_web' and c.bienvenida_at>ahora-interval '24 hours') then return jsonb_build_object('estado','sin_respuesta');end if;
 consulta:=gestlok_chat_private.wai_v2_menu_consulta(p_texto,tipo);
 if consulta is not null and gestlok_chat_private.wai_v2_menu_habilitado(p_sucursal) then
  conf:=gestlok_chat_private.wai_v2_menu_responder(p_sucursal,consulta);tipo:='texto';
 else
  consulta:=null;if tipo in ('pedido','enlace_web') then conf:=gestlok_chat_private.wai_v2_config_real(p_sucursal,tipo);end if;
 end if;
 if conf is null then update gestlok_chat_private.wai_v2_contactos set manual=true,pendiente=true where sucursal_id=p_sucursal and clave=k;return jsonb_build_object('estado','humano');end if;
 select epoca into eg from gestlok_chat_private.wai_v2_comercial_global where id;
 select epoca into el from gestlok_chat_private.wai_v2_comercial_locales where sucursal_id=p_sucursal;
 insert into gestlok_chat_private.wai_v2_comercial_trabajos(sucursal_id,evento,tipo,destino,texto,epoca_global,epoca_local,vence_at,menu_consulta) values(p_sucursal,p_evento,tipo,p_contacto,conf->>'texto',eg,el,ahora+interval '5 minutes',consulta) on conflict do nothing;
 update gestlok_chat_private.wai_v2_contactos set bienvenida_at=ahora,pedido_at=case when tipo='pedido' then ahora else pedido_at end where sucursal_id=p_sucursal and clave=k;
 return jsonb_build_object('estado','admitido','tipo',tipo);
end$$;
create or replace function gestlok_chat_private.wai_v2_business_operacion(p_sucursal uuid,p_linea uuid,p_equipo uuid,p_instancia uuid,p_generacion uuid,p_token text,p_operacion text,p_datos jsonb)
returns jsonb language plpgsql volatile set search_path='' as $$
declare t gestlok_chat_private.wai_v2_comercial_trabajos%rowtype;c gestlok_chat_private.wai_v2_contactos%rowtype;eg uuid;el uuid;pet uuid;validar boolean;
begin
 if p_operacion='tomar' then
  if coalesce(p_datos->>'peticion','')!~'^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$' or p_datos<>jsonb_build_object('peticion',p_datos->>'peticion') then return null;end if;
  if not gestlok_chat_private.wai_v2_comercial_autorizar(p_sucursal,p_linea,p_equipo,p_instancia,p_generacion,p_token) then return null;end if;
  select epoca into eg from gestlok_chat_private.wai_v2_comercial_global where id;select epoca into el from gestlok_chat_private.wai_v2_comercial_locales where sucursal_id=p_sucursal;
  pet:=(p_datos->>'peticion')::uuid;
  if exists(select 1 from gestlok_chat_private.wai_v2_comercial_trabajos where sucursal_id=p_sucursal and peticion=pet) then return jsonb_build_object('estado','peticion_repetida');end if;
  select * into t from gestlok_chat_private.wai_v2_comercial_trabajos where sucursal_id=p_sucursal and estado='pendiente' and epoca_global=eg and epoca_local=el and vence_at>clock_timestamp() order by creado_at,trabajo_id limit 1 for update skip locked;
  if not found then return jsonb_build_object('estado','sin_trabajo');end if;
  select * into c from gestlok_chat_private.wai_v2_contactos where sucursal_id=p_sucursal and clave=gestlok_chat_private.whatsapp_exclusion_key('+'||t.destino) for share;
  validar:=found and not gestlok_chat_private.wai_v2_excluido(p_sucursal,t.destino);
  if t.menu_consulta is not null then validar:=validar and not c.manual and (gestlok_chat_private.wai_v2_menu_responder(p_sucursal,t.menu_consulta)->>'texto') is not distinct from t.texto;
  elsif t.tipo in ('pedido','enlace_web') then validar:=validar and not c.manual and (gestlok_chat_private.wai_v2_config_real(p_sucursal,t.tipo)->>'texto') is not distinct from t.texto;
  elsif t.tipo='publicidad' then validar:=validar and c.publicidad_consentimiento_at is not null and exists(select 1 from gestlok_chat_private.wai_publicidad_config a where a.sucursal_id=p_sucursal and a.version=t.config_version and a.modo in ('publicidad','ambos') and ((t.media is null and a.imagen_url='' and a.texto=t.texto) or (t.media is not null and a.imagen_url=t.media->>'url' and a.texto=t.media->>'caption' and gestlok_chat_private.wai_publicidad_imagen_valida(p_sucursal,a.imagen_url))));end if;
  if validar is distinct from true then
   update gestlok_chat_private.wai_v2_comercial_trabajos set estado='cancelado',equipo_id=p_equipo,instancia=p_instancia,generacion=p_generacion,reserva=gen_random_uuid(),peticion=gen_random_uuid(),resultado_at=clock_timestamp() where sucursal_id=p_sucursal and trabajo_id=t.trabajo_id;
   return jsonb_build_object('estado','sin_trabajo','mas',exists(select 1 from gestlok_chat_private.wai_v2_comercial_trabajos where sucursal_id=p_sucursal and estado='pendiente' and epoca_global=eg and epoca_local=el and vence_at>clock_timestamp()));
  end if;
  -- Claim the exact checked row, not a second queue selection that could race.
  begin
   update gestlok_chat_private.wai_v2_comercial_trabajos set estado='reservado',equipo_id=p_equipo,instancia=p_instancia,generacion=p_generacion,reserva=gen_random_uuid(),peticion=pet where sucursal_id=p_sucursal and trabajo_id=t.trabajo_id and estado='pendiente' and vence_at>clock_timestamp() returning * into t;
   if not found then return jsonb_build_object('estado','sin_trabajo');end if;
  exception when unique_violation then return jsonb_build_object('estado','peticion_repetida');end;
  return jsonb_build_object('estado','reservado','trabajo_id',t.trabajo_id,'reserva',t.reserva,'tipo',t.tipo,'destino',t.destino,'texto',t.texto,'media',t.media,'mas',exists(select 1 from gestlok_chat_private.wai_v2_comercial_trabajos where sucursal_id=p_sucursal and estado='pendiente' and epoca_global=eg and epoca_local=el and vence_at>clock_timestamp()));
 end if;
 if p_operacion not in ('resultado','entrega') then return null;end if;
 return gestlok_chat_private.wai_v2_comercial_operacion(p_sucursal,p_linea,p_equipo,p_instancia,p_generacion,p_token,p_operacion,p_datos);
end$$;
commit;
