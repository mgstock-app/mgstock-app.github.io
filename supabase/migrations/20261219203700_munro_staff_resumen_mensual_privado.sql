-- Private opt-in ACL. Enroll only the approved user in the live environment.
-- No default member, ownership escalation, or writes to weekly planillas.
create table if not exists rm_test_private.munro_resumen_mensual_acceso (
 user_id uuid primary key references auth.users(id) on delete cascade
);
alter table rm_test_private.munro_resumen_mensual_acceso enable row level security;
revoke all on rm_test_private.munro_resumen_mensual_acceso from public,anon,authenticated;

create or replace function public.rm_munro_resumen_mensual(p_mes date default null)
returns jsonb language plpgsql stable security definer set search_path='' as $fn$
declare
 v_hoy date:=(now() at time zone 'America/Argentina/Buenos_Aires')::date;
 v_actual date:=date_trunc('month',v_hoy)::date;
 v_fin date;
 v_data jsonb;
begin
 if auth.uid() is null
   or not exists(select 1 from rm_test_private.munro_resumen_mensual_acceso a where a.user_id=auth.uid())
   or rm_test_private.horarios_puede_ver('munro') is distinct from true then
  if p_mes is null then return null;end if;
  raise exception 'El resumen mensual de Munro es privado' using errcode='42501';
 end if;

 if p_mes is null then
  with semanas as (
   select semana from rm_test_private.munro_horarios_planillas
   union select semana from rm_test_private.munro_horarios_semanas_cerradas
  ), meses as (
   select v_actual mes
   union select date_trunc('month',s.semana)::date from semanas s where s.semana<=v_hoy
   union select date_trunc('month',s.semana+6)::date from semanas s where date_trunc('month',s.semana+6)::date<=v_actual
  )
  select jsonb_agg(mes order by mes desc) into v_data from meses;
  return jsonb_build_object('meses',v_data);
 end if;

 if not isfinite(p_mes) or p_mes<date '2000-01-01' or p_mes>v_actual or extract(day from p_mes)<>1 then
  raise exception 'Elegí un mes válido' using errcode='22023';
 end if;
 v_fin:=(p_mes+interval '1 month')::date;
 with cierres as (
  select c.semana,c.registros,c.feriados from rm_test_private.munro_horarios_semanas_cerradas c
  where c.semana>=p_mes-6 and c.semana<v_fin
 ), filas as (
  select c.semana,(r->>'id')::int id,r->>'nombre' nombre,r->'datos' datos,
    nullif(r->>'inactivo_desde','') inactivo_desde, coalesce(c.feriados,'[]'::jsonb) feriados,true cerrada
  from cierres c cross join lateral jsonb_array_elements(c.registros) r
  union all
  select p.semana,p.colaborador_id,p.nombre_semana,p.datos,
    coalesce(nullif(p.datos->p.semana::text->>'inactivo_desde',''),x.inactivo_desde::text),
    coalesce(f.dias,'[]'::jsonb),false
  from rm_test_private.munro_horarios_planillas p
  join rm_test_private.munro_horarios_colaboradores x on x.id=p.colaborador_id
  left join rm_test_private.munro_horarios_feriados f on f.semana=p.semana
  where p.semana>=p_mes-6 and p.semana<v_fin
    and not exists(select 1 from cierres c where c.semana=p.semana)
 )
 select coalesce(jsonb_agg(jsonb_build_object(
   'semana',r.semana,'id',r.id,'nombre',r.nombre,'cerrada',r.cerrada,'inactivo_desde',r.inactivo_desde,
   'feriados',r.feriados,'dias',coalesce((
     select jsonb_object_agg(k,v-ARRAY['observaciones','off','vacaciones','inactivo_desde','vacaciones_habilitadas'])
     from jsonb_each(coalesce(r.datos,'{}'::jsonb)) d(k,v)
     where k>=p_mes::text and k<v_fin::text
   ),'{}'::jsonb),'feriados_habilitados',r.datos->r.semana::text->'feriados_habilitados'
 ) order by r.semana,r.id),'[]'::jsonb) into v_data
 from filas r where nullif(btrim(r.nombre),'') is not null;
 return jsonb_build_object('mes',p_mes,'hoy',v_hoy,'filas',v_data);
end$fn$;
revoke all on function public.rm_munro_resumen_mensual(date) from public,anon,authenticated;
grant execute on function public.rm_munro_resumen_mensual(date) to authenticated;
