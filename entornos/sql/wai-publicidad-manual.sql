-- Publicidad manual, independiente de la franquicia y del canal de WhatsApp.
-- Reutiliza la cola de respuestas manuales; no cambia bot, sesiones, enlaces ni conectores.
create table if not exists gestlok_chat_private.wai_publicidad_config (
 sucursal_id uuid primary key references gestlok_chat_private.sucursales(id) on delete cascade,
 texto text not null default '' check(length(texto)<=1000),
 imagen_url text not null default '',
 modo text not null default 'ambos' check(modo in ('canal','publicidad','ambos')),
 version uuid not null default gen_random_uuid(),
 actualizado_at timestamptz not null default now(),
 actualizado_por uuid not null
);
create table if not exists gestlok_chat_private.wai_publicidad_envios (
 sucursal_id uuid not null references gestlok_chat_private.sucursales(id) on delete cascade,
 evento uuid not null,
 hilo_id uuid not null,
 version uuid not null,
 creado_por uuid not null,
 creado_at timestamptz not null default clock_timestamp(),
 mensaje_id uuid not null,
 texto_id uuid,
 primary key(sucursal_id,evento)
);
create index if not exists wai_publicidad_envios_hilo_idx on gestlok_chat_private.wai_publicidad_envios(sucursal_id,hilo_id,creado_at desc);
alter table gestlok_chat_private.wai_publicidad_config enable row level security;
alter table gestlok_chat_private.wai_publicidad_envios enable row level security;
revoke all on gestlok_chat_private.wai_publicidad_config,gestlok_chat_private.wai_publicidad_envios from public,anon,authenticated;

-- No se admiten fotos de otras tiendas (ni siquiera del local modelo),
-- URLs externas, ni referencias que no existan en el bucket ya autorizado.
create or replace function gestlok_chat_private.wai_publicidad_imagen_valida(s uuid,u text)
returns boolean language sql stable set search_path='' as $f$
 select coalesce(u='' or (
  u ~ ('^https://[a-z0-9]+\.supabase\.co/storage/v1/object/public/gestlok-chat-cartas/'||s::text||'/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$')
  and gestlok_chat_private.wai_imagen_permitida(s,u)
  and exists(select 1 from storage.objects o where o.bucket_id='gestlok-chat-cartas'
   and o.name=split_part(u,'/gestlok-chat-cartas/',2))
 ),false);
$f$;
revoke all on function gestlok_chat_private.wai_publicidad_imagen_valida(uuid,text) from public,anon,authenticated;

create or replace function public.gestlok_chat_wai_publicidad_config(p_sucursal uuid,p_accion text default 'obtener',p_texto text default null,p_imagen_url text default null,p_modo text default null)
returns jsonb language plpgsql security definer set search_path='' as $f$
declare c gestlok_chat_private.wai_publicidad_config%rowtype; t text; u text;
begin
 if auth.uid() is null or coalesce(gestlok_chat_private.wai_portal_nivel(p_sucursal),'') not in ('gestionar','configurar') then raise exception 'Sin permiso' using errcode='42501';end if;
 if p_accion='guardar' then
  if not coalesce(gestlok_chat_private.wai_configuracion_local_autorizada(p_sucursal),false) then raise exception 'Sin permiso para editar publicidad' using errcode='42501';end if;
  t=btrim(coalesce(p_texto,''));u=btrim(coalesce(p_imagen_url,''));
  if length(t)>1000 or length(u)>1500 or p_modo is null or p_modo not in ('canal','publicidad','ambos') then raise exception 'Configuración de publicidad inválida' using errcode='22023';end if;
  if not gestlok_chat_private.wai_publicidad_imagen_valida(p_sucursal,u) then raise exception 'Subí una imagen de este local' using errcode='22023';end if;
  insert into gestlok_chat_private.wai_publicidad_config(sucursal_id,texto,imagen_url,modo,actualizado_por)
  values(p_sucursal,t,u,p_modo,auth.uid())
  on conflict(sucursal_id) do update set texto=excluded.texto,imagen_url=excluded.imagen_url,modo=excluded.modo,
   version=case when (wai_publicidad_config.texto,wai_publicidad_config.imagen_url,wai_publicidad_config.modo)
    is distinct from (excluded.texto,excluded.imagen_url,excluded.modo) then gen_random_uuid() else wai_publicidad_config.version end,
   actualizado_at=now(),actualizado_por=excluded.actualizado_por;
 elsif p_accion is distinct from 'obtener' then raise exception 'Acción inválida' using errcode='22023';end if;
 select * into c from gestlok_chat_private.wai_publicidad_config where sucursal_id=p_sucursal;
 return jsonb_build_object('sucursal_id',p_sucursal,'texto',coalesce(c.texto,''),'imagen_url',coalesce(c.imagen_url,''),
  'modo',coalesce(c.modo,'ambos'),'version',c.version,'configurado',coalesce(c.texto<>'' or c.imagen_url<>'',false));
end$f$;

create or replace function public.gestlok_chat_wai_publicidad_enviar(p_sucursal uuid,p_piloto uuid,p_evento uuid,p_version uuid)
returns boolean language plpgsql security definer set search_path='' as $f$
declare a gestlok_chat_private.wai_pilotos%rowtype; p gestlok_chat_private.wai_pilotos%rowtype;
 c gestlok_chat_private.wai_publicidad_config%rowtype; h uuid; m uuid; m2 uuid; e2 uuid; old gestlok_chat_private.wai_publicidad_envios%rowtype;
