-- WAI operator buttons: defense in depth for mutations, keeping all existing
-- line, consent, pilot, message-ownership and action-validity guards intact.
-- Do not change portal roles or listing/read operations; no runtime activation.
begin;
do $migration$
declare d text; reg text; a text; n text;
begin
 d:=pg_get_functiondef('public.gestlok_chat_wai_bandeja(uuid,text,uuid,text,text)'::regprocedure);
 if position('WAI write permission: responder' in d)=0 then
  a:=' if p_accion=''responder'' then';
  n:=$patch$
 -- WAI write permission: responder. Leave listar/contacto/hilo untouched.
 if p_accion='responder' and (auth.uid() is null or coalesce(gestlok_chat_private.wai_portal_nivel(p_sucursal),'') not in ('gestionar','configurar')) then
  raise exception 'Sin permiso' using errcode='42501';end if;
$patch$;
  if (length(d)-length(replace(d,a,'')))/length(a)<>1 then raise exception 'WAI inbox responder anchor changed';end if;
  execute replace(d,a,n||a);
 end if;

 -- These RPCs exclusively perform mutations. Enforce the same explicit
 -- gestionar/configurar scope as Nuevo chat and the archive/visibility RPC.
 foreach reg in array array[
  'public.gestlok_chat_wai_atencion_accion(uuid,uuid,text,uuid)',
  'public.gestlok_chat_wai_contacto_alias(uuid,uuid,text)',
  'public.gestlok_chat_wai_mensaje_accion(uuid,uuid,uuid,text,text)',
  'public.gestlok_chat_wai_pedido(uuid,uuid,text,uuid,text,integer,uuid)'
 ] loop
  d:=pg_get_functiondef(reg::regprocedure);
  a:='if auth.uid() is null or gestlok_chat_private.wai_portal_nivel(p_sucursal) is null then';
  n:='if auth.uid() is null or coalesce(gestlok_chat_private.wai_portal_nivel(p_sucursal),'''') not in (''gestionar'',''configurar'') then';
  if position(n in d)=0 then
   if (length(d)-length(replace(d,a,'')))/length(a)<>1 then raise exception 'WAI operator write guard changed: %',reg;end if;
   execute replace(d,a,n);
  end if;
 end loop;

 -- Visibility already requires this role in wai-conversaciones-privadas.sql.
 -- Refuse unexpected drift instead of silently changing its implementation.
 d:=pg_get_functiondef('public.gestlok_chat_wai_conversacion(uuid,uuid,text)'::regprocedure);
 if position('if auth.uid() is null or coalesce(gestlok_chat_private.wai_portal_nivel(p_sucursal),'''') not in (''gestionar'',''configurar'') then' in d)=0 then
  raise exception 'WAI visibility guard changed';
 end if;
end$migration$;
commit;
