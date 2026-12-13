-- Mensaje de enlace externo editable por sucursal; no se modifican textos ni enlaces existentes.
create table if not exists gestlok_chat_private.wai_mensajes_pedido_config (
 sucursal_id uuid primary key references gestlok_chat_private.sucursales(id),
 plantilla text not null check(length(btrim(plantilla)) between 1 and 850
  and length(plantilla)-length(replace(plantilla,'{{enlace}}',''))=length('{{enlace}}')),
 actualizado_at timestamptz not null default now(),
 actualizado_por uuid not null
);
alter table gestlok_chat_private.wai_mensajes_pedido_config enable row level security;
revoke all on gestlok_chat_private.wai_mensajes_pedido_config from public,anon,authenticated;
-- La identidad del mensaje no depende de las palabras que el comercio edita.
alter table gestlok_chat_private.wai_mensajes add column if not exists tipo_enlace_pedido text
 check(tipo_enlace_pedido in ('mi_gusto','externo'));

create or replace function gestlok_chat_private.wai_mensaje_pedido_predeterminado(p_sucursal uuid)
returns text language sql stable set search_path='' as $f$
 select case when s.tenant_id in ('cb0dc04a-9a13-434f-a3d0-47f1d8f39670','e5de1eed-15be-4409-bd2f-fd83d814811d','7e570000-0000-4000-8000-00000000000a')
 then '¡Hola! 👋 Bienvenido a Mi Gusto ❤️'||chr(10)||chr(10)||
 'Para realizar tu pedido de manera rápida y sencilla, te invitamos a ingresar a nuestra aplicación, donde podrás elegir tus sabores favoritos y conocer nuestras promociones.'||chr(10)||chr(10)||
 '📲 Realizá tu pedido acá:'||chr(10)||'{{enlace}}'||chr(10)||chr(10)||
 'Si necesitás ayuda para registrarte, utilizar la aplicación o tenés alguna duda, ¡estamos para ayudarte! 😊'
 else 'Realizá tu pedido acá: {{enlace}}' end
 from gestlok_chat_private.sucursales s where s.id=p_sucursal
$f$;

create or replace function gestlok_chat_private.wai_mensaje_pedido_render(p_sucursal uuid,p_url text)
returns text language sql stable set search_path='' as $f$
 select replace(coalesce((select c.plantilla from gestlok_chat_private.wai_mensajes_pedido_config c where c.sucursal_id=p_sucursal),
 gestlok_chat_private.wai_mensaje_pedido_predeterminado(p_sucursal)),'{{enlace}}',p_url)
$f$;

-- Evitar que al cambiar luego la URL, un mensaje personalizado exceda el límite
-- del transporte. Conserva el enlace anterior si se intenta guardar uno incompatible.
create or replace function gestlok_chat_private.wai_validar_enlace_mensaje_config()
returns trigger language plpgsql set search_path='' as $f$
begin
 if exists(select 1 from gestlok_chat_private.wai_mensajes_pedido_config c
  where c.sucursal_id=new.sucursal_id and length(replace(c.plantilla,'{{enlace}}',new.url))+100>1000) then
  raise exception 'El enlace y el mensaje personalizado juntos son demasiado largos. Acortá el mensaje primero.' using errcode='22023';
 end if;
 return new;
end$f$;
revoke all on function gestlok_chat_private.wai_validar_enlace_mensaje_config() from public,anon,authenticated;
drop trigger if exists wai_validar_enlace_mensaje_config on gestlok_chat_private.wai_enlaces_pedidos;
create trigger wai_validar_enlace_mensaje_config before insert or update of url on gestlok_chat_private.wai_enlaces_pedidos
for each row execute function gestlok_chat_private.wai_validar_enlace_mensaje_config();

