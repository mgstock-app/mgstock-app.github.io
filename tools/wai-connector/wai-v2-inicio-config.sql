-- Draft: separate local overrides. Integration with claim/gateway must occur before enabling.
begin;
create table if not exists gestlok_chat_private.wai_v2_inicio_config(
 sucursal_id uuid primary key references gestlok_chat_private.sucursales(id),
 menu jsonb not null check(octet_length(menu::text)<=4096),
 version integer not null default 1
);
alter table gestlok_chat_private.wai_v2_inicio_config enable row level security;
revoke all on gestlok_chat_private.wai_v2_inicio_config from public,anon,authenticated;

create or replace function gestlok_chat_private.wai_v2_inicio_validar(p_menu jsonb)
returns jsonb language plpgsql immutable set search_path='' as $$
declare pregunta text; opciones jsonb:='[]'; item jsonb; id text; etiqueta text; ids text[]:='{}'; etiquetas text[]:='{}'; k text;
begin
 if jsonb_typeof(p_menu) is distinct from 'object' or octet_length(p_menu::text)>4096
 or jsonb_typeof(p_menu->'pregunta') is distinct from 'string' or jsonb_typeof(p_menu->'opciones') is distinct from 'array' then return null;end if;
 pregunta:=btrim(p_menu->>'pregunta');
 if length(pregunta) not between 1 and 255 or pregunta~'[[:cntrl:]]' or pregunta~*'https?://' then return null;end if;
 if jsonb_array_length(p_menu->'opciones') not between 2 and 5 then return null;end if;
 for item in select value from jsonb_array_elements(p_menu->'opciones') loop
  if jsonb_typeof(item) is distinct from 'object' or jsonb_typeof(item->'id') is distinct from 'string' or jsonb_typeof(item->'label') is distinct from 'string' then return null;end if;
  id:=item->>'id';etiqueta:=btrim(item->>'label');k:=gestlok_chat_private.wai_v2_menu_normalizar(etiqueta);
  if id not in ('catalogo','horario','pedido','humano','promos') or id=any(ids)
  or length(etiqueta) not between 1 and 60 or etiqueta~'[[:cntrl:]]' or etiqueta~*'https?://' or k='' or k=any(etiquetas) then return null;end if;
  ids:=array_append(ids,id);etiquetas:=array_append(etiquetas,k);
  opciones:=opciones||jsonb_build_array(jsonb_build_object('id',id,'label',etiqueta));
 end loop;
 return jsonb_build_object('pregunta',pregunta,'opciones',opciones);
end$$;

create or replace function gestlok_chat_private.wai_v2_inicio_menu(p_sucursal uuid,p_filtrar boolean default true)
returns jsonb language plpgsql stable set search_path='' as $$
declare menu jsonb;pedido_ok boolean;opciones jsonb;es_override boolean;
begin
 -- One exact local row: never call legacy autog_config (franchise inheritance),
 -- menu_paginas, legacy agent, or snapshot. No new scheduled queries.
 select coalesce(v.menu,a.config->'inicio'),v.menu is not null,coalesce(c.pedidos,false) and
   coalesce(length(e.url)<=900 and e.url~*'^https://[^/@[:space:]?#]+([/?#][^[:space:]]*)?$' and position(chr(92) in e.url)=0,false)
 into menu,es_override,pedido_ok
 from gestlok_chat_private.sucursales s
 left join gestlok_chat_private.wai_v2_inicio_config v on v.sucursal_id=s.id
 left join gestlok_chat_private.wai_autogestion a on a.sucursal_id=s.id
 left join gestlok_chat_private.wai_atencion_config c on c.sucursal_id=s.id
 left join gestlok_chat_private.wai_enlaces_pedidos e on e.sucursal_id=s.id
 where s.id=p_sucursal and s.activa;
 if not found then return null;end if;
 if menu is null or menu='null'::jsonb then menu:='{"pregunta":"¡Hola! ¿En qué podemos ayudarte?","opciones":[{"id":"catalogo","label":"Ver carta con fotos"},{"id":"horario","label":"Horarios y ubicación"},{"id":"pedido","label":"Hacer un pedido"},{"id":"humano","label":"Hablar con una persona"}]}'::jsonb;end if;
 -- Old unsupported choices (e.g. carta_*) never become new commands.
 if not es_override and jsonb_typeof(menu->'opciones')='array' then
  select coalesce(jsonb_agg(value order by ordinality),'[]'::jsonb) into opciones from jsonb_array_elements(menu->'opciones') with ordinality x(value,ordinality)
  where value->>'id' in ('catalogo','horario','pedido','humano','promos');
  menu:=jsonb_build_object('pregunta',menu->>'pregunta','opciones',opciones);
 end if;
 menu:=gestlok_chat_private.wai_v2_inicio_validar(menu);
 if menu is null then return null;end if;
 if not p_filtrar then return menu;end if;
 select coalesce(jsonb_agg(value order by ordinality),'[]'::jsonb) into opciones from jsonb_array_elements(menu->'opciones') with ordinality x(value,ordinality)
 where value->>'id'<>'pedido' or pedido_ok;
 if jsonb_array_length(opciones)<2 then return null;end if;
 return jsonb_build_object('pregunta',menu->>'pregunta','opciones',opciones);
end$$;

-- Local-only editing. Keep the old configuration intact (including history),
-- and use optimistic versioning to reject stale updates.
create or replace function public.gestlok_chat_wai_v2_inicio_config(p_sucursal uuid,p_menu jsonb default null,p_version integer default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r gestlok_chat_private.wai_v2_inicio_config%rowtype; v jsonb;
begin
 if auth.uid() is null or coalesce(gestlok_chat_private.wai_portal_nivel(p_sucursal),'')<>'configurar'
 or gestlok_chat_private.wai_configuracion_local_autorizada(p_sucursal) is distinct from true
 or not exists(select 1 from gestlok_chat_private.sucursales s where s.id=p_sucursal and s.activa) then return null;end if;
 if p_menu is not null then
  v:=gestlok_chat_private.wai_v2_inicio_validar(p_menu);
  if v is null then raise exception 'Menú inicial inválido' using errcode='22023';end if;
  perform pg_advisory_xact_lock(hashtextextended('wai-v2-inicio:'||p_sucursal::text,0));
  select * into r from gestlok_chat_private.wai_v2_inicio_config where sucursal_id=p_sucursal;
  if p_version is distinct from coalesce(r.version,0) then raise exception 'La configuración cambió; actualizá antes de guardar' using errcode='40001';end if;
  insert into gestlok_chat_private.wai_v2_inicio_config(sucursal_id,menu) values(p_sucursal,v)
  on conflict(sucursal_id) do update set menu=excluded.menu,version=gestlok_chat_private.wai_v2_inicio_config.version+1;
 end if;
 select * into r from gestlok_chat_private.wai_v2_inicio_config where sucursal_id=p_sucursal;
 return jsonb_build_object('version',coalesce(r.version,0),'menu',gestlok_chat_private.wai_v2_inicio_menu(p_sucursal,false),'efectivo',gestlok_chat_private.wai_v2_inicio_menu(p_sucursal));
end$$;
revoke all on function gestlok_chat_private.wai_v2_inicio_validar(jsonb),gestlok_chat_private.wai_v2_inicio_menu(uuid,boolean) from public,anon,authenticated;
revoke all on function public.gestlok_chat_wai_v2_inicio_config(uuid,jsonb,integer) from public,anon;
grant execute on function public.gestlok_chat_wai_v2_inicio_config(uuid,jsonb,integer) to authenticated;
commit;
