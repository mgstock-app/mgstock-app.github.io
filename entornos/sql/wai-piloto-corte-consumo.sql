-- Producción solamente. No activa funciones ni borra sesiones. Autorización
-- ya existente de central v3 + instancia que posee turno, sin endpoint extra.
begin;
do $migration$
declare d text; allowed text; anchor text;
begin
 d:=pg_get_functiondef('public.gestlok_chat_wai_central_sync(text,uuid,text)'::regprocedure);
 allowed:='if p_accion not in (''sincronizar_v3'',''liberar'') or p_accion is null then return null;end if;';
 anchor:=' if p_accion=''liberar'' then';
 if position('detener_consumo_v3' in d)=0 then
  if position(allowed in d)=0 or position(anchor in d)=0 then raise exception 'Pilot v3 authorization changed';end if;
  d:=replace(d,allowed,'if p_accion not in (''sincronizar_v3'',''liberar'',''detener_consumo_v3'') or p_accion is null then return null;end if;');
  d:=replace(d,anchor,$new$
 if p_accion='detener_consumo_v3' then
  if c.instancia is distinct from p_instancia or not coalesce(c.vence_at>clock_timestamp(),false) then return null;end if;
  update gestlok_chat_private.wai_piloto_consumo set habilitado=false where id and habilitado;
  update gestlok_chat_private.wai_piloto_entorno set habilitado=false where id;
  return jsonb_build_object('ok',true,'piloto_pausado',true);
 end if;
$new$||anchor);
  execute d;
 end if;
end$migration$;
commit;
