-- Munro: cierre automático desde la semana del 07/12/2026.
-- No se reescriben horarios ni archivos previos. El cierre guarda un snapshot con origen automático.
alter table rm_test_private.munro_horarios_semanas_cerradas
 add column cierre_automatico boolean not null default false,
 alter column cerrado_por drop not null,
 add constraint mhs_cierre_actor_valido
 check ((cierre_automatico and cerrado_por is null) or (not cierre_automatico and cerrado_por is not null));

-- Sólo lectura: debe haber datos guardados y ninguna franja real incompleta.
create or replace function rm_test_private.munro_horarios_semana_completa(p_semana date)
returns boolean language sql stable set search_path='' as $$
 select exists(select 1 from rm_test_private.munro_horarios_planillas
   where semana=p_semana and btrim(nombre_semana)<>'')
 and not exists(select 1 from rm_test_private.munro_horarios_planillas p,
 lateral jsonb_each(p.datos) d,
 lateral (select d.value->>'tm_e' te,d.value->>'tm_s' ts,
                d.value->>'tt_e' ae,d.value->>'tt_s' asu) h
 where p.semana=p_semana
   and (
     (coalesce(h.te,'')='' and coalesce(h.ts,'')<>'') or
     (coalesce(h.te,'')<>'' and coalesce(h.ts,'')='') or
     (coalesce(h.ae,'')='' and coalesce(h.asu,'')<>'') or
     (coalesce(h.ae,'')<>'' and coalesce(h.asu,'')='')
   ))
 and not exists (
   select 1
   from rm_test_private.munro_horarios_colaboradores c
   left join rm_test_private.munro_horarios_planillas p on p.colaborador_id=c.id and p.semana=p_semana
   cross join generate_series(0,6) g(n)
   cross join lateral (select coalesce(p.datos->((p_semana+g.n)::text),'{}'::jsonb) d) x
   where btrim(coalesce(nullif(p.nombre_semana,''),c.nombre))<>''
     and (c.estado<>'inactivo' or (c.inactivo_desde is not null and p_semana+g.n<c.inactivo_desde))
     and coalesce(x.d->>'descanso','')<>'off' and coalesce(x.d->>'vacaciones_dia','false')<>'true'
     and (
       (coalesce(x.d->>'tm_e','')='' and coalesce(x.d->>'tm_s','')='' and coalesce(x.d->>'tm_no_trabaja','false')<>'true'
         and not (coalesce(x.d->>'descanso','')='medio_off' and (coalesce(x.d->>'tt_e','')<>'' or coalesce(x.d->>'tt_s','')<>'')))
       or
       (coalesce(x.d->>'tt_e','')='' and coalesce(x.d->>'tt_s','')='' and coalesce(x.d->>'tt_no_trabaja','false')<>'true'
         and not (coalesce(x.d->>'descanso','')='medio_off' and (coalesce(x.d->>'tm_e','')<>'' or coalesce(x.d->>'tm_s','')<>'')))
     )
 );
$$;
revoke all on function rm_test_private.munro_horarios_semana_completa(date) from public,anon,authenticated;

