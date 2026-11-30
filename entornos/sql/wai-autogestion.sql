-- GESTLOK WAI general. Opt-in local configuration; no change of any existing value,
-- subscription, WhatsApp credential or live conversation. All operations scoped to
-- the authorized local, and existing engine IDs/history remain intact.
begin;
create table if not exists gestlok_chat_private.wai_autogestion (
 sucursal_id uuid primary key references gestlok_chat_private.sucursales(id),
 version integer not null default 0, config jsonb not null default '{}'::jsonb
);
create table if not exists gestlok_chat_private.wai_autogestion_historial (
 sucursal_id uuid not null references gestlok_chat_private.sucursales(id),
 version integer not null, config jsonb not null, creado_at timestamptz not null default clock_timestamp(),
 primary key(sucursal_id,version)
);
alter table gestlok_chat_private.wai_autogestion enable row level security;
alter table gestlok_chat_private.wai_autogestion_historial enable row level security;
revoke all on gestlok_chat_private.wai_autogestion,gestlok_chat_private.wai_autogestion_historial from public,anon,authenticated;

create or replace function gestlok_chat_private.wai_autog_config(s uuid)
returns jsonb language sql stable set search_path='' as $$
 select coalesce((select config from gestlok_chat_private.wai_autogestion where sucursal_id=s),'{}'::jsonb)
$$;
create or replace function gestlok_chat_private.wai_autog_default(s uuid)
returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('pregunta','¡Hola! ¿En qué podemos ayudarte?','opciones',
  jsonb_build_array(jsonb_build_object('id','catalogo','label',case when jsonb_array_length(gestlok_chat_private.wai_menu_paginas(s))>0 then 'Ver carta con fotos' else 'Ver productos o servicios' end),
  jsonb_build_object('id','horario','label','Horarios y ubicación'))
  ||case when (gestlok_chat_private.wai_atencion_ajustes(s)->>'pedidos')::boolean then '[{"id":"pedido","label":"Hacer un pedido"}]'::jsonb else '[]'::jsonb end
  ||'[{"id":"humano","label":"Hablar con una persona"}]'::jsonb)
$$;
create or replace function gestlok_chat_private.wai_autog_inicio(s uuid)
returns jsonb language plpgsql stable set search_path='' as $$
declare d jsonb:=gestlok_chat_private.wai_autog_config(s)->'inicio'; opts jsonb;
begin
 if d is null or jsonb_typeof(d)='null' then return gestlok_chat_private.wai_autog_default(s);end if;
 select coalesce(jsonb_agg(v order by ord),'[]') into opts from jsonb_array_elements(d->'opciones') with ordinality o(v,ord)
 where (v->>'id'<>'pedido' or (gestlok_chat_private.wai_atencion_ajustes(s)->>'pedidos')::boolean)
 and (v->>'id' not like 'carta_%' or exists(select 1 from jsonb_array_elements(gestlok_chat_private.wai_menu_paginas(s)) p where p->>'id'=v->>'id'));
 if jsonb_array_length(opts)<2 then return gestlok_chat_private.wai_autog_default(s);end if;
 return jsonb_build_object('pregunta',d->>'pregunta','opciones',opts);
