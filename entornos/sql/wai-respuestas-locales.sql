-- Personalizaciones de respuestas por sucursal, separadas de la configuración modelo.
create table if not exists gestlok_chat_private.wai_respuestas_locales (
 sucursal_id uuid primary key references gestlok_chat_private.sucursales(id) on delete cascade,
 respuestas jsonb not null check (jsonb_typeof(respuestas) = 'object'),
 actualizado_por uuid not null,
 actualizado_at timestamptz not null default now()
);
alter table gestlok_chat_private.wai_respuestas_locales enable row level security;
revoke all on gestlok_chat_private.wai_respuestas_locales from public, anon, authenticated;

create or replace function gestlok_chat_private.wai_respuestas_base_local(p_sucursal uuid)
returns jsonb language sql stable set search_path='' as $f$
 select coalesce(gestlok_chat_private.wai_autog_config(p_sucursal)->'respuestas_automaticas','{}'::jsonb)
$f$;

create or replace function gestlok_chat_private.wai_respuestas_override_local(p_sucursal uuid)
returns jsonb language sql stable set search_path='' as $f$
 select coalesce((select r.respuestas from gestlok_chat_private.wai_respuestas_locales r where r.sucursal_id=p_sucursal),'{}'::jsonb)
$f$;
revoke all on function gestlok_chat_private.wai_respuestas_base_local(uuid),gestlok_chat_private.wai_respuestas_override_local(uuid) from public, anon, authenticated;

-- Solo cambia la fuente de configuración de cada respuesta; no cambia acciones,
-- escalamiento, colas, tiempos, textos existentes ni el comportamiento anterior.
do $patch$
declare d text; a text:=$a$cfg jsonb:=gestlok_chat_private.wai_autog_config(s)->'respuestas_automaticas'->k;$a$;
 b text:=$b$cfg jsonb:=(gestlok_chat_private.wai_respuestas_base_local(s)||gestlok_chat_private.wai_respuestas_override_local(s))->k;$b$;
begin
 d=pg_get_functiondef('gestlok_chat_private.wai_respuesta_texto(uuid,text,jsonb)'::regprocedure);
 if strpos(d,b)>0 then return;end if;
 if (length(d)-length(replace(d,a,'')))/length(a)<>1 then raise exception 'Motor de respuestas inesperado';end if;
 execute replace(d,a,b);
end$patch$;

create or replace function public.gestlok_chat_wai_respuestas_locales(
 p_sucursal uuid,p_cambios jsonb default null,p_version text default null
)
returns jsonb language plpgsql security definer set search_path='' as $f$
declare u uuid:=auth.uid();s uuid;base jsonb;locales jsonb;catalogo jsonb;v text; k text; dato jsonb;
begin
 if u is null or coalesce(gestlok_chat_private.wai_portal_nivel(p_sucursal),'')<>'configurar' then
  raise exception 'Sin permisos de configuración para este local' using errcode='42501';
 end if;
 if p_cambios is null then
  select id into s from gestlok_chat_private.sucursales where id=p_sucursal and activa;
 else
  select id into s from gestlok_chat_private.sucursales where id=p_sucursal and activa for update;
 end if;
 if s is null then raise exception 'Local no disponible' using errcode='42501';end if;
 catalogo=gestlok_chat_private.wai_respuestas_default();
 base=gestlok_chat_private.wai_respuestas_base_local(s);
 locales=gestlok_chat_private.wai_respuestas_override_local(s);
 v=md5(jsonb_build_array(base,locales)::text);
 if p_cambios is not null then
  if v is distinct from p_version then raise exception 'Las respuestas cambiaron. Volvé a cargar antes de editar.' using errcode='40001';end if;
  if jsonb_typeof(p_cambios) is distinct from 'object' or length(p_cambios::text)>24000 then
   raise exception 'Cambios inválidos' using errcode='22023';
  end if;
  for k,dato in select key,value from jsonb_each(p_cambios) loop
   if not catalogo?k then raise exception 'Respuesta desconocida' using errcode='22023';end if;
   if dato='null'::jsonb then locales=locales-k;
   else locales=locales||jsonb_build_object(k,dato);end if;
  end loop;
  perform gestlok_chat_private.wai_validar_respuestas(locales);
  if locales='{}'::jsonb then delete from gestlok_chat_private.wai_respuestas_locales where sucursal_id=s;
  else
   insert into gestlok_chat_private.wai_respuestas_locales(sucursal_id,respuestas,actualizado_por) values(s,locales,u)
   on conflict(sucursal_id) do update set respuestas=excluded.respuestas,actualizado_por=u,actualizado_at=now();
  end if;
  v=md5(jsonb_build_array(base,locales)::text);
 end if;
 return jsonb_build_object('sucursal_id',s,'catalogo',catalogo,'base',base,'locales',locales,'version',v);
end$f$;
revoke all on function public.gestlok_chat_wai_respuestas_locales(uuid,jsonb,text) from public, anon;
grant execute on function public.gestlok_chat_wai_respuestas_locales(uuid,jsonb,text) to authenticated;
