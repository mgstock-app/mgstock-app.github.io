-- Las personalizaciones operativas de cada local son distintas de la plantilla modelo.
create table if not exists gestlok_chat_private.wai_pedido_texto_local (
 sucursal_id uuid primary key references gestlok_chat_private.sucursales(id) on delete cascade,
 plantilla text not null check (length(btrim(plantilla)) between 1 and 850
   and length(plantilla)-length(replace(plantilla,'{{enlace}}',''))=length('{{enlace}}')),
 actualizado_at timestamptz not null default now(),
 actualizado_por uuid not null
);
alter table gestlok_chat_private.wai_pedido_texto_local enable row level security;
revoke all on gestlok_chat_private.wai_pedido_texto_local from public,anon,authenticated;

create or replace function gestlok_chat_private.wai_pedido_base_local(p_sucursal uuid)
returns text language sql stable set search_path='' as $f$
 select coalesce((select c.plantilla from gestlok_chat_private.wai_mensajes_pedido_config c where c.sucursal_id=coalesce(gestlok_chat_private.wai_franquicia_fuente(p_sucursal),p_sucursal)),
  gestlok_chat_private.wai_mensaje_pedido_predeterminado(p_sucursal))
$f$;
create or replace function gestlok_chat_private.wai_pedido_texto_efectivo(p_sucursal uuid)
returns text language sql stable set search_path='' as $f$
 select coalesce((select c.plantilla from gestlok_chat_private.wai_pedido_texto_local c where c.sucursal_id=p_sucursal),
  gestlok_chat_private.wai_pedido_base_local(p_sucursal))
$f$;
revoke all on function gestlok_chat_private.wai_pedido_base_local(uuid),gestlok_chat_private.wai_pedido_texto_efectivo(uuid) from public,anon,authenticated;

do $patch$
declare d text;
begin
 select pg_get_functiondef('gestlok_chat_private.wai_mensaje_pedido_render(uuid,text)'::regprocedure) into strict d;
 if strpos(d,'wai_pedido_texto_efectivo')>0 then return;end if;
 if md5(d)<>'2d6ca2cbb23d6df644d105af1671f527' then
  raise exception 'Versión de render de pedidos inesperada';
 end if;
 execute $sql$create or replace function gestlok_chat_private.wai_mensaje_pedido_render(p_sucursal uuid,p_url text)
  returns text language sql stable set search_path='' as $body$
   select replace(gestlok_chat_private.wai_pedido_texto_efectivo(p_sucursal),'{{enlace}}',p_url)
  $body$$sql$;
end$patch$;

create or replace function public.gestlok_chat_wai_pedidos_ajustes_local(p_sucursal uuid,p_accion text default 'obtener',p_valor text default null)
returns jsonb language plpgsql security definer set search_path='' as $f$
declare u uuid:=auth.uid(); s uuid; t text; url text;
begin
 if u is null or coalesce(gestlok_chat_private.wai_portal_nivel(p_sucursal),'')<>'configurar' then
  raise exception 'Sin permisos de configuración para este local' using errcode='42501';
 end if;
 if p_accion='obtener' then
  select id into s from gestlok_chat_private.sucursales where id=p_sucursal and activa;
 else
  select id into s from gestlok_chat_private.sucursales where id=p_sucursal and activa for update;
 end if;
 if s is null then raise exception 'Local no disponible' using errcode='42501';end if;
 if p_accion='guardar_url' then
  url=nullif(btrim(p_valor),'');
  if url is not null and (length(url)>900 or url !~* '^https://[^/@[:space:]?#]+([/?#][^[:space:]]*)?$' or position(chr(92) in url)>0) then
   raise exception 'Ingresá un enlace público válido que empiece con https://' using errcode='22023';
  end if;
  if url is not null and length(replace(gestlok_chat_private.wai_pedido_texto_efectivo(s),'{{enlace}}',url))+100>1000 then
   raise exception 'El enlace junto al mensaje es demasiado largo' using errcode='22023';
  end if;
  if url is null then
   delete from gestlok_chat_private.wai_enlaces_pedidos where sucursal_id=s;
  else
   insert into gestlok_chat_private.wai_enlaces_pedidos(sucursal_id,url,actualizado_por) values(s,url,u)
    on conflict(sucursal_id) do update set url=excluded.url,actualizado_at=now(),actualizado_por=u;
  end if;
 elsif p_accion in ('guardar_texto','restaurar_texto') then
  t=case when p_accion='restaurar_texto' then gestlok_chat_private.wai_pedido_base_local(s) else btrim(coalesce(p_valor,'')) end;
  if p_accion='guardar_texto' and (length(t) not between 1 and 850
     or length(t)-length(replace(t,'{{enlace}}',''))<>length('{{enlace}}') or t~*'https?://') then
   raise exception 'Escribí hasta 850 caracteres y usá {{enlace}} una sola vez, sin pegar URLs' using errcode='22023';
  end if;
  select e.url into url from gestlok_chat_private.wai_enlaces_pedidos e where e.sucursal_id=s;
  if length(replace(t,'{{enlace}}',coalesce(url,'')))+100>1000 then
   raise exception 'El enlace junto al mensaje es demasiado largo' using errcode='22023';
  end if;
  if p_accion='guardar_texto' then
   insert into gestlok_chat_private.wai_pedido_texto_local(sucursal_id,plantilla,actualizado_por) values(s,t,u)
    on conflict(sucursal_id) do update set plantilla=excluded.plantilla,actualizado_at=now(),actualizado_por=u;
  else
   delete from gestlok_chat_private.wai_pedido_texto_local where sucursal_id=s;
  end if;
 elsif p_accion is distinct from 'obtener' then
  raise exception 'Acción inválida' using errcode='22023';
 end if;
 select e.url into url from gestlok_chat_private.wai_enlaces_pedidos e where e.sucursal_id=s;
 return jsonb_build_object('sucursal_id',s,'url',coalesce(url,''),'enlace_activo',gestlok_chat_private.wai_link_pedido_activo(s),
  'plantilla',gestlok_chat_private.wai_pedido_texto_efectivo(s),'personalizado',exists(select 1 from gestlok_chat_private.wai_pedido_texto_local c where c.sucursal_id=s));
end$f$;
revoke all on function public.gestlok_chat_wai_pedidos_ajustes_local(uuid,text,text) from public,anon;
grant execute on function public.gestlok_chat_wai_pedidos_ajustes_local(uuid,text,text) to authenticated;

-- Protege el límite del transporte aunque el enlace se cambie desde la consola anterior.
create or replace function gestlok_chat_private.wai_pedido_texto_local_validar_url()
returns trigger language plpgsql set search_path='' as $f$
begin
 if exists(select 1 from gestlok_chat_private.wai_pedido_texto_local c where c.sucursal_id=new.sucursal_id
   and length(replace(c.plantilla,'{{enlace}}',new.url))+100>1000) then
  raise exception 'El enlace junto al mensaje local es demasiado largo' using errcode='22023';
 end if;
 return new;
end$f$;
revoke all on function gestlok_chat_private.wai_pedido_texto_local_validar_url() from public,anon,authenticated;
create or replace trigger wai_pedido_texto_local_validar_url before insert or update of url on gestlok_chat_private.wai_enlaces_pedidos
 for each row execute function gestlok_chat_private.wai_pedido_texto_local_validar_url();
