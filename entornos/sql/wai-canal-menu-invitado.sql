-- La invitación sólo se envía por una selección explícita o por el botón manual.
-- El historial permanece por sucursal y contacto normalizado, incluso al cambiar de ciclo.
alter table gestlok_chat_private.wai_mensajes add column if not exists canal_invitacion boolean not null default false;
create index if not exists wai_mensajes_canal_piloto_idx on gestlok_chat_private.wai_mensajes(piloto_id) where canal_invitacion;
create index if not exists wai_pilotos_canal_contacto_idx on gestlok_chat_private.wai_pilotos(sucursal_id,gestlok_chat_private.whatsapp_exclusion_key(tester));
-- Reconocer también las invitaciones anteriores a esta versión, sin modificar su texto ni estado.
update gestlok_chat_private.wai_mensajes m set canal_invitacion=true
from gestlok_chat_private.wai_pilotos p join gestlok_chat_private.wai_canal_config c on c.sucursal_id=p.sucursal_id and c.url<>''
where m.piloto_id=p.id and m.direccion='salida' and not m.canal_invitacion and strpos(m.texto,c.url)>0;

create or replace function gestlok_chat_private.wai_canal_estado(s uuid, contacto text)
returns text language sql stable set search_path='' as $f$
 select case
  when bool_or(m.estado='aceptado') then 'enviada'
  when bool_or(m.estado='incierto' or (m.estado='reservado' and m.reservado_at<now()-interval '45 seconds') or (m.estado='pendiente' and (p.cancelado or p.vence_at<=now()))) then 'incierta'
  when bool_or(m.estado in ('pendiente','reservado')) then 'pendiente'
 end
 from gestlok_chat_private.wai_pilotos p join gestlok_chat_private.wai_mensajes m on m.piloto_id=p.id
 where p.sucursal_id=s and gestlok_chat_private.whatsapp_exclusion_key(p.tester)=gestlok_chat_private.whatsapp_exclusion_key(contacto)
  and m.direccion='salida' and m.canal_invitacion and (m.cancelada_at is null or m.estado='aceptado')
$f$;

create or replace function gestlok_chat_private.wai_canal_opciones(p gestlok_chat_private.wai_pilotos, opts jsonb)
returns jsonb language plpgsql stable set search_path='' as $f$
begin
 -- El conector admite hasta seis opciones simples. No quitar botones configurados.
 if jsonb_typeof(opts) is distinct from 'array' or jsonb_array_length(opts) not between 2 and 5
 or exists(select 1 from jsonb_array_elements(opts) x where x->>'id'='canal_whatsapp' or x->>'label'='Unirme al canal de WhatsApp')
 or not exists(select 1 from gestlok_chat_private.wai_canal_config c where c.sucursal_id=p.sucursal_id and c.url<>'')
 or gestlok_chat_private.wai_canal_estado(p.sucursal_id,p.tester) is not null then return opts;end if;
 return opts||'[{"id":"canal_whatsapp","label":"Unirme al canal de WhatsApp","humano":false}]'::jsonb;
end$f$;

-- Aplicar sólo a los menús generales de saludo, regreso o local cerrado.
create or replace function gestlok_chat_private.wai_canal_menu_general(p gestlok_chat_private.wai_pilotos, pregunta text, opts jsonb)
returns jsonb language plpgsql stable set search_path='' as $f$
declare d jsonb;
begin
 if not exists(select 1 from gestlok_chat_private.wai_canal_config c where c.sucursal_id=p.sucursal_id and c.url<>'') then return opts;end if;
 d=gestlok_chat_private.wai_autog_inicio(p.sucursal_id);
 if pregunta=d->>'pregunta' and opts=d->'opciones' then return gestlok_chat_private.wai_canal_opciones(p,opts);end if;
 d=gestlok_chat_private.wai_autog_menu(p.sucursal_id,'regreso');
 if pregunta=d->>'pregunta' and opts=d->'opciones' then return gestlok_chat_private.wai_canal_opciones(p,opts);end if;
 d=gestlok_chat_private.wai_autog_menu(p.sucursal_id,'cerrado');
 if pregunta=d->>'pregunta' and opts <@ (d->'opciones') then return gestlok_chat_private.wai_canal_opciones(p,opts);end if;
 return opts;
end$f$;

