-- Manual, local Web actions only. No WhatsApp queue or push deliveries.
begin;
create table if not exists gestlok_chat_private.wai_web_consentimiento (
 conversacion_id uuid not null references gestlok_chat_private.conversaciones(id) on delete cascade,
 ciclo integer not null, permitido boolean not null, actualizado_at timestamptz not null default now(),
 primary key(conversacion_id,ciclo)
);
create table if not exists gestlok_chat_private.wai_web_envios (
 conversacion_id uuid not null references gestlok_chat_private.conversaciones(id) on delete cascade,
 ciclo integer not null, tipo text not null check(tipo in ('publicidad','retira')),
 version uuid not null, creado_at timestamptz not null default now(),
 primary key(conversacion_id,ciclo,tipo,version)
);
create table if not exists gestlok_chat_private.wai_web_retira_texto (
 sucursal_id uuid primary key references gestlok_chat_private.sucursales(id) on delete cascade,
 plantilla text not null check(length(plantilla) between 1 and 750),
 actualizado_por uuid not null, actualizado_at timestamptz not null default now()
);
alter table gestlok_chat_private.wai_web_retira_texto enable row level security;
revoke all on gestlok_chat_private.wai_web_retira_texto from public,anon,authenticated;
alter table gestlok_chat_private.wai_web_consentimiento enable row level security;
alter table gestlok_chat_private.wai_web_envios enable row level security;
revoke all on gestlok_chat_private.wai_web_consentimiento,gestlok_chat_private.wai_web_envios from public,anon,authenticated;
create or replace function public.gestlok_chat_srv_web_consentimiento(p_conversacion uuid,p_token_hash bytea,p_permitido boolean default null)
returns boolean language plpgsql security definer set search_path='' as $f$
declare c gestlok_chat_private.conversaciones; s gestlok_chat_private.sucursales;
begin
 c:=gestlok_chat_private.conversacion_de(p_conversacion,p_token_hash);
 select * into s from gestlok_chat_private.sucursales where id=c.sucursal_id and activa;
 if s.id is null or gestlok_chat_private.wai_web_config(s)->>'modo_pedido' is distinct from 'enlace' or c.cerrada_at is not null then return false;end if;
 if p_permitido is not null then
  insert into gestlok_chat_private.wai_web_consentimiento(conversacion_id,ciclo,permitido) values(c.id,c.ciclo,p_permitido)
  on conflict(conversacion_id,ciclo) do update set permitido=excluded.permitido,actualizado_at=now();
 end if;
 return coalesce((select permitido from gestlok_chat_private.wai_web_consentimiento where conversacion_id=c.id and ciclo=c.ciclo),false);
end$f$;
revoke all on function public.gestlok_chat_srv_web_consentimiento(uuid,bytea,boolean) from public,anon,authenticated;
grant execute on function public.gestlok_chat_srv_web_consentimiento(uuid,bytea,boolean) to service_role;

create or replace function gestlok_chat_private.wai_web_retira_base(s gestlok_chat_private.sucursales)
returns text language sql stable set search_path='' as $f$
 select case when s.slug='mi-gusto-munro' then '¡Hola Soy de Mi Gusto Munro. ¡Su pedido ya está listo para retirar!'
 else '¡Hola! Somos de Mi Gusto Don Torcuato. Tu pedido ya está listo para retirar.' end
 ||chr(10)||chr(10)||'{{resena}}'||chr(10)||chr(10)||'¡Gracias por elegirnos! ✨'
$f$;
revoke all on function gestlok_chat_private.wai_web_retira_base(gestlok_chat_private.sucursales) from public,anon,authenticated;
create or replace function public.gestlok_chat_panel_web_retira_config(p_sucursal uuid,p_texto text default null)
returns jsonb language plpgsql security definer set search_path='' as $f$
declare s gestlok_chat_private.sucursales; v text;
begin
 if auth.uid() is null then raise exception 'Sin permiso' using errcode='42501';end if;
 perform gestlok_chat_private.exigir(p_sucursal,'configurar');
 select * into s from gestlok_chat_private.sucursales where id=p_sucursal and activa;
 if s.id is null or gestlok_chat_private.wai_web_config(s)->>'modo_pedido' is distinct from 'enlace' then raise exception 'Local no disponible' using errcode='42501';end if;
 if p_texto is not null then
  v=btrim(p_texto);
  if length(v) not between 1 and 750 or v~*'https?://' or (length(v)-length(replace(v,'{{resena}}','')))>length('{{resena}}') then raise exception 'Texto inválido. Usá {{resena}} una vez o dejalo sin reseña, sin pegar enlaces.' using errcode='22023';end if;
  insert into gestlok_chat_private.wai_web_retira_texto(sucursal_id,plantilla,actualizado_por) values(s.id,v,auth.uid())
  on conflict(sucursal_id) do update set plantilla=excluded.plantilla,actualizado_por=excluded.actualizado_por,actualizado_at=now();
 end if;
 return jsonb_build_object('sucursal_id',s.id,'plantilla',coalesce((select plantilla from gestlok_chat_private.wai_web_retira_texto where sucursal_id=s.id),gestlok_chat_private.wai_web_retira_base(s)));
