-- GESTLOK WAI · Pedido por enlace externo: cierre y cliente que vuelve (05/12/2026).
-- Pedido de la dueña para Munro y Torcuato (vale para todo local con enlace de pedidos):
-- 1) Después del mensaje «Realizá tu pedido acá: …» la atención termina sola, SIN avisar
--    al cliente (2 minutos después de entregado, si el cliente no escribió nada más).
-- 2) Si el cliente escribe dentro de las 4 h, el bot lo reconoce y muestra el menú de
--    regreso: Ver carta / Hacer un pedido / Tuve un problema con mi pedido / Hablar con una persona.
-- 3) «Tuve un problema» (botón o texto de reclamo): disculpa, pide que cuente la situación,
--    avisa que pronto se comunican y pasa la conversación a una persona del local.
-- El menú de regreso sigue editable por local en «Editor del bot».
begin;
create or replace function pg_temp.wai_cambiar(d text, viejo text, nuevo text, veces int) returns text language plpgsql as $f$
begin
 if (length(d)-length(replace(d,viejo,'')))/length(viejo)<>veces then
  raise exception 'WAI regreso: se esperaban % aparición(es) de «%»',veces,left(viejo,70);
 end if;
 return replace(d,viejo,nuevo);
end$f$;

alter table gestlok_chat_private.wai_ciclos drop constraint if exists wai_ciclos_motivo_check;
alter table gestlok_chat_private.wai_ciclos add constraint wai_ciclos_motivo_check check(motivo in ('manual','inactividad','resena','pedido_enlace'));

-- El cliente escribe dentro de las 4 h de una atención cerrada por pedido con enlace.
create or replace function gestlok_chat_private.wai_regreso_enlace(p gestlok_chat_private.wai_pilotos, ciclo uuid)
 returns boolean language sql stable set search_path to '' as $f$
 select exists(select 1 from gestlok_chat_private.wai_ciclos z join gestlok_chat_private.wai_ciclos act on act.id=ciclo
  where z.hilo_id=gestlok_chat_private.wai_hilo(p) and z.id<>act.id and z.motivo='pedido_enlace'
   and z.cerrado_at<=act.inicio_at and act.inicio_at<z.cerrado_at+interval '4 hours')
$f$;

-- Reclamo escrito por el cliente (mismas frases que la posventa de pedidos propios).
create or replace function gestlok_chat_private.wai_regreso_problema(t text)
 returns boolean language sql stable set search_path to '' as $f$
 select gestlok_chat_private.wai_normalizar(t) ~ '\m(tuve un problema|tengo un problema|hay un problema|problema con mi pedido|reclamo|queja|pedido equivocado|pedido incompleto|pedido (llego|vino) (mal|incompleto|frio|equivocado|sin)|faltante|no (me )?llego|no recibi|no me (trajeron|mandaron|enviaron)|me (llego|mandaron|trajeron) (mal|frio|equivocado|otra cosa)|me falt(o|an|aba)|falt(o|an|aron)|vino (sin|incompleto|frio)|llego (sin|incompleto|frio)|no vino|no estaban)\M'
$f$;

