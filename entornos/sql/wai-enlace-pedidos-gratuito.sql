-- Apply after the current WAI migrations. Preserve sessions and all billing history.
create table if not exists gestlok_chat_private.wai_enlaces_pedidos (
 sucursal_id uuid primary key references gestlok_chat_private.sucursales(id),
 url text not null check(length(url)<=2048 and url ~* '^https?://[^/@[:space:]?#]+([/?#][^[:space:]]*)?$' and position(chr(92) in url)=0),
 actualizado_at timestamptz not null default now(),
 actualizado_por uuid not null
);
alter table gestlok_chat_private.wai_enlaces_pedidos enable row level security;
revoke all on gestlok_chat_private.wai_enlaces_pedidos from public,anon,authenticated;

create or replace function public.gestlok_chat_wai_admin_enlace_pedidos(p_accion text default 'listar',p_tenant uuid default null,p_local text default null,p_url text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare s uuid; u uuid; enlace text:=nullif(btrim(p_url),'');
begin
 if auth.uid() is null or not gestlok_chat_private.es_creadora_chat() then raise exception 'Solo administradora' using errcode='42501';end if;
 u=gestlok_platform.require_admin();
 if p_accion='guardar' then
  select id into s from gestlok_chat_private.sucursales where tenant_id=p_tenant and local_id=p_local;
  if s is null then raise exception 'Local no perteneciente a empresa' using errcode='42501';end if;
  if enlace is not null and (length(enlace)>2048 or enlace !~* '^https?://[^/@[:space:]?#]+([/?#][^[:space:]]*)?$' or position(chr(92) in enlace)>0) then
   raise exception 'Ingresá una URL válida que empiece con https:// o http://' using errcode='22023';
  end if;
  if enlace is null then delete from gestlok_chat_private.wai_enlaces_pedidos where sucursal_id=s;
  else insert into gestlok_chat_private.wai_enlaces_pedidos(sucursal_id,url,actualizado_por) values(s,enlace,u)
   on conflict(sucursal_id) do update set url=excluded.url,actualizado_por=u,actualizado_at=now();end if;
 elsif p_accion is distinct from 'listar' then raise exception 'Acción inválida' using errcode='22023';end if;
 return coalesce((select jsonb_agg(jsonb_build_object('tenant',s.tenant_id,'local_id',s.local_id,'url',e.url))
  from gestlok_chat_private.wai_enlaces_pedidos e join gestlok_chat_private.sucursales s on s.id=e.sucursal_id),'[]'::jsonb);
end$$;
revoke all on function public.gestlok_chat_wai_admin_enlace_pedidos(text,uuid,text,text) from public,anon,authenticated;
grant execute on function public.gestlok_chat_wai_admin_enlace_pedidos(text,uuid,text,text) to authenticated;

-- Patch the installed function, retaining each environment's fallback URL and
-- current catalog checks. Abort on unexpected source rather than overwrite it.
do $patch$
declare d text; old_gate text:='if not gestlok_chat_private.wai_piloto_vigente(p) or (';
 anchor text:=' if not exists(select 1 from gestlok_chat_private.wai_ofertas(p.sucursal_id,''menu_interactivo'') o where o.precio>0) then';
begin
 d=pg_get_functiondef('gestlok_chat_private.wai_menu_invitar(gestlok_chat_private.wai_pilotos,text,text)'::regprocedure);
 if position('wai_enlaces_pedidos' in d)=0 then
  if position(old_gate in d)=0 or position(anchor in d)=0 then raise exception 'Unexpected wai_menu_invitar version';end if;
  d=replace(d,old_gate,'if not gestlok_chat_private.wai_piloto_vigente(p) then return false;end if;'||E'\n if not exists(select 1 from gestlok_chat_private.wai_enlaces_pedidos where sucursal_id=p.sucursal_id) and (');
  d=replace(d,anchor,E' if exists(select 1 from gestlok_chat_private.wai_enlaces_pedidos where sucursal_id=p.sucursal_id) then\n  return gestlok_chat_private.wai_pedido_encolar(p.id,e,''Realizá tu pedido acá: ''||(select url from gestlok_chat_private.wai_enlaces_pedidos where sucursal_id=p.sucursal_id));\n end if;\n'||anchor);
  execute d;
 end if;
end$patch$;

-- Disable only WAI fees, including calls made by cached old panels.
-- Historical fee records are retained; no subscriptions or line states change.
drop trigger if exists wai_validar_cuota_activacion on gestlok_chat_private.wai_comercios;
drop trigger if exists wai_validar_cuota_responsable on gestlok_chat_private.wai_responsables;
create or replace function public.gestlok_chat_wai_admin_cuotas(p_accion text default 'listar',p_tenant uuid default null,p_owner text default null,p_hasta date default null)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or not gestlok_chat_private.es_creadora_chat() then raise exception 'Solo administradora' using errcode='42501';end if;
 perform gestlok_platform.require_admin();
 if p_accion is distinct from 'listar' then raise exception 'WAI es gratuito. Administrá el acceso mediante usuarios y contraseñas.' using errcode='22023';end if;
 return '[]'::jsonb;
end$$;
revoke all on function public.gestlok_chat_wai_admin_cuotas(text,uuid,text,date) from public,anon,authenticated;
grant execute on function public.gestlok_chat_wai_admin_cuotas(text,uuid,text,date) to authenticated;
