-- Stock Local Mi Gusto: archivar y reiniciar al cambiar el día operativo (00:50 AR).
-- El cierre manual previo no impide el reinicio. No tocar cargas del día nuevo.
-- Las dos tareas cron existentes invocan esta misma función.
create or replace function gestlok_platform.mi_gusto_cierre_automatico(p_ahora timestamp default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_tenant constant uuid := 'cb0dc04a-9a13-434f-a3d0-47f1d8f39670';
  v_ahora timestamp := coalesce(p_ahora, now() at time zone 'America/Argentina/Buenos_Aires');
  v_dia date;
  v_munro integer := 0;
  v_torcuato integer := 0;
  v_stock jsonb := '[]'::jsonb;
  v_local text;
  v_hoja_id text;
  v_hoja_nombre text;
  v_id text;
  v_filas jsonb;
  v_corte timestamptz;
  v_reinicio jsonb;
  v_reiniciados jsonb := '[]'::jsonb;
  v_n integer;
  v_ms bigint := (extract(epoch from now()) * 1000)::bigint;
begin
  -- Evitar competir entre la tarea principal y el respaldo.
  perform pg_advisory_xact_lock(20261123, 50);
  -- Día operativo que se cierra: el anterior a partir de las 00:50; antes de esa hora, el de dos días atrás.
  v_dia := v_ahora::date - case when v_ahora::time >= time '00:50' then 1 else 2 end;

  update gestlok_munro_conteo_private.shifts
     set status = 'finalizado', finished_at = now(), updated_at = now(), cierre_automatico = true
   where status <> 'finalizado' and day <= v_dia;
  get diagnostics v_munro = row_count;

  update gestlok_torcuato_conteo_private.shifts
     set status = 'finalizado', finished_at = now(), updated_at = now(), cierre_automatico = true
   where status <> 'finalizado' and day <= v_dia;
  get diagnostics v_torcuato = row_count;

  -- El respaldo también puede recuperar un reinicio fallido después de las 06:00,
  -- sin archivar ni borrar las cantidades escritas después del corte.
  v_corte := ((v_dia + 1) + time '00:50') at time zone 'America/Argentina/Buenos_Aires';
  foreach v_local in array array['munro', 'torcuato'] loop
      select d.id, coalesce(nullif(btrim(d.data->>'nombre'), ''), 'Stock Local') into v_hoja_id, v_hoja_nombre
        from public.docs d
       where d.col = v_local || '/hojas' and d.tenant_id = c_tenant and d.id <> 'stock'
         and d.data->>'tipo' = 'ingreso' and lower(btrim(coalesce(d.data->>'nombre', ''))) = 'stock local'
         and coalesce(d.data->>'oculta', 'false') <> 'true'
       order by d.id limit 1;
      continue when v_hoja_id is null;
      v_id := 'cierre-' || v_hoja_id || '-' || to_char(v_dia, 'YYYY-MM-DD');
      -- Bloquear las filas antiguas hasta archivar y reiniciar, en una única transacción.
      perform 1 from public.docs d
       where d.col = v_local || '/fabrica' and d.tenant_id = c_tenant
         and d.data->>'hoja' = v_hoja_id and d.updated_at < v_corte
       order by d.id for update;
      continue when not found;

      -- Respaldo completo de cantidades/observaciones aun si ya hubo cierre manual.
      select jsonb_agg(jsonb_build_object('pid', d.id, 'data', d.data, 'updated_at', d.updated_at) order by d.id)
        into v_reinicio from public.docs d
       where d.col = v_local || '/fabrica' and d.tenant_id = c_tenant
         and d.data->>'hoja' = v_hoja_id and d.updated_at < v_corte;

      -- Misma foto que arma la planilla al cerrar: Local, Ingreso, Total y sin stock (Local en 0, o marcado sin Local).
      select coalesce(jsonb_agg(jsonb_build_object(
               'pid', i.id, 'nombre', i.nombre, 'bloque', i.bloque, 'local', i.l, 'fabrica', i.f,
               'total', round(coalesce(i.l, 0) + coalesce(i.f, 0), 2),
               'sin', case when i.l is not null then i.l = 0 else i.marcado end,
               'cambio', false)
             order by i.bloque, i.orden nulls last, i.nombre), '[]'::jsonb)
        into v_filas
        from (
          select d.id, coalesce(d.data->>'nombre', '') as nombre,
                 case when coalesce(d.data->>'local', '') ~ '^-?[0-9]+(\.[0-9]+)?$' then (d.data->>'local')::numeric end as l,
                 case when coalesce(d.data->>'fabrica', '') ~ '^-?[0-9]+(\.[0-9]+)?$' then (d.data->>'fabrica')::numeric end as f,
                 greatest(1, round(case when coalesce(d.data->>'bloque', '') ~ '^-?[0-9]+(\.[0-9]+)?$'
                   then (d.data->>'bloque')::numeric else 1 end))::integer as bloque,
                 case when coalesce(d.data->>'orden', '') ~ '^-?[0-9]+(\.[0-9]+)?$' then (d.data->>'orden')::numeric end as orden,
                 coalesce(d.data->>'sinStock', 'false') = 'true' as marcado
            from public.docs d
           where d.col = v_local || '/fabrica' and d.tenant_id = c_tenant
             and d.data->>'hoja' = v_hoja_id and d.updated_at < v_corte
        ) i;
      continue when jsonb_array_length(v_filas) = 0;

      insert into public.docs(col, id, data, updated_at, updated_by, tenant_id)
      values (v_local || '/conteos', v_id, jsonb_build_object(
        'tipo', 'fabrica', 'fecha', v_ms, 'autor', null, 'responsable', 'Cierre automático 00:50', 'nota', '',
        'hoja', v_hoja_id, 'nombreHoja', v_hoja_nombre, 'filas', v_filas, 'cambiadas', 0,
        'total', jsonb_array_length(v_filas),
        'sinStock', (select coalesce(jsonb_agg(x->>'nombre'), '[]'::jsonb) from jsonb_array_elements(v_filas) x where (x->>'sin')::boolean),
        'turnoCerrado', true, 'fechaOperativa', to_char(v_dia, 'YYYY-MM-DD'), 'cerradoEn', v_ms, 'cierreAutomatico', true),
        now(), 'cierre-automatico', c_tenant)
      on conflict do nothing;
      if found then v_stock := v_stock || to_jsonb(v_local); end if;

      -- No modificar filas del historial ya cerrado (manual o automático).
      -- Guardar aparte la foto exacta previa al reinicio, incluidas las notas.
      update public.docs d
         set data = jsonb_set(d.data, '{reinicioPlanilla}',
                     coalesce(d.data->'reinicioPlanilla', '[]'::jsonb) || v_reinicio, true)
       where d.col = v_local || '/conteos' and d.id = v_id and d.tenant_id = c_tenant;
      -- No reiniciar nada si no fue posible archivar.
      continue when not found;

      update public.docs d
         set data = d.data || jsonb_build_object('local', null, 'fabrica', null,
             'sinStock', false, 'nota', null, 'notaPor', null, 'notaFecha', null, 'actualizado', null),
             updated_at = now(), updated_by = 'cierre-automatico'
       where d.col = v_local || '/fabrica' and d.tenant_id = c_tenant
         and d.data->>'hoja' = v_hoja_id and d.updated_at < v_corte;
      get diagnostics v_n = row_count;
      v_reiniciados := v_reiniciados || jsonb_build_object('local', v_local, 'filas', v_n);
  end loop;

  return jsonb_build_object('dia', v_dia, 'conteo_munro', v_munro, 'conteo_torcuato', v_torcuato, 'stock_local', v_stock, 'stock_local_reiniciado', v_reiniciados);
end $$;

revoke all on function gestlok_platform.mi_gusto_cierre_automatico(timestamp) from public;
revoke all on function gestlok_platform.mi_gusto_cierre_automatico(timestamp) from anon, authenticated;
