-- GESTLOK WAI · Una sola bienvenida (30/11/2026).
-- Con el asistente APAGADO, el bot envía la bienvenida y los botones del Editor del bot
-- (una vez por contacto). Los botones con mensaje propio responden texto/foto; el resto
-- pasa a una persona. La bienvenida y opciones viejas de «Atención WAI» quedan guardadas sin uso.
begin;
create or replace function pg_temp.wai_cambiar(d text, viejo text, nuevo text, veces int) returns text language plpgsql as $f$
begin
 if (length(d)-length(replace(d,viejo,'')))/length(viejo)<>veces then raise exception 'WAI bienvenida: se esperaban % aparición(es) de «%»',veces,left(viejo,70);end if;
 return replace(d,viejo,nuevo);
end$f$;
create or replace function gestlok_chat_private.wai_menu_sin_asistente(s uuid)
 returns jsonb language sql stable set search_path to '' as $f$
 select jsonb_build_object('pregunta',i->>'pregunta','opciones',(select jsonb_agg(case when v->>'id' ~ '^resp_[a-f0-9]{32}$' then v||'{"humano":false}'::jsonb else jsonb_build_object('id',v->>'id','label',v->>'label','humano',true) end order by q) from jsonb_array_elements(i->'opciones') with ordinality w(v,q)))
 from (select gestlok_chat_private.wai_autog_inicio(s) i) z
$f$;
revoke all on function gestlok_chat_private.wai_menu_sin_asistente(uuid) from public,anon,authenticated;
do $cambios$
declare d text;
begin
 d=pg_get_functiondef('gestlok_chat_private.wai_atencion_tick(gestlok_chat_private.wai_pilotos)'::regprocedure);
 if md5(d)<>'326413e863d434b164d426bec630ee69' then raise exception 'WAI bienvenida: wai_atencion_tick cambió; revisar';end if;
 d=pg_temp.wai_cambiar(d,$o$not (c->>'agente_activo')::boolean and (c->>'bienvenida_auto')::boolean and$o$,$n$not (c->>'agente_activo')::boolean and$n$,1);
 d=pg_temp.wai_cambiar(d,$o$perform gestlok_chat_private.wai_encolar_menu(p,'menu:auto:'||p.id,c);$o$,$n$perform gestlok_chat_private.wai_encolar_menu(p,'menu:auto:'||p.id,gestlok_chat_private.wai_menu_sin_asistente(p.sucursal_id));$n$,1);
 execute d;
end$cambios$;
commit;