begin
 if auth.uid() is null or coalesce(gestlok_chat_private.wai_portal_nivel(p_sucursal),'') not in ('gestionar','configurar') then raise exception 'Sin permiso' using errcode='42501';end if;
 if p_evento is null or p_version is null then raise exception 'Publicidad inválida' using errcode='22023';end if;
 select * into a from gestlok_chat_private.wai_pilotos where id=p_piloto and sucursal_id=p_sucursal;
 if not found then raise exception 'Conversación no disponible' using errcode='22023';end if;
 h:=gestlok_chat_private.wai_hilo(a);
 -- Serializa clics/reintentos de este contacto; no bloquea otras conversaciones.
 perform pg_advisory_xact_lock(hashtextextended('wai.publicidad:'||p_sucursal::text||':'||h::text,0));
 select * into old from gestlok_chat_private.wai_publicidad_envios where sucursal_id=p_sucursal and evento=p_evento;
 if found then
  if old.hilo_id=h and old.version=p_version and old.creado_por=auth.uid() then return true;end if;
  raise exception 'Evento de publicidad inválido' using errcode='22023';
 end if;
 select * into c from gestlok_chat_private.wai_publicidad_config where sucursal_id=p_sucursal for share;
 if not found or c.modo='canal' or (c.texto='' and c.imagen_url='') then raise exception 'Configurá la publicidad de este local primero' using errcode='22023';end if;
 if c.version is distinct from p_version then raise exception 'La publicidad cambió. Actualizá el chat antes de enviar.' using errcode='22023';end if;
 if exists(select 1 from gestlok_chat_private.wai_publicidad_envios x where x.sucursal_id=p_sucursal and x.hilo_id=h and x.version=c.version and x.creado_at>clock_timestamp()-interval '30 seconds') then raise exception 'Ya enviaste esta publicidad. Revisá el chat.' using errcode='22023';end if;
 select x.* into p from gestlok_chat_private.wai_pilotos x where x.sucursal_id=a.sucursal_id and x.habilitacion_id=a.habilitacion_id and gestlok_chat_private.whatsapp_exclusion_key(x.tester)=gestlok_chat_private.whatsapp_exclusion_key(a.tester) and not x.cancelado and x.vence_at>now() order by x.creado_at desc,x.id desc limit 1 for update;
 if not found then raise exception 'Reabrí el chat antes de enviar publicidad' using errcode='22023';end if;
 if c.imagen_url<>'' then
  if not gestlok_chat_private.wai_publicidad_imagen_valida(p_sucursal,c.imagen_url) then raise exception 'La imagen ya no está disponible. Revisá Ajustes.' using errcode='22023';end if;
  if not exists(select 1 from gestlok_chat_private.wai_sesiones w where w.habilitacion_id=p.habilitacion_id and w.imagenes_at>now()-interval '30 seconds' and w.imagenes_at>=w.solicitada_at and w.motor_fotos='actual' and w.motor_fotos_at>now()-interval '30 seconds') then raise exception 'El conector todavía no está listo para enviar imágenes. Revisá la conexión y su versión.' using errcode='22023';end if;
 end if;
 if exists(select 1 from gestlok_chat_private.wai_mensajes where piloto_id=p.id and direccion='salida' and evento=p_evento::text) then raise exception 'Evento ya utilizado' using errcode='22023';end if;
 -- El motor vigente entrega una foto nativa sin pie; texto + foto son dos
 -- salidas consecutivas en la misma transacción, con un solo clic del usuario.
 perform public.gestlok_chat_wai_bandeja(p_sucursal,'responder',p_piloto,case when c.imagen_url<>'' then 'Publicidad · imagen' else c.texto end,p_evento::text);
 update gestlok_chat_private.wai_mensajes set imagen_url=nullif(c.imagen_url,''),creado_at=clock_timestamp()
 where piloto_id=p.id and direccion='salida' and evento=p_evento::text and creado_por=auth.uid() and estado='pendiente' returning id into m;
 if not found then raise exception 'No se pudo preparar la publicidad';end if;
 if c.imagen_url<>'' and c.texto<>'' then
  e2:=gen_random_uuid();
  perform public.gestlok_chat_wai_bandeja(p_sucursal,'responder',p_piloto,c.texto,e2::text);
  update gestlok_chat_private.wai_mensajes set creado_at=greatest(clock_timestamp(),(select creado_at+interval '1 microsecond' from gestlok_chat_private.wai_mensajes where id=m))
  where piloto_id=p.id and direccion='salida' and evento=e2::text and creado_por=auth.uid() and estado='pendiente' returning id into m2;
  if not found then raise exception 'No se pudo preparar el texto de publicidad';end if;
 end if;
 insert into gestlok_chat_private.wai_publicidad_envios(sucursal_id,evento,hilo_id,version,creado_por,mensaje_id,texto_id)
 values(p_sucursal,p_evento,h,c.version,auth.uid(),m,m2);
 return true;
end$f$;
revoke all on function public.gestlok_chat_wai_publicidad_config(uuid,text,text,text,text),public.gestlok_chat_wai_publicidad_enviar(uuid,uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.gestlok_chat_wai_publicidad_config(uuid,text,text,text,text),public.gestlok_chat_wai_publicidad_enviar(uuid,uuid,uuid,uuid) to authenticated;
