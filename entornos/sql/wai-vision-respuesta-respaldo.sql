-- If vision is unavailable, acknowledge the picture without classifying it or approving payment.
do $patch$
declare d text; a text:=$a$ if not exists(select 1 from gestlok_chat_private.wai_vision_control where singleton and activo
  and (solo_sucursal is null or solo_sucursal=p.sucursal_id)) then return;end if;
 select x.ciclo_id,x.evento into c,e from gestlok_chat_private.wai_mensajes x where x.id=m and x.piloto_id=p.id and x.direccion='entrada' and x.adjunto_estado is not null;
 if c is null or e is null then return;end if;$a$; b text:=$b$ select x.ciclo_id,x.evento into c,e from gestlok_chat_private.wai_mensajes x where x.id=m and x.piloto_id=p.id and x.direccion='entrada' and x.adjunto_estado is not null;
 if c is null or e is null then return;end if;
 if not exists(select 1 from gestlok_chat_private.wai_vision_control where singleton and activo and endpoint is not null
  and (solo_sucursal is null or solo_sucursal=p.sucursal_id)) then
  -- Offline visual provider: never guess the category or confirm a payment.
  -- The menu remains paused while the team reviews the image; respect manual mode.
  if gestlok_chat_private.wai_piloto_vigente(p)
   and coalesce((gestlok_chat_private.wai_atencion_ajustes(p.sucursal_id)->>'agente_activo')::boolean,false)
   and exists(select 1 from gestlok_chat_private.wai_atencion_hilos w join gestlok_chat_private.wai_ciclos ci on ci.id=w.ciclo_id
     where w.hilo_id=h and w.ciclo_id=c and ci.cerrado_at is null and not w.manual_explicito and not w.manual) then
   perform gestlok_chat_private.wai_priorizar_humano(p);
   update gestlok_chat_private.wai_atencion_hilos set pendiente=true,actualizado_at=clock_timestamp() where hilo_id=h and ciclo_id=c;
   perform gestlok_chat_private.wai_encolar_respuesta_automatica(p,'vision:'||m,'imagen_desconocida');
  end if;
  return;
 end if;$b$;
begin
 select pg_get_functiondef('gestlok_chat_private.wai_vision_recibir(uuid,gestlok_chat_private.wai_pilotos)'::regprocedure) into strict d;
 if strpos(d,'Offline visual provider: never guess the category')>0 then return;end if;
 if (length(d)-length(replace(d,a,'')))/length(a)<>1 then raise exception 'Función de visión cambió: revisar';end if;
 execute replace(d,a,b);
end$patch$;
