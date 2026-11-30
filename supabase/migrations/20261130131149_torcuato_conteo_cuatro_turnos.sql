-- Conteo Don Torcuato: cuatro turnos desde el 30/11/2026. Munro no cambia.
-- No se modifican turnos ni cantidades existentes.
ALTER TABLE gestlok_torcuato_conteo_private.shifts DROP CONSTRAINT shifts_shift_check, ADD CONSTRAINT shifts_shift_check CHECK (shift IN ('manana_entrada','manana_salida','noche_entrada','noche_salida') AND (shift <> 'noche_entrada' OR day >= DATE '2026-11-30'));
ALTER TABLE gestlok_torcuato_conteo_private.closed_corrections DROP CONSTRAINT closed_corrections_shift_check, ADD CONSTRAINT closed_corrections_shift_check CHECK (shift IN ('manana_entrada','manana_salida','noche_entrada','noche_salida'));

CREATE OR REPLACE FUNCTION public.gestlok_torcuato_conteo_sin_stock(p_day date, p_shift text, p_product text, p_sin_stock boolean, p_expected boolean DEFAULT false, p_reason text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 r gestlok_torcuato_conteo_private.shifts%rowtype;
 rate integer;
 previous boolean;
 email text;
 correction_id bigint;
 motivo text;
begin
 perform gestlok_torcuato_conteo_private.require_access(true,false);
 motivo:=nullif(trim(coalesce(p_reason,'')),'');
 if p_day is null or p_day < date '2025-01-01'
  or p_day > (now() at time zone 'America/Argentina/Buenos_Aires')::date+1
  or (p_shift NOT IN ('manana_entrada','manana_salida','noche_entrada','noche_salida') OR (p_shift='noche_entrada' AND p_day<DATE '2026-11-30'))
  or p_product is null or p_sin_stock is null or p_expected is null
  or length(coalesce(motivo,''))>300 then
  raise exception 'Fecha, turno o producto de Sin stock inválido';
 end if;
 -- Alias ps: «r» es la variable del turno.
 select coalesce((select ps.units_per_pack from gestlok_torcuato_conteo_private.pack_rate_snapshots ps
   where ps.day=p_day and ps.shift=p_shift and ps.product_id=p_product),p.units_per_chapa)
  into rate from gestlok_torcuato_conteo_private.products p where p.id=p_product;
 if rate is null then raise exception 'Producto inexistente'; end if;

 select * into r from gestlok_torcuato_conteo_private.shifts
 where day=p_day and shift=p_shift for update;
 if not found then
  if not p_sin_stock then raise exception 'No hay una marca Sin stock que modificar'; end if;
  insert into gestlok_torcuato_conteo_private.shifts (day,shift) values (p_day,p_shift)
   on conflict do nothing;
  select * into r from gestlok_torcuato_conteo_private.shifts
   where day=p_day and shift=p_shift for update;
 end if;
 previous=coalesce((r.data->p_product->>'sin_stock')::boolean,false);
 if previous is distinct from p_expected then
  raise exception 'Otro usuario modificó este producto. Actualizá el conteo.'
   using errcode='40001';
 end if;
 if previous=p_sin_stock then
  raise exception 'No hay cambios de Sin stock para guardar';
 end if;
 if p_sin_stock and gestlok_torcuato_conteo_private.product_total(r.data,r.decomiso,p_product,rate)>0 then
  raise exception 'No se puede marcar Sin stock: el producto tiene unidades registradas';
 end if;

 update gestlok_torcuato_conteo_private.shifts
 set data=jsonb_set(r.data,array[p_product],
       coalesce(r.data->p_product,'{}'::jsonb)||
       jsonb_build_object('sin_stock',p_sin_stock),true),
     updated_by=auth.uid(),updated_at=now()
 where day=p_day and shift=p_shift;
 if r.status='finalizado' then
  select u.email into email from auth.users u where u.id=auth.uid();
  insert into gestlok_torcuato_conteo_private.closed_corrections
   (day,shift,kind,product_id,expiry_index,before_value,after_value,
    reason,actor_id,actor_email)
  values(p_day,p_shift,'sin_stock',p_product,null,to_jsonb(previous),to_jsonb(p_sin_stock),
   motivo,auth.uid(),email)
  returning id into correction_id;
 end if;
 return jsonb_build_object('ok',true,'sin_stock',p_sin_stock,
    'closed_correction_id',correction_id);
end $function$
;

CREATE OR REPLACE FUNCTION public.gestlok_torcuato_conteo_history(p_month date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 perform gestlok_torcuato_conteo_private.require_access(false,false);
 if p_month is null
   or p_month < date '2025-01-01'
   or p_month <> date_trunc('month',p_month::timestamp)::date
   or p_month > date_trunc('month',(now() at time zone 'America/Argentina/Buenos_Aires'))::date
 then raise exception 'Mes del historial no válido'; end if;
 return coalesce(
    (select jsonb_agg(to_jsonb(s)||jsonb_build_object('pack_rates',coalesce((select jsonb_object_agg(ps.product_id,ps.units_per_pack) from gestlok_torcuato_conteo_private.pack_rate_snapshots ps where ps.day=s.day and ps.shift=s.shift),'{}'::jsonb)) order by s.day desc,
        case s.shift when 'manana_entrada' then 1 when 'manana_salida' then 2 when 'noche_entrada' then 3 else 4 end)
     from gestlok_torcuato_conteo_private.shifts s
     where s.day>=p_month and s.day<(p_month+interval '1 month')::date),
    '[]'::jsonb);
end $function$
;

CREATE OR REPLACE FUNCTION public.gestlok_torcuato_conteo_decomiso_visible(p_day date, p_shift text, p_visible boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE r gestlok_torcuato_conteo_private.shifts%rowtype;
BEGIN
  PERFORM gestlok_torcuato_conteo_private.require_access(true,false);
  IF p_day IS NULL OR p_day < date '2025-01-01'
     OR p_day > (now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date + 1
     OR (p_shift NOT IN ('manana_entrada','manana_salida','noche_entrada','noche_salida') OR (p_shift='noche_entrada' AND p_day<DATE '2026-11-30'))
     OR p_visible IS NULL
  THEN RAISE EXCEPTION 'Fecha, turno o visibilidad no válidos'; END IF;
  INSERT INTO gestlok_torcuato_conteo_private.shifts(day,shift) VALUES(p_day,p_shift)
    ON CONFLICT DO NOTHING;
  SELECT * INTO r FROM gestlok_torcuato_conteo_private.shifts
    WHERE day=p_day AND shift=p_shift FOR UPDATE;
  IF r.status='finalizado' THEN RAISE EXCEPTION 'El conteo está finalizado'; END IF;
  UPDATE gestlok_torcuato_conteo_private.shifts SET
     decomiso_visible=p_visible,updated_by=auth.uid(),updated_at=now()
     WHERE day=p_day AND shift=p_shift;
  RETURN jsonb_build_object('ok',true,'visible',p_visible);
END $function$
;

CREATE OR REPLACE FUNCTION public.gestlok_torcuato_conteo_finalize(p_day date, p_shift text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 r gestlok_torcuato_conteo_private.shifts%rowtype;
 prior gestlok_torcuato_conteo_private.shifts%rowtype;
 pending_count integer;
 baseline_ready boolean:=false;
 baseline_shift text:=(case when false then 'manana_entrada' else 'noche_salida' end);
begin
 perform gestlok_torcuato_conteo_private.require_access(true,false);
 if p_day is null or (p_shift NOT IN ('manana_entrada','manana_salida','noche_entrada','noche_salida') OR (p_shift='noche_entrada' AND p_day<DATE '2026-11-30')) then
  raise exception 'Turno no válido';
 end if;
 if p_shift='manana_entrada' then
  select * into prior from gestlok_torcuato_conteo_private.shifts
   where day=p_day-1 and shift=baseline_shift and status='finalizado' for update;
  baseline_ready:=found;
  if not baseline_ready and p_day<>date '2026-11-30' and exists(select 1 from gestlok_torcuato_conteo_private.shifts
   where day<p_day and shift='noche_salida' and status='finalizado') then
   raise exception 'No se puede cerrar Mañana entrada: falta Noche salida finalizada del día anterior.';
  end if;
 end if;
 select * into r from gestlok_torcuato_conteo_private.shifts
  where day=p_day and shift=p_shift for update;
 if not found or r.status='finalizado' then
  raise exception 'No hay un borrador pendiente de finalizar';
 end if;
 if r.responsable not in ('Cami','Caro','Gabi') or r.responsable is null then
  raise exception 'Elegí al gerente responsable antes de finalizar';
 end if;
 if p_shift='manana_entrada' and baseline_ready then
  select count(*) into pending_count
  from gestlok_torcuato_conteo_private.comparison_rows(p_day) x
  where x.night_total<>x.morning_total and not x.acknowledged;
  if pending_count>0 then
   raise exception 'No se puede cerrar Mañana entrada: % productos difieren de Noche salida. Volvé a controlar y corregí o marcá OK por producto.',pending_count;
  end if;
 end if;
 update gestlok_torcuato_conteo_private.shifts
  set status='finalizado',finished_at=now(),updated_at=now(),updated_by=auth.uid()
  where day=p_day and shift=p_shift;
 return jsonb_build_object('ok',true);
end $function$
;

CREATE OR REPLACE FUNCTION public.gestlok_torcuato_conteo_responsable(p_day date, p_shift text, p_responsable text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE r gestlok_torcuato_conteo_private.shifts%rowtype;
BEGIN
  PERFORM gestlok_torcuato_conteo_private.require_access(true,false);
  IF p_day IS NULL OR p_day < date '2025-01-01'
     OR p_day > (now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date + 1
     OR (p_shift NOT IN ('manana_entrada','manana_salida','noche_entrada','noche_salida') OR (p_shift='noche_entrada' AND p_day<DATE '2026-11-30'))
     OR (p_responsable IS DISTINCT FROM '' AND p_responsable NOT IN ('Cami','Caro','Gabi'))
  THEN RAISE EXCEPTION 'Fecha, turno o responsable no válido'; END IF;
  INSERT INTO gestlok_torcuato_conteo_private.shifts(day,shift) VALUES(p_day,p_shift)
    ON CONFLICT DO NOTHING;
  SELECT * INTO r FROM gestlok_torcuato_conteo_private.shifts
    WHERE day=p_day AND shift=p_shift FOR UPDATE;
  IF r.status='finalizado' THEN RAISE EXCEPTION 'El conteo está finalizado'; END IF;
  UPDATE gestlok_torcuato_conteo_private.shifts SET
     responsable=NULLIF(p_responsable,''),updated_by=auth.uid(),updated_at=now()
     WHERE day=p_day AND shift=p_shift;
  RETURN jsonb_build_object('ok',true,'responsable',NULLIF(p_responsable,''));
END $function$
;

CREATE OR REPLACE FUNCTION public.gestlok_torcuato_conteo_set_cell(p_day date, p_shift text, p_product text, p_index integer, p_chapas integer DEFAULT 0, p_sueltas integer DEFAULT 0, p_qty integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r gestlok_torcuato_conteo_private.shifts%rowtype; per integer; new_cell jsonb;
begin
 perform gestlok_torcuato_conteo_private.require_access(true,false);
 if p_day is null or p_day < date '2025-01-01' or p_day > (now() at time zone 'America/Argentina/Buenos_Aires')::date + 1
   or (p_shift NOT IN ('manana_entrada','manana_salida','noche_entrada','noche_salida') OR (p_shift='noche_entrada' AND p_day<DATE '2026-11-30')) or p_index not between 1 and 4
   or p_chapas not between 0 and 500 or p_sueltas not between 0 and 100000 or p_qty not between 0 and 1000000 then
   raise exception 'Cantidad, fecha o turno no válido';
 end if;
 select units_per_chapa into per from gestlok_torcuato_conteo_private.products where id=p_product and active=true for share;
 if per is null then raise exception 'Producto no disponible'; end if;
 if per>0 and p_qty<>0 then raise exception 'Las empanadas usan chapas y unidades sueltas'; end if;
 if per=0 and (p_chapas<>0 or p_sueltas<>0) then raise exception 'Este producto usa unidades'; end if;
 insert into gestlok_torcuato_conteo_private.shifts(day,shift) values(p_day,p_shift) on conflict do nothing;
 select * into r from gestlok_torcuato_conteo_private.shifts where day=p_day and shift=p_shift for update;
 if r.status='finalizado' then raise exception 'Este conteo ya fue finalizado'; end if;
 new_cell:=jsonb_build_object('chapas',p_chapas,'sueltas',p_sueltas,'qty',p_qty);
 update gestlok_torcuato_conteo_private.shifts set
  data=jsonb_set(r.data,array[p_product],coalesce(r.data->p_product,'{}'::jsonb)||jsonb_build_object('v'||p_index,new_cell),true),
  updated_by=auth.uid(),updated_at=now()
 where day=p_day and shift=p_shift;
 return jsonb_build_object('ok',true,'updated_at',now());
end $function$
;

CREATE OR REPLACE FUNCTION public.gestlok_torcuato_conteo_set_decomiso(p_day date, p_shift text, p_product text, p_chapas integer DEFAULT 0, p_sueltas integer DEFAULT 0, p_qty integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE r gestlok_torcuato_conteo_private.shifts%rowtype; per integer;
BEGIN
  PERFORM gestlok_torcuato_conteo_private.require_access(true,false);
  IF p_day IS NULL OR p_day < date '2025-01-01'
    OR p_day > (now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date + 1
    OR (p_shift NOT IN ('manana_entrada','manana_salida','noche_entrada','noche_salida') OR (p_shift='noche_entrada' AND p_day<DATE '2026-11-30'))
    OR p_product IS NULL OR p_chapas NOT BETWEEN 0 AND 500
    OR p_sueltas NOT BETWEEN 0 AND 100000 OR p_qty NOT BETWEEN 0 AND 1000000
  THEN RAISE EXCEPTION 'Decomiso no válido'; END IF;
  SELECT units_per_chapa INTO per FROM gestlok_torcuato_conteo_private.products
    WHERE id=p_product AND active for share;
  IF per IS NULL THEN RAISE EXCEPTION 'Producto no disponible'; END IF;
  IF (per>0 AND p_qty<>0) OR (per=0 AND (p_chapas<>0 OR p_sueltas<>0))
  THEN RAISE EXCEPTION 'Formato de decomiso no válido para este producto'; END IF;
  INSERT INTO gestlok_torcuato_conteo_private.shifts(day,shift) VALUES(p_day,p_shift)
    ON CONFLICT DO NOTHING;
  SELECT * INTO r FROM gestlok_torcuato_conteo_private.shifts
    WHERE day=p_day AND shift=p_shift FOR UPDATE;
  IF r.status='finalizado' THEN RAISE EXCEPTION 'El conteo está finalizado'; END IF;
  IF NOT r.decomiso_visible THEN RAISE EXCEPTION 'Primero activá Decomiso'; END IF;
  UPDATE gestlok_torcuato_conteo_private.shifts SET
     decomiso=jsonb_set(r.decomiso,ARRAY[p_product],
       jsonb_build_object('chapas',p_chapas,'sueltas',p_sueltas,'qty',p_qty),true),
     updated_by=auth.uid(),updated_at=now()
     WHERE day=p_day AND shift=p_shift;
  RETURN jsonb_build_object('ok',true);
END $function$
;

CREATE OR REPLACE FUNCTION public.gestlok_torcuato_conteo_set_extra(p_day date, p_shift text, p_kind text, p_items jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r gestlok_torcuato_conteo_private.shifts%rowtype;
begin
 perform gestlok_torcuato_conteo_private.require_access(true,false);
 if p_day is null or p_day < date '2025-01-01'
    or p_day > (now() at time zone 'America/Argentina/Buenos_Aires')::date + 1
    or (p_shift NOT IN ('manana_entrada','manana_salida','noche_entrada','noche_salida') OR (p_shift='noche_entrada' AND p_day<DATE '2026-11-30'))
    or p_kind not in ('consumption','waste') or p_items is null
    or jsonb_typeof(p_items)<>'array'
    or jsonb_array_length(p_items)>60 or length(p_items::text)>12000
 then raise exception 'Datos no válidos'; end if;
 insert into gestlok_torcuato_conteo_private.shifts(day,shift)
   values(p_day,p_shift) on conflict do nothing;
 select * into r from gestlok_torcuato_conteo_private.shifts
   where day=p_day and shift=p_shift for update;
 if r.status='finalizado' then raise exception 'Este conteo ya fue finalizado'; end if;
 if p_kind='waste' then
   if not r.waste_visible then raise exception 'Activá Desperdicios para cargar sus datos'; end if;
   update gestlok_torcuato_conteo_private.shifts set
      waste=p_items,updated_by=auth.uid(),updated_at=now()
      where day=p_day and shift=p_shift;
 else
   update gestlok_torcuato_conteo_private.shifts set
      consumption=p_items,updated_by=auth.uid(),updated_at=now()
      where day=p_day and shift=p_shift;
 end if;
 return jsonb_build_object('ok',true);
end $function$
;

CREATE OR REPLACE FUNCTION public.gestlok_torcuato_conteo_set_section(p_day date, p_shift text, p_section text, p_visible boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 r gestlok_torcuato_conteo_private.shifts%rowtype;
 fixed boolean := false;
begin
 perform gestlok_torcuato_conteo_private.require_access(true,false);
 if p_day is null or p_day < date '2025-01-01'
    or p_day > (now() at time zone 'America/Argentina/Buenos_Aires')::date+1
    or (p_shift NOT IN ('manana_entrada','manana_salida','noche_entrada','noche_salida') OR (p_shift='noche_entrada' AND p_day<DATE '2026-11-30'))
    or p_visible is null or p_section is null or length(p_section)>70
 then raise exception 'Turno o sección no válidos'; end if;
 if p_section<>'_waste' then
   if not exists (select 1 from gestlok_torcuato_conteo_private.products
                  where section=p_section and active=true)
   then raise exception 'La sección no está disponible'; end if;
   select locked into fixed from gestlok_torcuato_conteo_private.settings where id=1;
   if coalesce(fixed,false) then
     -- Una vez fijada la configuración, solo la administradora real puede cambiarla.
     perform gestlok_torcuato_conteo_private.require_access(true,true);
   end if;
 end if;
 insert into gestlok_torcuato_conteo_private.shifts(day,shift) values(p_day,p_shift)
   on conflict do nothing;
 select * into r from gestlok_torcuato_conteo_private.shifts
  where day=p_day and shift=p_shift for update;
 if r.status='finalizado' then
   raise exception 'No se pueden editar secciones de un conteo finalizado';
 end if;
 if p_section='_waste' then
   update gestlok_torcuato_conteo_private.shifts
    set waste_visible=p_visible,updated_by=auth.uid(),updated_at=now()
    where day=p_day and shift=p_shift;
 elsif coalesce(fixed,false) then
   update gestlok_torcuato_conteo_private.settings
      set hidden_sections=case
        when p_visible then array_remove(hidden_sections,p_section)
        when not p_section=any(hidden_sections) then array_append(hidden_sections,p_section)
        else hidden_sections end,
        updated_by=auth.uid(),updated_at=now()
      where id=1;
   -- Mantener los borradores de mañana, tarde y noche de la tienda sincronizados.
   update gestlok_torcuato_conteo_private.shifts
      set hidden_sections=(select hidden_sections from gestlok_torcuato_conteo_private.settings where id=1)
      where status='borrador';
 else
   update gestlok_torcuato_conteo_private.shifts set
    hidden_sections=case when p_visible then array_remove(r.hidden_sections,p_section)
     when not p_section=any(r.hidden_sections) then array_append(r.hidden_sections,p_section)
     else r.hidden_sections end,
    updated_by=auth.uid(),updated_at=now()
   where day=p_day and shift=p_shift;
 end if;
 return jsonb_build_object('ok',true,'section',p_section,'visible',p_visible);
end $function$
;

CREATE OR REPLACE FUNCTION public.gestlok_torcuato_conteo_correct_closed(p_day date, p_shift text, p_kind text, p_product text, p_index integer, p_value jsonb, p_expected jsonb, p_reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 r gestlok_torcuato_conteo_private.shifts%rowtype;
 per integer;
 chapas integer;
 sueltas integer;
 qty integer;
 old_value jsonb;
 new_value jsonb;
 item jsonb;
 changed_id bigint;
 mail text;
 motivo text;
 total bigint;
 old_total bigint;
 dec_units bigint;
 rest bigint;
 old_product jsonb;
 new_product jsonb;
begin
 perform gestlok_torcuato_conteo_private.require_access(true,false);
 -- El motivo es opcional: la auditoría conserva fecha, usuario, antes y después.
 motivo:=nullif(trim(coalesce(p_reason,'')),'');
 if p_day is null or p_day<date '2025-01-01'
  or p_day>(now() at time zone 'America/Argentina/Buenos_Aires')::date+1
  or (p_shift NOT IN ('manana_entrada','manana_salida','noche_entrada','noche_salida') OR (p_shift='noche_entrada' AND p_day<DATE '2026-11-30'))
  or length(coalesce(motivo,''))>300 then
  raise exception 'Fecha, turno o comentario de corrección inválido';
 end if;
 select * into r from gestlok_torcuato_conteo_private.shifts
  where day=p_day and shift=p_shift for update;
 if not found or r.status<>'finalizado' then
  raise exception 'Solo se pueden corregir turnos finalizados existentes';
 end if;
 if p_kind in ('cell','decomiso','total') then
  -- Alias ps: «r» es la variable del turno (evita «record r has no field units_per_pack»).
  select coalesce((select ps.units_per_pack from gestlok_torcuato_conteo_private.pack_rate_snapshots ps
    where ps.day=p_day and ps.shift=p_shift and ps.product_id=p_product),p.units_per_chapa)
   into per from gestlok_torcuato_conteo_private.products p where p.id=p_product;
  if per is null then
   raise exception 'Producto no válido';
  end if;
 end if;

 -- Corrección por cantidad total del producto (sin vencimientos).
 if p_kind='total' then
  if p_index is not null or jsonb_typeof(p_value)<>'object'
   or coalesce(p_value->>'total','') !~ '^[0-9]{1,7}$' then
   raise exception 'Ingresá la cantidad total en unidades (número entero, cero o mayor)';
  end if;
  total:=(p_value->>'total')::bigint;
  if total>1000000 then
   raise exception 'La cantidad total es demasiado grande';
  end if;
  old_product:=r.data->p_product;
  if coalesce(old_product,'null'::jsonb) is distinct from coalesce(p_expected,'null'::jsonb) then
   raise exception 'Otro usuario modificó este dato. Actualizá el historial antes de corregirlo.'
    using errcode='40001';
  end if;
  old_total:=gestlok_torcuato_conteo_private.product_total(r.data,r.decomiso,p_product,per);
  dec_units:=gestlok_torcuato_conteo_private.product_total('{}'::jsonb,r.decomiso,p_product,per);
  if total=old_total then
   raise exception 'No hay cambios que guardar';
  end if;
  if total<dec_units then
   raise exception 'El total no puede ser menor que el decomiso registrado (% unidades)',dec_units;
  end if;
  rest:=total-dec_units;
  new_product:=(case when jsonb_typeof(old_product)='object' then old_product else '{}'::jsonb end)
   -'v1'-'v2'-'v3'-'v4'-'total_corregido'
   ||jsonb_build_object('v1',case when per>0
      then jsonb_build_object('chapas',rest/per,'sueltas',rest%per,'qty',0)
      else jsonb_build_object('chapas',0,'sueltas',0,'qty',rest) end,
     'total_corregido',true);
  if total>0 then
   new_product:=new_product-'sin_stock';
  end if;
  update gestlok_torcuato_conteo_private.shifts set
   data=jsonb_set(coalesce(r.data,'{}'::jsonb),array[p_product],new_product,true),
   updated_by=auth.uid(),updated_at=now()
   where day=p_day and shift=p_shift and status='finalizado';
  select email into mail from auth.users where id=auth.uid();
  insert into gestlok_torcuato_conteo_private.closed_corrections(
   day,shift,kind,product_id,expiry_index,before_value,after_value,reason,actor_id,actor_email)
  values(p_day,p_shift,'total',p_product,null,
   jsonb_build_object('total',old_total,'detalle',coalesce(old_product,'null'::jsonb)),
   jsonb_build_object('total',total,'detalle',new_product),
   motivo,auth.uid(),mail)
  returning id into changed_id;
  return jsonb_build_object('ok',true,'correction_id',changed_id,'total',total);
 end if;

 if p_kind in ('cell','decomiso') then
  if jsonb_typeof(p_value)<>'object'
   or not (p_value ?& array['chapas','sueltas','qty']) then
   raise exception 'Producto o cantidad no válida';
  end if;
  if p_kind='cell' and p_index not between 1 and 4 then
   raise exception 'El vencimiento debe ser del 1 al 4';
  end if;
  if p_kind='decomiso' and p_index is distinct from 0 then
   raise exception 'El decomiso requiere índice cero';
  end if;
  chapas:=(p_value->>'chapas')::integer;
  sueltas:=(p_value->>'sueltas')::integer;
  qty:=(p_value->>'qty')::integer;
  if chapas is null or sueltas is null or qty is null
   or chapas not between 0 and 500 or sueltas not between 0 and 100000
   or qty not between 0 and 1000000
   or (per>0 and qty<>0) or (per=0 and (chapas<>0 or sueltas<>0)) then
   raise exception 'La cantidad es inválida para este producto';
  end if;
  new_value:=jsonb_build_object('chapas',chapas,'sueltas',sueltas,'qty',qty);
  if p_kind='cell' then
   old_value:=coalesce(r.data#>array[p_product,'v'||p_index],'null'::jsonb);
  else
   old_value:=coalesce(r.decomiso->p_product,'null'::jsonb);
  end if;
 elsif p_kind='responsable' then
  if jsonb_typeof(p_value)<>'string' or trim(p_value#>>'{}') not in ('Cami','Caro','Gabi') then
   raise exception 'Responsable no autorizado';
  end if;
  new_value:=to_jsonb(trim(p_value#>>'{}'));
  old_value:=coalesce(to_jsonb(r.responsable),'null'::jsonb);
  if p_product is not null or p_index is not null then
   raise exception 'Parámetros no válidos para responsable';
  end if;
 elsif p_kind in ('consumption','waste') then
  if jsonb_typeof(p_value)<>'array' or jsonb_array_length(p_value)>(case when p_kind='consumption' then 10 else 60 end) then
   raise exception 'Listado de consumos o desperdicios inválido';
  end if;
  for item in select value from jsonb_array_elements(p_value) loop
   if jsonb_typeof(item)<>'object'
    or jsonb_typeof(item->'name')<>'string'
    or jsonb_typeof(item->'value')<>'string'
    or length(item->>'name')>90 or length(item->>'value')>90 then
    raise exception 'Fila de consumos o desperdicios inválida';
   end if;
  end loop;
  if p_product is not null or p_index is not null then
   raise exception 'Parámetros no válidos para listado';
  end if;
  new_value:=p_value;
  old_value:=case when p_kind='consumption' then r.consumption else r.waste end;
 else
  raise exception 'Tipo de corrección no permitido';
 end if;
 if old_value is distinct from coalesce(p_expected,'null'::jsonb) then
  raise exception 'Otro usuario modificó este dato. Actualizá el historial antes de corregirlo.'
   using errcode='40001';
 end if;
 if old_value=new_value then
  raise exception 'No hay cambios que guardar';
 end if;
 if p_kind='cell' then
  update gestlok_torcuato_conteo_private.shifts set
   data=jsonb_set(r.data,array[p_product],
    coalesce(r.data->p_product,'{}'::jsonb)||jsonb_build_object('v'||p_index,new_value),true),
   updated_by=auth.uid(),updated_at=now()
   where day=p_day and shift=p_shift and status='finalizado';
 elsif p_kind='decomiso' then
  update gestlok_torcuato_conteo_private.shifts set
   decomiso=jsonb_set(r.decomiso,array[p_product],new_value,true),
   decomiso_visible=(r.decomiso_visible or chapas>0 or sueltas>0 or qty>0),
   updated_by=auth.uid(),updated_at=now()
   where day=p_day and shift=p_shift and status='finalizado';
 elsif p_kind='responsable' then
  update gestlok_torcuato_conteo_private.shifts set responsable=trim(p_value#>>'{}'),
   updated_by=auth.uid(),updated_at=now()
   where day=p_day and shift=p_shift and status='finalizado';
 elsif p_kind='consumption' then
  update gestlok_torcuato_conteo_private.shifts set consumption=new_value,updated_by=auth.uid(),updated_at=now()
   where day=p_day and shift=p_shift and status='finalizado';
 else
  update gestlok_torcuato_conteo_private.shifts set waste=new_value,waste_visible=true,
   updated_by=auth.uid(),updated_at=now()
   where day=p_day and shift=p_shift and status='finalizado';
 end if;
 select email into mail from auth.users where id=auth.uid();
 insert into gestlok_torcuato_conteo_private.closed_corrections(
  day,shift,kind,product_id,expiry_index,before_value,after_value,reason,actor_id,actor_email)
 values(p_day,p_shift,p_kind,p_product,p_index,old_value,new_value,motivo,auth.uid(),mail)
 returning id into changed_id;
 return jsonb_build_object('ok',true,'correction_id',changed_id);
end $function$
;

CREATE OR REPLACE FUNCTION public.gestlok_torcuato_conteo_correction_history(p_day date, p_shift text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 perform gestlok_torcuato_conteo_private.require_access(false,false);
 if p_day is null or (p_shift NOT IN ('manana_entrada','manana_salida','noche_entrada','noche_salida') OR (p_shift='noche_entrada' AND p_day<DATE '2026-11-30')) then
  raise exception 'Turno inválido';
 end if;
 return coalesce((
  select jsonb_agg(jsonb_build_object(
   'id',x.id,'kind',x.kind,'product_id',x.product_id,'expiry_index',x.expiry_index,
   'before_value',x.before_value,'after_value',x.after_value,'reason',x.reason,
   'actor_email',coalesce(x.actor_email,x.actor_id::text),'corrected_at',x.corrected_at
  ) order by x.id desc)
  from (select * from gestlok_torcuato_conteo_private.closed_corrections where day=p_day and shift=p_shift
        order by id desc limit 50) x
 ),'[]'::jsonb);
end $function$
;

CREATE OR REPLACE FUNCTION gestlok_torcuato_conteo_private.reject_morning_consumption()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
 if new.shift in ('manana_entrada','noche_entrada') and
  (case when tg_op='INSERT' then coalesce(new.consumption,'[]'::jsonb)<>'[]'::jsonb
   else new.consumption is distinct from old.consumption end) then
  raise exception 'Los turnos de entrada no tienen consumo de colaboradores';
 end if;
 return new;
end $function$
;

CREATE OR REPLACE FUNCTION public.gestlok_torcuato_conteo_compare_morning(p_day date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 has_night boolean; first_day boolean; result jsonb;
 reference_shift text:=(case when false then 'manana_entrada' else 'noche_salida' end);
begin
 perform gestlok_torcuato_conteo_private.require_access(false,false);
 if p_day is null or p_day<date '2025-01-01'
  or p_day>(now() at time zone 'America/Argentina/Buenos_Aires')::date+1 then
   raise exception 'Día de Conteo no válido';
 end if;
 select exists(select 1 from gestlok_torcuato_conteo_private.shifts
  where day=p_day-1 and shift=reference_shift and status='finalizado') into has_night;
 first_day:=not has_night and (p_day=date '2026-11-30' or not exists(select 1 from gestlok_torcuato_conteo_private.shifts where day<p_day and shift='noche_salida' and status='finalizado'));
 select coalesce(jsonb_agg(jsonb_build_object(
  'id',x.product_id,'section',x.section,'name',x.product_name,
  'night_total',x.night_total,'morning_total',x.morning_total,
  'difference',x.morning_total-x.night_total,'acknowledged',x.acknowledged,
  'night_updated_at',x.night_updated_at
 ) order by case when upper(x.section) like '%EMPANADA%' then 0 when upper(x.section) like '%PIZZA%' then 1 else 2 end,
 x.product_position),'[]'::jsonb)
 into result from gestlok_torcuato_conteo_private.comparison_rows(p_day) x;
 return jsonb_build_object('previous_day',p_day-1,
  'previous_shift',reference_shift,'baseline_ready',has_night,'first_day',first_day,'rows',result);
end $function$
;

-- Ajuste de catálogo: conservar IDs y cantidades históricas. Igualar configuración, no existencias.
INSERT INTO gestlok_torcuato_conteo_private.products(id,section,name,units_per_chapa,position,active,pack_kind)
SELECT id,section,name,units_per_chapa,position,active,pack_kind FROM gestlok_munro_conteo_private.products
ON CONFLICT(id) DO UPDATE SET section=excluded.section,name=excluded.name,units_per_chapa=excluded.units_per_chapa,position=excluded.position,active=excluded.active,pack_kind=excluded.pack_kind
WHERE (gestlok_torcuato_conteo_private.products.section,gestlok_torcuato_conteo_private.products.name,gestlok_torcuato_conteo_private.products.units_per_chapa,gestlok_torcuato_conteo_private.products.position,gestlok_torcuato_conteo_private.products.active,gestlok_torcuato_conteo_private.products.pack_kind)
 IS DISTINCT FROM (excluded.section,excluded.name,excluded.units_per_chapa,excluded.position,excluded.active,excluded.pack_kind);
INSERT INTO gestlok_torcuato_conteo_private.categories(name,position)
SELECT name,position FROM gestlok_munro_conteo_private.categories
ON CONFLICT(name) DO UPDATE SET position=excluded.position WHERE gestlok_torcuato_conteo_private.categories.position IS DISTINCT FROM excluded.position;
