-- WAI: botones dependientes de enlaces se resuelven siempre contra el local receptor.
-- No se inventan enlaces ni se reutilizan enlaces históricos desactivados.
begin;
create or replace function gestlok_chat_private.wai_link_pedido_activo(s uuid)
returns boolean language sql stable set search_path='' as $f$
 select exists(select 1 from gestlok_chat_private.wai_enlaces_pedidos e where e.sucursal_id=s and e.url~*'^https://[^[:space:]]+$')
$f$;
create or replace function gestlok_chat_private.wai_link_resena_activo(s uuid)
returns text language sql stable set search_path='' as $f$
 select case when gestlok_chat_private.url_resena_valida(l.mensajes->>'resena_url') and coalesce(gestlok_chat_private.wai_autog_config(s)->>'resena','confirmacion')<>'desactivada' then l.mensajes->>'resena_url' end from gestlok_chat_private.sucursales l where l.id=s
$f$;
create or replace function gestlok_chat_private.wai_filtrar_enlaces(s uuid,opts jsonb)
returns jsonb language sql stable set search_path='' as $f$
 select coalesce(jsonb_agg(v order by ord),'[]') from jsonb_array_elements(case when jsonb_typeof(opts)='array' then opts else '[]'::jsonb end) with ordinality x(v,ord)
 where (v->>'id' not in ('pedido','programar_si') or gestlok_chat_private.wai_link_pedido_activo(s))
 and (v->>'id'<>'canal_whatsapp' or exists(select 1 from gestlok_chat_private.wai_canal_config c where c.sucursal_id=s and c.url<>''))
 and (v->>'id' not in ('resena_si','resena_no') or gestlok_chat_private.wai_link_resena_activo(s) is not null)
$f$;

create or replace function pg_temp.wai_link_patch(d text,a text,b text)
returns text language plpgsql set search_path='' as $f$
begin
 if position(b in d)>0 then return d;end if;
 if (length(d)-length(replace(d,a,'')))/length(a)<>1 then raise exception 'Ancla de enlaces no encontrada: %',left(a,100);end if;
 return replace(d,a,b);