do $cambios$
declare d text; x record;
begin
 for x in select * from (values
  ('gestlok_chat_private.wai_agente_tick(gestlok_chat_private.wai_pilotos)','a293013c43c6e6c6e4bd3d51bf9dfce9'),
  ('gestlok_chat_private.wai_cierre_tick(gestlok_chat_private.wai_pilotos)','dcf0b3633e93efcd08ccbe939245d413'),
  ('gestlok_chat_private.wai_autog_menu_default(uuid,text)','13a6077c9caee753ba61afbb5e159a22'),
  ('gestlok_chat_private.wai_cerrar_hilo(uuid,text)','9411b19dac3f1afd3bcb305e4da0a0bd')) v(f,h) loop
  if md5(pg_get_functiondef(x.f::regprocedure))<>x.h then raise exception 'WAI regreso: % cambió; revisar antes de migrar',x.f;end if;
 end loop;

 -- Menú de regreso predeterminado (lo usan los locales que no lo personalizaron).
 d=pg_get_functiondef('gestlok_chat_private.wai_autog_menu_default(uuid,text)'::regprocedure);
 d=pg_temp.wai_cambiar(d,'{"id":"pedido","label":"Hacer otro pedido"},{"id":"reciente_humano","label":"Atención al cliente"},{"id":"reciente_problema","label":"Tuve un problema"}',
  '{"id":"catalogo","label":"Ver carta"},{"id":"pedido","label":"Hacer un pedido"},{"id":"reciente_problema","label":"Tuve un problema con mi pedido"},{"id":"humano","label":"Hablar con una persona"}',1);
 execute d;

 -- Cierre silencioso después del enlace de pedido.
 d=pg_get_functiondef('gestlok_chat_private.wai_cierre_tick(gestlok_chat_private.wai_pilotos)'::regprocedure);
 d=pg_temp.wai_cambiar(d,$o$ h=gestlok_chat_private.wai_hilo(p); c=gestlok_chat_private.wai_atencion_ajustes(p.sucursal_id);
$o$,$n$ h=gestlok_chat_private.wai_hilo(p); c=gestlok_chat_private.wai_atencion_ajustes(p.sucursal_id);
 -- Pedido por enlace externo: entregado el enlace y sin nada nuevo en 2 minutos,
 -- la atención termina sin aviso al cliente. Si vuelve dentro de 4 h ve el menú de regreso.
 if exists(select 1 from gestlok_chat_private.wai_atencion_hilos a
   join gestlok_chat_private.wai_ciclos ci on ci.id=a.ciclo_id and ci.cerrado_at is null
   join gestlok_chat_private.wai_mensajes l on l.ciclo_id=ci.id and l.direccion='salida' and l.evento like 'agente:%'
    and l.texto like 'Realizá tu pedido acá: %' and l.estado='aceptado' and l.cancelada_at is null
    and coalesce(l.entregado_at,l.reservado_at,l.creado_at)<=clock_timestamp()-interval '2 minutes'
   where a.hilo_id=h and not a.manual and not a.pendiente and a.ficha is null
    and not exists(select 1 from gestlok_chat_private.wai_mensajes x where x.ciclo_id=ci.id and x.direccion='entrada' and x.creado_at>l.creado_at)
    and not exists(select 1 from gestlok_chat_private.wai_mensajes x where x.ciclo_id=ci.id and x.direccion='salida' and x.creado_at>l.creado_at and x.estado in ('pendiente','reservado') and x.cancelada_at is null)
    and not exists(select 1 from gestlok_chat_private.wai_pedidos o where o.hilo_id=h and o.creado_at>clock_timestamp()-interval '4 hours')) then
  -- El pedido se hace afuera: un texto de pedido anterior no debe mantener abierta la atención.
  update gestlok_chat_private.wai_atencion_hilos set pedido_solicitado_at=null,pedido_texto=null where hilo_id=h and ficha is null;
  if gestlok_chat_private.wai_cerrar_hilo(h,'pedido_enlace') then return;end if;
 end if;
$n$,1);
 execute d;

 -- Cliente que vuelve dentro de las 4 h de un pedido por enlace.
 d=pg_get_functiondef('gestlok_chat_private.wai_agente_tick(gestlok_chat_private.wai_pilotos)'::regprocedure);
 d=pg_temp.wai_cambiar(d,$o$  if m.evento like 'agente-voto:%:reciente_problema' then
$o$,$n$  if a.ficha is null and gestlok_chat_private.wai_regreso_enlace(p,a.ciclo_id)
     and not exists(select 1 from gestlok_chat_private.wai_pedido_reciente(p) r where r.id is not null) then
   if m.evento like 'agente-voto:%:reciente_problema' or (m.evento not like 'agente-voto:%' and gestlok_chat_private.wai_regreso_problema(m.texto)) then
    -- Disculpa, pide el detalle y pasa a una persona del local (aviso de atención humana).
    if not gestlok_chat_private.wai_pedido_encolar(p.id,'agente:'||m.id,'Lamentamos mucho lo ocurrido 🙏. Contanos qué pasó con tu pedido y en breve una persona del local se va a comunicar con vos.') then exit;end if;
    update gestlok_chat_private.wai_mensajes set agente_procesado_at=clock_timestamp() where piloto_id=p.id and ciclo_id=a.ciclo_id and direccion='entrada' and agente_procesado_at is null;
    update gestlok_chat_private.wai_atencion_hilos set pendiente=true,manual=true,actualizado_at=clock_timestamp() where hilo_id=a.hilo_id;
    exit;
   elsif m.evento not like 'agente-voto:%' and not exists(select 1 from gestlok_chat_private.wai_mensajes x where x.ciclo_id=a.ciclo_id and x.direccion='salida' and x.evento like 'agente:%' and x.cancelada_at is null) then
    -- Primer mensaje del regreso: el bot lo reconoce y ofrece el menú de regreso.
    if not gestlok_chat_private.wai_agente_poll(p,'agente:'||m.id,gestlok_chat_private.wai_autog_menu(s.id,'regreso')->>'pregunta',gestlok_chat_private.wai_autog_menu(s.id,'regreso')->'opciones') then exit;end if;
    update gestlok_chat_private.wai_mensajes set agente_procesado_at=clock_timestamp() where id=m.id;
    continue;
   end if;
  end if;
  if m.evento like 'agente-voto:%:reciente_problema' then
$n$,1);
 execute d;
end$cambios$;
commit;
