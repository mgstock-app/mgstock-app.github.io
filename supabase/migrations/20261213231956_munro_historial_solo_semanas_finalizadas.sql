-- Desde la semana vigente del 7/12: borrador y archivo son estados distintos.
-- No modifica ningún horario ni cierre previo. Conserva todos los legados anteriores.
do $patch$
declare d text; anterior text; nuevo text;
begin
 d:=pg_get_functiondef('public.rm_munro_horarios_obtener(date)'::regprocedure);
 anterior:=E'where p.semana<v_lunes\n   and not exists(select 1 from rm_test_private.munro_horarios_semanas_cerradas c where c.semana=p.semana)';
 nuevo:=E'where p.semana<v_lunes and p.semana<date ''2026-12-07''\n   and not exists(select 1 from rm_test_private.munro_horarios_semanas_cerradas c where c.semana=p.semana)';
 if position(anterior in d)=0 then raise exception 'Cambió el historial de Munro: revisar antes de aplicar'; end if;
 d:=replace(d,anterior,nuevo);
 anterior:=E'where f.semana<v_lunes or exists(select 1 from rm_test_private.munro_horarios_semanas_cerradas c where c.semana=f.semana);';
 nuevo:=E'where (f.semana<v_lunes and f.semana<date ''2026-12-07'') or exists(select 1 from rm_test_private.munro_horarios_semanas_cerradas c where c.semana=f.semana);';
 if position(anterior in d)=0 then raise exception 'Cambió el historial de feriados de Munro'; end if;
 d:=replace(d,anterior,nuevo);
 anterior:='''semana_cerrada'',v_cerrada,''cierres'',v_cierres,';
 nuevo:=anterior||E'\n   ''semanas_pendientes'',(select coalesce(jsonb_agg(s::date order by s desc),''[]''::jsonb)\n     from generate_series(date ''2026-12-07'',v_lunes,interval ''7 days'') s\n     where not exists(select 1 from rm_test_private.munro_horarios_semanas_cerradas c where c.semana=s::date)),';
 if position(anterior in d)=0 then raise exception 'Cambió la respuesta de Horarios de Munro'; end if;
 execute replace(d,anterior,nuevo);
end $patch$;

-- También impide que una corrección posterior de una semana nueva deje franjas
-- vacías sin justificar en un archivo que el dueño interpreta como definitivo.
create or replace function rm_test_private.munro_horarios_validar_archivo_completo()
returns trigger language plpgsql set search_path='' as $$
begin
 if new.semana<date '2026-12-07' then return new; end if;
 if exists (
   select 1
   from jsonb_array_elements(new.registros) r(registro)
   cross join generate_series(0,6) g(n)
   cross join lateral (select coalesce(r.registro->'datos'->((new.semana+g.n)::text),'{}'::jsonb) d) x
   cross join lateral (select coalesce(x.d->>'tm_e','') te,coalesce(x.d->>'tm_s','') ts,
                              coalesce(x.d->>'tt_e','') ne,coalesce(x.d->>'tt_s','') ns) h
   where btrim(coalesce(r.registro->>'nombre',''))<>''
     and (
       (h.te='')<>(h.ts='') or (h.ne='')<>(h.ns='')
       or (
         (coalesce(r.registro->>'estado','activo')<>'inactivo' or
            (nullif(r.registro->>'inactivo_desde','') is not null and new.semana+g.n<(r.registro->>'inactivo_desde')::date))
         and coalesce(x.d->>'descanso','')<>'off' and coalesce(x.d->>'vacaciones_dia','false')<>'true'
         and (
           (h.te='' and h.ts='' and coalesce(x.d->>'tm_no_trabaja','false')<>'true'
             and not (coalesce(x.d->>'descanso','')='medio_off' and h.ne<>'' and h.ns<>''))
           or
           (h.ne='' and h.ns='' and coalesce(x.d->>'tt_no_trabaja','false')<>'true'
             and not (coalesce(x.d->>'descanso','')='medio_off' and h.te<>'' and h.ts<>''))
         )
       )
     )
 ) then
   raise exception 'Horario pendiente, falta completar. Revisá las franjas antes de archivar.' using errcode='22023';
 end if;
 return new;
end $$;
revoke all on function rm_test_private.munro_horarios_validar_archivo_completo() from public,anon,authenticated;
create trigger mhs_archivo_completo
before insert or update of registros on rm_test_private.munro_horarios_semanas_cerradas
for each row execute function rm_test_private.munro_horarios_validar_archivo_completo();
