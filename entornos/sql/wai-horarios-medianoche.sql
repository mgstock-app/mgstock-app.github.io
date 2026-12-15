-- Permite cerrar a medianoche sin convertir el turno en uno nocturno del día siguiente.
-- Conserva permisos, auditoría, control de versión y todas las demás validaciones del RPC.
do $patch$
declare
 d text:=pg_get_functiondef('public.gestlok_chat_panel_config_guardar(uuid,jsonb,integer)'::regprocedure);
 a text:=$old$    if exists(select 1 from jsonb_array_elements(v_turnos) t where coalesce(t->>'inicio','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or coalesce(t->>'fin','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or t->>'inicio'>=t->>'fin') then raise exception 'Cada turno debe iniciar y finalizar el mismo día, con horario válido' using errcode='22023'; end if;$old$;
 b text:=$new$    -- 00:00 como fin representa la medianoche al terminar el día, no al iniciarlo.
    select coalesce(jsonb_agg(case when t->>'fin'='00:00' then jsonb_set(t,'{fin}','"24:00"'::jsonb) else t end order by i),'[]'::jsonb)
      into v_turnos from jsonb_array_elements(v_turnos) with ordinality x(t,i);
    if exists(select 1 from jsonb_array_elements(v_turnos) t where coalesce(t->>'inicio','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or coalesce(t->>'fin','') !~ '^(([01][0-9]|2[0-3]):[0-5][0-9]|24:00)$' or t->>'inicio'>=t->>'fin') then raise exception 'Cada turno debe iniciar y finalizar el mismo día, con horario válido (00:00 al cierre)' using errcode='22023'; end if;$new$;
begin
 if strpos(d,b)>0 then return; end if;
 if length(d)-length(replace(d,a,''))<>length(a) then
   raise exception 'El RPC de ajustes cambió: revisar antes de adaptar medianoche';
 end if;
 execute replace(d,a,b);
end $patch$;