-- Mantener siempre el orden piloto -> candado por contacto para no competir con
-- el motor. El candado complementa el estado persistente ante clics simultáneos.
create or replace function gestlok_chat_private.wai_canal_bloquear(p gestlok_chat_private.wai_pilotos)
returns void language plpgsql set search_path='' as $f$
begin
 perform 1 from gestlok_chat_private.wai_pilotos x where x.id=p.id for update;
 perform pg_advisory_xact_lock(hashtextextended(p.sucursal_id::text||':canal:'||gestlok_chat_private.whatsapp_exclusion_key(p.tester),0));
end$f$;

create or replace function gestlok_chat_private.wai_canal_encolar(p gestlok_chat_private.wai_pilotos,e text)
returns boolean language plpgsql set search_path='' as $f$
declare mensaje text;
begin
 perform gestlok_chat_private.wai_canal_bloquear(p);
 -- Una selección antigua, posterior a un envío manual, no duplica el mensaje.
 if gestlok_chat_private.wai_canal_estado(p.sucursal_id,p.tester) is not null then return true;end if;
 select replace(c.plantilla,'{{enlace}}',c.url) into mensaje from gestlok_chat_private.wai_canal_config c where c.sucursal_id=p.sucursal_id and c.url<>'' for share;
 if not found then return true;end if;
 if not gestlok_chat_private.wai_pedido_encolar(p.id,e,mensaje) then return false;end if;
 update gestlok_chat_private.wai_mensajes set canal_invitacion=true where piloto_id=p.id and direccion='salida' and evento=e;
 return true;
end$f$;

create or replace function public.gestlok_chat_wai_canal_invitar(p_sucursal uuid,p_piloto uuid,p_evento text)
returns boolean language plpgsql security definer set search_path='' as $f$
declare a gestlok_chat_private.wai_pilotos%rowtype; p gestlok_chat_private.wai_pilotos%rowtype; mensaje text;
begin
 if auth.uid() is null or coalesce(gestlok_chat_private.wai_portal_nivel(p_sucursal),'') not in ('gestionar','configurar') then
  raise exception 'Sin permiso' using errcode='42501';end if;
 select * into a from gestlok_chat_private.wai_pilotos where id=p_piloto and sucursal_id=p_sucursal;
 if not found then raise exception 'Conversación no disponible' using errcode='22023';end if;
 -- Mismo piloto que usa la respuesta manual vigente de bandeja.
 select x.* into p from gestlok_chat_private.wai_pilotos x where x.sucursal_id=a.sucursal_id and x.habilitacion_id=a.habilitacion_id and gestlok_chat_private.whatsapp_exclusion_key(x.tester)=gestlok_chat_private.whatsapp_exclusion_key(a.tester) and not x.cancelado and x.vence_at>now() order by x.creado_at desc,x.id desc limit 1 for update;
 if not found then raise exception 'Conversación no disponible' using errcode='22023';end if;
 perform gestlok_chat_private.wai_canal_bloquear(p);
 if exists(select 1 from gestlok_chat_private.wai_mensajes m where m.piloto_id=p.id and m.direccion='salida' and m.evento=p_evento and m.canal_invitacion) then return true;end if;
 if gestlok_chat_private.wai_canal_estado(p.sucursal_id,p.tester) is not null then raise exception 'Este contacto ya tiene una invitación registrada. Revisá el chat.' using errcode='22023';end if;
 select replace(c.plantilla,'{{enlace}}',c.url) into mensaje from gestlok_chat_private.wai_canal_config c where c.sucursal_id=p_sucursal and c.url<>'' for share;
 if not found then raise exception 'Este local todavía no tiene un canal configurado' using errcode='22023';end if;
 perform public.gestlok_chat_wai_bandeja(p_sucursal,'responder',p_piloto,mensaje,p_evento);
 update gestlok_chat_private.wai_mensajes set canal_invitacion=true where piloto_id=p.id and direccion='salida' and evento=p_evento and texto=btrim(mensaje);
 if not found then raise exception 'No se confirmó la invitación';end if;
 return true;
end$f$;

