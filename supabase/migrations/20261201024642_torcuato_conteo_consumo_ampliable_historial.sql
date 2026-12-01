-- Torcuato: las dos salidas permiten ampliar Consumos hasta el mismo límite de 60 filas del turno abierto.
-- Mantener la autorización, validación, auditoría y todas las demás reglas de corrección intactas.
DO $consumo$
DECLARE
 definition text;
 old_limit constant text:='jsonb_array_length(p_value)>(case when p_kind=''consumption'' then 10 else 60 end)';
 new_limit constant text:='jsonb_array_length(p_value)>60';
BEGIN
 SELECT pg_get_functiondef('public.gestlok_torcuato_conteo_correct_closed(date,text,text,text,integer,jsonb,jsonb,text)'::regprocedure) INTO definition;
 IF strpos(definition,old_limit)=0 THEN RAISE EXCEPTION 'No se encontró el límite existente de Consumos'; END IF;
 EXECUTE replace(definition,old_limit,new_limit);
END
$consumo$;