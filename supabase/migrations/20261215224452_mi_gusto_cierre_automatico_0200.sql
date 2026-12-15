-- Mi Gusto: 02:00 Argentina = 05:00 UTC. El primer corte nuevo es el 16/12/2026.
-- Conservar los cierres históricos y la reconciliación/aislamiento existentes.
do $migration$
declare
  v_def text := pg_get_functiondef('gestlok_platform.mi_gusto_cierre_automatico(timestamp)'::regprocedure);
  v_job bigint;
begin
  if position($old$v_dia := v_ahora::date - case when v_ahora::time >= time '00:50' then 1 else 2 end;$old$ in v_def) > 0 then
    v_def := replace(v_def, $old$v_dia := v_ahora::date - case when v_ahora::time >= time '00:50' then 1 else 2 end;$old$, $new$v_dia := v_ahora::date - case when v_ahora::time >= (case when v_ahora::date >= date '2026-12-16' then time '02:00' else time '00:50' end) then 1 else 2 end;$new$);
  elsif position($new$v_dia := v_ahora::date - case when v_ahora::time >= (case when v_ahora::date >= date '2026-12-16' then time '02:00' else time '00:50' end) then 1 else 2 end;$new$ in v_def) = 0 then
    raise exception 'Definición inesperada del cierre: fragmento 1';
  end if;
  if position($old$v_corte := ((v_dia + 1) + time '00:50') at time zone 'America/Argentina/Buenos_Aires';$old$ in v_def) > 0 then
    v_def := replace(v_def, $old$v_corte := ((v_dia + 1) + time '00:50') at time zone 'America/Argentina/Buenos_Aires';$old$, $new$v_corte := ((v_dia + 1) + (case when v_dia >= date '2026-12-15' then time '02:00' else time '00:50' end)) at time zone 'America/Argentina/Buenos_Aires';$new$);
  elsif position($new$v_corte := ((v_dia + 1) + (case when v_dia >= date '2026-12-15' then time '02:00' else time '00:50' end)) at time zone 'America/Argentina/Buenos_Aires';$new$ in v_def) = 0 then
    raise exception 'Definición inesperada del cierre: fragmento 2';
  end if;
  if position($old$'responsable', 'Cierre automático 00:50'$old$ in v_def) > 0 then
    v_def := replace(v_def, $old$'responsable', 'Cierre automático 00:50'$old$, $new$'responsable', 'Cierre automático ' || case when v_dia >= date '2026-12-15' then '02:00' else '00:50' end$new$);
  elsif position($new$'responsable', 'Cierre automático ' || case when v_dia >= date '2026-12-15' then '02:00' else '00:50' end$new$ in v_def) = 0 then
    raise exception 'Definición inesperada del cierre: fragmento 3';
  end if;
  if position($old$-- Día operativo que se cierra: el anterior a partir de las 00:50; antes de esa hora, el de dos días atrás.$old$ in v_def) > 0 then
    v_def := replace(v_def, $old$-- Día operativo que se cierra: el anterior a partir de las 00:50; antes de esa hora, el de dos días atrás.$old$, $new$-- Cierre a las 02:00 desde el día operativo 15/12/2026. Conservar el corte de los días anteriores.$new$);
  elsif position($new$-- Cierre a las 02:00 desde el día operativo 15/12/2026. Conservar el corte de los días anteriores.$new$ in v_def) = 0 then
    raise exception 'Definición inesperada del cierre: fragmento 4';
  end if;
  execute v_def;
  select jobid into strict v_job from cron.job where jobname = 'mi-gusto-cierre-0050-ar' and active;
  perform cron.alter_job(v_job, schedule => '0 5 * * *');
  -- El respaldo conserva su frecuencia de 15 minutos y respeta el nuevo corte.
end $migration$;
