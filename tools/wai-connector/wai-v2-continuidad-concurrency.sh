#!/usr/bin/env bash
# Isolated CI only. Strictly refuses any DB other than the disposable localhost
# service initialized by the workflow; never reads project config or credentials.
set -euo pipefail
[[ "${PGHOST:-}" == 127.0.0.1 && "${PGPORT:-}" == 5432 && "${PGUSER:-}" == waiqa && "${PGDATABASE:-}" == waiqa_continuidad ]] || { echo 'Se requiere PostgreSQL QA descartable local'; exit 2; }
p=(psql -X -qAt -v ON_ERROR_STOP=1)
[[ "$("${p[@]}" -c 'select current_database() || chr(58) || current_user')" == waiqa_continuidad:waiqa ]] || exit 2
S=gestlok_chat_private
cd "$(dirname "$0")"
tmp=$(mktemp -d);trap 'rm -rf -- "$tmp"' EXIT
"${p[@]}" <<SQL
create schema $S;
create role anon;create role authenticated;create role service_role;
create function $S.wai_v2_business_recibir(uuid,uuid,uuid,uuid,uuid,text,text,text,text,timestamptz) returns jsonb language sql as \$\$select '{}'::jsonb\$\$;
create function $S.wai_v2_business_operacion(uuid,uuid,uuid,uuid,uuid,text,text,jsonb) returns jsonb language sql as \$\$select '{}'::jsonb\$\$;
create table $S.wai_piloto_entorno(id boolean primary key,habilitado boolean);insert into $S.wai_piloto_entorno values(true,false);
create table $S.wai_piloto_consumo(id boolean primary key,habilitado boolean);insert into $S.wai_piloto_consumo values(true,false);
create table $S.wai_respaldo_control(id boolean primary key,habilitado boolean);insert into $S.wai_respaldo_control values(true,false);
create table $S.wai_piloto_ambito_v2(id boolean primary key,hasta timestamptz);insert into $S.wai_piloto_ambito_v2 values(true,null);
create table $S.sucursales(id uuid primary key,tenant_id uuid not null,local_id uuid not null,activa boolean not null);
create table $S.whatsapp_premium_habilitaciones(id uuid primary key,tenant_id uuid not null,local_id uuid not null,habilitada boolean not null,numero text not null);
SQL
for f in wai-v2-relevo-contract.sql wai-v2-comercial-contract.sql wai-v2-device-lifecycle-contract.sql wai-v2-central-registry-contract.sql wai-v2-gateway-commercial.sql; do "${p[@]}" -f "$f"; done
"${p[@]}" -c "create table $S.wai_v2_comercial_pc(sucursal_id uuid primary key,equipo_id uuid not null,instancia uuid not null)"
"${p[@]}" -f wai-v2-continuidad-budget-contract.sql
"${p[@]}" -f wai-v2-continuidad-contract.sql
"${p[@]}" -c "update $S.wai_v2_continuidad_control set habilitada=true where id"
"${p[@]}" -f wai-v2-continuidad-gateway-contract.sql
id(){ printf '00000000-0000-4000-8000-%012d' "$1"; }
central=$(id 90);local_id=$(id 10);linea=$(id 11);equipo=$(id 12);instancia=$(id 13);permiso=$(id 91);actor=$(id 777);tenant=$(id 501)
token=$(printf '%064d' 1);proof=$(printf '%064d' 2)
"${p[@]}" <<SQL
insert into $S.wai_v2_centrales values('$central',encode(sha256(convert_to('$token','UTF8')),'hex'),true,0);
insert into $S.sucursales values('$local_id','$tenant','$local_id',true);
insert into $S.whatsapp_premium_habilitaciones values('$linea','$tenant','$local_id',true,'12025550100');
insert into $S.wai_v2_relevo_lineas values('$local_id','$linea',true);
insert into $S.wai_v2_relevo_equipos values('$local_id','$equipo','central',encode(sha256(convert_to('$token','UTF8')),'hex'),true,true);
select $S.wai_v2_comercial_config_global(true,clock_timestamp()+interval '10 minutes');
select $S.wai_v2_comercial_config_local('$local_id','$linea','12025550100',true,(select hasta from $S.wai_v2_comercial_global where id));
insert into $S.wai_v2_comercial_central_locales values('$central','$local_id','$equipo','$instancia','$linea',true);
update $S.wai_v2_gateway_comercial_control set habilitado=true,limite_dia=2,limite_min=2;
SQL
q(){ "${p[@]}" -c "$1"; }
expect(){ local got;got=$(q "$1");[[ "$got" == "$2" ]] || { echo "QA assertion expected $2 got $got" >&2;exit 1; }; }
reset_fixture(){
 q "delete from $S.wai_v2_continuidad_local;delete from $S.wai_v2_continuidad_permiso;delete from $S.wai_v2_gateway_comercial_presupuesto;select $S.wai_v2_comercial_config_global(true,clock_timestamp()+interval '10 minutes');select $S.wai_v2_comercial_config_local('$local_id','$linea','12025550100',true,(select hasta from $S.wai_v2_comercial_global where id));insert into $S.wai_v2_continuidad_permiso(permiso,clase,identidad,sucursal,token_hash,renovacion_hash,actor,epoca_global,desde,hasta) select '$permiso','central','$central',null,encode(sha256(convert_to('$token','UTF8')),'hex'),encode(sha256(convert_to('$proof','UTF8')),'hex'),'$actor',epoca,clock_timestamp(),clock_timestamp()+interval '2 days' from $S.wai_v2_comercial_global where id;insert into $S.wai_v2_continuidad_local select '$permiso',sucursal_id,linea_id,'$equipo','$instancia',epoca from $S.wai_v2_comercial_locales where sucursal_id='$local_id'" >/dev/null
 ticket=$(q "select date_trunc('milliseconds',clock_timestamp()+interval '10 minutes')")
 cred=$(q "select hasta from $S.wai_v2_continuidad_permiso where permiso='$permiso'")
 renewal="$S.wai_v2_continuidad_renovar('$permiso',(select epoca_global from $S.wai_v2_continuidad_permiso where permiso='$permiso'),'$central',null,null,'$token','$proof','$ticket','$cred')"
 pause="select $S.wai_v2_comercial_config_local('$local_id','$linea','12025550100',false,null)"
 revoke="update $S.wai_v2_continuidad_permiso set revocado=true where permiso='$permiso'"
}
race(){
 local first="$1" second="$2"
 rm -f "$tmp/first" "$tmp/second"
 # Explicit observable barrier after the first transaction acquires its locks.
 ( { printf 'begin;\n%s;\nselect '"'"'LOCKED'"'"';\nselect pg_sleep(2);\ncommit;\n' "$first"; } | stdbuf -oL "${p[@]}" >"$tmp/first" ) &
 local pid=$! ready=false
 for _ in $(seq 1 50);do if grep -qx LOCKED "$tmp/first";then ready=true;break;fi;if ! kill -0 "$pid" 2>/dev/null;then break;fi;sleep .1;done
 if [[ "$ready" != true ]];then wait "$pid" || true;echo 'No se obtuvo el bloqueo de prueba' >&2;exit 1;fi
 q "set lock_timeout='10s';$second" >"$tmp/second" & local contender=$!
 wait "$pid";wait "$contender"
}
reset_fixture
race "$pause" "select coalesce(($renewal)->>'reservado','null')"
grep -qx null "$tmp/second"
expect "select activo from $S.wai_v2_comercial_locales where sucursal_id='$local_id'" f
echo 'QA pause first: renewal denied and no activation'
reset_fixture
race "select ($renewal)->>'reservado'" "$pause"
grep -qx true "$tmp/first"
expect "select activo from $S.wai_v2_comercial_locales where sucursal_id='$local_id'" f
expect "select coalesce(($renewal)->>'reservado','null')" null
echo 'QA renewal first: subsequent pause wins'
reset_fixture
race "$revoke" "select coalesce(($renewal)->>'reservado','null')"
grep -qx null "$tmp/second"
expect "select revocado from $S.wai_v2_continuidad_permiso where permiso='$permiso'" t
echo 'QA revocation first: renewal denied'
reset_fixture
race "select ($renewal)->>'reservado'" "$revoke"
grep -qx true "$tmp/first"
expect "select coalesce(($renewal)->>'reservado','null')" null
echo 'QA renewal first: later revocation prevents extension'
reset_fixture
race "select ($renewal)->>'vence_ms'" "select ($renewal)->>'vence_ms'"
first=$(head -1 "$tmp/first");second=$(tail -1 "$tmp/second")
[[ "$first" =~ ^[0-9]{13}$ && "$first" == "$second" ]] || { echo 'Non-idempotent concurrent renewal';exit 1; }
expect "select n_dia from $S.wai_v2_gateway_comercial_presupuesto where clase='central' and identidad='$central'" 2
expect "select ($renewal)->>'reservado'" false
expect "select n_dia from $S.wai_v2_gateway_comercial_presupuesto where clase='central' and identidad='$central'" 2
echo 'QA concurrent replay: same expiry, one reservation per request, cap unchanged'
q "update $S.wai_v2_gateway_comercial_presupuesto set dia=dia+1,minuto=minuto+interval '1 day',n_dia=2,n_min=2 where clase='central' and identidad='$central'"
expect "select ($renewal)->>'reservado'" false
expect "select n_dia from $S.wai_v2_gateway_comercial_presupuesto where clase='central' and identidad='$central'" 2
echo 'QA delayed reservations never rewind server day'