-- El mismo permiso administrativo que el enlace externo, pero guardado independiente.
create or replace function public.gestlok_chat_wai_admin_mensaje_pedido(p_accion text,p_tenant uuid,p_local text,p_plantilla text default null)
returns jsonb language plpgsql security definer set search_path='' as $f$
declare s uuid; u uuid; t text; predeterminado text; personalizado text; url text;
begin
 if auth.uid() is null or not gestlok_chat_private.es_creadora_chat() then raise exception 'Solo administradora' using errcode='42501';end if;
 u=gestlok_platform.require_admin();
 select id into s from gestlok_chat_private.sucursales where tenant_id=p_tenant and local_id=p_local;
 if s is null then raise exception 'Local no perteneciente a empresa' using errcode='42501';end if;
 predeterminado=gestlok_chat_private.wai_mensaje_pedido_predeterminado(s);
 select e.url into url from gestlok_chat_private.wai_enlaces_pedidos e where e.sucursal_id=s;
 if p_accion='guardar' then
  t=btrim(coalesce(p_plantilla,''));
  if length(t) not between 1 and 850 or length(t)-length(replace(t,'{{enlace}}',''))<>length('{{enlace}}') then
   raise exception 'Escribí el mensaje (hasta 850 caracteres) e incluí {{enlace}} una sola vez' using errcode='22023';end if;
  -- Reservar espacio para el aviso de horario cerrado que agrega el bot.
  if length(replace(t,'{{enlace}}',coalesce(url,'')))+100>1000 then
   raise exception 'El mensaje junto al enlace es demasiado largo. Acortá el texto.' using errcode='22023';end if;
  insert into gestlok_chat_private.wai_mensajes_pedido_config(sucursal_id,plantilla,actualizado_por) values(s,t,u)
  on conflict(sucursal_id) do update set plantilla=excluded.plantilla,actualizado_por=u,actualizado_at=now();
 elsif p_accion='restaurar' then
  delete from gestlok_chat_private.wai_mensajes_pedido_config where sucursal_id=s;
 elsif p_accion is distinct from 'obtener' then raise exception 'Acción inválida' using errcode='22023';end if;
 select c.plantilla into personalizado from gestlok_chat_private.wai_mensajes_pedido_config c where c.sucursal_id=s;
 return jsonb_build_object('sucursal_id',s,'plantilla',coalesce(personalizado,predeterminado),'predeterminado',predeterminado,'personalizado',personalizado is not null,'url',url);
end$f$;
revoke all on function public.gestlok_chat_wai_admin_mensaje_pedido(text,uuid,text,text) from public,anon,authenticated;
grant execute on function public.gestlok_chat_wai_admin_mensaje_pedido(text,uuid,text,text) to authenticated;

-- Igual que wai_pedido_encolar: conserva idempotencia y límite de envíos.
-- La clasificación se guarda al insertar, sin cambiar la clave del evento.
create or replace function gestlok_chat_private.wai_pedido_encolar_enlace(p_piloto uuid,p_evento text,p_texto text,p_tipo text)
returns boolean language plpgsql set search_path='' as $f$
begin
 if exists(select 1 from gestlok_chat_private.wai_mensajes m where m.piloto_id=p_piloto and m.direccion='salida' and m.evento=p_evento) then return true;end if;
 if (select count(*) from gestlok_chat_private.wai_mensajes m where m.piloto_id=p_piloto and m.direccion='salida' and m.origen is distinct from 'telefono') >=120 then return false;end if;
 insert into gestlok_chat_private.wai_mensajes(piloto_id,direccion,texto,estado,evento,origen,tipo_enlace_pedido)
 values(p_piloto,'salida',p_texto,'pendiente',p_evento,'wai',p_tipo) on conflict(piloto_id,direccion,evento) do nothing;
 return true;
end$f$;
revoke all on function gestlok_chat_private.wai_mensaje_pedido_predeterminado(uuid),gestlok_chat_private.wai_mensaje_pedido_render(uuid,text),gestlok_chat_private.wai_pedido_encolar_enlace(uuid,text,text,text) from public,anon,authenticated;

