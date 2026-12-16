-- Publicidad: estado persistente por cliente y por contenido, dos botones
-- independientes y edición de estas dos herramientas por el operador del local.
-- No modifica la bienvenida automática, otras herramientas ni sesiones.
create or replace function gestlok_chat_private.wai_publicidad_estado(s uuid,h uuid)
returns jsonb language sql stable set search_path='' as $f$
 select jsonb_build_object('version',c.version,'estado',
  case when m.id is not null and m.estado='aceptado' and m.cancelada_at is null and
   (e.texto_id is null or (t.estado='aceptado' and t.cancelada_at is null)) then 'enviada'
  when m.id is null or m.cancelada_at is not null or m.estado='incierto'
   or (e.texto_id is not null and (t.id is null or t.cancelada_at is not null or t.estado='incierto'))
   or (m.estado='reservado' and m.reservado_at<now()-interval '45 seconds')
   or (t.estado='reservado' and t.reservado_at<now()-interval '45 seconds')
   or (m.estado='pendiente' and not coalesce(gestlok_chat_private.wai_piloto_vigente(p),false))
   or (t.estado='pendiente' and not coalesce(gestlok_chat_private.wai_piloto_vigente(p2),false))
   then 'incierta' else 'pendiente' end)
 from gestlok_chat_private.wai_publicidad_config c
 join gestlok_chat_private.wai_publicidad_envios e on e.sucursal_id=c.sucursal_id and e.version=c.version and e.hilo_id=h
 left join gestlok_chat_private.wai_mensajes m on m.id=e.mensaje_id
 left join gestlok_chat_private.wai_mensajes t on t.id=e.texto_id
 left join gestlok_chat_private.wai_pilotos p on p.id=m.piloto_id
 left join gestlok_chat_private.wai_pilotos p2 on p2.id=t.piloto_id
 where c.sucursal_id=s order by e.creado_at desc,e.evento desc limit 1
$f$;
revoke all on function gestlok_chat_private.wai_publicidad_estado(uuid,uuid) from public,anon,authenticated;

-- Upload limitado a los objetos publicitarios del mismo local; permite a un
-- gerente gestionar publicidad aunque no tenga permiso para editar la carta.
-- Conserva el formato de UUID que ya entiende el conector vigente.
create or replace function public.gestlok_chat_wai_publicidad_puede_subir(p_path text)
returns boolean language plpgsql stable security definer set search_path='' as $f$
declare s uuid;
begin
 if auth.uid() is null or p_path is null or p_path !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/ad[0-9a-f]{6}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$' then return false;end if;
 s:=split_part(p_path,'/',1)::uuid;
 return coalesce(gestlok_chat_private.wai_portal_nivel(s) in ('gestionar','configurar'),false);
end$f$;
revoke all on function public.gestlok_chat_wai_publicidad_puede_subir(text) from public,anon,authenticated;
grant execute on function public.gestlok_chat_wai_publicidad_puede_subir(text) to authenticated;
do $policy$
begin
 if not exists(select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='gestlok_chat_publicidad_subir') then
  create policy gestlok_chat_publicidad_subir on storage.objects for insert to authenticated
   with check(bucket_id='gestlok-chat-cartas' and public.gestlok_chat_wai_publicidad_puede_subir(name));
 end if;
end$policy$;

-- Parches acotados a las funciones vigentes. No recrea ni cambia el resto de la bandeja.
do $patch$
declare d text; a text; b text;
begin
 d:=pg_get_functiondef('public.gestlok_chat_wai_publicidad_config(uuid,text,text,text,text)'::regprocedure);
 a:=$old$  if not coalesce(gestlok_chat_private.wai_configuracion_local_autorizada(p_sucursal),false) then raise exception 'Sin permiso para editar publicidad' using errcode='42501';end if;$old$;
 if strpos(d,a)>0 then d:=replace(d,a,'');end if;
 a:=$old$(wai_publicidad_config.texto,wai_publicidad_config.imagen_url,wai_publicidad_config.modo)
    is distinct from (excluded.texto,excluded.imagen_url,excluded.modo)$old$;
 b:=$new$(wai_publicidad_config.texto,wai_publicidad_config.imagen_url)
    is distinct from (excluded.texto,excluded.imagen_url)$new$;
 if strpos(d,b)=0 then
  if (length(d)-length(replace(d,a,'')))/length(a)<>1 then raise exception 'Revisar versión de publicidad';end if;
  d:=replace(d,a,b);
 end if;
 execute d;
 d:=pg_get_functiondef('public.gestlok_chat_wai_publicidad_enviar(uuid,uuid,uuid,uuid)'::regprocedure);
 a:=$old$ and x.creado_at>clock_timestamp()-interval '30 seconds'$old$;
 if strpos(d,a)>0 then
  if (length(d)-length(replace(d,a,'')))/length(a)<>1 then raise exception 'Revisar deduplicación publicidad';end if;
  d:=replace(d,a,'');
 end if;
 execute d;
 d:=pg_get_functiondef('public.gestlok_chat_wai_bandeja(uuid,text,uuid,text,text)'::regprocedure);
 a:=$old$'canal_invitacion_estado',gestlok_chat_private.wai_canal_estado(p_sucursal,d.cliente),$old$;
 b:=a||chr(10)||$new$   'publicidad',gestlok_chat_private.wai_publicidad_estado(p_sucursal,d.id),$new$;
 if strpos(d,'wai_publicidad_estado(')=0 then
  if (length(d)-length(replace(d,a,'')))/length(a)<>1 then raise exception 'Revisar estado de bandeja';end if;
  execute replace(d,a,b);
 end if;
 -- El modo Publicidad apaga solamente el botón de envío manual de canal.
 d:=pg_get_functiondef('public.gestlok_chat_wai_canal_invitar(uuid,uuid,text)'::regprocedure);
 a:=$old$ select * into a from gestlok_chat_private.wai_pilotos where id=p_piloto and sucursal_id=p_sucursal;$old$;
 b:=$new$ if exists(select 1 from gestlok_chat_private.wai_publicidad_config where sucursal_id=p_sucursal and modo='publicidad') then raise exception 'Envío manual del canal desactivado en Ajustes' using errcode='22023';end if;
$new$||a;
 if strpos(d,'Envío manual del canal desactivado')=0 then
  if (length(d)-length(replace(d,a,'')))/length(a)<>1 then raise exception 'Revisar envío de canal';end if;
  execute replace(d,a,b);
 end if;
 -- Gerente u operador WAI de esa sucursal: puede editar el enlace/texto de su
 -- canal (no comparte el permiso con otros módulos ni con otras tiendas).
 d:=pg_get_functiondef('public.gestlok_chat_wai_canal_config(uuid,text,text,text)'::regprocedure);
 a:=$old$  if not coalesce(gestlok_chat_private.wai_configuracion_local_autorizada(p_sucursal),false) then
   raise exception 'Sin permiso para editar el canal' using errcode='42501';end if;$old$;
 if strpos(d,a)>0 then execute replace(d,a,'');end if;
end$patch$;
