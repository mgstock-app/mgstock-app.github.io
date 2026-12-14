-- Invitación manual a un canal de WhatsApp, independiente por sucursal.
-- No se crean enlaces, mensajes ni cambios en sesiones al aplicar este parche.
create table if not exists gestlok_chat_private.wai_canal_config (
 sucursal_id uuid primary key references gestlok_chat_private.sucursales(id) on delete cascade,
 url text not null default '' check(length(url)<=400 and (url='' or url ~ '^https://(www\.)?whatsapp\.com/channel/[A-Za-z0-9_-]+/?$')),
 plantilla text not null check(length(btrim(plantilla)) between 1 and 850
  and length(plantilla)-length(replace(plantilla,'{{enlace}}',''))=length('{{enlace}}')
  and length(replace(plantilla,'{{enlace}}',url))<=1000),
 actualizado_at timestamptz not null default now(),
 actualizado_por uuid not null
);
alter table gestlok_chat_private.wai_canal_config enable row level security;
revoke all on gestlok_chat_private.wai_canal_config from public,anon,authenticated;

create or replace function public.gestlok_chat_wai_canal_config(p_sucursal uuid,p_accion text default 'obtener',p_url text default null,p_plantilla text default null)
returns jsonb language plpgsql security definer set search_path='' as $f$
declare u text; t text; predeterminado constant text := '¡Sumate a nuestro canal de WhatsApp! ❤️'||chr(10)||chr(10)||
 'Enterate de nuestras promociones, novedades y ofertas especiales.'||chr(10)||chr(10)||'👉 Unite acá: {{enlace}}';
begin
 if auth.uid() is null or coalesce(gestlok_chat_private.wai_portal_nivel(p_sucursal),'') not in ('gestionar','configurar') then
  raise exception 'Sin permiso' using errcode='42501';end if;
 if p_accion='guardar' then
  if not coalesce(gestlok_chat_private.wai_configuracion_local_autorizada(p_sucursal),false) then
   raise exception 'Sin permiso para editar el canal' using errcode='42501';end if;
  if p_url is null or p_plantilla is null then raise exception 'Configuración incompleta' using errcode='22023';end if;
  u=btrim(p_url);t=btrim(p_plantilla);
  if length(u)>400 or (u<>'' and u !~ '^https://(www\.)?whatsapp\.com/channel/[A-Za-z0-9_-]+/?$') then
   raise exception 'Ingresá un enlace válido del canal de WhatsApp (https://whatsapp.com/channel/...)' using errcode='22023';end if;
  if length(t) not between 1 and 850 or length(t)-length(replace(t,'{{enlace}}',''))<>length('{{enlace}}') or length(replace(t,'{{enlace}}',u))>1000 then
   raise exception 'Incluí {{enlace}} una sola vez y acortá el mensaje si supera el límite' using errcode='22023';end if;
  insert into gestlok_chat_private.wai_canal_config(sucursal_id,url,plantilla,actualizado_por) values(p_sucursal,u,t,auth.uid())
  on conflict(sucursal_id) do update set url=excluded.url,plantilla=excluded.plantilla,actualizado_at=now(),actualizado_por=excluded.actualizado_por;
 elsif p_accion is distinct from 'obtener' then raise exception 'Acción inválida' using errcode='22023';end if;
 select c.url,c.plantilla into u,t from gestlok_chat_private.wai_canal_config c where c.sucursal_id=p_sucursal;
 return jsonb_build_object('sucursal_id',p_sucursal,'url',coalesce(u,''),'plantilla',coalesce(t,predeterminado),'configurado',coalesce(u,'')<>'');
end$f$;

create or replace function public.gestlok_chat_wai_canal_invitar(p_sucursal uuid,p_piloto uuid,p_evento text)
returns boolean language plpgsql security definer set search_path='' as $f$
declare mensaje text;
begin
 if auth.uid() is null or coalesce(gestlok_chat_private.wai_portal_nivel(p_sucursal),'') not in ('gestionar','configurar') then
  raise exception 'Sin permiso' using errcode='42501';end if;
 -- Sólo el enlace vigente de este local; nunca aceptar un mensaje o URL del navegador.
 select replace(c.plantilla,'{{enlace}}',c.url) into mensaje
 from gestlok_chat_private.wai_canal_config c where c.sucursal_id=p_sucursal and c.url<>'' for share;
 if not found then raise exception 'Este local todavía no tiene un canal configurado' using errcode='22023';end if;
 -- Reutiliza la misma autorización, conexión, conversación, deduplicación
 -- y cola que una respuesta manual, sin activar el asistente ni cambiar sesiones.
 perform public.gestlok_chat_wai_bandeja(p_sucursal,'responder',p_piloto,mensaje,p_evento);
 return true;
end$f$;
revoke all on function public.gestlok_chat_wai_canal_config(uuid,text,text,text),public.gestlok_chat_wai_canal_invitar(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.gestlok_chat_wai_canal_config(uuid,text,text,text),public.gestlok_chat_wai_canal_invitar(uuid,uuid,text) to authenticated;
