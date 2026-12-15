-- Plantilla predeterminada de agradecimiento WAI, exacta según la usuaria.
-- Conserva la clasificación, el alcance y el comportamiento de la cola.
do $patch$
declare d text;
 anterior constant text := '¡Muchas gracias por tus lindas palabras! ❤️ Nos alegra mucho saber que tuviste una buena experiencia con Mi Gusto. ¡Te esperamos pronto!';
 nueva constant text := '¡Muchas gracias por tus lindas palabras! ❤️ Nos alegra mucho saber que tuviste una buena experiencia . ¡Te esperamos pronto!';
begin
 d:=pg_get_functiondef('gestlok_chat_private.wai_agente_tick(gestlok_chat_private.wai_pilotos)'::regprocedure);
 if position('wai_migusto_elogio' in d)=0 or position(':elogio' in d)=0 then
  raise exception 'No está instalado el flujo de elogios';
 end if;
 if position(anterior in d)=0 and position(nueva in d)>0 then return;end if;
 if (length(d)-length(replace(d,anterior,'')))/length(anterior)<>1 or position(nueva in d)>0 then
  raise exception 'La plantilla cambió; revisar antes de actualizar';
 end if;
 execute replace(d,anterior,nueva);
end$patch$;
