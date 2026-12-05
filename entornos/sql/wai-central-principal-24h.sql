-- WAI 24 h (05/12/2026). El servidor central atiende todas las líneas; la PC de cada local
-- queda de respaldo y toma SOLO su propia línea cuando el central deja de dar señal
-- (más de 45 s). Cuando el central vuelve, la PC cierra su conexión y se la devuelve.
-- Corrige el incidente de Munro: la marca «PC exclusiva» (wai-local-exclusivo.sql)
-- impedía que el central tomara la línea con la PC del local apagada.
-- No borra credenciales, sesiones, historial ni equipos. Se puede aplicar varias veces.
begin;
do $patch$
declare d text; old text;
begin
 -- 1) La PC Windows también espera mientras el central está activo (igual que Android
 --    y que las versiones anteriores del instalador). Si tenía el turno, lo libera.
 d:=pg_get_functiondef('public.gestlok_chat_wai_respaldo_sync(text,uuid,text)'::regprocedure);
 old:='if (d.tipo=''android'' or p_accion=''sincronizar'') and c.vence_at>clock_timestamp() then';
 if position(old in d)>0 then
  d:=replace(d,old,'if c.vence_at>clock_timestamp() then -- Central principal 24 h: todo equipo local espera.');
 elsif position('Central principal 24 h' in d)=0 then
  raise exception 'WAI local standby changed';
 end if;
 -- 2) Una línea conectada desde la PC del local ya no queda bloqueada para el central.
 old:='values(d.sucursal_id,true)';
 if position(old in d)>0 then
  d:=replace(d,old,'values(d.sucursal_id,false)');
  d:=replace(d,'on conflict(sucursal_id) do update set activo=true','on conflict(sucursal_id) do nothing');
 end if;
 if position('do update set activo=true' in d)>0 then raise exception 'WAI exclusive marker changed';end if;
 execute d;

 -- 3) Vincular una PC nueva tampoco la vuelve exclusiva.
 d:=pg_get_functiondef('public.gestlok_chat_wai_respaldo_vincular(text,text,text,text)'::regprocedure);
 old:='insert into gestlok_chat_private.wai_local_exclusivo(sucursal_id,activo) values(s,true)';
 if position(old in d)>0 then
  execute replace(d,old,'insert into gestlok_chat_private.wai_local_exclusivo(sucursal_id,activo) values(s,false)');
 end if;
end$patch$;

-- 4) Ninguna sucursal queda atada a su PC: el central puede tomar la línea guardada.
update gestlok_chat_private.wai_local_exclusivo set activo=false where activo;
commit;
