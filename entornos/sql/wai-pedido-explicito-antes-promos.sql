-- WAI: una compra explícita con enlace activo tiene prioridad sobre la encuesta de promociones.
-- No altera atención humana, programación aceptada ni pedidos en curso.
do $patch$
declare
 d text;
 a text:=$a$   promos=gestlok_chat_private.wai_promociones_opciones(paginas,m.texto);$a$;
 b text:=$b$   if not a.pendiente and (c->>'pedidos')::boolean
      and gestlok_chat_private.wai_migusto_enlace(s.id) is not null
      and gestlok_chat_private.wai_link_pedido_activo(s.id)
      and gestlok_chat_private.wai_migusto_intencion(m.texto,false)
      and not exists(select 1 from gestlok_chat_private.wai_pedidos o where o.hilo_id=a.hilo_id and o.estado<>'entregado' and o.atencion_finalizada_at is null and o.creado_at>clock_timestamp()-interval '4 hours') then
    promos:='[]'::jsonb;
   else
    promos=gestlok_chat_private.wai_promociones_opciones(paginas,m.texto);
   end if;$b$;
begin
 select pg_get_functiondef('gestlok_chat_private.wai_agente_tick(gestlok_chat_private.wai_pilotos)'::regprocedure) into strict d;
 if strpos(d,b)>0 then return;end if;
 if md5(d)<>'16a1e2000d8caef1e73f3fb4dd02e11f' or (length(d)-length(replace(d,a,'')))/length(a)<>1 then
  raise exception 'Versión WAI inesperada; no se modificó el agente';
 end if;
 execute replace(d,a,b);
end$patch$;
