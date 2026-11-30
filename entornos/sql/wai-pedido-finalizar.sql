-- GESTLOK WAI · Cierre del pedido (30/11/2026).
-- 1) Aceptar → aviso «en preparación» (sin reseña ni cierre).
-- 2) Listo para retirar / En camino → aviso + invitación a reseña; con eso termina
--    la atención del cliente y empiezan las 4 horas de posventa
--    (Tuve un problema / otro pedido / hablar con una persona).
-- 3) «Finalizar pedido» (acción entregar) → el local lo da por entregado SIN avisar al cliente.
begin;
create or replace function pg_temp.wai_cambiar(d text, viejo text, nuevo text, veces int) returns text language plpgsql as $f$
begin
 if (length(d)-length(replace(d,viejo,'')))/length(viejo)<>veces then
  raise exception 'WAI finalizar: se esperaban % aparición(es) de «%»',veces,left(viejo,70);
 end if;
 return replace(d,viejo,nuevo);
end$f$;
do $cambios$
declare d text; x record;
begin
 for x in select * from (values
  ('public.gestlok_chat_wai_pedido(uuid,uuid,text,uuid,text,integer,uuid)','f6e83d5c3b46501e86da887b22060a0c'),
  ('public.gestlok_chat_wai_piloto_motor(uuid,text,uuid,text,uuid,text,text,text,uuid,text)','c0489af64104a7d7bc8471e5f46bf74a'),
  ('gestlok_chat_private.wai_cerrar_tras_resena(gestlok_chat_private.wai_pilotos)','9a3b4b188a9e9f3ef5543f482ab36711'),
  ('gestlok_chat_private.wai_resena_invitar(gestlok_chat_private.wai_pilotos,gestlok_chat_private.wai_pedidos)','390dfa108b4d4235b9faa916ee28699e')) v(f,h) loop
  if md5(pg_get_functiondef(x.f::regprocedure))<>x.h then raise exception 'WAI finalizar: % cambió; revisar antes de migrar',x.f;end if;
 end loop;

 -- Acción «entregar»: no necesita conexión ni envía mensajes.
 d=pg_get_functiondef('public.gestlok_chat_wai_pedido(uuid,uuid,text,uuid,text,integer,uuid)'::regprocedure);
 d=pg_temp.wai_cambiar(d,$o$return true;end if;return false;
 end if;$o$,$n$return true;end if;return false;
 end if;
 if p_accion='entregar' then
  -- Finaliza el pedido para el local sin enviar ningún aviso al cliente.
  select * into o from gestlok_chat_private.wai_pedidos where id=p_pedido and hilo_id=a.id for update;
  if not found then raise exception 'Pedido no disponible';end if;
  if o.estado='entregado' then return true;end if;
  if o.estado not in ('listo','en_camino') then raise exception 'Primero avisale al cliente que el pedido está listo o en camino';end if;
  update gestlok_chat_private.wai_pedidos set estado='entregado',atencion_finalizada_at=coalesce(atencion_finalizada_at,clock_timestamp()),consulta_at=null,actualizado_at=now() where id=o.id;
  if o.atencion_finalizada_at is null then
   update gestlok_chat_private.wai_atencion_hilos set ficha=null,modalidad=null,espera_modalidad=false,ultima_carta=null,actualizado_at=clock_timestamp()
   where hilo_id=a.id and ciclo_id=o.ciclo_id and not pendiente and not manual and pedido_solicitado_at is null and coalesce(ficha->>'estado','confirmado')='confirmado';
  end if;
  return true;
 end if;$n$,1);
 execute d;

 -- La reseña y el cierre de la atención pasan al aviso de Listo / En camino.
 d=pg_get_functiondef('public.gestlok_chat_wai_piloto_motor(uuid,text,uuid,text,uuid,text,text,text,uuid,text)'::regprocedure);
 d=pg_temp.wai_cambiar(d,$o$if p_estado='aceptado' and m.evento like 'pedido:%:preparacion' then$o$,$n$if p_estado='aceptado' and (m.evento like 'pedido:%:listo' or m.evento like 'pedido:%:en_camino') then$n$,1);
 d=pg_temp.wai_cambiar(d,$o$m.evento in ('pedido:'||o.id||':preparacion','pedido:'||o.id||':entregado') and o.estado in ('preparacion','listo','en_camino','entregado')$o$,
  $n$m.evento in ('pedido:'||o.id||':listo','pedido:'||o.id||':en_camino') and o.estado in ('listo','en_camino','entregado')$n$,1);
 d=pg_temp.wai_cambiar(d,$o$(m.evento like 'pedido:%:preparacion' or m.evento like 'pedido:%:resena') then perform gestlok_chat_private.wai_cerrar_tras_resena(p)$o$,
  $n$(m.evento like 'pedido:%:listo' or m.evento like 'pedido:%:en_camino' or m.evento like 'pedido:%:resena') then perform gestlok_chat_private.wai_cerrar_tras_resena(p)$n$,1);
 execute d;

 d=pg_get_functiondef('gestlok_chat_private.wai_cerrar_tras_resena(gestlok_chat_private.wai_pilotos)'::regprocedure);
 d=pg_temp.wai_cambiar(d,$o$m.evento='pedido:'||o.id||':preparacion' and (not coalesce(gestlok_chat_private.url_resena_valida(o.resena_enlace),false) or strpos(m.texto,o.resena_enlace)>0)$o$,
  $n$m.evento in ('pedido:'||o.id||':listo','pedido:'||o.id||':en_camino') and (not coalesce(gestlok_chat_private.url_resena_valida(o.resena_enlace),false) or o.wai_resena_momento='desactivada' or strpos(m.texto,o.resena_enlace)>0)$n$,1);
 d=pg_temp.wai_cambiar(d,$o$exists(select 1 from gestlok_chat_private.wai_mensajes m where m.evento='pedido:'||o.id||':preparacion' and m.estado='aceptado')$o$,
  $n$exists(select 1 from gestlok_chat_private.wai_mensajes m where m.evento in ('pedido:'||o.id||':listo','pedido:'||o.id||':en_camino') and m.estado='aceptado')$n$,1);
 execute d;

 -- «Al entregar» ya no envía aviso: la reseña va siempre con Listo / En camino (salvo desactivada).
 d=pg_get_functiondef('gestlok_chat_private.wai_resena_invitar(gestlok_chat_private.wai_pilotos,gestlok_chat_private.wai_pedidos)'::regprocedure);
 d=pg_temp.wai_cambiar(d,$o$if o.wai_resena_momento='desactivada' or (o.wai_resena_momento='entrega' and (o.estado<>'entregado' or not exists(select 1 from gestlok_chat_private.wai_mensajes m where m.evento='pedido:'||o.id||':entregado' and m.estado='aceptado'))) then return true;end if;$o$,
  $n$if o.wai_resena_momento='desactivada' then return true;end if;$n$,1);
 execute d;
end$cambios$;
commit;