-- Reemplazos acotados para preservar el motor actual de cada entorno.
do $patch$
declare d text; anterior text; nuevo text; largo text:=$old$l.texto like '¡Hola! 👋 Bienvenido a Mi Gusto ❤️%📲 Realizá tu pedido acá:%'$old$;
begin
 d=pg_get_functiondef('gestlok_chat_private.wai_menu_invitar(gestlok_chat_private.wai_pilotos,text,text)'::regprocedure);
 if position('wai_pedido_encolar_enlace' in d)>0 then
  if position('tipo_enlace_pedido' in pg_get_functiondef('gestlok_chat_private.wai_agente_tick(gestlok_chat_private.wai_pilotos)'::regprocedure))=0
    or position('tipo_enlace_pedido' in pg_get_functiondef('gestlok_chat_private.wai_cierre_tick(gestlok_chat_private.wai_pilotos)'::regprocedure))=0 then
   raise exception 'Parche parcial de mensajes de pedido';
  end if;
  return;
 end if;
 anterior=$old$  return gestlok_chat_private.wai_pedido_encolar(p.id,e,
   '¡Hola! 👋 Bienvenido a Mi Gusto ❤️'||chr(10)||chr(10)||
   'Para realizar tu pedido de manera rápida y sencilla, te invitamos a ingresar a nuestra aplicación, donde podrás elegir tus sabores favoritos y conocer nuestras promociones.'||chr(10)||chr(10)||
   '📲 Realizá tu pedido acá:'||chr(10)||gestlok_chat_private.wai_migusto_enlace(p.sucursal_id)||chr(10)||chr(10)||
   'Si necesitás ayuda para registrarte, utilizar la aplicación o tenés alguna duda, ¡estamos para ayudarte! 😊'||$old$;
 nuevo=$new$  return gestlok_chat_private.wai_pedido_encolar_enlace(p.id,e,
   gestlok_chat_private.wai_mensaje_pedido_render(p.sucursal_id,gestlok_chat_private.wai_migusto_enlace(p.sucursal_id))||$new$;
 if (length(d)-length(replace(d,anterior,'')))/length(anterior)<>1 then raise exception 'Contenido Mi Gusto inesperado';end if;
 d=replace(d,anterior,nuevo);
 anterior=$old$then chr(10)||chr(10)||'En este momento estamos cerrados. Consultá la disponibilidad de horarios en la aplicación.' else '' end);$old$;
 nuevo=$new$then chr(10)||chr(10)||'En este momento estamos cerrados. Consultá la disponibilidad de horarios en la aplicación.' else '' end,'mi_gusto');$new$;
 if position(anterior in d)=0 then raise exception 'Aviso de cierre inesperado';end if;
 d=replace(d,anterior,nuevo);
 -- En otros comercios el mensaje anterior continúa si nadie personalizó el texto.
 anterior=$old$ if exists(select 1 from gestlok_chat_private.wai_enlaces_pedidos where sucursal_id=p.sucursal_id) then
$old$;
 nuevo=$new$ if exists(select 1 from gestlok_chat_private.wai_enlaces_pedidos where sucursal_id=p.sucursal_id)
    and exists(select 1 from gestlok_chat_private.wai_mensajes_pedido_config where sucursal_id=p.sucursal_id) then
  return gestlok_chat_private.wai_pedido_encolar_enlace(p.id,e,gestlok_chat_private.wai_mensaje_pedido_render(p.sucursal_id,(select url from gestlok_chat_private.wai_enlaces_pedidos where sucursal_id=p.sucursal_id)),'externo');
 end if;
$new$||anterior;
 if (length(d)-length(replace(d,anterior,'')))/length(anterior)<>1 then raise exception 'Enlace externo inesperado';end if;
 execute replace(d,anterior,nuevo);

 d=pg_get_functiondef('gestlok_chat_private.wai_agente_tick(gestlok_chat_private.wai_pilotos)'::regprocedure);
 if (length(d)-length(replace(d,largo,'')))/length(largo)<>2 then raise exception 'Detección de fragmentos inesperada';end if;
 execute replace(d,largo,'(l.tipo_enlace_pedido=''mi_gusto'' or '||largo||')');

 d=pg_get_functiondef('gestlok_chat_private.wai_cierre_tick(gestlok_chat_private.wai_pilotos)'::regprocedure);
 anterior=$old$(l.texto like 'Realizá tu pedido acá: %' or l.texto like '¡Hola! 👋 Bienvenido a Mi Gusto ❤️%📲 Realizá tu pedido acá:%')$old$;
 nuevo='(l.tipo_enlace_pedido is not null or '||substr(anterior,2);
 if position(anterior in d)=0 then raise exception 'Detección de cierre inesperada';end if;
 d=replace(d,anterior,nuevo);
 anterior=$old$l.texto not like '¡Hola! 👋 Bienvenido a Mi Gusto ❤️%📲 Realizá tu pedido acá:%'$old$;
 nuevo='not (coalesce(l.tipo_enlace_pedido=''mi_gusto'',false) or '||largo||')';
 if position(anterior in d)=0 then raise exception 'Cierre de fragmentos inesperado';end if;
 execute replace(d,anterior,nuevo);
end$patch$;
