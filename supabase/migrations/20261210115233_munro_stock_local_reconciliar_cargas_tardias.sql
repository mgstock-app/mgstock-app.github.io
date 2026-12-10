
-- Reconciliar cargas de Stock Local guardadas después de un cierre manual,
-- antes de que la limpieza diaria borre la planilla. Función pura y privada.
create or replace function gestlok_platform.stock_local_reconciliar_cierre(
  p_historial jsonb, p_filas jsonb, p_reinicio jsonb, p_cerrado timestamptz
) returns jsonb
language sql stable security invoker set search_path = ''
as $reconcile$
with anteriores as (
  select f, ord from jsonb_array_elements(coalesce(p_historial->'filas','[]'::jsonb)) with ordinality a(f,ord)
), tardias as (
  select f, ord, (r->>'updated_at')::timestamptz as guardado
  from jsonb_array_elements(p_filas) with ordinality a(f,ord)
  join lateral (
    select x r from jsonb_array_elements(p_reinicio) x
    where x->>'pid'=f->>'pid'
    order by (x->>'updated_at')::timestamptz desc limit 1
  ) b on true
  where (r->>'updated_at')::timestamptz > p_cerrado
    and (f->>'local' is not null or f->>'fabrica' is not null or coalesce(f->>'sin','false')='true')
), combinadas as (
  select coalesce(a.ord, 1000000+t.ord) ord,
    case when t.f is null then a.f
         when a.f is null then t.f
         -- Una edición explícita posterior del historial tiene prioridad.
         when coalesce(p_historial->>'modificadoEn','') ~ '^[0-9]+$'
              and (p_historial->>'modificadoEn')::numeric >= extract(epoch from t.guardado)*1000
              and (a.f->>'local' is not null or a.f->>'fabrica' is not null or a.f->>'sin'='true') then a.f
         else a.f || jsonb_build_object(
           'local',coalesce(t.f->>'local',a.f->>'local')::numeric,
           'fabrica',coalesce(t.f->>'fabrica',a.f->>'fabrica')::numeric,
           'total',round(coalesce(coalesce(t.f->>'local',a.f->>'local')::numeric,0)+coalesce(coalesce(t.f->>'fabrica',a.f->>'fabrica')::numeric,0),2),
           'sin',case when coalesce(t.f->>'local',a.f->>'local') is not null then coalesce(t.f->>'local',a.f->>'local')::numeric=0 else coalesce((t.f->>'sin')::boolean,(a.f->>'sin')::boolean,false) end
         )
    end f
  from anteriores a full join tardias t on a.f->>'pid'=t.f->>'pid'
)
select coalesce(jsonb_agg(f order by ord),'[]'::jsonb) from combinadas
$reconcile$;
revoke all on function gestlok_platform.stock_local_reconciliar_cierre(jsonb,jsonb,jsonb,timestamptz) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION gestlok_platform.mi_gusto_cierre_automatico(p_ahora timestamp without time zone DEFAULT NULL::timestamp without time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  v_hist record;
  v_filas_reconciliadas jsonb;
  v_cerrado timestamptz;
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

      -- Munro: si hubo cierre manual, incorporar cargas válidas posteriores
      -- al cierre al historial visible antes de limpiar. No tocar otros locales.
      if v_local = 'munro' then
        select d.data, d.updated_at into v_hist from public.docs d
         where d.col = v_local || '/conteos' and d.id = v_id and d.tenant_id = c_tenant
         for update;
        if found and coalesce(v_hist.data->>'cierreAutomatico','false') <> 'true'
           and jsonb_typeof(v_hist.data->'filas') = 'array' then
          v_cerrado := case when coalesce(v_hist.data->>'cerradoEn','') ~ '^[0-9]+$'
            then to_timestamp((v_hist.data->>'cerradoEn')::double precision / 1000)
            else v_hist.updated_at end;
          v_filas_reconciliadas := gestlok_platform.stock_local_reconciliar_cierre(
            v_hist.data, v_filas, v_reinicio, v_cerrado);
          if v_filas_reconciliadas is distinct from v_hist.data->'filas' then
            update public.docs d set
              data = d.data || jsonb_build_object(
                'filas',v_filas_reconciliadas,
                'total',jsonb_array_length(v_filas_reconciliadas),
                'sinStock',(select coalesce(jsonb_agg(x->>'nombre'),'[]'::jsonb) from jsonb_array_elements(v_filas_reconciliadas) x where x->>'sin'='true'),
                'modificado',true,'modificadoEn',v_ms,'modificadoPor','cierre-automatico',
                'reconciliacionCierre',coalesce(d.data->'reconciliacionCierre','[]'::jsonb) ||
                  jsonb_build_array(jsonb_build_object('fecha',v_ms,'filasOriginales',d.data->'filas'))),
              updated_at=now(), updated_by='cierre-automatico'
            where d.col=v_local || '/conteos' and d.id=v_id and d.tenant_id=c_tenant;
          end if;
        end if;
      end if;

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
end $function$
;
revoke all on function gestlok_platform.mi_gusto_cierre_automatico(timestamp) from public, anon, authenticated;


-- Prueba transaccional con tablas temporales: no modifica datos reales.
create temp table stock_local_test_docs(col text,id text,data jsonb,updated_at timestamptz,updated_by text,tenant_id uuid,primary key(col,id,tenant_id)) on commit drop;
create temp table stock_local_test_munro(day date,status text,finished_at timestamptz,updated_at timestamptz,cierre_automatico boolean) on commit drop;
create temp table stock_local_test_torcuato(like stock_local_test_munro) on commit drop;
CREATE OR REPLACE FUNCTION pg_temp.stock_local_test_cierre(p_ahora timestamp without time zone DEFAULT NULL::timestamp without time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  v_hist record;
  v_filas_reconciliadas jsonb;
  v_cerrado timestamptz;
  v_reiniciados jsonb := '[]'::jsonb;
  v_n integer;
  v_ms bigint := (extract(epoch from now()) * 1000)::bigint;
begin
  -- Evitar competir entre la tarea principal y el respaldo.
  perform pg_advisory_xact_lock(20261210, 901);
  -- Día operativo que se cierra: el anterior a partir de las 00:50; antes de esa hora, el de dos días atrás.
  v_dia := v_ahora::date - case when v_ahora::time >= time '00:50' then 1 else 2 end;

  update pg_temp.stock_local_test_munro
     set status = 'finalizado', finished_at = now(), updated_at = now(), cierre_automatico = true
   where status <> 'finalizado' and day <= v_dia;
  get diagnostics v_munro = row_count;

  update pg_temp.stock_local_test_torcuato
     set status = 'finalizado', finished_at = now(), updated_at = now(), cierre_automatico = true
   where status <> 'finalizado' and day <= v_dia;
  get diagnostics v_torcuato = row_count;

  -- El respaldo también puede recuperar un reinicio fallido después de las 06:00,
  -- sin archivar ni borrar las cantidades escritas después del corte.
  v_corte := ((v_dia + 1) + time '00:50') at time zone 'America/Argentina/Buenos_Aires';
  foreach v_local in array array['munro', 'torcuato'] loop
      select d.id, coalesce(nullif(btrim(d.data->>'nombre'), ''), 'Stock Local') into v_hoja_id, v_hoja_nombre
        from pg_temp.stock_local_test_docs d
       where d.col = v_local || '/hojas' and d.tenant_id = c_tenant and d.id <> 'stock'
         and d.data->>'tipo' = 'ingreso' and lower(btrim(coalesce(d.data->>'nombre', ''))) = 'stock local'
         and coalesce(d.data->>'oculta', 'false') <> 'true'
       order by d.id limit 1;
      continue when v_hoja_id is null;
      v_id := 'cierre-' || v_hoja_id || '-' || to_char(v_dia, 'YYYY-MM-DD');
      -- Bloquear las filas antiguas hasta archivar y reiniciar, en una única transacción.
      perform 1 from pg_temp.stock_local_test_docs d
       where d.col = v_local || '/fabrica' and d.tenant_id = c_tenant
         and d.data->>'hoja' = v_hoja_id and d.updated_at < v_corte
       order by d.id for update;
      continue when not found;

      -- Respaldo completo de cantidades/observaciones aun si ya hubo cierre manual.
      select jsonb_agg(jsonb_build_object('pid', d.id, 'data', d.data, 'updated_at', d.updated_at) order by d.id)
        into v_reinicio from pg_temp.stock_local_test_docs d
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
            from pg_temp.stock_local_test_docs d
           where d.col = v_local || '/fabrica' and d.tenant_id = c_tenant
             and d.data->>'hoja' = v_hoja_id and d.updated_at < v_corte
        ) i;
      continue when jsonb_array_length(v_filas) = 0;

      insert into pg_temp.stock_local_test_docs(col, id, data, updated_at, updated_by, tenant_id)
      values (v_local || '/conteos', v_id, jsonb_build_object(
        'tipo', 'fabrica', 'fecha', v_ms, 'autor', null, 'responsable', 'Cierre automático 00:50', 'nota', '',
        'hoja', v_hoja_id, 'nombreHoja', v_hoja_nombre, 'filas', v_filas, 'cambiadas', 0,
        'total', jsonb_array_length(v_filas),
        'sinStock', (select coalesce(jsonb_agg(x->>'nombre'), '[]'::jsonb) from jsonb_array_elements(v_filas) x where (x->>'sin')::boolean),
        'turnoCerrado', true, 'fechaOperativa', to_char(v_dia, 'YYYY-MM-DD'), 'cerradoEn', v_ms, 'cierreAutomatico', true),
        now(), 'cierre-automatico', c_tenant)
      on conflict do nothing;
      if found then v_stock := v_stock || to_jsonb(v_local); end if;

      -- Munro: si hubo cierre manual, incorporar cargas válidas posteriores
      -- al cierre al historial visible antes de limpiar. No tocar otros locales.
      if v_local = 'munro' then
        select d.data, d.updated_at into v_hist from pg_temp.stock_local_test_docs d
         where d.col = v_local || '/conteos' and d.id = v_id and d.tenant_id = c_tenant
         for update;
        if found and coalesce(v_hist.data->>'cierreAutomatico','false') <> 'true'
           and jsonb_typeof(v_hist.data->'filas') = 'array' then
          v_cerrado := case when coalesce(v_hist.data->>'cerradoEn','') ~ '^[0-9]+$'
            then to_timestamp((v_hist.data->>'cerradoEn')::double precision / 1000)
            else v_hist.updated_at end;
          v_filas_reconciliadas := gestlok_platform.stock_local_reconciliar_cierre(
            v_hist.data, v_filas, v_reinicio, v_cerrado);
          if v_filas_reconciliadas is distinct from v_hist.data->'filas' then
            update pg_temp.stock_local_test_docs d set
              data = d.data || jsonb_build_object(
                'filas',v_filas_reconciliadas,
                'total',jsonb_array_length(v_filas_reconciliadas),
                'sinStock',(select coalesce(jsonb_agg(x->>'nombre'),'[]'::jsonb) from jsonb_array_elements(v_filas_reconciliadas) x where x->>'sin'='true'),
                'modificado',true,'modificadoEn',v_ms,'modificadoPor','cierre-automatico',
                'reconciliacionCierre',coalesce(d.data->'reconciliacionCierre','[]'::jsonb) ||
                  jsonb_build_array(jsonb_build_object('fecha',v_ms,'filasOriginales',d.data->'filas'))),
              updated_at=now(), updated_by='cierre-automatico'
            where d.col=v_local || '/conteos' and d.id=v_id and d.tenant_id=c_tenant;
          end if;
        end if;
      end if;

      -- Guardar aparte la foto exacta previa al reinicio, incluidas las notas.
      update pg_temp.stock_local_test_docs d
         set data = jsonb_set(d.data, '{reinicioPlanilla}',
                     coalesce(d.data->'reinicioPlanilla', '[]'::jsonb) || v_reinicio, true)
       where d.col = v_local || '/conteos' and d.id = v_id and d.tenant_id = c_tenant;
      -- No reiniciar nada si no fue posible archivar.
      continue when not found;

      update pg_temp.stock_local_test_docs d
         set data = d.data || jsonb_build_object('local', null, 'fabrica', null,
             'sinStock', false, 'nota', null, 'notaPor', null, 'notaFecha', null, 'actualizado', null),
             updated_at = now(), updated_by = 'cierre-automatico'
       where d.col = v_local || '/fabrica' and d.tenant_id = c_tenant
         and d.data->>'hoja' = v_hoja_id and d.updated_at < v_corte;
      get diagnostics v_n = row_count;
      v_reiniciados := v_reiniciados || jsonb_build_object('local', v_local, 'filas', v_n);
  end loop;

  return jsonb_build_object('dia', v_dia, 'conteo_munro', v_munro, 'conteo_torcuato', v_torcuato, 'stock_local', v_stock, 'stock_local_reiniciado', v_reiniciados);
end $function$
;
do $test$
declare
 t constant uuid := 'cb0dc04a-9a13-434f-a3d0-47f1d8f39670';
 other constant uuid := '00000000-0000-0000-0000-000000000001';
 h jsonb; r jsonb; old_ms bigint := (extract(epoch from '2026-12-10 01:42:00+00'::timestamptz)*1000)::bigint;
begin
 insert into pg_temp.stock_local_test_docs values
 ('munro/hojas','h','{"tipo":"ingreso","nombre":"Stock Local"}','2026-12-09 00:00+00',null,t),
 ('torcuato/hojas','h','{"tipo":"ingreso","nombre":"Stock Local"}','2026-12-09 00:00+00',null,t),
 ('munro/conteos','cierre-h-2026-12-09',jsonb_build_object('cerradoEn',old_ms,'turnoCerrado',true,'filas','[{"pid":"a","nombre":"A","local":null,"fabrica":null,"total":0,"sin":false},{"pid":"b","nombre":"B","local":5,"fabrica":2,"total":7,"sin":false},{"pid":"c","nombre":"C","local":null,"fabrica":null,"total":0,"sin":false},{"pid":"d","nombre":"D","local":8,"fabrica":null,"total":8,"sin":false}]'::jsonb),'2026-12-10 01:42+00','manual',t),
 ('munro/fabrica','a','{"hoja":"h","nombre":"A","local":0,"fabrica":1,"nota":"prueba"}','2026-12-10 02:01+00',null,t),
 ('munro/fabrica','b','{"hoja":"h","nombre":"B","local":null,"fabrica":3}','2026-12-10 02:02+00',null,t),
 ('munro/fabrica','c','{"hoja":"h","nombre":"C","local":9}','2026-12-10 03:50+00',null,t),
 ('munro/fabrica','d','{"hoja":"h","nombre":"D","local":1}','2026-12-10 01:40+00',null,t),
 ('munro/fabrica','e','{"hoja":"h","nombre":"E","local":0.75}','2026-12-10 02:04+00',null,t),
 ('munro/fabrica','a','{"hoja":"h","nombre":"Otro tenant","local":77}','2026-12-10 02:00+00',null,other),
 ('torcuato/conteos','cierre-h-2026-12-09',jsonb_build_object('cerradoEn',old_ms,'filas','[{"pid":"a","nombre":"A","local":null}]'::jsonb),'2026-12-10 01:42+00','manual',t),
 ('torcuato/fabrica','a','{"hoja":"h","nombre":"A","local":4}','2026-12-10 02:01+00',null,t);
 r:=pg_temp.stock_local_test_cierre('2026-12-10 00:50');
 select data into h from pg_temp.stock_local_test_docs where col='munro/conteos' and id='cierre-h-2026-12-09' and tenant_id=t;
 if jsonb_array_length(h->'filas') <> 5 or h->'filas'->0->>'local' is distinct from '0' or h->'filas'->0->>'fabrica' is distinct from '1'
 or h->'filas'->0->>'sin' is distinct from 'true' or h->'filas'->1->>'local' is distinct from '5' or h->'filas'->1->>'fabrica' is distinct from '3'
 or h->'filas'->2->>'local' is not null or h->'filas'->3->>'local' is distinct from '8' or h->'filas'->4->>'local' is distinct from '0.75'
 or jsonb_array_length(h->'reinicioPlanilla')<>4 or jsonb_array_length(h->'reconciliacionCierre')<>1 then raise exception 'Fallo reconciliacion: %',h; end if;
 if (select data->>'local' from pg_temp.stock_local_test_docs where col='munro/fabrica' and id='c' and tenant_id=t) is distinct from '9' then raise exception 'Fallo proteccion dia nuevo'; end if;
 if (select data->>'local' from pg_temp.stock_local_test_docs where col='munro/fabrica' and id='a' and tenant_id=other) is distinct from '77' then raise exception 'Fallo aislamiento'; end if;
 if (select data->'filas'->0->>'local' from pg_temp.stock_local_test_docs where col='torcuato/conteos' and id='cierre-h-2026-12-09' and tenant_id=t) is not null then raise exception 'Fallo alcance Munro'; end if;
 if (select data->>'local' from pg_temp.stock_local_test_docs where col='munro/fabrica' and id='a' and tenant_id=t) is not null then raise exception 'Fallo reinicio'; end if;
 r:=pg_temp.stock_local_test_cierre('2026-12-10 06:00');
 if r->'stock_local_reiniciado' <> '[]'::jsonb then raise exception 'Fallo idempotencia'; end if;
end $test$;
drop function pg_temp.stock_local_test_cierre(timestamp);
