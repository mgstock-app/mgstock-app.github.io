-- Habilitar las operaciones manuales también en Don Torcuato, sin ampliar permisos ni autorizar envíos.
do $patch$
declare
 d text;
 a text:=$a$s.slug='mi-gusto-munro'$a$;
 b text:=$b$s.slug in ('mi-gusto-munro','mi-gusto-torcuato')$b$;
begin
 select pg_get_functiondef('public.gestlok_chat_wai_nuevo_chat(uuid,text,text,uuid,boolean)'::regprocedure) into strict d;
 if strpos(d,b)>0 then return;end if;
 if md5(d)<>'4a5283f119799758dbcb6a2484db6b5c' or (length(d)-length(replace(d,a,'')))/length(a)<>1 then
  raise exception 'Versión de Nuevo chat inesperada; no se modificó la función';
 end if;
 execute replace(replace(d,a,b),'Nuevo chat disponible únicamente en Munro','Nuevo chat disponible únicamente en Munro y Don Torcuato');
end$patch$;

-- Solo devuelve el texto para la vista previa; el envío normal conserva todos sus controles.
create or replace function public.gestlok_chat_wai_aviso_retira(p_sucursal uuid)
returns text language plpgsql stable security definer set search_path='' as $f$
declare enlace text;
begin
 if auth.uid() is null or coalesce(gestlok_chat_private.wai_portal_nivel(p_sucursal),'') not in ('gestionar','configurar')
    or not exists(select 1 from gestlok_chat_private.sucursales s where s.id=p_sucursal and s.activa and s.slug='mi-gusto-torcuato') then
  raise exception 'Sin permiso para el aviso de este local' using errcode='42501';
 end if;
 enlace=gestlok_chat_private.wai_link_resena_activo(p_sucursal);
 return '¡Hola! Somos de Mi Gusto Don Torcuato. Tu pedido ya está listo para retirar.'
  ||case when enlace is null then '' else chr(10)||chr(10)||'Nos ayudarías mucho dejándonos tu reseña y contándonos tu experiencia '||enlace end
  ||chr(10)||chr(10)||'*¡Gracias por elegirnos!* ✨';
end$f$;
revoke all on function public.gestlok_chat_wai_aviso_retira(uuid) from public,anon;
grant execute on function public.gestlok_chat_wai_aviso_retira(uuid) to authenticated;
