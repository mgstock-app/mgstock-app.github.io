-- Don Torcuato: excepción operativa únicamente el 30/11/2026.
-- Los cuatro turnos comienzan el 01/12/2026. Munro no se modifica.
DO $torcuato_3011$
DECLARE
 original gestlok_torcuato_conteo_private.shifts%ROWTYPE;
 moved gestlok_torcuato_conteo_private.shifts%ROWTYPE;
 fn record;
 changed integer:=0;
 old_validation constant text:='(p_shift NOT IN (''manana_entrada'',''manana_salida'',''noche_entrada'',''noche_salida'') OR (p_shift=''noche_entrada'' AND p_day<DATE ''2026-11-30''))';
 new_validation constant text:='(p_shift NOT IN (''manana_entrada'',''manana_salida'',''noche_entrada'',''noche_salida'') OR (p_shift=''noche_entrada'' AND p_day<DATE ''2026-12-01''))';
BEGIN
 LOCK TABLE gestlok_torcuato_conteo_private.shifts IN ACCESS EXCLUSIVE MODE;
 LOCK TABLE gestlok_torcuato_conteo_private.pack_rate_snapshots IN SHARE ROW EXCLUSIVE MODE;
 SELECT * INTO original FROM gestlok_torcuato_conteo_private.shifts WHERE day=DATE '2026-11-30' AND shift='noche_entrada';
 IF FOUND THEN
  IF original.status<>'borrador' OR EXISTS(SELECT 1 FROM gestlok_torcuato_conteo_private.shifts WHERE day=DATE '2026-11-30' AND shift='noche_salida') OR EXISTS(SELECT 1 FROM gestlok_torcuato_conteo_private.closed_corrections WHERE day=DATE '2026-11-30' AND shift='noche_entrada') THEN
   RAISE EXCEPTION 'Cambio excepcional detenido: revisar los dos turnos nocturnos antes de mover datos';
  END IF;
  IF EXISTS(SELECT 1 FROM gestlok_torcuato_conteo_private.pack_rate_snapshots WHERE day=DATE '2026-11-30' AND shift='noche_salida') THEN
   RAISE EXCEPTION 'Cambio excepcional detenido: existen equivalencias de destino';
  END IF;
  UPDATE gestlok_torcuato_conteo_private.shifts SET shift='noche_salida'
   WHERE day=DATE '2026-11-30' AND shift='noche_entrada'
   RETURNING * INTO moved;
  IF (to_jsonb(original)-'shift') IS DISTINCT FROM (to_jsonb(moved)-'shift') THEN
   RAISE EXCEPTION 'El conteo movido no coincide íntegramente con el original';
  END IF;
  UPDATE gestlok_torcuato_conteo_private.pack_rate_snapshots SET shift='noche_salida'
   WHERE day=DATE '2026-11-30' AND shift='noche_entrada';
 END IF;
 ALTER TABLE gestlok_torcuato_conteo_private.shifts
  DROP CONSTRAINT shifts_shift_check,
  ADD CONSTRAINT shifts_shift_check CHECK (shift IN ('manana_entrada','manana_salida','noche_entrada','noche_salida') AND (shift<>'noche_entrada' OR day>=DATE '2026-12-01'));
 -- Mantener exactamente los permisos y la lógica de los RPC existentes.
 -- Solo cambia el umbral de fecha para admitir el cuarto turno.
 FOR fn IN SELECT p.oid, pg_get_functiondef(p.oid) AS definition
  FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
  WHERE n.nspname='public' AND p.prokind='f' AND p.proname LIKE 'gestlok_torcuato_conteo_%'
   AND strpos(p.prosrc,old_validation)>0
 LOOP
  EXECUTE replace(fn.definition,old_validation,new_validation);
  changed:=changed+1;
 END LOOP;
 IF changed<>10 THEN
  RAISE EXCEPTION 'Se esperaban 10 validadores de fecha de Torcuato; encontrados %',changed;
 END IF;
END
$torcuato_3011$;