revoke all on function gestlok_chat_private.wai_canal_estado(uuid,text),gestlok_chat_private.wai_canal_opciones(gestlok_chat_private.wai_pilotos,jsonb),gestlok_chat_private.wai_canal_menu_general(gestlok_chat_private.wai_pilotos,text,jsonb),gestlok_chat_private.wai_canal_bloquear(gestlok_chat_private.wai_pilotos),gestlok_chat_private.wai_canal_encolar(gestlok_chat_private.wai_pilotos,text) from public,anon,authenticated;
revoke all on function public.gestlok_chat_wai_canal_invitar(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.gestlok_chat_wai_canal_invitar(uuid,uuid,text) to authenticated;

-- Parches mínimos sobre el motor publicado: no cambiar el algoritmo de saludos,
-- los botones de pedidos, la vinculación o las reglas del voto original.
do $patch$
declare d text; a text; b text;
begin
 d=pg_get_functiondef('gestlok_chat_private.wai_agente_poll(gestlok_chat_private.wai_pilotos,text,text,jsonb)'::regprocedure);
 if strpos(d,'wai_canal_menu_general(')=0 then
  a=$old$ t=pregunta||chr(10)$old$;
  b=$new$ opciones=gestlok_chat_private.wai_canal_menu_general(p,pregunta,opciones);
 t=pregunta||chr(10)$new$;
  if strpos(d,a)=0 then raise exception 'Revisar wai_agente_poll';end if;
  execute replace(d,a,b);
 end if;

 d=pg_get_functiondef('gestlok_chat_private.wai_encolar_menu(gestlok_chat_private.wai_pilotos,text,jsonb)'::regprocedure);
 if strpos(d,'wai_canal_opciones(')=0 then
  a=$old$ texto=(c->>'pregunta')$old$;
  b=$new$ c=jsonb_set(c,'{opciones}',gestlok_chat_private.wai_canal_opciones(p,c->'opciones'));
 texto=(c->>'pregunta')$new$;
  if strpos(d,a)=0 then raise exception 'Revisar wai_encolar_menu';end if;
  execute replace(d,a,b);
 end if;

 d=pg_get_functiondef('gestlok_chat_private.wai_recibir_voto(gestlok_chat_private.wai_pilotos,text,text,text)'::regprocedure);
 if strpos(d,'wai_canal_encolar(')=0 then
  a=$old$ if o is null then return null;end if;$old$;
  b=a||$new$
 -- El voto ya fue validado contra el contacto, encuesta original y ciclo vigente.
 if p_opcion='canal_whatsapp' and m.interaccion->>'tipo' in ('agente','menu') then
  h=gestlok_chat_private.wai_hilo(p);
  if not coalesce((select x.manual from gestlok_chat_private.wai_atencion_hilos x where x.hilo_id=h),false) then
   if not gestlok_chat_private.wai_canal_encolar(p,'canal:voto:'||m.id) then return null;end if;
  end if;
  update gestlok_chat_private.wai_mensajes set opcion_elegida=p_opcion,opcion_at=now(),opcion_respuesta_at=now() where id=m.id;
  insert into gestlok_chat_private.wai_mensajes(piloto_id,direccion,texto,estado,evento,jid,agente_procesado_at)
   values(p.id,'entrada','Seleccionó: '||(o->>'label'),'recibido','agente-voto:'||m.id||':'||p_opcion,p_jid,clock_timestamp())
   on conflict(piloto_id,direccion,evento) do nothing returning id into entrada;
  if entrada is not null and m.interaccion->>'tipo'='agente' then perform gestlok_chat_private.wai_ciclo_entrada(p,entrada);end if;
  return jsonb_build_object('ok',true,'cerrada',true);
 end if;$new$;
  if (length(d)-length(replace(d,a,'')))/length(a)<>1 then raise exception 'Revisar wai_recibir_voto';end if;
  execute replace(d,a,b);
 end if;

 d=pg_get_functiondef('public.gestlok_chat_wai_bandeja(uuid,text,uuid,text,text)'::regprocedure);
 if strpos(d,'''canal_invitacion_estado''')=0 then
  a=$old$   'transferencia_configurada',$old$;
  b=$new$   'canal_invitacion_estado',gestlok_chat_private.wai_canal_estado(p_sucursal,d.cliente),
   'transferencia_configurada',$new$;
  if (length(d)-length(replace(d,a,'')))/length(a)<>1 then raise exception 'Revisar canal en bandeja';end if;
  execute replace(d,a,b);
 end if;
end$patch$;
