-- WAI Web always greets on open. Preserve the shared WAI WhatsApp template
-- but omit its redundant leading greeting in the Web order response only.
begin;
create or replace function gestlok_chat_private.wai_web_pedido_sin_saludo(p_texto text)
returns text language sql immutable set search_path='' as $f$
 select regexp_replace(
  case when split_part(coalesce(p_texto,''),chr(10),1) ~* 'https?://' then coalesce(p_texto,'')
       else regexp_replace(coalesce(p_texto,''),E'^[ \\t]*(¡?hola[!. ,]*[ \\t]*)?bienvenid[oa]s?[ \\t]+a[ \\t]+[^\\r\\n]{1,120}\\r?\\n[ \\t\\r\\n]*','','i') end,
  E'^[ \\t]*¡?hola[!.,]+[ \\t\\r\\n]*','','i')
$f$;
revoke all on function gestlok_chat_private.wai_web_pedido_sin_saludo(text) from public,anon,authenticated;
do $patch$
declare d text; a text:='gestlok_chat_private.wai_mensaje_pedido_render(s.id,e.url)';
 b text:='gestlok_chat_private.wai_web_pedido_sin_saludo('||a||')';
begin
 d:=pg_get_functiondef('gestlok_chat_private.wai_web_config(gestlok_chat_private.sucursales)'::regprocedure);
 if position(b in d)=0 then
  if (length(d)-length(replace(d,a,'')))/length(a)<>1 then raise exception 'Versión de configuración Web inesperada';end if;
  execute replace(d,a,b);
 end if;
end$patch$;
commit;
