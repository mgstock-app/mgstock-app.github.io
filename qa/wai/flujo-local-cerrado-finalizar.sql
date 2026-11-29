-- QA (se deshace sola): local cerrado → saludo, Ver carta, categoría con foto y precios,
-- Seguir viendo la carta y Programar pedido. Usa el laboratorio de producción
-- «mi-gusto-mi-gusto-prueba»; nunca Munro ni Torcuato. Ejecutar fuera del horario de apertura.
do $qa$
declare p gestlok_chat_private.wai_pilotos; c uuid; m gestlok_chat_private.wai_mensajes; r text:=''; x record; poll uuid; ok boolean; paso text; est text; n int:=0;
begin
 select w.* into p from gestlok_chat_private.wai_pilotos w join gestlok_chat_private.sucursales s on s.id=w.sucursal_id
  join gestlok_chat_private.wai_atencion_hilos h on h.hilo_id=gestlok_chat_private.wai_hilo(w)
  where s.slug='mi-gusto-mi-gusto-prueba' and h.ciclo_id is not null and not h.manual and h.ficha is null order by w.vence_at desc limit 1;
 if p.id is null then raise exception 'Sin conversación de laboratorio';end if;
 select h.ciclo_id into c from gestlok_chat_private.wai_atencion_hilos h where h.hilo_id=gestlok_chat_private.wai_hilo(p);
 select estado into est from gestlok_chat_private.wai_mensajes where direccion='entrada' order by creado_at desc limit 1;
 delete from gestlok_chat_private.wai_programaciones where ciclo_id=c;
 foreach paso in array array['Hola','programar_carta','programar_cc_empanadas_sabores','programar_no'] loop
  n:=n+1;
  if paso not like 'programar_%' then
   insert into gestlok_chat_private.wai_mensajes(piloto_id,direccion,texto,estado,evento,ciclo_id) values(p.id,'entrada',paso,est,'qa-cerrado-'||n,c) returning * into m;
  else
   select id into poll from gestlok_chat_private.wai_mensajes where piloto_id=p.id and direccion='salida' and evento=(select pregunta_evento from gestlok_chat_private.wai_programaciones where ciclo_id=c);
   insert into gestlok_chat_private.wai_mensajes(piloto_id,direccion,texto,estado,evento,ciclo_id) values(p.id,'entrada','voto',est,'agente-voto:'||poll||':'||paso,c) returning * into m;
  end if;
  ok:=gestlok_chat_private.wai_fuera_horario(p,m);
  r:=r||chr(10)||'## '||paso||' -> '||ok;
  for x in select texto,interaccion,imagen_url from gestlok_chat_private.wai_mensajes where piloto_id=p.id and direccion='salida' and estado='pendiente' and creado_at>=now() order by creado_at,id loop
   r:=r||chr(10)||'  * '||left(replace(x.texto,chr(10),' / '),120)||case when x.imagen_url is not null then ' [FOTO]' else '' end
     ||case when x.interaccion is not null then ' [ENCUESTA: '||(select string_agg(o->>'label',' | ') from jsonb_array_elements(x.interaccion->'opciones') o)||']' else '' end;
  end loop;
  update gestlok_chat_private.wai_mensajes set creado_at=now()-interval '1 second' where piloto_id=p.id and direccion='salida' and estado='pendiente' and creado_at>=now();
 end loop;
 r:=r||chr(10)||'programacion='||(select estado from gestlok_chat_private.wai_programaciones where ciclo_id=c);
 if (select estado from gestlok_chat_private.wai_programaciones where ciclo_id=c) is distinct from 'rechazado' then raise exception 'No se canceló el flujo';end if;
 if not exists(select 1 from gestlok_chat_private.wai_mensajes msg where msg.piloto_id=p.id and msg.direccion='salida' and msg.texto='¡Gracias por escribirnos! Te esperamos cuando abramos.' and msg.evento like 'agente:%:horario') then raise exception 'Falta despedida';end if;
 raise exception using errcode='ZX009', message='QA finalización desde categoría OK (rollback)';
end $qa$;