end$$;
create or replace function gestlok_chat_private.wai_autog_validar(s uuid,d jsonb)
returns jsonb language plpgsql stable set search_path='' as $$
declare v jsonb; x jsonb; opt jsonb:='[]'; i jsonb; k text; fecha date; dias jsonb:='[]';
begin
 if jsonb_typeof(d) is distinct from 'object' or octet_length(d::text)>18000 or d-ARRAY['inicio','cierres','resena','mensajes','descuento','promos']<>'{}'::jsonb then raise exception 'Configuración inválida' using errcode='22023';end if;
 if d?'inicio' and jsonb_typeof(d->'inicio')<>'null' then
  i=d->'inicio';
  if jsonb_typeof(i) is distinct from 'object' or jsonb_typeof(i->'pregunta') is distinct from 'string' or length(btrim(i->>'pregunta')) not between 1 and 120 or jsonb_typeof(i->'opciones') is distinct from 'array' then raise exception 'Completá la bienvenida y sus opciones';end if;
  if jsonb_array_length(i->'opciones') not between 2 and 6 then raise exception 'Elegí entre 2 y 6 botones';end if;
  for v in select value from jsonb_array_elements(i->'opciones') loop
   if jsonb_typeof(v) is distinct from 'object' or jsonb_typeof(v->'id') is distinct from 'string' or jsonb_typeof(v->'label') is distinct from 'string' or length(btrim(v->>'label')) not between 1 and 60 then raise exception 'Opción inválida';end if;
   k=v->>'id';
   if k not in ('catalogo','horario','pedido','humano') and k !~ '^resp_[a-f0-9]{32}$' and not exists(select 1 from jsonb_array_elements(gestlok_chat_private.wai_menu_paginas(s)) p where p->>'id'=k) then raise exception 'Elegí una acción válida de este local';end if;
   if exists(select 1 from jsonb_array_elements(opt) a where a->>'id'=k or lower(btrim(a->>'label'))=lower(btrim(v->>'label'))) then raise exception 'No repitas acciones ni nombres';end if;
   x=jsonb_build_object('id',k,'label',btrim(v->>'label'));
   if k ~ '^resp_' then
    if jsonb_typeof(v->'respuesta') is distinct from 'string' or length(btrim(v->>'respuesta')) not between 1 and 400 then raise exception 'Completá la respuesta de cada botón personalizado';end if;
    x=x||jsonb_build_object('respuesta',btrim(v->>'respuesta'));
   end if;
   opt=opt||jsonb_build_array(x);
  end loop;
  d=jsonb_set(d,'{inicio}',jsonb_build_object('pregunta',btrim(i->>'pregunta'),'opciones',opt));
 end if;
 if d?'cierres' then
  if jsonb_typeof(d->'cierres') is distinct from 'array' or jsonb_array_length(d->'cierres')>60 then raise exception 'Hasta 60 días de cierre excepcional';end if;
  for v in select value from jsonb_array_elements(d->'cierres') loop
   if jsonb_typeof(v) is distinct from 'string' or (v#>>'{}') !~ '^20[0-9]{2}-[0-9]{2}-[0-9]{2}$' then raise exception 'Fecha inválida';end if;
   fecha=(v#>>'{}')::date;
   if not dias @> jsonb_build_array(to_char(fecha,'YYYY-MM-DD')) then dias=dias||jsonb_build_array(to_char(fecha,'YYYY-MM-DD'));end if;
  end loop;
  d=jsonb_set(d,'{cierres}',dias);
 end if;
 if d?'resena' and (jsonb_typeof(d->'resena') is distinct from 'string' or d->>'resena' not in ('confirmacion','entrega','desactivada')) then raise exception 'Momento de reseña inválido';end if;
 foreach k in array array['descuento','promos'] loop
  if d?k and jsonb_typeof(d->k) is distinct from 'boolean' then raise exception 'Configuración inválida';end if;
 end loop;
 if d?'mensajes' then
  if jsonb_typeof(d->'mensajes') is distinct from 'object' or (d->'mensajes')-ARRAY['confirmacion','listo','en_camino','entregado','cerrado','despedida','resena']<>'{}'::jsonb then raise exception 'Mensajes inválidos';end if;
  for k,v in select key,value from jsonb_each(d->'mensajes') loop
   if jsonb_typeof(v) is distinct from 'string' or length(v#>>'{}')>320 then raise exception 'Cada mensaje admite hasta 320 caracteres';end if;
  end loop;
 end if;
 return d;
end$$;
create or replace function public.gestlok_chat_wai_autogestion(p_sucursal uuid,p_accion text default 'ver',p_config jsonb default null,p_version integer default null,p_restaurar integer default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r gestlok_chat_private.wai_autogestion; d jsonb; n integer; historial jsonb;
begin
 if auth.uid() is null or not gestlok_chat_private.es_creadora_chat() or gestlok_chat_private.wai_portal_nivel(p_sucursal) is distinct from 'configurar' then raise exception 'Configuración exclusiva de la administradora' using errcode='42501';end if;
 if p_accion in ('guardar','restaurar') then
  insert into gestlok_chat_private.wai_autogestion(sucursal_id) values(p_sucursal) on conflict do nothing;
  select * into r from gestlok_chat_private.wai_autogestion where sucursal_id=p_sucursal for update;
  if p_version is distinct from r.version then raise exception 'La configuración cambió. Actualizá antes de guardar' using errcode='40001';end if;
  if p_accion='restaurar' then
   select config into d from gestlok_chat_private.wai_autogestion_historial where sucursal_id=p_sucursal and version=p_restaurar;
   if not found then raise exception 'Versión no disponible';end if;
  else d=p_config;end if;
  d=gestlok_chat_private.wai_autog_validar(p_sucursal,d);
  if d is distinct from r.config then
   insert into gestlok_chat_private.wai_autogestion_historial(sucursal_id,version,config) values(p_sucursal,r.version,r.config) on conflict do nothing;
   update gestlok_chat_private.wai_autogestion set config=d,version=r.version+1 where sucursal_id=p_sucursal;
   perform gestlok_chat_private.auditar(p_sucursal,'wai_autogestion',jsonb_build_object('accion',p_accion,'version',r.version+1));
  end if;
 elsif p_accion is distinct from 'ver' then raise exception 'Acción inválida';end if;
 select config,version into d,n from gestlok_chat_private.wai_autogestion where sucursal_id=p_sucursal;
 select coalesce(jsonb_agg(jsonb_build_object('version',x.version,'fecha',x.creado_at) order by x.version desc),'[]') into historial
 from (select version,creado_at from gestlok_chat_private.wai_autogestion_historial where sucursal_id=p_sucursal order by version desc limit 50) x;
 return jsonb_build_object('config',coalesce(d,'{}'),'version',coalesce(n,0),'inicio_actual',gestlok_chat_private.wai_autog_inicio(p_sucursal),
 'inicio_default',gestlok_chat_private.wai_autog_default(p_sucursal),'paginas',gestlok_chat_private.wai_menu_paginas(p_sucursal),'historial',historial);
end$$;
revoke all on function public.gestlok_chat_wai_autogestion(uuid,text,jsonb,integer,integer) from public,anon,authenticated;
grant execute on function public.gestlok_chat_wai_autogestion(uuid,text,jsonb,integer,integer) to authenticated;

-- Snapshot response in the original poll. Selecting a renamed or removed button
-- still follows the action the customer actually saw, not the current label.
create or replace function gestlok_chat_private.wai_autog_respuesta(p gestlok_chat_private.wai_pilotos,m gestlok_chat_private.wai_mensajes)
returns text language sql stable set search_path='' as $$
 select v->>'respuesta' from gestlok_chat_private.wai_mensajes o cross join lateral jsonb_array_elements(o.interaccion->'opciones') v
 where o.id::text=split_part(m.evento,':',2) and o.piloto_id=p.id and o.ciclo_id=m.ciclo_id and o.direccion='salida'
 and o.interaccion->>'tipo'='agente' and v->>'id'=split_part(m.evento,':',3) and v->>'id' ~ '^resp_[a-f0-9]{32}$'
 and length(v->>'respuesta') between 1 and 400
 limit 1
$$;
create or replace function gestlok_chat_private.wai_autog_mensaje(s uuid,k text,fallback text)
returns text language sql stable set search_path='' as $$
 select coalesce(nullif(btrim(gestlok_chat_private.wai_autog_config(s)->'mensajes'->>k),''),fallback)
$$;
-- Local exceptional closed days. Never modify the shared Chat calendar.
create or replace function gestlok_chat_private.wai_autog_horario(s gestlok_chat_private.sucursales)
returns jsonb language plpgsql stable set search_path='' as $$
declare base jsonb:=gestlok_chat_private.estado_atencion(s); dias jsonb:=coalesce(gestlok_chat_private.wai_autog_config(s.id)->'cierres','[]'); local_now timestamp:=clock_timestamp() at time zone 'America/Argentina/Buenos_Aires'; prox timestamp; cerrado boolean;
begin
 if jsonb_array_length(dias)=0 then return base;end if;
 cerrado=dias @> jsonb_build_array(to_char(local_now,'YYYY-MM-DD'));
 if not cerrado and not coalesce((base->>'habilitado')::boolean,false) then return base;end if;
 select min(d.dia::date+(slot->>'inicio')::time) into prox from generate_series(local_now::date,local_now::date+67,interval '1 day') d(dia)
 cross join jsonb_array_elements(s.turnos_chat) slot
 where extract(isodow from d.dia)::smallint=any(s.dias_apertura) and d.dia::date+(slot->>'inicio')::time>local_now
 and not dias @> jsonb_build_array(to_char(d.dia,'YYYY-MM-DD'));
 return base||jsonb_build_object('habilitado',true,'abierto',not cerrado and coalesce((base->>'abierto')::boolean,false),
 'proxima_apertura',prox at time zone 'America/Argentina/Buenos_Aires','proximo_texto',case when prox::date=local_now::date then 'hoy a las ' when prox::date=local_now::date+1 then 'mañana a las ' else to_char(prox,'DD/MM')||' a las ' end||to_char(prox,'HH24:MI'));
end$$;

-- Review policy is snapshotted when the manager accepts an order.
alter table gestlok_chat_private.wai_pedidos add column if not exists wai_resena_momento text;
create or replace function gestlok_chat_private.wai_autog_resena_pedido()
returns trigger language plpgsql set search_path='' as $$
declare s uuid;
begin
 select sucursal_id into s from gestlok_chat_private.wai_pilotos where id=new.piloto_id;
 new.wai_resena_momento=coalesce(gestlok_chat_private.wai_autog_config(s)->>'resena','confirmacion');
 if new.wai_resena_momento='desactivada' then new.resena_enlace=null;end if;
 return new;
end$$;
drop trigger if exists wai_autog_resena_pedido on gestlok_chat_private.wai_pedidos;
create trigger wai_autog_resena_pedido before insert on gestlok_chat_private.wai_pedidos for each row execute function gestlok_chat_private.wai_autog_resena_pedido();

-- Aggregated operational metrics, not payment settlement. No other tenant data.
create or replace function public.gestlok_chat_wai_estadisticas(p_sucursal uuid,p_dias integer default 30)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare desde timestamptz; r jsonb; c bigint; productos jsonb;
begin
 if auth.uid() is null or not gestlok_chat_private.es_creadora_chat() or gestlok_chat_private.wai_portal_nivel(p_sucursal) is distinct from 'configurar' then raise exception 'Sin permiso' using errcode='42501';end if;
 if p_dias not in (7,30,90) or p_dias is null then raise exception 'Período inválido';end if;
 desde=((clock_timestamp() at time zone 'America/Argentina/Buenos_Aires')::date-(p_dias-1))::timestamp at time zone 'America/Argentina/Buenos_Aires';
 select jsonb_build_object('pedidos',count(*),'entregados',count(*) filter(where o.estado='entregado'),
  'importe',coalesce(sum(case when jsonb_typeof(o.ficha->'total')='number' then (o.ficha->>'total')::numeric else 0 end),0),
  'sin_importe',count(*) filter(where jsonb_typeof(o.ficha->'total') is distinct from 'number'),
  'retiro',count(*) filter(where o.modalidad='retiro'),'delivery',count(*) filter(where o.modalidad='delivery'),
  'reclamos',count(*) filter(where o.valoracion='problema'))
 into r from gestlok_chat_private.wai_pedidos o join gestlok_chat_private.wai_pilotos p on p.id=o.piloto_id
 where p.sucursal_id=p_sucursal and o.creado_at>=desde;
 select count(*) into c from gestlok_chat_private.wai_ciclos x join gestlok_chat_private.wai_pilotos p on p.id=x.hilo_id where p.sucursal_id=p_sucursal and x.inicio_at>=desde;
 select coalesce(jsonb_agg(jsonb_build_object('nombre',x.nombre,'cantidad',x.n) order by x.n desc,x.nombre),'[]') into productos
 from (select l->>'producto' as nombre,count(*) as n from gestlok_chat_private.wai_pedidos o join gestlok_chat_private.wai_pilotos p on p.id=o.piloto_id
 cross join lateral jsonb_array_elements(case when jsonb_typeof(o.ficha->'carrito')='array' then o.ficha->'carrito' else '[]'::jsonb end) l
 where p.sucursal_id=p_sucursal and o.creado_at>=desde and nullif(l->>'producto','') is not null group by l->>'producto' order by n desc,nombre limit 10) x;
 return r||jsonb_build_object('conversaciones',c,'productos',productos,'dias',p_dias);
end$$;
revoke all on function public.gestlok_chat_wai_estadisticas(uuid,integer) from public,anon,authenticated;
grant execute on function public.gestlok_chat_wai_estadisticas(uuid,integer) to authenticated;
revoke all on function gestlok_chat_private.wai_autog_config(uuid),gestlok_chat_private.wai_autog_default(uuid),gestlok_chat_private.wai_autog_inicio(uuid),gestlok_chat_private.wai_autog_validar(uuid,jsonb),gestlok_chat_private.wai_autog_respuesta(gestlok_chat_private.wai_pilotos,gestlok_chat_private.wai_mensajes),gestlok_chat_private.wai_autog_mensaje(uuid,text,text),gestlok_chat_private.wai_autog_horario(gestlok_chat_private.sucursales),gestlok_chat_private.wai_autog_resena_pedido() from public,anon,authenticated;

-- WAI configuration is reserved for the platform administrator. Only the
-- published commerce's operational permissions (stock, exclusions, messages,
-- orders, pairing and signals) remain available to the local user.
create or replace function gestlok_chat_private.wai_autog_es_local(s uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from gestlok_chat_private.local_accounts a where a.sucursal_id=s and a.plan='wai')
 or exists(select 1 from gestlok_chat_private.sucursales l join gestlok_chat_private.whatsapp_premium_habilitaciones h on h.tenant_id=l.tenant_id and h.local_id=l.local_id where l.id=s)
$$;
revoke all on function gestlok_chat_private.wai_autog_es_local(uuid) from public,anon,authenticated;

-- Explicit local opt-in for scheduled promotions and cash discounts. Existing
-- local prices and existing cash rules are never activated by the migration.
create or replace function gestlok_chat_private.wai_autog_reglas_ok(s uuid,r jsonb)
returns boolean language sql stable set search_path='' as $$
 select coalesce((r-'compartir')='{}'::jsonb,false) or
 (coalesce((gestlok_chat_private.wai_autog_config(s)->>'promos')::boolean,false)
 and coalesce(r-ARRAY['compartir','cuando','nombre','aviso','exclusiva','solo_efectivo','sin_descuento']='{}'::jsonb,false)
 and (not (r?'cuando') or gestlok_chat_private.regla_vigente(r,clock_timestamp())))
$$;
create or replace function gestlok_chat_private.wai_autog_promo_visible(s uuid,r jsonb)
returns boolean language sql stable set search_path='' as $$
 select (not (r?'cuando') or gestlok_chat_private.wai_autog_reglas_ok(s,r))
 and (not coalesce((gestlok_chat_private.wai_autog_config(s)->>'promos')::boolean,false)
 or coalesce((r->>'exclusiva')::boolean,false)
 or not exists(select 1 from gestlok_chat_private.productos pr join gestlok_chat_private.categorias c on c.id=pr.categoria_id
 where pr.sucursal_id=s and pr.activo and pr.disponible and c.activa and coalesce((pr.reglas->>'exclusiva')::boolean,false)
 and gestlok_chat_private.wai_autog_reglas_ok(s,pr.reglas)))
$$;
create or replace function gestlok_chat_private.wai_autog_pagos(s gestlok_chat_private.sucursales,f jsonb)
returns text[] language sql stable set search_path='' as $$
 select case when coalesce((gestlok_chat_private.wai_autog_config(s.id)->>'promos')::boolean,false)
 and exists(select 1 from jsonb_array_elements(gestlok_chat_private.wai_carrito_lineas(f)) l join gestlok_chat_private.productos p on p.id::text=l->>'producto_id' and p.sucursal_id=s.id where coalesce((p.reglas->>'solo_efectivo')::boolean,false))
 then array(select x from unnest(gestlok_chat_private.wai_pagos_ids(s,f->>'modalidad')) x where x='efectivo')
 else gestlok_chat_private.wai_pagos_ids(s,f->>'modalidad') end
$$;
create or replace function gestlok_chat_private.wai_autog_descuento(s gestlok_chat_private.sucursales,f jsonb)
returns numeric language sql stable set search_path='' as $$
 select case when coalesce((gestlok_chat_private.wai_autog_config(s.id)->>'descuento')::boolean,false)
 and f->>'pago'='efectivo' and (s.descuento_efectivo_entrega='ambas' or s.descuento_efectivo_entrega=case when f->>'modalidad'='delivery' then 'envio' else 'retiro' end)
 then round(coalesce((select sum(gestlok_chat_private.wai_carrito_subtotal(jsonb_build_object('carrito',jsonb_build_array(l)))) from jsonb_array_elements(gestlok_chat_private.wai_carrito_lineas(f)) l join gestlok_chat_private.productos p on p.id::text=l->>'producto_id' and p.sucursal_id=s.id where not coalesce((p.reglas->>'sin_descuento')::boolean,false)),0)*s.descuento_efectivo_pct/100,2)
 else 0 end
$$;
create or replace function gestlok_chat_private.wai_autog_total_vigente(s gestlok_chat_private.sucursales,f jsonb)
returns boolean language sql stable set search_path='' as $$
 select not coalesce(f?'descuento_wai',false) or (coalesce((f->>'descuento_wai')::numeric,-1)=gestlok_chat_private.wai_autog_descuento(s,f)
 and (f->>'total')::numeric=gestlok_chat_private.wai_carrito_subtotal(f)+(f->>'envio')::numeric-(f->>'descuento_wai')::numeric)
$$;
revoke all on function gestlok_chat_private.wai_autog_reglas_ok(uuid,jsonb),gestlok_chat_private.wai_autog_promo_visible(uuid,jsonb),gestlok_chat_private.wai_autog_pagos(gestlok_chat_private.sucursales,jsonb),gestlok_chat_private.wai_autog_descuento(gestlok_chat_private.sucursales,jsonb),gestlok_chat_private.wai_autog_total_vigente(gestlok_chat_private.sucursales,jsonb) from public,anon,authenticated;

-- Small explicit patches of the installed functions (the previous release
-- added photos, navigation and custom payment IDs). Do not replace those fixes.
create or replace function gestlok_chat_private.wai_autog_patch(sig text,old text,new text,expected integer default 1)
returns void language plpgsql set search_path='' as $$
declare d text; n int;
begin
 d=pg_get_functiondef(sig::regprocedure);
 if strpos(d,new)>0 then return;end if;
 n=(length(d)-length(replace(d,old,'')))/length(old);
 if n<>expected then raise exception 'Revisar la versión del motor: % (% coincidencias)',sig,n;end if;
 execute replace(d,old,new);
end$$;
revoke all on function gestlok_chat_private.wai_autog_patch(text,text,text,integer) from public,anon,authenticated;
do $patch$
declare sig text; d text; a text; b text; n int;
begin
 -- Authority at the database, not just hidden tabs.
 foreach sig in array array['public.gestlok_chat_wai_atencion_config(uuid,jsonb)','public.gestlok_chat_wai_carta_editor(uuid,jsonb)'] loop
  d=pg_get_functiondef(sig::regprocedure);
  if strpos(d,'Configuración exclusiva de administración')=0 then
   a='begin'||chr(10);
   if strpos(d,a)=0 then raise exception 'Revisar permisos: %',sig;end if;
   execute overlay(d placing a||' if auth.uid() is null or not gestlok_chat_private.es_creadora_chat() or gestlok_chat_private.wai_portal_nivel(p_sucursal) is distinct from ''configurar'' then raise exception ''Configuración exclusiva de administración'' using errcode=''42501'';end if;'||chr(10) from strpos(d,a) for length(a));
  end if;
 end loop;
 -- The same catalog/settings are shared with Chat web in WAI-enabled stores.
 -- Do not touch Chat-only merchants or the operational RPCs.
 foreach sig in array array['public.gestlok_chat_panel_categoria_guardar(uuid,uuid,text,integer,boolean)','public.gestlok_chat_panel_producto_guardar(uuid,jsonb)','public.gestlok_chat_panel_config_guardar(uuid,jsonb,integer)','public.gestlok_chat_panel_config(uuid)','public.gestlok_chat_panel_push_promociones(uuid,boolean,text)','public.gestlok_chat_panel_whatsapp_guardar(uuid,text,integer)'] loop
  d=pg_get_functiondef(sig::regprocedure);
  if strpos(d,'wai_autog_es_local(p_sucursal)')=0 then
   a='begin'||chr(10);
   if strpos(d,a)=0 then raise exception 'Revisar permisos: %',sig;end if;
   execute overlay(d placing a||' if gestlok_chat_private.wai_autog_es_local(p_sucursal) and not gestlok_chat_private.es_creadora_chat() then raise exception ''Configuración WAI exclusiva de administración'' using errcode=''42501'';end if;'||chr(10) from strpos(d,a) for length(a));
  end if;
 end loop;
 -- Preparation time is a per-local setting; expose it only to administration.
 perform gestlok_chat_private.wai_autog_patch('public.gestlok_chat_panel_config(uuid)',$s$'wai_medios_pago', jsonb_build_object$s$,$s$'demora_retiro',s.demora_retiro,'demora_envio',s.demora_envio,
    'wai_medios_pago', jsonb_build_object$s$);
 perform gestlok_chat_private.wai_autog_patch('public.gestlok_chat_panel_config_guardar(uuid,jsonb,integer)',$s$activa = coalesce((p_config->>'activa')::boolean, activa),$s$,$s$demora_retiro = case when gestlok_chat_private.es_creadora_chat() and gestlok_chat_private.wai_autog_es_local(p_sucursal) then coalesce(left(btrim(p_config->>'demora_retiro'),80),demora_retiro) else demora_retiro end,
    demora_envio = case when gestlok_chat_private.es_creadora_chat() and gestlok_chat_private.wai_autog_es_local(p_sucursal) then coalesce(left(btrim(p_config->>'demora_envio'),80),demora_envio) else demora_envio end,
    activa = coalesce((p_config->>'activa')::boolean, activa),$s$);
 -- A photographed or mapped price must use the existing atomic price/photo editor.
 perform gestlok_chat_private.wai_autog_patch('public.gestlok_chat_panel_producto_guardar(uuid,jsonb)',$s$    update gestlok_chat_private.productos set categoria_id = v_cat, nombre = btrim(p_producto->>'nombre'),$s$,$s$    if gestlok_chat_private.wai_autog_es_local(p_sucursal) and exists(
      select 1 from gestlok_chat_private.productos pr left join gestlok_chat_private.categorias k on k.id=pr.categoria_id
      where pr.id=(p_producto->>'id')::uuid and pr.sucursal_id=s.id and pr.precio is distinct from round(v_precio,2)
       and (exists(select 1 from gestlok_chat_private.wai_menu_filas(s.id) f where f.producto_id=pr.id and f.visible)
        or exists(select 1 from gestlok_chat_private.wai_carta_paginas w where w.sucursal_id=s.id and w.activa and k.nombre=any(w.categorias) and (cardinality(w.productos_nombres)=0 or pr.nombre=any(w.productos_nombres)))))
      then raise exception 'Para modificar este precio usá Precios y carta: así se actualiza la foto asociada junto con el importe';end if;
    if gestlok_chat_private.wai_autog_es_local(p_sucursal) and exists(
      select 1 from gestlok_chat_private.productos pr where pr.id=(p_producto->>'id')::uuid and pr.sucursal_id=s.id and pr.nombre is distinct from btrim(p_producto->>'nombre')
       and exists(select 1 from gestlok_chat_private.wai_menu_filas(s.id) f where f.producto_id=pr.id))
      then raise exception 'Para cambiar el nombre visible de un producto vinculado usá Menú, sin perder su precio ni stock';end if;
    update gestlok_chat_private.productos set categoria_id = v_cat, nombre = btrim(p_producto->>'nombre'),$s$);
 -- Preserve page references for a local catalog category or unlinked product rename.
 perform gestlok_chat_private.wai_autog_patch('public.gestlok_chat_panel_categoria_guardar(uuid,uuid,text,integer,boolean)',$s$    update gestlok_chat_private.categorias set nombre = btrim(p_nombre),$s$,$s$    if gestlok_chat_private.wai_autog_es_local(p_sucursal) then
      update gestlok_chat_private.wai_carta_paginas w set categorias=array_replace(w.categorias,c.nombre,btrim(p_nombre)),editada_at=now()
      from gestlok_chat_private.categorias c where c.id=p_id and c.sucursal_id=s.id and w.sucursal_id=s.id and c.nombre is distinct from btrim(p_nombre) and c.nombre=any(w.categorias);
    end if;
    update gestlok_chat_private.categorias set nombre = btrim(p_nombre),$s$);
 perform gestlok_chat_private.wai_autog_patch('public.gestlok_chat_panel_producto_guardar(uuid,jsonb)',$s$  perform gestlok_chat_private.auditar(s.id, 'producto_guardar',$s$,$s$  if gestlok_chat_private.wai_autog_es_local(s.id) and v_antes is not null and v_antes->>'nombre' is distinct from btrim(p_producto->>'nombre') then
    update gestlok_chat_private.wai_carta_paginas set productos_nombres=array_replace(productos_nombres,v_antes->>'nombre',btrim(p_producto->>'nombre')),editada_at=now()
      where sucursal_id=s.id and (v_antes->>'nombre')=any(productos_nombres);
  end if;
  perform gestlok_chat_private.auditar(s.id, 'producto_guardar',$s$);
 -- Main assistant uses the configured actions; legacy defaults are identical.
 sig='gestlok_chat_private.wai_agente_tick(gestlok_chat_private.wai_pilotos)';
 d=pg_get_functiondef(sig::regprocedure);
 if strpos(d,'wai_autog_inicio(s.id)')=0 then
  a=$s$pregunta='¡Hola! ¿En qué podemos ayudarte?';
   opciones=jsonb_build_array(jsonb_build_object('id','catalogo','label',case when n_paginas>0 then 'Ver carta con fotos' else 'Ver productos o servicios' end),jsonb_build_object('id','horario','label','Horarios y ubicación'));
   if (c->>'pedidos')::boolean then opciones=opciones||'[{"id":"pedido","label":"Hacer un pedido"}]'::jsonb;end if;
   opciones=opciones||'[{"id":"humano","label":"Hablar con una persona"}]'::jsonb;$s$;
  b=$s$pregunta=gestlok_chat_private.wai_autog_inicio(s.id)->>'pregunta';
   opciones=gestlok_chat_private.wai_autog_inicio(s.id)->'opciones';$s$;
  if strpos(d,a)=0 then raise exception 'Revisar saludo WAI';end if;d=replace(d,a,b);
  a='select * into a from gestlok_chat_private.wai_atencion_hilos where hilo_id=a.hilo_id;';
  b=a||$s$
  -- Text history remains the original selected label; dispatch uses immutable action IDs.
  if m.evento like 'agente-voto:%:resp_%' and a.ficha is null then
   respuesta=gestlok_chat_private.wai_autog_respuesta(p,m);
   if respuesta is not null then
    if not gestlok_chat_private.wai_pedido_encolar(p.id,'agente:'||m.id,respuesta) then exit;end if;
    update gestlok_chat_private.wai_mensajes set agente_procesado_at=clock_timestamp() where id=m.id;
    continue;
   end if;
  end if;
  if m.evento like 'agente-voto:%' and exists(select 1 from gestlok_chat_private.wai_mensajes z
   where z.id::text=split_part(m.evento,':',2) and z.ciclo_id=m.ciclo_id and z.interaccion->>'personalizada'='true') then
   m.texto=case split_part(m.evento,':',3) when 'catalogo' then 'Ver carta' when 'horario' then 'Horarios y ubicación' when 'humano' then 'Hablar con una persona' when 'pedido' then 'Hacer un pedido' else m.texto end;
  end if;$s$;
  if strpos(d,a)=0 then raise exception 'Revisar despacho WAI';end if;d=replace(d,a,b);
  a=$s$elsif pregunta is not null then ok=gestlok_chat_private.wai_agente_poll(p,e,pregunta,opciones);$s$;
  b=a||$s$
   if ok and gestlok_chat_private.wai_autog_config(s.id)->'inicio' is not null and jsonb_typeof(gestlok_chat_private.wai_autog_config(s.id)->'inicio')='object'
      and pregunta=gestlok_chat_private.wai_autog_inicio(s.id)->>'pregunta' and opciones=gestlok_chat_private.wai_autog_inicio(s.id)->'opciones' then
    update gestlok_chat_private.wai_mensajes set interaccion=interaccion||'{"personalizada":true}'::jsonb where piloto_id=p.id and evento=e and direccion='salida' and estado='pendiente';
   end if;$s$;
  if strpos(d,a)=0 then raise exception 'Revisar opciones WAI';end if;execute replace(d,a,b);
 end if;
 -- Exception calendar only applies to WAI.
 perform gestlok_chat_private.wai_autog_patch('gestlok_chat_private.wai_fuera_horario(gestlok_chat_private.wai_pilotos,gestlok_chat_private.wai_mensajes)','v=gestlok_chat_private.estado_atencion(s);','v=gestlok_chat_private.wai_autog_horario(s);');
 sig='public.gestlok_chat_wai_pedido(uuid,uuid,text,uuid,text,integer,uuid)';
 perform gestlok_chat_private.wai_autog_patch(sig,'gestlok_chat_private.estado_atencion(s)','gestlok_chat_private.wai_autog_horario(s)',2);
 perform gestlok_chat_private.wai_autog_patch('gestlok_chat_private.wai_fuera_horario(gestlok_chat_private.wai_pilotos,gestlok_chat_private.wai_mensajes)',$s$if not gestlok_chat_private.wai_pedido_encolar(p.id,e||':aviso',texto)$s$,$s$texto=left(texto||coalesce(chr(10)||nullif(gestlok_chat_private.wai_autog_mensaje(s.id,'cerrado',''),''),''),1000);
   if not gestlok_chat_private.wai_pedido_encolar(p.id,e||':aviso',texto)$s$);
 perform gestlok_chat_private.wai_autog_patch('gestlok_chat_private.wai_fuera_horario(gestlok_chat_private.wai_pilotos,gestlok_chat_private.wai_mensajes)',$s$'Ahora estamos cerrados. El comercio todavía no indicó su próxima apertura. Una persona revisará tu mensaje.'$s$,$s$left('Ahora estamos cerrados. El comercio todavía no indicó su próxima apertura. Una persona revisará tu mensaje.'||coalesce(chr(10)||nullif(gestlok_chat_private.wai_autog_mensaje(s.id,'cerrado',''),''),''),1000)$s$);
 perform gestlok_chat_private.wai_autog_patch('public.gestlok_chat_wai_atencion_accion(uuid,uuid,text,uuid)',$s$'Damos por finalizada esta atención. ¡Gracias por comunicarte con nosotros! Si necesitás algo más, podés volver a escribirnos. Estaremos para ayudarte.'$s$,$s$left('Damos por finalizada esta atención. ¡Gracias por comunicarte con nosotros! Si necesitás algo más, podés volver a escribirnos. Estaremos para ayudarte.'||coalesce(chr(10)||nullif(gestlok_chat_private.wai_autog_mensaje(p_sucursal,'despedida',''),''),''),1000)$s$);
 -- Contact email and other configuration are administrative; the operational
 -- QR/phone replace action continues to be available through local_contact.
 perform gestlok_chat_private.wai_autog_patch('public.gestlok_chat_local_contact(uuid,text,text,text)',$s$return gestlok_chat_private.local_set_contact(p_sucursal,p_accion,p_email,p_numero);$s$,$s$if p_accion='email' and gestlok_chat_private.wai_autog_es_local(p_sucursal) and not gestlok_chat_private.es_creadora_chat() then raise exception 'Configuración exclusiva de administración' using errcode='42501';end if;
 return gestlok_chat_private.local_set_contact(p_sucursal,p_accion,p_email,p_numero);$s$);
 -- Review timing and customizable text (preserve the link and native buttons).
 sig='gestlok_chat_private.wai_resena_invitar(gestlok_chat_private.wai_pilotos,gestlok_chat_private.wai_pedidos)';
 d=pg_get_functiondef(sig::regprocedure);
 if strpos(d,'wai_resena_momento')=0 then
  a='if not coalesce(gestlok_chat_private.url_resena_valida(o.resena_enlace),false) then return true;end if;';
  if strpos(d,a)=0 then raise exception 'Revisar reseña WAI';end if;
  d=replace(d,a,a||chr(10)||' if o.wai_resena_momento=''desactivada'' or (o.wai_resena_momento=''entrega'' and (o.estado<>''entregado'' or not exists(select 1 from gestlok_chat_private.wai_mensajes m where m.evento=''pedido:''||o.id||'':entregado'' and m.estado=''aceptado''))) then return true;end if;');
  d=replace(d,$s$'¡Gracias por elegirnos! Si querés compartir tu experiencia, te invitamos a dejar una reseña en Google. Es opcional.'$s$,$s$gestlok_chat_private.wai_autog_mensaje(p.sucursal_id,'resena','¡Gracias por elegirnos! Si querés compartir tu experiencia, te invitamos a dejar una reseña en Google. Es opcional.')$s$);
  d=replace(d,$s$'¡Gracias por elegirnos! Si te gustaría compartir tu experiencia, te invitamos a dejar una reseña en Google. Es totalmente opcional: '$s$,$s$gestlok_chat_private.wai_autog_mensaje(p.sucursal_id,'resena','¡Gracias por elegirnos! Si te gustaría compartir tu experiencia, te invitamos a dejar una reseña en Google. Es totalmente opcional: ')||' '$s$);
  execute d;
 end if;
 -- Only append user message for actual order status, keeping the original
 -- amount, delivery time and state mandatory.
 sig='public.gestlok_chat_wai_pedido(uuid,uuid,text,uuid,text,integer,uuid)';
 perform gestlok_chat_private.wai_autog_patch(sig,$s$if not gestlok_chat_private.wai_pedido_encolar(p.id,'pedido:'||o.id||':preparacion',mensaje)$s$,$s$mensaje=left(mensaje||coalesce(chr(10)||nullif(gestlok_chat_private.wai_autog_mensaje(p_sucursal,'confirmacion',''),''),''),1000);
  if not gestlok_chat_private.wai_pedido_encolar(p.id,'pedido:'||o.id||':preparacion',mensaje)$s$);
 perform gestlok_chat_private.wai_autog_patch(sig,$s$if not gestlok_chat_private.wai_pedido_encolar(p.id,'pedido:'||o.id||':'||v_estado,mensaje)$s$,$s$mensaje=left(mensaje||coalesce(chr(10)||nullif(gestlok_chat_private.wai_autog_mensaje(p_sucursal,v_estado,''),''),''),1000);
  if not gestlok_chat_private.wai_pedido_encolar(p.id,'pedido:'||o.id||':'||v_estado,mensaje)$s$);

 -- Promotion visibility and automatic order validation. The prior default
 -- remains unchanged until the administradora explicitly activates it.
 sig='gestlok_chat_private.wai_ofertas(uuid,text,text)';
 perform gestlok_chat_private.wai_autog_patch(sig,$s$and not (p.reglas ? 'cuando')$s$,$s$and gestlok_chat_private.wai_autog_promo_visible(s,p.reglas)$s$);
 perform gestlok_chat_private.wai_autog_patch(sig,$s$(p.reglas-'compartir')='{}'::jsonb$s$,$s$gestlok_chat_private.wai_autog_reglas_ok(s,p.reglas)$s$);
 sig='gestlok_chat_private.wai_pedido_guiado(gestlok_chat_private.wai_pilotos,gestlok_chat_private.wai_mensajes)';
 perform gestlok_chat_private.wai_autog_patch(sig,$s$(x.reglas-'compartir')<>'{}'::jsonb$s$,$s$not gestlok_chat_private.wai_autog_reglas_ok(s.id,x.reglas)$s$,2);
 -- Same payment validation at quoting, confirmation, and manager acceptance.
 foreach sig in array array['gestlok_chat_private.wai_pedido_guiado(gestlok_chat_private.wai_pilotos,gestlok_chat_private.wai_mensajes)','gestlok_chat_private.wai_menu_recibir(gestlok_chat_private.wai_pilotos,gestlok_chat_private.wai_mensajes)','public.gestlok_chat_wai_pedido(uuid,uuid,text,uuid,text,integer,uuid)'] loop
  d=pg_get_functiondef(sig::regprocedure);
  a=$s$gestlok_chat_private.wai_pagos_ids(s,f->>'modalidad')$s$;
  b=$s$gestlok_chat_private.wai_autog_pagos(s,f)$s$;
  if strpos(d,b)=0 then if strpos(d,a)=0 then raise exception 'Revisar medios de pago: %',sig;end if;execute replace(d,a,b);end if;
 end loop;
 sig='gestlok_chat_private.wai_pedido_guiado(gestlok_chat_private.wai_pilotos,gestlok_chat_private.wai_mensajes)';
 perform gestlok_chat_private.wai_autog_patch(sig,$s$'total',sub+envio,'demora',demora$s$,$s$'descuento_wai',gestlok_chat_private.wai_autog_descuento(s,f),'total',sub+envio-gestlok_chat_private.wai_autog_descuento(s,f),'demora',demora$s$);
 perform gestlok_chat_private.wai_autog_patch(sig,$s$monto=sub+envio;
    f=f||jsonb_build_object('estado','cotizacion','pago',pago$s$,$s$f=f||jsonb_build_object('pago',pago);
    monto=sub+envio-gestlok_chat_private.wai_autog_descuento(s,f);
    f=f||jsonb_build_object('descuento_wai',gestlok_chat_private.wai_autog_descuento(s,f),'estado','cotizacion','pago',pago$s$);
 -- Revalidate totals when the user confirms and before the manager accepts.
 foreach sig in array array['gestlok_chat_private.wai_menu_recibir(gestlok_chat_private.wai_pilotos,gestlok_chat_private.wai_mensajes)','public.gestlok_chat_wai_pedido(uuid,uuid,text,uuid,text,integer,uuid)'] loop
  d=pg_get_functiondef(sig::regprocedure);
  a=$s$not gestlok_chat_private.wai_carrito_vigente(p,f) or (f->>'modalidad'='delivery'$s$;
  b=$s$not gestlok_chat_private.wai_carrito_vigente(p,f) or not gestlok_chat_private.wai_autog_total_vigente(s,f) or (f->>'modalidad'='delivery'$s$;
  if strpos(d,b)=0 then if strpos(d,a)=0 then raise exception 'Revisar cotización: %',sig;end if;execute replace(d,a,b);end if;
 end loop;
 sig='gestlok_chat_private.wai_pedido_guiado(gestlok_chat_private.wai_pilotos,gestlok_chat_private.wai_mensajes)';
 perform gestlok_chat_private.wai_autog_patch(sig,$s$if voto='fc_confirmar' or (voto is null and n in ('confirmar','confirmar mi pedido','confirmo')) then
   if not gestlok_chat_private.wai_carrito_vigente(p,f)$s$,$s$if voto='fc_confirmar' or (voto is null and n in ('confirmar','confirmar mi pedido','confirmo')) then
   if not gestlok_chat_private.wai_autog_total_vigente(s,f) or not gestlok_chat_private.wai_carrito_vigente(p,f)$s$);
 perform gestlok_chat_private.wai_autog_patch('gestlok_chat_private.wai_carrito_mostrar(gestlok_chat_private.wai_pilotos,text,jsonb,boolean)',$s$fin='Total: '$s$,$s$fin=case when coalesce((f->>'descuento_wai')::numeric,0)>0 then 'Descuento por efectivo: −'||gestlok_chat_private.wai_importe((f->>'descuento_wai')::numeric)||chr(10) else '' end||'Total: '$s$);
end$patch$;
drop function gestlok_chat_private.wai_autog_patch(text,text,text,integer);
commit;