end$f$;
do $p$
declare d text;
begin
 d=pg_get_functiondef('gestlok_chat_private.wai_autog_default(uuid)'::regprocedure);
 d=pg_temp.wai_link_patch(d,$a$when (gestlok_chat_private.wai_atencion_ajustes(s)->>'pedidos')::boolean then$a$,$b$when (gestlok_chat_private.wai_atencion_ajustes(s)->>'pedidos')::boolean and gestlok_chat_private.wai_link_pedido_activo(s) then$b$);execute d;
 d=pg_get_functiondef('gestlok_chat_private.wai_autog_inicio(uuid)'::regprocedure);
 d=pg_temp.wai_link_patch(d,$a$ if jsonb_array_length(opts)<2 then$a$,$b$ opts=gestlok_chat_private.wai_filtrar_enlaces(s,opts);
 if jsonb_array_length(opts)<2 then$b$);execute d;
 d=pg_get_functiondef('gestlok_chat_private.wai_autog_menu_default(uuid,text)'::regprocedure);
 d=pg_temp.wai_link_patch(d,$a$ped boolean:=coalesce((gestlok_chat_private.wai_atencion_ajustes(s)->>'pedidos')::boolean,false);$a$,$b$ped boolean:=coalesce((gestlok_chat_private.wai_atencion_ajustes(s)->>'pedidos')::boolean,false) and gestlok_chat_private.wai_link_pedido_activo(s);$b$);
 d=pg_temp.wai_link_patch(d,$a$return '{"pregunta":"¡Hola de nuevo! ¿En qué podemos ayudarte?","opciones":[{"id":"catalogo","label":"Ver carta"},{"id":"pedido","label":"Hacer un pedido"},{"id":"reciente_problema","label":"Tuve un problema con mi pedido"},{"id":"humano","label":"Hablar con una persona"}]}'::jsonb;$a$,$b$return jsonb_build_object('pregunta','¡Hola de nuevo! ¿En qué podemos ayudarte?','opciones',gestlok_chat_private.wai_filtrar_enlaces(s,'[{"id":"catalogo","label":"Ver carta"},{"id":"pedido","label":"Hacer un pedido"},{"id":"reciente_problema","label":"Tuve un problema con mi pedido"},{"id":"humano","label":"Hablar con una persona"}]'::jsonb));$b$);
 d=pg_temp.wai_link_patch(d,$a$return '{"pregunta":"¿En qué podemos ayudarte?","opciones":[{"id":"programar_carta","label":"Ver carta"},{"id":"programar_si","label":"Programar pedido"},{"id":"programar_no","label":"No, gracias"}]}'::jsonb;$a$,$b$return jsonb_build_object('pregunta','¿En qué podemos ayudarte?','opciones',gestlok_chat_private.wai_filtrar_enlaces(s,'[{"id":"programar_carta","label":"Ver carta"},{"id":"programar_si","label":"Programar pedido"},{"id":"programar_no","label":"No, gracias"}]'::jsonb));$b$);execute d;
 d=pg_get_functiondef('gestlok_chat_private.wai_autog_menu(uuid,text)'::regprocedure);
 d=pg_temp.wai_link_patch(d,$a$ if jsonb_array_length(opts)<2 then$a$,$b$ opts=gestlok_chat_private.wai_filtrar_enlaces(s,opts);
 if jsonb_array_length(opts)<2 then$b$);execute d;
 d=pg_get_functiondef('gestlok_chat_private.wai_agente_poll(gestlok_chat_private.wai_pilotos,text,text,jsonb)'::regprocedure);
 d=pg_temp.wai_link_patch(d,$a$declare ok boolean; t text;$a$,$b$declare ok boolean; t text; anterior integer;$b$);
 d=pg_temp.wai_link_patch(d,$a$ opciones=gestlok_chat_private.wai_canal_menu_general(p,pregunta,opciones);$a$,$b$ opciones=gestlok_chat_private.wai_canal_menu_general(p,pregunta,opciones);anterior=jsonb_array_length(opciones);
 opciones=gestlok_chat_private.wai_filtrar_enlaces(p.sucursal_id,opciones);
 if jsonb_array_length(opciones)=0 then return true;end if;
 if anterior>1 and jsonb_array_length(opciones)=1 and not opciones @> '[{"id":"humano"}]' then opciones=opciones||'[{"id":"humano","label":"Hablar con una persona"}]'::jsonb;end if;$b$);execute d;
 d=pg_get_functiondef('gestlok_chat_private.wai_encolar_menu(gestlok_chat_private.wai_pilotos,text,jsonb)'::regprocedure);
 d=pg_temp.wai_link_patch(d,$a$ c=jsonb_set(c,'{opciones}',gestlok_chat_private.wai_canal_opciones(p,c->'opciones'));$a$,$b$ c=jsonb_set(c,'{opciones}',gestlok_chat_private.wai_filtrar_enlaces(p.sucursal_id,gestlok_chat_private.wai_canal_opciones(p,c->'opciones')));
 if jsonb_array_length(c->'opciones')=0 then return true;end if;$b$);execute d;
 d=pg_get_functiondef('gestlok_chat_private.wai_menu_invitar(gestlok_chat_private.wai_pilotos,text,text)'::regprocedure);
 d=pg_temp.wai_link_patch(d,$a$ if not gestlok_chat_private.wai_piloto_vigente(p) then return false;end if;$a$,$b$ if not gestlok_chat_private.wai_piloto_vigente(p) then return false;end if;
 if not gestlok_chat_private.wai_link_pedido_activo(p.sucursal_id) then return true;end if;$b$);execute d;
 d=pg_get_functiondef('gestlok_chat_private.wai_resena_invitar(gestlok_chat_private.wai_pilotos,gestlok_chat_private.wai_pedidos)'::regprocedure);
 d=pg_temp.wai_link_patch(d,$a$ if not coalesce(gestlok_chat_private.url_resena_valida(o.resena_enlace),false) then return true;end if;$a$,$b$ if not coalesce(gestlok_chat_private.url_resena_valida(o.resena_enlace),false) or gestlok_chat_private.wai_link_resena_activo(p.sucursal_id) is distinct from o.resena_enlace then return true;end if;$b$);execute d;
 d=pg_get_functiondef('gestlok_chat_private.wai_postventa_texto(gestlok_chat_private.wai_pilotos,uuid,text)'::regprocedure);
 d=pg_temp.wai_link_patch(d,$a$  if not coalesce(gestlok_chat_private.url_resena_valida(o.resena_enlace),false) then return false;end if;$a$,$b$  if not coalesce(gestlok_chat_private.url_resena_valida(o.resena_enlace),false) or gestlok_chat_private.wai_link_resena_activo(p.sucursal_id) is distinct from o.resena_enlace then return false;end if;$b$);execute d;
 d=pg_get_functiondef('gestlok_chat_private.wai_recibir_voto(gestlok_chat_private.wai_pilotos,text,text,text)'::regprocedure);
 d=pg_temp.wai_link_patch(d,$a$ if o is null then return null;end if;
 -- El voto ya fue validado$a$,$b$ if o is null then return null;end if;
 if p_opcion in ('pedido','programar_si') and not gestlok_chat_private.wai_link_pedido_activo(p.sucursal_id) then return jsonb_build_object('ok',true,'completo',true,'cerrada',true);end if;
 -- El voto ya fue validado$b$);
 d=pg_temp.wai_link_patch(d,$a$if p_opcion='resena_si' and gestlok_chat_private.url_resena_valida(pedido.resena_enlace) then$a$,$b$if p_opcion='resena_si' and gestlok_chat_private.url_resena_valida(pedido.resena_enlace) and gestlok_chat_private.wai_link_resena_activo(p.sucursal_id)=pedido.resena_enlace then$b$);execute d;
 d=pg_get_functiondef('gestlok_chat_private.wai_autog_resena_pedido()'::regprocedure);
 d=pg_temp.wai_link_patch(d,$a$ if new.wai_resena_momento='desactivada' then new.resena_enlace=null;end if;$a$,$b$ if new.wai_resena_momento='desactivada' or gestlok_chat_private.wai_link_resena_activo(s) is null then new.resena_enlace=null;end if;$b$);execute d;
end$p$;
revoke all on function gestlok_chat_private.wai_link_pedido_activo(uuid),gestlok_chat_private.wai_link_resena_activo(uuid),gestlok_chat_private.wai_filtrar_enlaces(uuid,jsonb) from public,anon,authenticated;
commit;