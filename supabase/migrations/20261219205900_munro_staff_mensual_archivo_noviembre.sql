-- Show the requested legacy sheet in the private monthly view, without counting it.
create or replace function public.rm_munro_mensual_planilla_anterior()
returns jsonb language plpgsql stable security definer set search_path='' as $fn$
declare hoja jsonb;
begin
 if auth.uid() is null
   or not exists(select 1 from rm_test_private.munro_resumen_mensual_acceso a where a.user_id=auth.uid())
   or rm_test_private.horarios_puede_ver('munro') is distinct from true then
  raise exception 'La planilla anterior de Munro es privada' using errcode='42501';
 end if;
 select a.tablas->'Semana' into hoja
 from rm_test_private.horarios_archivos a
 where a.local_id='munro' and a.semana_desde=date '2026-11-02' and a.semana_hasta=date '2026-11-08'
   and jsonb_typeof(a.tablas->'Semana'->'values')='array'
   and jsonb_array_length(a.tablas->'Semana'->'values')>0
 order by a.archivado_at desc nulls last,a.id desc
 limit 1;
 return hoja;
end$fn$;
revoke all on function public.rm_munro_mensual_planilla_anterior() from public,anon,authenticated;
grant execute on function public.rm_munro_mensual_planilla_anterior() to authenticated;