-- El mismo motor de cierre sirve a la acción manual y al servidor. Nunca se simula una identidad.
create or replace function rm_test_private.munro_horarios_archivar(p_semana date,p_actor uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
 v_hoy date := (now() at time zone 'America/Argentina/Buenos_Aires')::date;
 v_lunes date;
 v_registros jsonb;
 v_feriados jsonb;
 v_pendientes integer;
 v_total integer;
begin
 v_lunes:=v_hoy-(extract(isodow from v_hoy)::integer-1);
 if p_semana is null or extract(isodow from p_semana)<>1 or p_semana>=v_lunes then
   raise exception 'La semana sigue vigente. Podés finalizarla desde el lunes siguiente.' using errcode='22023';
 end if;

 -- Bloquea modificaciones concurrentes antes de tomar el snapshot.
 if p_actor is null then
   -- Si alguien está guardando, la tarea no lo bloquea; reintentará.
   lock table rm_test_private.munro_horarios_planillas in share row exclusive mode nowait;
   lock table rm_test_private.munro_horarios_colaboradores in share row exclusive mode nowait;
   lock table rm_test_private.munro_horarios_feriados in share row exclusive mode nowait;
 else
 lock table rm_test_private.munro_horarios_planillas in share row exclusive mode;
 lock table rm_test_private.munro_horarios_colaboradores in share row exclusive mode;
 lock table rm_test_private.munro_horarios_feriados in share row exclusive mode;
 end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('munro_semana_finalizada'),pg_catalog.hashtext(p_semana::text));
 if exists(select 1 from rm_test_private.munro_horarios_semanas_cerradas where semana=p_semana) then
   raise exception 'Esta semana ya fue finalizada. Consultala en Historial.' using errcode='22023';
 end if;
 select count(*) into v_total from rm_test_private.munro_horarios_planillas
   where semana=p_semana and btrim(nombre_semana)<>'';
 if v_total=0 then raise exception 'Todavía no hay horarios guardados para finalizar esta semana' using errcode='22023'; end if;
 select count(*) into v_pendientes
 from rm_test_private.munro_horarios_planillas p,
 lateral jsonb_each(p.datos) d,
 lateral (select d.value->>'tm_e' te,d.value->>'tm_s' ts,
                d.value->>'tt_e' ae,d.value->>'tt_s' asu) h
 where p.semana=p_semana
   and (
     (coalesce(h.te,'')='' and coalesce(h.ts,'')<>'') or
     (coalesce(h.te,'')<>'' and coalesce(h.ts,'')='') or
     (coalesce(h.ae,'')='' and coalesce(h.asu,'')<>'') or
     (coalesce(h.ae,'')<>'' and coalesce(h.asu,'')='')
   );
 if v_pendientes>0 then
   raise exception 'Hay entradas o salidas incompletas. Completalas antes de finalizar la semana' using errcode='22023';
 end if;

 -- Semanas nuevas: ningún turno vacío se da por revisado sin confirmación explícita.
 if p_semana >= date '2026-12-07' and exists (
   select 1
   from rm_test_private.munro_horarios_colaboradores c
   left join rm_test_private.munro_horarios_planillas p on p.colaborador_id=c.id and p.semana=p_semana
   cross join generate_series(0,6) g(n)
   cross join lateral (select coalesce(p.datos->((p_semana+g.n)::text),'{}'::jsonb) d) x
   where btrim(coalesce(nullif(p.nombre_semana,''),c.nombre))<>''
     and (c.estado<>'inactivo' or (c.inactivo_desde is not null and p_semana+g.n<c.inactivo_desde))
     and coalesce(x.d->>'descanso','')<>'off' and coalesce(x.d->>'vacaciones_dia','false')<>'true'
     and (
       (coalesce(x.d->>'tm_e','')='' and coalesce(x.d->>'tm_s','')='' and coalesce(x.d->>'tm_no_trabaja','false')<>'true'
         and not (coalesce(x.d->>'descanso','')='medio_off' and (coalesce(x.d->>'tt_e','')<>'' or coalesce(x.d->>'tt_s','')<>'')))
       or
       (coalesce(x.d->>'tt_e','')='' and coalesce(x.d->>'tt_s','')='' and coalesce(x.d->>'tt_no_trabaja','false')<>'true'
         and not (coalesce(x.d->>'descanso','')='medio_off' and (coalesce(x.d->>'tm_e','')<>'' or coalesce(x.d->>'tm_s','')<>'')))
     )
 ) then raise exception 'Hay franjas sin revisar. Cargá horarios o marcá No trabaja antes de finalizar' using errcode='22023'; end if;

 select coalesce(jsonb_agg(jsonb_build_object(
  'id',c.id,'nombre',coalesce(nullif(p.nombre_semana,''),c.nombre),
  'modalidad',coalesce(p.modalidad_semana,c.modalidad),
  'estado',c.estado,'inactivo_desde',c.inactivo_desde,
  'semana',p_semana,'datos',coalesce(p.datos,'{}'::jsonb),
  'version',coalesce(p.version,0)
 ) order by c.id),'[]'::jsonb) into v_registros
 from rm_test_private.munro_horarios_colaboradores c
 left join rm_test_private.munro_horarios_planillas p
   on p.colaborador_id=c.id and p.semana=p_semana
 where btrim(c.nombre)<>'' or p.colaborador_id is not null;

 select coalesce(f.dias,'[]'::jsonb) into v_feriados
 from rm_test_private.munro_horarios_feriados f where f.semana=p_semana;
 insert into rm_test_private.munro_horarios_semanas_cerradas(semana,registros,feriados,cerrado_por,cierre_automatico)
 values(p_semana,v_registros,coalesce(v_feriados,'[]'::jsonb),p_actor,p_actor is null);
 return jsonb_build_object('ok',true,'semana',p_semana,'siguiente_semana',p_semana+7,
   'colaboradores',jsonb_array_length(v_registros),'archivado',true);
