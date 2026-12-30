#!/usr/bin/env bash
# GitHub service container, synthetic fixtures only. No real credential or host.
set -euo pipefail
cd "$(dirname "$0")"
: "${WAI_QA_POSTGRES_CONTAINER:?Isolated postgres service ID required}"
[[ "$WAI_QA_POSTGRES_CONTAINER" =~ ^[a-f0-9]{12,64}$ ]] || exit 2
psqlq(){ docker exec -i "$WAI_QA_POSTGRES_CONTAINER" psql -X -v ON_ERROR_STOP=1 -U wai_fixture -d wai_fixture "$@"; }
psqlq < wai-v2-postgres-fixture.sql
psqlq < wai-v2-commercial-off-migration.sql
psqlq <<'SQL'
insert into gestlok_chat_private.sucursales values('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000099','local1','local1','Fixture',true);
insert into gestlok_chat_private.wai_atencion_config values('00000000-0000-4000-8000-000000000001',true);
insert into gestlok_chat_private.wai_enlaces_pedidos values('00000000-0000-4000-8000-000000000001','https://local1.example.com');
insert into gestlok_chat_private.plantillas values('00000000-0000-4000-8000-000000000001','Pedido en {{enlace}}');
insert into gestlok_chat_private.wai_v2_relevo_lineas values('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002',true);
insert into gestlok_chat_private.wai_v2_relevo_equipos values('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000003','central',encode(sha256(convert_to(repeat('a',64),'UTF8')),'hex'),true,true);
select gestlok_chat_private.wai_v2_comercial_config_global(true,clock_timestamp()+interval '1 hour');
select gestlok_chat_private.wai_v2_comercial_config_local('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002','12025550111',true,clock_timestamp()+interval '1 hour');
select gestlok_chat_private.wai_v2_comercial_control_lote(jsonb_build_array(jsonb_build_object('sucursal','00000000-0000-4000-8000-000000000001','linea','00000000-0000-4000-8000-000000000002','equipo','00000000-0000-4000-8000-000000000003','instancia','00000000-0000-4000-8000-000000000004','token',repeat('a',64),'accion','solicitar','generacion',null)));
select gestlok_chat_private.wai_v2_comercial_control_lote(jsonb_build_array(jsonb_build_object('sucursal','00000000-0000-4000-8000-000000000001','linea','00000000-0000-4000-8000-000000000002','equipo','00000000-0000-4000-8000-000000000003','instancia','00000000-0000-4000-8000-000000000004','token',repeat('a',64),'accion','renovar','generacion',(select generacion from gestlok_chat_private.wai_v2_relevo_turnos),'ping_ok',true,'numero','12025550111')));
SQL
input="select gestlok_chat_private.wai_v2_business_recibir('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000004',(select generacion from gestlok_chat_private.wai_v2_relevo_turnos),repeat('a',64),repeat('b',64),'12025550199','2 empanadas',clock_timestamp())->>'estado';"
# Two independent backend sessions race the exact same event.
tmp=$(mktemp -d);trap 'rm -rf -- "$tmp"' EXIT
(printf 'begin;\n%s\nselect pg_sleep(1);\ncommit;\n' "$input"|psqlq -At > "$tmp/a") & a=$!
(printf 'begin;\n%s\ncommit;\n' "$input"|psqlq -At > "$tmp/b") & b=$!
wait "$a";wait "$b";cat "$tmp/a" "$tmp/b"
[[ $(grep -c '^admitido$' "$tmp/a" "$tmp/b"|awk -F: '{n+=$2}END{print n}') = 1 ]]
[[ $(grep -c '^duplicado$' "$tmp/a" "$tmp/b"|awk -F: '{n+=$2}END{print n}') = 1 ]]
[[ $(psqlq -Atc 'select count(*) from gestlok_chat_private.wai_v2_comercial_trabajos') = 1 ]]
# Five different customers concurrently, each deserves one independent response.
pids=(); for i in 1 2 3 4 5; do
  sql="$(printf '%s' "$input" | sed "s/repeat('b',64)/repeat('$i',64)/;s/12025550199/1202555020$i/")"
  (printf '%s\n' "$sql" | psqlq -At > "$tmp/contact-$i") & pids+=("$!")
done
for p in "${pids[@]}"; do wait "$p"; done
[[ $(grep -h -c '^admitido$' "$tmp"/contact-* | awk '{n+=$1}END{print n}') = 5 ]]
[[ $(psqlq -Atc 'select count(*) from gestlok_chat_private.wai_v2_comercial_trabajos') = 6 ]]
[[ $(psqlq -Atc 'select count(distinct destino) from gestlok_chat_private.wai_v2_comercial_trabajos') = 6 ]]
echo 'Five distinct concurrent clients accepted once each.'

# Explicitly cannot turn on legacy while commercial gate is active.
if psqlq -c 'update gestlok_chat_private.wai_respaldo_control set habilitado=true' >/dev/null 2>&1;then echo 'Interlock failed';exit 1;fi
psqlq -c 'select gestlok_chat_private.wai_v2_comercial_config_global(false,null)'
echo 'Concurrency and symmetric interlock passed on real PostgreSQL fixture.'
