-- APLICADO en producción (stockfabmunro) el 30/11/2026 como migración «gestlok_respaldo_solo_lectura».
-- Usuario exclusivo de la copia de seguridad diaria (repo privado kmu15lopez-boop/mgstock-respaldo).
-- Solo lectura: no puede escribir, borrar ni cambiar la estructura.
-- La contraseña NO va acá: se carga aparte (solo su verificador SCRAM) y vive en el secreto RESPALDO_DB_CLAVE.
-- Para cortar el acceso de inmediato: alter role gestlok_respaldo nologin;
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'gestlok_respaldo') then
    create role gestlok_respaldo login bypassrls inherit nocreatedb nocreaterole noreplication connection limit 3;
  end if;
end $$;
grant pg_read_all_data to gestlok_respaldo;
alter role gestlok_respaldo set default_transaction_read_only = on;
alter role gestlok_respaldo set statement_timeout = '30min';
alter role gestlok_respaldo set idle_in_transaction_session_timeout = '5min';
