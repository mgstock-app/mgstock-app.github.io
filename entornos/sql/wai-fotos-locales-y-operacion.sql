-- Operación autorizada por sucursal, sin listas fijas ni cambios en el mecanismo de envío.
do $migration$
declare d text; f regprocedure; previo text; siguiente text;
begin
 f:='public.gestlok_chat_wai_nuevo_chat(uuid,text,text,uuid,boolean)'::regprocedure;
 d:=pg_get_functiondef(f);
 previo:=$s$s.slug in ('mi-gusto-munro','mi-gusto-torcuato')$s$;
 if position(previo in d)>0 then
   if md5(d)<>'e4487c5d354231b30f33263644d2fb61' then raise exception 'Revisar versión de Nuevo chat';end if;
   execute replace(replace(d,previo,'s.activa'),'Nuevo chat disponible únicamente en Munro y Don Torcuato','Nuevo chat requiere un local de WAI habilitado');
 elsif position('s.id=p_sucursal and s.activa and x.habilitada' in d)=0 then
   raise exception 'No se encontró la variante revisada de Nuevo chat';
 end if;
 f:='gestlok_chat_private.wai_franquicia_sync(uuid)'::regprocedure;
 d:=pg_get_functiondef(f);
 previo:='titulo=excluded.titulo,imagen_url=excluded.imagen_url,orden=excluded.orden';
 siguiente:='titulo=excluded.titulo,orden=excluded.orden';
 if position(previo in d)>0 then
   if md5(d)<>'0911471fee18a258f3ff402323459638' then raise exception 'Revisar sincronización de franquicia';end if;
   d:=replace(d,previo,siguiente);
   d:=replace(d,'wai_carta_paginas.titulo,wai_carta_paginas.imagen_url,wai_carta_paginas.orden','wai_carta_paginas.titulo,wai_carta_paginas.orden');
   d:=replace(d,'(excluded.titulo,excluded.imagen_url,excluded.orden,','(excluded.titulo,excluded.orden,');
   d:=replace(d,'carta_texto=f.carta_texto,carta_imagen_url=f.carta_imagen_url,','carta_texto=f.carta_texto,');
   d:=replace(d,'x.carta_texto,x.carta_imagen_url,x.descuento','x.carta_texto,x.descuento');
   d:=replace(d,'f.carta_texto,f.carta_imagen_url,f.descuento','f.carta_texto,f.descuento');
   execute d;
 elsif position(siguiente in d)=0 then
   raise exception 'No se encontró la variante revisada de sincronización';
 end if;
end$migration$;

create or replace function public.gestlok_chat_wai_aviso_retira(p_sucursal uuid)
returns text language plpgsql stable security definer set search_path='' as $f$
declare enlace text; etiqueta text; clave text;
begin
 if auth.uid() is null or coalesce(gestlok_chat_private.wai_portal_nivel(p_sucursal),'') not in ('gestionar','configurar') then
   raise exception 'Sin permiso para el aviso de este local' using errcode='42501';
 end if;
 select s.nombre,s.slug into etiqueta,clave from gestlok_chat_private.sucursales s where s.id=p_sucursal and s.activa;
 if not found then raise exception 'Sin permiso para el aviso de este local' using errcode='42501';end if;
 if clave='mi-gusto-torcuato' then etiqueta:='Mi Gusto Don Torcuato';end if;
 enlace=gestlok_chat_private.wai_link_resena_activo(p_sucursal);
 return '¡Hola! Somos de '||etiqueta||'. Tu pedido ya está listo para retirar.'
  ||case when enlace is null then '' else chr(10)||chr(10)||'Nos ayudarías mucho dejándonos tu reseña y contándonos tu experiencia '||enlace end
  ||chr(10)||chr(10)||'*¡Gracias por elegirnos!* ✨';
end$f$;
revoke all on function public.gestlok_chat_wai_aviso_retira(uuid) from public,anon;
grant execute on function public.gestlok_chat_wai_aviso_retira(uuid) to authenticated;

-- RPC angosta: no cambia precio, texto, productos ni configuración compartida.
create or replace function public.gestlok_chat_wai_fotos_locales(p_sucursal uuid,p_clave text default null,p_version text default null,p_url text default null)
returns jsonb language plpgsql security definer set search_path='' as $f$
declare prefijo text; objeto text;
begin
 if auth.uid() is null or coalesce(gestlok_chat_private.wai_portal_nivel(p_sucursal),'') not in ('gestionar','configurar')
  or not exists(select 1 from gestlok_chat_private.sucursales s where s.id=p_sucursal and s.activa) then
   raise exception 'Sin permiso para las fotos de este local' using errcode='42501';
 end if;
 if p_clave is not null then
   prefijo:='/storage/v1/object/public/gestlok-chat-cartas/';
   objeto:=split_part(p_url,prefijo,2);
   if p_url is null or not gestlok_chat_private.wai_imagen_permitida(p_sucursal,p_url)
     or objeto !~ ('^'||p_sucursal::text||'/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}[.](jpg|png|webp)$')
     or not exists(select 1 from storage.objects o where o.bucket_id='gestlok-chat-cartas' and o.name=objeto) then
      raise exception 'Subí una foto autorizada de este local' using errcode='22023';
   end if;
   update gestlok_chat_private.wai_carta_paginas w
    set imagen_url=p_url,editada_at=clock_timestamp()
    where w.sucursal_id=p_sucursal and w.clave=p_clave and w.editada_at::text=p_version;
   if not found then raise exception 'La foto cambió. Volvé a abrir el editor.' using errcode='40001';end if;
 end if;
 return coalesce((select jsonb_agg(jsonb_build_object('clave',w.clave,'titulo',w.titulo,'imagen_url',w.imagen_url,'version',w.editada_at::text) order by w.orden,w.clave)
 from gestlok_chat_private.wai_carta_paginas w where w.sucursal_id=p_sucursal),'[]');
end$f$;
revoke all on function public.gestlok_chat_wai_fotos_locales(uuid,text,text,text) from public,anon;
grant execute on function public.gestlok_chat_wai_fotos_locales(uuid,text,text,text) to authenticated;

create or replace function public.gestlok_chat_wai_fotos_puede_subir(p_path text)
returns boolean language plpgsql stable security definer set search_path='' as $f$
declare local uuid;
begin
 if auth.uid() is null or p_path is null or p_path !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}[.](jpg|png|webp)$' then return false;end if;
 local:=split_part(p_path,'/',1)::uuid;
 return coalesce(gestlok_chat_private.wai_portal_nivel(local) in ('gestionar','configurar'),false)
  and exists(select 1 from gestlok_chat_private.sucursales s where s.id=local and s.activa);
end$f$;
revoke all on function public.gestlok_chat_wai_fotos_puede_subir(text) from public,anon;
grant execute on function public.gestlok_chat_wai_fotos_puede_subir(text) to authenticated;
drop policy if exists gestlok_chat_wai_fotos_locales_subir on storage.objects;
create policy gestlok_chat_wai_fotos_locales_subir on storage.objects for insert to authenticated
with check(bucket_id='gestlok-chat-cartas' and public.gestlok_chat_wai_fotos_puede_subir(name));