end $function$;

revoke all on function rm_test_private.munro_horarios_archivar(date,uuid) from public,anon,authenticated;

create or replace function public.rm_munro_horarios_finalizar_semana(p_semana date)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or not rm_test_private.horarios_puede_archivar('munro') then
   raise exception 'No tenés permiso para finalizar Horarios de Munro' using errcode='42501';
 end if;
 return rm_test_private.munro_horarios_archivar(p_semana,auth.uid());
end $$;
revoke all on function public.rm_munro_horarios_finalizar_semana(date) from public,anon;
grant execute on function public.rm_munro_horarios_finalizar_semana(date) to authenticated;

-- Ejecutada exclusivamente por pg_cron. No finaliza la semana vigente ni archivados previos.
create or replace function rm_test_private.munro_horarios_cierre_automatico()
returns integer language plpgsql set search_path='' as $$
declare
 v_hoy date := (now() at time zone 'America/Argentina/Buenos_Aires')::date;
 v_lunes date := v_hoy-(extract(isodow from v_hoy)::integer-1);
 v_semana date;
 v_cierres integer:=0;
begin
 for v_semana in
   select distinct p.semana from rm_test_private.munro_horarios_planillas p
   where p.semana>=date '2026-12-07' and p.semana<v_lunes
     and not exists(select 1 from rm_test_private.munro_horarios_semanas_cerradas c where c.semana=p.semana)
     and rm_test_private.munro_horarios_semana_completa(p.semana)
   order by p.semana
 loop
   begin
     perform rm_test_private.munro_horarios_archivar(v_semana,null);
     v_cierres:=v_cierres+1;
   exception when lock_not_available or invalid_parameter_value then
     -- Otro guardado/cierre pudo cambiar el estado; se vuelve a comprobar en el próximo minuto.
     continue;
   end;
 end loop;
 return v_cierres;
end $$;
revoke all on function rm_test_private.munro_horarios_cierre_automatico() from public,anon,authenticated;

-- Distinguir en la lista un horario completo esperando al servidor de uno con faltantes.
do $patch$
declare d text; anterior text; nuevo text;
begin
 d:=pg_get_functiondef('public.rm_munro_horarios_obtener(date)'::regprocedure);
 anterior:='''semana_cerrada'',v_cerrada,''cierres'',v_cierres,';
 nuevo:=anterior||E'\n   ''semanas_listas_cierre'',(select coalesce(jsonb_agg(s::date order by s desc),''[]''::jsonb)\n     from generate_series(date ''2026-12-07'',v_lunes,interval ''7 days'') s\n     where not exists(select 1 from rm_test_private.munro_horarios_semanas_cerradas c where c.semana=s::date)\n       and rm_test_private.munro_horarios_semana_completa(s::date)),';
 if position(anterior in d)=0 then raise exception 'Cambió la respuesta de Horarios de Munro'; end if;
 execute replace(d,anterior,nuevo);
end $patch$;

-- Sin costo nuevo: reutiliza pg_cron existente y reintenta cada minuto.
do $cron$
begin
 if exists(select 1 from pg_extension where extname='pg_cron') then
   perform cron.schedule('munro-staff-cierre-automatico','* * * * *',
     'select rm_test_private.munro_horarios_cierre_automatico()');
 end if;
end $cron$;