end$f$;
revoke all on function public.gestlok_chat_panel_web_retira_config(uuid,text) from public,anon;
grant execute on function public.gestlok_chat_panel_web_retira_config(uuid,text) to authenticated;

create or replace function public.gestlok_chat_panel_web_acciones(p_conversacion uuid,p_accion text default 'estado',p_version uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $f$
declare c gestlok_chat_private.conversaciones; s gestlok_chat_private.sucursales; a gestlok_chat_private.wai_publicidad_config;
 permitido boolean; enviado boolean; retirado boolean; valido boolean; abierto boolean; enlace text; texto_retira text;
 retira_version uuid:='00000000-0000-0000-0000-000000000001';
begin
 if auth.uid() is null or p_accion not in ('estado','publicidad','retira') then raise exception 'Acción no permitida' using errcode='42501';end if;
 if p_accion='estado' then select * into c from gestlok_chat_private.conversaciones where id=p_conversacion;
 else select * into c from gestlok_chat_private.conversaciones where id=p_conversacion for update;end if;
 if c.id is null then raise exception 'Conversación inexistente' using errcode='P0002';end if;
 perform gestlok_chat_private.exigir(c.sucursal_id,'gestionar');
 select * into s from gestlok_chat_private.sucursales where id=c.sucursal_id and activa;
 if s.id is null or gestlok_chat_private.wai_web_config(s)->>'modo_pedido' is distinct from 'enlace' then return jsonb_build_object('habilitado',false);end if;
 select * into a from gestlok_chat_private.wai_publicidad_config where sucursal_id=s.id;
 permitido:=coalesce((select x.permitido from gestlok_chat_private.wai_web_consentimiento x where x.conversacion_id=c.id and x.ciclo=c.ciclo),false);
 abierto:=c.cerrada_at is null and c.ultima_at>now()-interval '24 hours' and c.mensajes<400;
 valido:=a.sucursal_id is not null and (a.texto<>'' or a.imagen_url<>'') and gestlok_chat_private.wai_publicidad_imagen_valida(s.id,a.imagen_url);
 enviado:=exists(select 1 from gestlok_chat_private.wai_web_envios e where e.conversacion_id=c.id and e.ciclo=c.ciclo and e.tipo='publicidad' and e.version=a.version);
 retirado:=exists(select 1 from gestlok_chat_private.wai_web_envios e where e.conversacion_id=c.id and e.ciclo=c.ciclo and e.tipo='retira' and e.version=retira_version);
 enlace:=gestlok_chat_private.wai_link_resena_activo(s.id);
 texto_retira:=replace(coalesce((select plantilla from gestlok_chat_private.wai_web_retira_texto where sucursal_id=s.id),gestlok_chat_private.wai_web_retira_base(s)),
 '{{resena}}',case when enlace is null then '' else 'Nos ayudarías mucho dejándonos tu reseña y contándonos tu experiencia '||enlace end);
 if p_accion='publicidad' then
  if not abierto or not permitido or not valido or a.version is distinct from p_version then raise exception 'Publicidad no disponible: revisá consentimiento, configuración o chat' using errcode='22023';end if;
  if not enviado then
   if a.texto<>'' then perform public.gestlok_chat_panel_responder(c.id,a.texto,null);end if;
   if a.imagen_url<>'' then perform public.gestlok_chat_panel_responder(c.id,a.imagen_url,null);end if;
   insert into gestlok_chat_private.wai_web_envios(conversacion_id,ciclo,tipo,version) values(c.id,c.ciclo,'publicidad',a.version);
   enviado:=true;
  end if;
 elsif p_accion='retira' then
  if not abierto then raise exception 'La conversación ya no está disponible' using errcode='22023';end if;
  if not retirado then
   perform public.gestlok_chat_panel_responder(c.id,texto_retira,null);
   insert into gestlok_chat_private.wai_web_envios(conversacion_id,ciclo,tipo,version) values(c.id,c.ciclo,'retira',retira_version);
   retirado:=true;
  end if;
 end if;
 return jsonb_build_object('habilitado',true,'publicidad_configurada',valido,'consentimiento',permitido,
  'publicidad_enviada',enviado,'publicidad_version',a.version,'publicidad_texto',coalesce(a.texto,''),
  'publicidad_imagen',case when valido then a.imagen_url else '' end,
  'puede_publicidad',abierto and permitido and valido and not enviado,
  'retira_enviado',retirado,'puede_retira',abierto and not retirado,'retira_texto',texto_retira);
end$f$;
revoke all on function public.gestlok_chat_panel_web_acciones(uuid,text,uuid) from public,anon;
grant execute on function public.gestlok_chat_panel_web_acciones(uuid,text,uuid) to authenticated;
commit;
