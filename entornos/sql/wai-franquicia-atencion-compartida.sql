-- Franquicia: un único modelo de comportamiento. Los horarios, WhatsApp,
-- transferencias, enlaces, pagos, delivery, publicidad, stock y sesiones siguen siendo propios.
-- No se sobrescriben filas ni secretos de las sucursales seguidoras.
CREATE OR REPLACE FUNCTION gestlok_chat_private.wai_atencion_ajustes(p_sucursal uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select coalesce((select jsonb_build_object('pregunta',c.pregunta,'opciones',c.opciones,'bienvenida_auto',c.bienvenida_auto,'pedidos',c.pedidos,'agente_activo',c.agente_activo,'seguimiento_min',c.seguimiento_min,'cierre_auto',c.cierre_auto,'cierre_min',c.cierre_min) from gestlok_chat_private.wai_atencion_config c where c.sucursal_id in (p_sucursal,gestlok_chat_private.wai_franquicia_fuente(p_sucursal))
 order by (c.sucursal_id=coalesce(gestlok_chat_private.wai_franquicia_fuente(p_sucursal),p_sucursal)) desc
 limit 1),
 '{"pregunta":"¿En qué podemos ayudarte?","opciones":[{"id":"op1","label":"Consultar productos o servicios","respuesta":"","humano":true},{"id":"op2","label":"Consultar horarios y ubicación","respuesta":"","humano":true},{"id":"op3","label":"Hablar con una persona","respuesta":"","humano":true}],"bienvenida_auto":false,"pedidos":true,"agente_activo":false,"seguimiento_min":2,"cierre_auto":false,"cierre_min":15}'::jsonb)
$function$;

CREATE OR REPLACE FUNCTION public.gestlok_chat_wai_atencion_config(p_sucursal uuid, p_config jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare opciones jsonb;v jsonb;k int:=0;pregunta text; anterior jsonb; seguimiento int; cierre int;
begin
 if auth.uid() is null or not gestlok_chat_private.wai_configuracion_local_autorizada(p_sucursal) or gestlok_chat_private.wai_portal_nivel(p_sucursal) is distinct from 'configurar' then raise exception 'Configuración exclusiva de administración' using errcode='42501';end if;
 if auth.uid() is null or gestlok_chat_private.wai_portal_nivel(p_sucursal) is null then raise exception 'Sin permiso' using errcode='42501';end if;
 if p_config is null then return gestlok_chat_private.wai_atencion_ajustes(p_sucursal)||jsonb_build_object('franquicia',gestlok_chat_private.wai_franquicia_info(p_sucursal));end if;
 perform gestlok_chat_private.wai_franquicia_editar(p_sucursal);
 if jsonb_typeof(p_config) is distinct from 'object' or jsonb_typeof(p_config->'pregunta') is distinct from 'string' or jsonb_typeof(p_config->'opciones') is distinct from 'array' or jsonb_typeof(p_config->'bienvenida_auto') is distinct from 'boolean' or jsonb_typeof(p_config->'pedidos') is distinct from 'boolean' then raise exception 'Configuración inválida';end if;
 anterior=gestlok_chat_private.wai_atencion_ajustes(p_sucursal);
 if (p_config ? 'agente_activo' and jsonb_typeof(p_config->'agente_activo') is distinct from 'boolean') or (p_config ? 'cierre_auto' and jsonb_typeof(p_config->'cierre_auto') is distinct from 'boolean') then raise exception 'Configuración inválida';end if;
 if (p_config ? 'seguimiento_min' and (p_config->>'seguimiento_min' is null or p_config->>'seguimiento_min' !~ '^[0-9]{1,4}$')) or (p_config ? 'cierre_min' and (p_config->>'cierre_min' is null or p_config->>'cierre_min' !~ '^[0-9]{1,4}$')) then raise exception 'Tiempo inválido';end if;
 seguimiento=coalesce((p_config->>'seguimiento_min')::int,(anterior->>'seguimiento_min')::int);
 cierre=coalesce((p_config->>'cierre_min')::int,(anterior->>'cierre_min')::int);
 if seguimiento not between 1 and 20 or cierre not between 1 and 1440 then raise exception 'Tiempo fuera del rango permitido';end if;
 pregunta=btrim(p_config->>'pregunta');
 if length(pregunta) not between 2 and 120 or jsonb_array_length(p_config->'opciones') not between 2 and 6 then raise exception 'Completá una pregunta y entre 2 y 6 opciones';end if;
 opciones='[]'::jsonb;
 for v in select value from jsonb_array_elements(p_config->'opciones') loop
  if jsonb_typeof(v) is distinct from 'object' or jsonb_typeof(v->'label') is distinct from 'string' or length(btrim(v->>'label')) not between 1 and 60 or jsonb_typeof(v->'respuesta') is distinct from 'string' or length(v->>'respuesta')>400 or jsonb_typeof(v->'humano') is distinct from 'boolean' then raise exception 'Opción inválida';end if;
  if not (v->>'humano')::boolean and nullif(btrim(v->>'respuesta'),'') is null then raise exception 'Completá la respuesta automática o elegí atención humana';end if;
  if exists(select 1 from jsonb_array_elements(opciones) x where lower(x->>'label')=lower(btrim(v->>'label'))) then raise exception 'Las opciones deben ser diferentes';end if;
  if nullif(v->>'imagen_url','') is not null and (not gestlok_chat_private.wai_imagen_permitida(p_sucursal,v->>'imagen_url') or v->>'imagen_url' not like '%/storage/v1/object/public/gestlok-chat-cartas/'||p_sucursal::text||'/%') then raise exception 'Foto ajena al local';end if;
  k=k+1;opciones=opciones||jsonb_build_array(jsonb_build_object('id','op'||k,'label',btrim(v->>'label'),'respuesta',btrim(v->>'respuesta'),'humano',(v->>'humano')::boolean)||case when not (v->>'humano')::boolean and nullif(v->>'imagen_url','') is not null then jsonb_build_object('imagen_url',v->>'imagen_url') else '{}'::jsonb end);
 end loop;
 insert into gestlok_chat_private.wai_atencion_config(sucursal_id,pregunta,opciones,bienvenida_auto,pedidos,agente_activo,seguimiento_min,cierre_auto,cierre_min) values(p_sucursal,pregunta,opciones,(p_config->>'bienvenida_auto')::boolean,(p_config->>'pedidos')::boolean,coalesce((p_config->>'agente_activo')::boolean,(anterior->>'agente_activo')::boolean),seguimiento,coalesce((p_config->>'cierre_auto')::boolean,(anterior->>'cierre_auto')::boolean),cierre)
 on conflict(sucursal_id) do update set pregunta=excluded.pregunta,opciones=excluded.opciones,bienvenida_auto=excluded.bienvenida_auto,pedidos=excluded.pedidos,agente_activo=excluded.agente_activo,seguimiento_min=excluded.seguimiento_min,cierre_auto=excluded.cierre_auto,cierre_min=excluded.cierre_min,actualizado_at=now();
 return gestlok_chat_private.wai_atencion_ajustes(p_sucursal)||jsonb_build_object('franquicia',gestlok_chat_private.wai_franquicia_info(p_sucursal));
end$function$;

CREATE OR REPLACE FUNCTION gestlok_chat_private.wai_mensaje_pedido_render(p_sucursal uuid, p_url text)
 RETURNS text
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select replace(coalesce((select c.plantilla from gestlok_chat_private.wai_mensajes_pedido_config c where c.sucursal_id=coalesce(gestlok_chat_private.wai_franquicia_fuente(p_sucursal),p_sucursal)),
 gestlok_chat_private.wai_mensaje_pedido_predeterminado(p_sucursal)),'{{enlace}}',p_url)
$function$;

CREATE OR REPLACE FUNCTION public.gestlok_chat_wai_admin_mensaje_pedido(p_accion text, p_tenant uuid, p_local text, p_plantilla text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s uuid; f uuid; u uuid; t text; predeterminado text; personalizado text; url text;
begin
 if auth.uid() is null or not gestlok_chat_private.es_creadora_chat() then raise exception 'Solo administradora' using errcode='42501';end if;
 u=gestlok_platform.require_admin();
 select id into s from gestlok_chat_private.sucursales where tenant_id=p_tenant and local_id=p_local;
 if s is null then raise exception 'Local no perteneciente a empresa' using errcode='42501';end if;
 f=coalesce(gestlok_chat_private.wai_franquicia_fuente(s),s);
 predeterminado=gestlok_chat_private.wai_mensaje_pedido_predeterminado(s);
 select e.url into url from gestlok_chat_private.wai_enlaces_pedidos e where e.sucursal_id=s;
 if p_accion='guardar' then
  perform gestlok_chat_private.wai_franquicia_editar(s);
  t=btrim(coalesce(p_plantilla,''));
  if length(t) not between 1 and 850 or length(t)-length(replace(t,'{{enlace}}',''))<>length('{{enlace}}') then
   raise exception 'Escribí el mensaje (hasta 850 caracteres) e incluí {{enlace}} una sola vez' using errcode='22023';end if;
  -- En una franquicia los enlaces son propios: solo se sustituye el marcador.
  if gestlok_chat_private.wai_franquicia_fuente(s) is not null and t~*'https?://' then
   raise exception 'Los enlaces pertenecen a cada local. Usá {{enlace}} en el mensaje compartido' using errcode='22023';end if;
  -- Reservar espacio para el aviso de horario cerrado que agrega el bot.
  if length(replace(t,'{{enlace}}',coalesce(url,'')))+100>1000
    or exists(select 1 from gestlok_chat_private.wai_enlaces_pedidos e where gestlok_chat_private.wai_franquicia_fuente(e.sucursal_id)=f
              and length(replace(t,'{{enlace}}',e.url))+100>1000) then
   raise exception 'El mensaje junto al enlace es demasiado largo. Acortá el texto.' using errcode='22023';end if;
  insert into gestlok_chat_private.wai_mensajes_pedido_config(sucursal_id,plantilla,actualizado_por) values(s,t,u)
  on conflict(sucursal_id) do update set plantilla=excluded.plantilla,actualizado_por=u,actualizado_at=now();
 elsif p_accion='restaurar' then
  perform gestlok_chat_private.wai_franquicia_editar(s);
  delete from gestlok_chat_private.wai_mensajes_pedido_config where sucursal_id=s;
 elsif p_accion is distinct from 'obtener' then raise exception 'Acción inválida' using errcode='22023';end if;
 select c.plantilla into personalizado from gestlok_chat_private.wai_mensajes_pedido_config c where c.sucursal_id=f;
 return jsonb_build_object('sucursal_id',s,'plantilla',coalesce(personalizado,predeterminado),'predeterminado',predeterminado,'personalizado',personalizado is not null,'url',url,'franquicia',gestlok_chat_private.wai_franquicia_info(s));
end$function$;

CREATE OR REPLACE FUNCTION gestlok_chat_private.wai_menu_invitar(p gestlok_chat_private.wai_pilotos, e text, intro text DEFAULT 'Armá tu pedido en nuestra carta interactiva:'::text)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare a gestlok_chat_private.wai_atencion_hilos%rowtype; enlace uuid; wai_despedida_migusto text := ''; review_url text;
begin
 if not gestlok_chat_private.wai_piloto_vigente(p) then return false;end if;
 if not gestlok_chat_private.wai_link_pedido_activo(p.sucursal_id) then return true;end if;
 if not exists(select 1 from gestlok_chat_private.wai_enlaces_pedidos where sucursal_id=p.sucursal_id) and (not exists(select 1 from gestlok_chat_private.wai_ofertas(p.sucursal_id,'menu_interactivo')) and not exists(select 1 from gestlok_chat_private.wai_menu_filas(p.sucursal_id) f where f.visible)) then return false;end if;
 select * into a from gestlok_chat_private.wai_atencion_hilos where hilo_id=gestlok_chat_private.wai_hilo(p) for update;
 if not found or a.manual or a.pendiente or a.ciclo_id is null or not exists(select 1 from gestlok_chat_private.wai_ciclos where id=a.ciclo_id and cerrado_at is null) then return false;end if;
 if exists(select 1 from gestlok_chat_private.sucursales s where s.id=p.sucursal_id and s.tenant_id in ('cb0dc04a-9a13-434f-a3d0-47f1d8f39670','e5de1eed-15be-4409-bd2f-fd83d814811d')) then
 select s.mensajes->>'resena_url' into review_url from gestlok_chat_private.sucursales s where s.id=p.sucursal_id;
 wai_despedida_migusto := E'\n\n¡Gracias por elegirnos! ❤️';
 if coalesce(gestlok_chat_private.url_resena_valida(review_url),false) then
 wai_despedida_migusto := wai_despedida_migusto || E'\nTu opinión es muy importante para nosotros. Dejanos tu reseña acá: ' || review_url;
 end if;
 wai_despedida_migusto := wai_despedida_migusto || E'\n\n¡Que disfrutes tu pedido!';
 end if;
 if gestlok_chat_private.wai_migusto_enlace(p.sucursal_id) is not null then
  return gestlok_chat_private.wai_pedido_encolar_enlace(p.id,e,
   gestlok_chat_private.wai_mensaje_pedido_render(p.sucursal_id,gestlok_chat_private.wai_migusto_enlace(p.sucursal_id))||
   case when exists(select 1 from gestlok_chat_private.sucursales s cross join lateral (select gestlok_chat_private.wai_autog_horario(s) as v) h where s.id=p.sucursal_id and coalesce((h.v->>'habilitado')::boolean,false) and not coalesce((h.v->>'abierto')::boolean,false))
    then chr(10)||chr(10)||'En este momento estamos cerrados. Consultá la disponibilidad de horarios en la aplicación.' else '' end,'mi_gusto');
 end if;
 if exists(select 1 from gestlok_chat_private.wai_enlaces_pedidos where sucursal_id=p.sucursal_id)
    and exists(select 1 from gestlok_chat_private.wai_mensajes_pedido_config where sucursal_id=coalesce(gestlok_chat_private.wai_franquicia_fuente(p.sucursal_id),p.sucursal_id)) then
  return gestlok_chat_private.wai_pedido_encolar_enlace(p.id,e,gestlok_chat_private.wai_mensaje_pedido_render(p.sucursal_id,(select url from gestlok_chat_private.wai_enlaces_pedidos where sucursal_id=p.sucursal_id)),'externo');
 end if;
 if exists(select 1 from gestlok_chat_private.wai_enlaces_pedidos where sucursal_id=p.sucursal_id) then
  return gestlok_chat_private.wai_pedido_encolar(p.id,e,'Realizá tu pedido acá: '||(select url from gestlok_chat_private.wai_enlaces_pedidos where sucursal_id=p.sucursal_id)||wai_despedida_migusto);
 end if;
 if not exists(select 1 from gestlok_chat_private.wai_ofertas(p.sucursal_id,'menu_interactivo') o where o.precio>0) then
  return gestlok_chat_private.wai_pedido_encolar(p.id,e,'Por el momento no tenemos productos disponibles para pedir. Consultá al local más tarde.');
 end if;
 insert into gestlok_chat_private.wai_menu_accesos(piloto_id,ciclo_id,evento) values(p.id,a.ciclo_id,e)
 on conflict(piloto_id,evento) do update set evento=excluded.evento returning id into enlace;
 return gestlok_chat_private.wai_pedido_encolar(p.id,e,intro||' https://gestlok.com.ar/chat/wai/menu/#'||enlace::text||wai_despedida_migusto);
end$function$;
