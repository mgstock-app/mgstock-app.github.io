#!/usr/bin/env bash
# Isolated CI only. Strictly refuses any DB other than the disposable localhost
# service initialized by the workflow; never reads project config or credentials.
set -euo pipefail
[[ "${PGHOST:-}" == 127.0.0.1 && "${PGPORT:-}" == 5432 && "${PGUSER:-}" == waiqa && "${PGDATABASE:-}" == waiqa_migracion ]] || { echo 'Se requiere PostgreSQL QA descartable local'; exit 2; }
p=(psql -X -qAt -v ON_ERROR_STOP=1)
[[ "$("${p[@]}" -c 'select current_database() || chr(58) || current_user')" == waiqa_migracion:waiqa ]] || exit 2
S=gestlok_chat_private
cd "$(dirname "$0")"
tmp=$(mktemp -d);trap 'rm -rf -- "$tmp"' EXIT
"${p[@]}" <<SQL
create schema $S;
create role anon;create role authenticated;create role service_role;
create schema auth;
create function auth.uid() returns uuid language sql as \$\$select nullif(current_setting('waiqa.actor',true),'')::uuid\$\$;
create function $S.wai_v2_admin_ok() returns boolean language sql as \$\$select auth.uid()='00000000-0000-4000-8000-000000000777'::uuid\$\$;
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
"${p[@]}" -f wai-v2-migracion-pc-contract.sql
id(){ printf '00000000-0000-4000-8000-%012d' "$1"; }
central=$(id 90);loc=$(id 10);linea=$(id 11);ce=$(id 12);ci=$(id 13);pc=$(id 14);pi=$(id 15);loc2=$(id 20);l2=$(id 21);pc2=$(id 24);i2=$(id 25);actor=$(id 777);other=$(id 778);tenant=$(id 501);mig=$(id 91);nonce=$(id 92)
ct=$(printf '%064d' 1);old=$(printf '%064d' 2);fresh=$(printf '%064d' 3);proof=$(printf '%064d' 4);otherToken=$(printf '%064d' 5);ledger=$(printf '%064d' 6)
hash(){ q "select encode(sha256(convert_to('$1','UTF8')),'hex')"; }
q(){ "${p[@]}" -c "$1"; }
expect(){ local got;got=$(q "$1");[[ "$got" == "$2" ]] || { echo "QA assertion expected $2 got $got" >&2;exit 1; }; }
oldHash=$(hash "$old");newHash=$(hash "$fresh");proofHash=$(hash "$proof")
"${p[@]}" <<SQL
insert into $S.wai_v2_centrales values('$central',encode(sha256(convert_to('$ct','UTF8')),'hex'),true,0);
insert into $S.sucursales values('$loc','$tenant','$loc',true),('$loc2','$tenant','$loc2',true);
insert into $S.whatsapp_premium_habilitaciones values('$linea','$tenant','$loc',true,'12025550100'),('$l2','$tenant','$loc2',true,'12025550101');
insert into $S.wai_v2_relevo_lineas values('$loc','$linea',true),('$loc2','$l2',true);
insert into $S.wai_v2_relevo_equipos values('$loc','$ce','central',encode(sha256(convert_to('$ct','UTF8')),'hex'),true,true),('$loc','$pc','pc','$oldHash',true,true),('$loc2','$pc2','pc',encode(sha256(convert_to('$otherToken','UTF8')),'hex'),true,true);
select $S.wai_v2_comercial_config_global(true,clock_timestamp()+interval '10 minutes');
select $S.wai_v2_comercial_config_local('$loc','$linea','12025550100',true,(select hasta from $S.wai_v2_comercial_global where id));
select $S.wai_v2_comercial_config_local('$loc2','$l2','12025550101',true,(select hasta from $S.wai_v2_comercial_global where id));
insert into $S.wai_v2_comercial_central_locales values('$central','$loc','$ce','$ci','$linea',true);
insert into $S.wai_v2_comercial_pc values('$loc','$pc','$pi'),('$loc2','$pc2','$i2');
update $S.wai_v2_gateway_comercial_control set habilitado=true,limite_dia=3,limite_min=3;
insert into $S.wai_v2_relevo_turnos values('$loc','$pc','$pi','$(id 93)',clock_timestamp()+interval '45 seconds');
SQL
call="$S.wai_v2_migracion_pc_congelar('$loc','$pc','$linea','$pi','$mig','$oldHash','$newHash','$proofHash',true)"
admin="set waiqa.actor='$actor';"
reserve="$S.wai_v2_gateway_comercial_reservar(null,'$loc','$pc','$old',true)"
expect "$admin select coalesce(($call)->>'estado','null')" null
expect "select autorizado from $S.wai_v2_relevo_equipos where equipo_id='$pc'" t
q "update $S.wai_v2_migracion_control set habilitada=true where id" >/dev/null
expect "$admin select coalesce(($call)->>'estado','null')" null
# Existing central alternative may be titular; never delete or pause its turn.
q "update $S.wai_v2_relevo_turnos set equipo_id='$ce',instancia='$ci',generacion='$(id 94)' where sucursal_id='$loc'" >/dev/null
expect "set waiqa.actor='$other';select coalesce(($call)->>'estado','null')" null
expect "$admin select coalesce(($S.wai_v2_migracion_pc_congelar('$loc','$pc','$linea','$i2','$mig','$oldHash','$newHash','$proofHash',true))->>'estado','null')" null
# Old reservation owns shared gateway lock. Freeze waits for it, sees quota spent.
( { printf 'begin;\nselect %s;\nselect '"'"'LOCKED'"'"';\nselect pg_sleep(2);\ncommit;\n' "$reserve"; } | stdbuf -oL "${p[@]}" >"$tmp/first" ) &
pid=$!;ready=false
for _ in $(seq 1 50);do if grep -qx LOCKED "$tmp/first";then ready=true;break;fi;if ! kill -0 "$pid" 2>/dev/null;then break;fi;sleep .1;done
[[ "$ready" == true ]] || { wait "$pid" || true;exit 1; }
q "set lock_timeout='10s';$admin select ($call)->>'estado'" >"$tmp/second" & contender=$!
wait "$pid";wait "$contender"
grep -qx t "$tmp/first";grep -qx congelado "$tmp/second"
expect "select n_dia from $S.wai_v2_gateway_comercial_presupuesto where clase='equipo' and identidad='$pc'" 1
expect "select $reserve" f
expect "select $S.wai_v2_gateway_comercial_reservar(null,'$loc2','$pc2','$otherToken',true)" t
expect "select $S.wai_v2_gateway_comercial_reservar('$central',null,null,'$ct',true)" t
expect "select equipo_id from $S.wai_v2_relevo_turnos where sucursal_id='$loc'" "$ce"
expect "select activo from $S.wai_v2_comercial_locales where sucursal_id='$loc'" t
epoch=$(q "select epoca from $S.wai_v2_migracion_pc where migracion='$mig'")
expect "$admin select ($call)->>'epoca'" "$epoch"
baseline="$S.wai_v2_migracion_pc_baseline('$mig','$epoch','$nonce','$proofHash')"
expect "$admin select coalesce(($baseline)->>'nonce','null')" null
# Simulate next UTC-day migration, preserving prior row / counter.
q "update $S.wai_v2_gateway_comercial_presupuesto set dia=dia-1,minuto=minuto-interval '1 day' where clase='equipo' and identidad='$pc'" >/dev/null
first=$(q "$admin select $baseline")
second=$(q "$admin select $baseline")
[[ "$first" == "$second" && "$first" == *"$nonce"* ]] || { echo 'baseline retry mismatch';exit 1; }
expect "$admin select coalesce(($S.wai_v2_migracion_pc_baseline('$mig','$epoch','$(id 100)','$proofHash'))->>'nonce','null')" null
confirm="$S.wai_v2_migracion_pc_confirmar('$mig','$epoch','$nonce','$fresh','$proof','$ledger')"
expect "select $S.wai_v2_migracion_pc_confirmar('$mig','$epoch','$nonce','$old','$proof','$ledger')" f
expect "select $confirm" t
expect "select $confirm" t
expect "select $S.wai_v2_migracion_pc_confirmar('$mig','$epoch','$nonce','$fresh','$proof','$oldHash')" f
expect "$admin select coalesce(($baseline)->>'nonce','null')" null
expect "select autorizado from $S.wai_v2_relevo_equipos where equipo_id='$pc'" f
expect "select estado from $S.wai_v2_migracion_pc where migracion='$mig'" baseline_confirmado
expect "select $S.wai_v2_gateway_comercial_reservar(null,'$loc','$pc','$fresh',true)" f
# Even accidental legacy reauthorization does not bypass the migration fence.
q "update $S.wai_v2_relevo_equipos set autorizado=true,token_hash='$oldHash' where equipo_id='$pc'" >/dev/null
q "update $S.wai_v2_migracion_control set habilitada=false where id" >/dev/null
expect "select $reserve" f
expect "select coalesce(public.gestlok_chat_wai_v2_gateway_equipo(jsonb_build_array(jsonb_build_object('sucursal','$loc','linea','$linea','equipo','$pc','instancia','$pi','token','$old','accion','solicitar')))::text,'null')" null
expect "select coalesce(public.gestlok_chat_wai_v2_gateway_operacion('$loc','$linea','$pc','$pi','$(id 93)','$old','tomar','{}'::jsonb)::text,'null')" null
expect "select n_dia from $S.wai_v2_gateway_comercial_presupuesto where clase='equipo' and identidad='$pc'" 1
for role in anon authenticated service_role;do expect "select has_function_privilege('$role','$S.wai_v2_migracion_pc_confirmar(uuid,uuid,uuid,text,text,text)','execute')" f;expect "select has_table_privilege('$role','$S.wai_v2_migracion_pc','select')" f;done
echo 'QA PC fence: old reservation drained, exact PC fenced, alternative central/other PC unchanged, baseline one-time; no machine active'
# Inverse order: freeze first, concurrent old reserve blocks then denies.
q "update $S.wai_v2_migracion_control set habilitada=true where id" >/dev/null
secondOldHash=$(hash "$otherToken");secondNew=$(printf '%064d' 7);secondNewHash=$(hash "$secondNew")
call2="$S.wai_v2_migracion_pc_congelar('$loc2','$pc2','$l2','$i2','$(id 101)','$secondOldHash','$secondNewHash','$proofHash',true)"
rm -f "$tmp/first" "$tmp/second"
( { printf 'begin;\n%s\nselect (%s)->>\x27estado\x27;\nselect \x27LOCKED\x27;\nselect pg_sleep(2);\ncommit;\n' "$admin" "$call2"; } | stdbuf -oL "${p[@]}" >"$tmp/first" ) &
pid=$!;ready=false
for _ in $(seq 1 50);do if grep -qx LOCKED "$tmp/first";then ready=true;break;fi;if ! kill -0 "$pid" 2>/dev/null;then break;fi;sleep .1;done
[[ "$ready" == true ]] || { wait "$pid" || true;exit 1; }
q "set lock_timeout='10s';select $S.wai_v2_gateway_comercial_reservar(null,'$loc2','$pc2','$otherToken',true)" >"$tmp/second" & contender=$!
wait "$pid";wait "$contender"
grep -qx congelado "$tmp/first";grep -qx f "$tmp/second"
expect "select n_dia from $S.wai_v2_gateway_comercial_presupuesto where clase='equipo' and identidad='$pc2'" 1
echo 'QA freeze first: concurrent old reservation rejected without quota charge'
# Central exact roster fence: two central slots, disabled slot untouched;
# active alternative PC remains titular, unrelated root unchanged.
"${p[@]}" -f wai-v2-migracion-central-contract.sql
c3=$(id 190);s3=$(id 30);l3=$(id 31);e3=$(id 32);i3=$(id 33);p3=$(id 34);pi3=$(id 35);s4=$(id 40);l4=$(id 41);e4=$(id 42);i4=$(id 43);m3=$(id 191)
rootOld=$(printf '%064d' 10);rootNew=$(printf '%064d' 11);derivOld=$(printf '%064d' 12);derivNew=$(printf '%064d' 13);disabledOld=$(printf '%064d' 14);alternative=$(printf '%064d' 15)
ro=$(hash "$rootOld");rn=$(hash "$rootNew");do=$(hash "$derivOld");dn=$(hash "$derivNew");off=$(hash "$disabledOld");alt=$(hash "$alternative")
"${p[@]}" <<SQL
insert into $S.wai_v2_centrales values('$c3','$ro',true,0);
insert into $S.sucursales values('$s3','$tenant','$s3',true),('$s4','$tenant','$s4',true);
insert into $S.whatsapp_premium_habilitaciones values('$l3','$tenant','$s3',true,'12025550103'),('$l4','$tenant','$s4',true,'12025550104');
insert into $S.wai_v2_relevo_lineas values('$s3','$l3',true),('$s4','$l4',true);
insert into $S.wai_v2_relevo_equipos values('$s3','$e3','central','$do',true,true),('$s3','$p3','pc','$alt',true,true),('$s4','$e4','central','$off',false,true);
select $S.wai_v2_comercial_config_local('$s3','$l3','12025550103',true,(select hasta from $S.wai_v2_comercial_global where id));
select $S.wai_v2_comercial_config_local('$s4','$l4','12025550104',false,null);
insert into $S.wai_v2_comercial_central_locales(central_id,sucursal_id,equipo_id,instancia,linea_id,habilitada) values('$c3','$s3','$e3','$i3','$l3',true),('$c3','$s4','$e4','$i4','$l4',false);
insert into $S.wai_v2_relevo_turnos values('$s3','$p3','$pi3','$(id 194)',clock_timestamp()+interval '45 seconds');
SQL
version=$(q "select version from $S.wai_v2_centrales where central_id='$c3'")
slots="jsonb_build_array(jsonb_build_object('sucursal','$s3','equipo','$e3','linea','$l3','instancia','$i3','hashAnterior','$do','hashNuevo','$dn'),jsonb_build_object('sucursal','$s4','equipo','$e4','linea','$l4','instancia','$i4','hashAnterior','$off','hashNuevo',null))"
freeze="$S.wai_v2_migracion_central_congelar('$c3','$m3',$version,'$ro','$rn','$proofHash',$slots,true)"
expect "$admin select coalesce(($S.wai_v2_migracion_central_congelar('$c3','$m3',$version,'$ro','$rn','$proofHash','[]'::jsonb,true))->>'estado','null')" null
expect "$admin select coalesce(($S.wai_v2_migracion_central_congelar('$c3','$m3',$version+1,'$ro','$rn','$proofHash',$slots,true))->>'estado','null')" null
# Cross-order reserved hashes: PC migrated first. Its pending secret is
# not in live token tables; central root and derived proposals still reject it.
expect "$admin select coalesce(($S.wai_v2_migracion_central_congelar('$c3','$m3',$version,'$ro','$newHash','$proofHash',$slots,true))->>'estado','null')" null
expect "$admin select coalesce(($S.wai_v2_migracion_central_congelar('$c3','$m3',$version,'$ro','$rn','$proofHash',jsonb_set($slots,'{0,hashNuevo}',to_jsonb('$newHash'::text)),true))->>'estado','null')" null
q "update $S.whatsapp_premium_habilitaciones set numero='12025559999' where id='$l3'" >/dev/null
expect "$admin select coalesce(($freeze)->>'estado','null')" null
q "update $S.whatsapp_premium_habilitaciones set numero='12025550103' where id='$l3';insert into $S.whatsapp_premium_habilitaciones values('$(id 199)','$tenant','$s3',true,'12025550103')" >/dev/null
expect "$admin select coalesce(($freeze)->>'estado','null')" null
q "delete from $S.whatsapp_premium_habilitaciones where id='$(id 199)';update $S.sucursales set activa=false where id='$s3'" >/dev/null
expect "$admin select coalesce(($freeze)->>'estado','null')" null
q "update $S.sucursales set activa=true where id='$s3'" >/dev/null
expect "select $S.wai_v2_gateway_comercial_reservar('$c3',null,null,'$rootOld',true)" t
expect "select $S.wai_v2_gateway_comercial_reservar(null,'$s3','$e3','$derivOld',true)" t
beforeDisabled=$(q "select to_jsonb(e)::text||to_jsonb(l)::text from $S.wai_v2_relevo_equipos e join $S.wai_v2_comercial_central_locales l on l.equipo_id=e.equipo_id where e.equipo_id='$e4'")
beforeAlternative=$(q "select to_jsonb(e)::text from $S.wai_v2_relevo_equipos e where e.equipo_id='$p3'")
expect "$admin select ($freeze)->>'estado'" congelado
expect "$admin select ($freeze)->>'estado'" congelado
expect "select activo from $S.wai_v2_comercial_locales where sucursal_id='$s3'" t
expect "select equipo_id from $S.wai_v2_relevo_turnos where sucursal_id='$s3'" "$p3"
expect "select to_jsonb(e)::text from $S.wai_v2_relevo_equipos e where e.equipo_id='$p3'" "$beforeAlternative"
expect "select to_jsonb(e)::text||to_jsonb(l)::text from $S.wai_v2_relevo_equipos e join $S.wai_v2_comercial_central_locales l on l.equipo_id=e.equipo_id where e.equipo_id='$e4'" "$beforeDisabled"
expect "select $S.wai_v2_gateway_comercial_reservar('$c3',null,null,'$rootOld',true)" f
expect "select $S.wai_v2_gateway_comercial_reservar(null,'$s3','$e3','$derivOld',true)" f
expect "select $S.wai_v2_gateway_comercial_reservar('$central',null,null,'$ct',true)" t
expect "select $S.wai_v2_gateway_comercial_reservar(null,'$s3','$p3','$alternative',true)" t
expect "select n_dia from $S.wai_v2_gateway_comercial_presupuesto where clase='central' and identidad='$c3'" 1
expect "select n_dia from $S.wai_v2_gateway_comercial_presupuesto where clase='equipo' and identidad='$e3'" 1
# Central baseline emits only once after root and all derived historical
# budgets are on earlier UTC days; alternate PC's live usage is irrelevant.
"${p[@]}" -f wai-v2-migracion-central-baseline-contract.sql
epoch3=$(q "select epoca from $S.wai_v2_migracion_central where migracion='$m3'")
nonce3=$(id 195);bc="$S.wai_v2_migracion_central_baseline_emitir('$m3','$epoch3','$nonce3','$proofHash')"
expect "$admin select coalesce(($bc)->>'nonce','null')" null
q "update $S.wai_v2_gateway_comercial_presupuesto set dia=dia-1,minuto=minuto-interval '1 day' where clase='central' and identidad='$c3'" >/dev/null
expect "$admin select coalesce(($bc)->>'nonce','null')" null
q "update $S.wai_v2_gateway_comercial_presupuesto set dia=dia-1,minuto=minuto-interval '1 day' where clase='equipo' and identidad='$e3'" >/dev/null
expect "$admin select coalesce(($S.wai_v2_migracion_central_baseline_emitir('$m3','$(id 999)','$nonce3','$proofHash'))->>'nonce','null')" null
# A PC-issued baseline nonce cannot also be issued for central.
expect "$admin select coalesce(($S.wai_v2_migracion_central_baseline_emitir('$m3','$epoch3','$nonce','$proofHash'))->>'nonce','null')" null
q "update $S.whatsapp_premium_habilitaciones set numero='12025559999' where id='$l3'" >/dev/null
expect "$admin select coalesce(($bc)->>'nonce','null')" null
q "update $S.whatsapp_premium_habilitaciones set numero='12025550103' where id='$l3';insert into $S.whatsapp_premium_habilitaciones values('$(id 199)','$tenant','$s3',true,'12025550103')" >/dev/null
expect "$admin select coalesce(($bc)->>'nonce','null')" null
q "delete from $S.whatsapp_premium_habilitaciones where id='$(id 199)'" >/dev/null
first=$(q "$admin select $bc")
second=$(q "$admin select $bc")
[[ "$first" == "$second" && "$first" == *"$nonce3"* ]] || { echo 'central baseline mismatch';exit 1; }
expect "$admin select coalesce(($S.wai_v2_migracion_central_baseline_emitir('$m3','$epoch3','$(id 996)','$proofHash'))->>'nonce','null')" null
expect "select n_dia from $S.wai_v2_gateway_comercial_presupuesto where clase='equipo' and identidad='$p3'" 1
expect "select activa from $S.wai_v2_centrales where central_id='$c3'" f
expect "select autorizado from $S.wai_v2_relevo_equipos where equipo_id='$e3'" f
# Modified disabled slot hash invalidates baseline even when old roster
# trigger would not bump its revision; there is no implicit reset/repair.
q "update $S.wai_v2_relevo_equipos set token_hash='$oldHash' where equipo_id='$e4'" >/dev/null
expect "$admin select coalesce(($bc)->>'nonce','null')" null
q "update $S.wai_v2_relevo_equipos set token_hash='$off' where equipo_id='$e4'" >/dev/null
expect "$admin select ($bc)->>'nonce'" "$nonce3"
echo 'QA central baseline: root+derived prior-day only, alternative PC usage unchanged, exact nonce and slot integrity'
# Central migration reserved root and derived hashes first; independent PC
# cannot adopt either pending secret, nor reuse its central baseline nonce.
s5=$(id 50);l5=$(id 51);p5=$(id 54);i5=$(id 55);m5=$(id 196);pc5Old=$(printf '%064d' 16);pc5New=$(printf '%064d' 17);o5=$(hash "$pc5Old");n5=$(hash "$pc5New")
"${p[@]}" <<SQL
insert into $S.sucursales values('$s5','$tenant','$s5',true);
insert into $S.whatsapp_premium_habilitaciones values('$l5','$tenant','$s5',true,'12025550105');
insert into $S.wai_v2_relevo_lineas values('$s5','$l5',true);
insert into $S.wai_v2_relevo_equipos values('$s5','$p5','pc','$o5',true,true);
select $S.wai_v2_comercial_config_local('$s5','$l5','12025550105',true,(select hasta from $S.wai_v2_comercial_global where id));
insert into $S.wai_v2_comercial_pc values('$s5','$p5','$i5');
SQL
expect "$admin select coalesce(($S.wai_v2_migracion_pc_congelar('$s5','$p5','$l5','$i5','$m5','$o5','$rn','$proofHash',true))->>'estado','null')" null
expect "$admin select coalesce(($S.wai_v2_migracion_pc_congelar('$s5','$p5','$l5','$i5','$m5','$o5','$dn','$proofHash',true))->>'estado','null')" null
expect "$admin select ($S.wai_v2_migracion_pc_congelar('$s5','$p5','$l5','$i5','$m5','$o5','$n5','$proofHash',true))->>'estado'" congelado
ep5=$(q "select epoca from $S.wai_v2_migracion_pc where migracion='$m5'")
expect "$admin select coalesce(($S.wai_v2_migracion_pc_baseline('$m5','$ep5','$nonce3','$proofHash'))->>'nonce','null')" null
expect "$admin select ($S.wai_v2_migracion_pc_baseline('$m5','$ep5','$(id 197)','$proofHash'))->>'nonce'" "$(id 197)"
echo 'QA shared secret reservation and baseline nonce namespace both orders; current canonical premium exact'
# Legacy accidental re-enable/restore still does not revive root or any
# derivative, including formerly disabled slot. New pending secrets denied.
q "update $S.wai_v2_centrales set activa=true,token_hash='$ro' where central_id='$c3';update $S.wai_v2_relevo_equipos set autorizado=true,token_hash='$do' where equipo_id='$e3';update $S.wai_v2_relevo_equipos set autorizado=true where equipo_id='$e4';update $S.wai_v2_migracion_control set habilitada=false where id" >/dev/null
expect "select $S.wai_v2_gateway_comercial_reservar('$c3',null,null,'$rootOld',true)" f
expect "select $S.wai_v2_gateway_comercial_reservar(null,'$s3','$e3','$derivOld',true)" f
expect "select $S.wai_v2_gateway_comercial_reservar(null,'$s4','$e4','$disabledOld',true)" f
expect "select $S.wai_v2_gateway_comercial_reservar('$c3',null,null,'$rootNew',true)" f
expect "select $S.wai_v2_gateway_comercial_reservar(null,'$s3','$e3','$derivNew',true)" f
expect "select coalesce(public.gestlok_chat_wai_v2_gateway_central('$c3','$rootOld',-1,'[]'::jsonb)::text,'null')" null
expect "select n_dia from $S.wai_v2_gateway_comercial_presupuesto where clase='central' and identidad='$c3'" 1
expect "select n_dia from $S.wai_v2_gateway_comercial_presupuesto where clase='equipo' and identidad='$e3'" 1
for role in anon authenticated service_role;do expect "select has_table_privilege('$role','$S.wai_v2_migracion_central','select')" f;expect "select has_function_privilege('$role','$S.wai_v2_migracion_central_congelar(uuid,uuid,bigint,text,text,text,jsonb,boolean)','execute')" f;done
echo 'QA central multi-slot: exact roster fenced, disabled slot byte-identical, alternative PC active, old root/derivatives rejected, new secrets not active'
# Retirement/assignment races: old transaction owns line/equipment (or slot)
# BEFORE its trigger touches central root. Migration must wait without holding
# central root, then see changed version and reject; no deadlock, no takeover.
q "update $S.wai_v2_migracion_control set habilitada=true where id" >/dev/null
for mode in retiro asignacion;do
 if [[ "$mode" == retiro ]];then k=60;rr=290;else k=70;rr=390;fi
 ss=$(id "$k");ll=$(id "$((k+1))");ee=$(id "$((k+2))");ii=$(id "$((k+3))");cc=$(id "$rr");mm=$(id "$((rr+1))");oldroot=$(printf '%064d' "$rr");oldder=$(printf '%064d' "$((rr+2))");nr=$(hash "$(printf '%064d' "$((rr+3))")");nd=$(hash "$(printf '%064d' "$((rr+4))")");orh=$(hash "$oldroot");odh=$(hash "$oldder");number="12025550$(printf '%03d' "$k")"
 "${p[@]}" <<SQL
insert into $S.wai_v2_centrales values('$cc','$orh',true,0);
insert into $S.sucursales values('$ss','$tenant','$ss',true);
insert into $S.whatsapp_premium_habilitaciones values('$ll','$tenant','$ss',true,'$number');
insert into $S.wai_v2_relevo_lineas values('$ss','$ll',true);
insert into $S.wai_v2_relevo_equipos values('$ss','$ee','central','$odh',true,true);
select $S.wai_v2_comercial_config_local('$ss','$ll','$number',true,(select hasta from $S.wai_v2_comercial_global where id));
insert into $S.wai_v2_comercial_central_locales(central_id,sucursal_id,equipo_id,instancia,linea_id,habilitada) values('$cc','$ss','$ee','$ii','$ll',true);
SQL
 vv=$(q "select version from $S.wai_v2_centrales where central_id='$cc'")
 sl="jsonb_build_array(jsonb_build_object('sucursal','$ss','equipo','$ee','linea','$ll','instancia','$ii','hashAnterior','$odh','hashNuevo','$nd'))"
 ff="$S.wai_v2_migracion_central_congelar('$cc','$mm',$vv,'$orh','$nr','$proofHash',$sl,true)"
 if [[ "$mode" == retiro ]];then
  locks="select 1 from $S.wai_v2_relevo_lineas where sucursal_id='$ss' for update;select 1 from $S.wai_v2_relevo_equipos where sucursal_id='$ss' and equipo_id='$ee' for update;"
  write="select $S.wai_v2_dispositivo_solicitar('$ss','$ee','$(id "$((rr+5))")','$actor','apagar',true);"
 else
  locks="select 1 from $S.wai_v2_comercial_central_locales where central_id='$cc' and sucursal_id='$ss' for update;"
  write="update $S.wai_v2_comercial_central_locales set revision=revision+1 where central_id='$cc' and sucursal_id='$ss';"
 fi
 rm -f "$tmp/first" "$tmp/second"
 ( { printf 'begin;\n%s\nselect \x27LOCKED\x27;\nselect pg_sleep(2);\n%s\ncommit;\n' "$locks" "$write"; } | stdbuf -oL "${p[@]}" >"$tmp/first" ) &
 pid=$!;ready=false
 for _ in $(seq 1 50);do if grep -qx LOCKED "$tmp/first";then ready=true;break;fi;if ! kill -0 "$pid" 2>/dev/null;then break;fi;sleep .1;done
 [[ "$ready" == true ]] || { wait "$pid" || true;exit 1; }
 q "set lock_timeout='10s';$admin select coalesce(($ff)->>'estado','null')" >"$tmp/second" & contender=$!
 wait "$pid";wait "$contender"
 grep -qx null "$tmp/second"
 expect "select count(*) from $S.wai_v2_migracion_central where central='$cc'" 0
 expect "select activa from $S.wai_v2_centrales where central_id='$cc'" t
 if [[ "$mode" == retiro ]];then expect "select estado from $S.wai_v2_dispositivo_retiro where equipo_id='$ee'" solicitado;else expect "select revision from $S.wai_v2_comercial_central_locales where equipo_id='$ee'" 2;fi
 echo "QA $mode first: exact root version changed, freeze denied, no deadlock"
done
# Vertical metered PC (synthetic only): baseline receipt, preparation OFF,
# separate admin authorization, exact epoch/lease, one reservation and revocation.
"${p[@]}" -f wai-v2-metered-pc-contract.sql
nonce5=$(id 197);d5=$(q "select dia from $S.wai_v2_migracion_pc where migracion='$m5'")
ledger5=$(q "select $S.wai_v2_metered_pc_ledger_hash('$d5'::date)")
expected=$(node --input-type=module -e "import {meteredInitialLedgerHash} from './v2-metered-pc-baseline.mjs';console.log(meteredInitialLedgerHash('$d5'))")
[[ "$ledger5" == "$expected" ]] || { echo 'SQL/Node ledger digest mismatch';exit 1; }
ack="public.gestlok_chat_wai_v2_metered_pc_confirmar('$m5','$ep5','$nonce5','$s5','$l5','$p5','$i5',2,'$pc5New','$proof','$ledger5')"
expect "select $ack" f
q "update $S.wai_v2_metered_pc_control set habilitada=true where id" >/dev/null
expect "select public.gestlok_chat_wai_v2_metered_pc_confirmar('$m5','$ep5','$nonce5','$s5','$l5','$p5','$i5',2,'$pc5New','$proof','$oldHash')" f
expect "select $ack" t
expect "select $ack" t
expect "select autorizado from $S.wai_v2_relevo_equipos where equipo_id='$p5'" f
expect "select autorizado from $S.wai_v2_metered_pc where equipo='$p5'" f
expect "select token_hash from $S.wai_v2_relevo_equipos where equipo_id='$p5'" "$n5"
expect "select count(*) from $S.wai_v2_gateway_comercial_presupuesto where clase='equipo' and identidad='$p5'" 0
reserve5="$S.wai_v2_metered_pc_reservar('$s5','$l5','$p5','$i5','$ep5',2,'$pc5New')"
expect "select $reserve5" f
expect "select $S.wai_v2_gateway_comercial_reservar(null,'$s5','$p5','$pc5Old',true)" f
expect "select $S.wai_v2_gateway_comercial_reservar(null,'$s5','$p5','$pc5New',true)" f
auth5="$S.wai_v2_metered_pc_autorizar('$s5','$p5','$ep5',true)"
q "select $S.wai_v2_comercial_config_local('$s5','$l5','12025550105',false,null)" >/dev/null
expect "$admin select $auth5" f
expect "select activo from $S.wai_v2_comercial_locales where sucursal_id='$s5'" f
q "select $S.wai_v2_comercial_config_local('$s5','$l5','12025550105',true,(select hasta from $S.wai_v2_comercial_global where id))" >/dev/null
expect "$admin select $auth5" t
expect "select $ack" f
# Pausing then reopening cannot revive the previously authorized epochs.
q "select $S.wai_v2_comercial_config_local('$s5','$l5','12025550105',false,null);select $S.wai_v2_comercial_config_local('$s5','$l5','12025550105',true,(select hasta from $S.wai_v2_comercial_global where id))" >/dev/null
expect "select $reserve5" f
expect "$admin select $auth5" t
q "select $S.wai_v2_comercial_config_global(false,null);select $S.wai_v2_comercial_config_global(true,clock_timestamp()+interval '10 minutes')" >/dev/null
expect "select $reserve5" f
expect "$admin select $auth5" t
# A historical legacy retirement blocks even restored e.autorizado/preparado.
q "insert into $S.wai_v2_dispositivo_retiro(sucursal_id,equipo_id,orden,secuencia,accion,actor,estado,confirmada_at) values('$s5','$p5','$(id 888)',1,'apagar','$actor','apagado_confirmado',clock_timestamp())" >/dev/null
expect "select $reserve5" f
expect "$admin select $auth5" f
q "delete from $S.wai_v2_dispositivo_retiro where sucursal_id='$s5' and equipo_id='$p5'" >/dev/null
expect "select count(*) from $S.wai_v2_gateway_comercial_presupuesto where clase='equipo' and identidad='$p5'" 0
expect "select $S.wai_v2_metered_pc_reservar('$s5','$l5','$p5','$i5','$(id 999)',2,'$pc5New')" f
expect "select $S.wai_v2_metered_pc_reservar('$s5','$l5','$p5','$i5','$ep5',1,'$pc5New')" f
expect "select $S.wai_v2_metered_pc_reservar('$s5','$l5','$p5','$i5','$ep5',2,'$pc5Old')" f
ctl5="public.gestlok_chat_wai_v2_metered_pc_control('$s5','$l5','$p5','$i5','$ep5',2,'$pc5New',jsonb_build_array(jsonb_build_object('sucursal','$s5','linea','$l5','equipo','$p5','instancia','$i5','token','$pc5New','accion','solicitar','generacion',null)))"
reply5=$(q "select $ctl5");[[ "$reply5" == *titular* && "$reply5" == *calendario* ]] || { echo "metered control did not obtain lease: $reply5";exit 1; }
g5=$(q "select generacion from $S.wai_v2_relevo_turnos where sucursal_id='$s5' and equipo_id='$p5'")
expect "select n_dia from $S.wai_v2_gateway_comercial_presupuesto where clase='equipo' and identidad='$p5'" 1
# Real existing business queue/ACK contract (no WhatsApp). Fixture-dependent
# supporting tables only, not the business functions. Denied claim/intake
# must leave real queued photo and greeting jobs pending without reservations.
"${p[@]}" <<SQL
create table $S.whatsapp_excluidos(tenant_id uuid,sucursal_id uuid,clave text);
create table $S.wai_publicidad_config(sucursal_id uuid primary key,version uuid,texto text,modo text,imagen_url text);
create function $S.whatsapp_exclusion_key(text) returns text language sql immutable as \$\$select regexp_replace(\$1,'[^0-9]','','g')\$\$;
create function $S.wai_publicidad_imagen_valida(uuid,text) returns boolean language sql stable as \$\$select false\$\$;
create function $S.wai_portal_nivel(uuid) returns text language sql stable as \$\$select null::text\$\$;
create function $S.wai_v2_config_real(uuid,text) returns jsonb language sql stable as \$\$select jsonb_build_object('texto','Fixture')\$\$;
SQL
"${p[@]}" -f wai-v2-business-contract.sql
photo=$(id 810);greeting=$(id 811);sentJob=$(id 812);sentRes=$(id 813)
"${p[@]}" <<SQL
insert into $S.wai_v2_comercial_trabajos(sucursal_id,trabajo_id,evento,tipo,destino,texto,epoca_global,epoca_local,vence_at,media)
select '$s5','$photo',repeat('a',64),'publicidad','12025559100','Foto fixture',g.epoca,b.epoca,clock_timestamp()+interval '5 minutes','{"kind":"foto","url":"https://fixture.invalid/photo.jpg"}'::jsonb from $S.wai_v2_comercial_global g cross join $S.wai_v2_comercial_locales b where g.id and b.sucursal_id='$s5';
insert into $S.wai_v2_comercial_trabajos(sucursal_id,trabajo_id,evento,tipo,destino,texto,epoca_global,epoca_local,vence_at)
select '$s5','$greeting',repeat('b',64),'enlace_web','12025559101','Greeting fixture',g.epoca,b.epoca,clock_timestamp()+interval '5 minutes' from $S.wai_v2_comercial_global g cross join $S.wai_v2_comercial_locales b where g.id and b.sucursal_id='$s5';
insert into $S.wai_v2_comercial_senales select '$s5','$p5','$i5','$g5',g.epoca,b.epoca,clock_timestamp(),clock_timestamp()+interval '40 seconds' from $S.wai_v2_comercial_global g cross join $S.wai_v2_comercial_locales b where g.id and b.sucursal_id='$s5'
on conflict(sucursal_id) do update set verificada_at=excluded.verificada_at,verificada_hasta=excluded.verificada_hasta;
insert into $S.wai_v2_comercial_trabajos(sucursal_id,trabajo_id,evento,tipo,destino,texto,estado,epoca_global,epoca_local,vence_at,equipo_id,instancia,generacion,reserva,peticion)
select '$s5','$sentJob',repeat('c',64),'pedido','12025559102','Reserved fixture','reservado',g.epoca,b.epoca,clock_timestamp()+interval '5 minutes','$p5','$i5','$g5','$sentRes','$(id 814)' from $S.wai_v2_comercial_global g cross join $S.wai_v2_comercial_locales b where g.id and b.sucursal_id='$s5';
SQL
op5base="public.gestlok_chat_wai_v2_metered_pc_operacion('$s5','$l5','$p5','$i5','$ep5',2,'$g5','$pc5New'"
expect "select coalesce(($op5base,'tomar',jsonb_build_object('peticion','$(id 198)')))->>'estado','null')" null
expect "select coalesce(($op5base,'recibir',jsonb_build_object('evento',repeat('d',64),'contacto','12025559103','texto','Hola','fecha',floor(extract(epoch from clock_timestamp())*1000)::bigint)))->>'estado','null')" null
expect "select count(*) from $S.wai_v2_comercial_trabajos where trabajo_id in ('$photo','$greeting') and estado='pendiente' and reserva is null and peticion is null" 2
expect "select count(*) from $S.wai_v2_entradas where sucursal_id='$s5'" 0
expect "select n_dia from $S.wai_v2_gateway_comercial_presupuesto where clase='equipo' and identidad='$p5'" 1
resultado="$op5base,'resultado',jsonb_build_object('trabajo_id','$sentJob','reserva','$sentRes','estado','enviado'))"
entrega="$op5base,'entrega',jsonb_build_object('trabajo_id','$sentJob','reserva','$sentRes'))"
expect "select ($resultado)->>'estado'" registrado
expect "select estado from $S.wai_v2_comercial_trabajos where trabajo_id='$sentJob'" enviado
expect "select n_dia from $S.wai_v2_gateway_comercial_presupuesto where clase='equipo' and identidad='$p5'" 2
expect "select ($entrega)->>'estado'" registrado
expect "select estado from $S.wai_v2_comercial_trabajos where trabajo_id='$sentJob'" entregado
expect "select coalesce(($entrega)->>'estado','null')" null
expect "select n_dia from $S.wai_v2_gateway_comercial_presupuesto where clase='equipo' and identidad='$p5'" 3
expect "select count(*) from $S.wai_v2_comercial_trabajos where trabajo_id in ('$photo','$greeting') and estado='pendiente' and reserva is null and peticion is null" 2
expect "select $S.wai_v2_gateway_comercial_reservar(null,'$s5','$p5','$pc5New',true)" f
echo 'QA real business queue: no claim/intake, photos/greetings unchanged, exact ACKs real and one reservation each'
# Paused local can't be switched on via metered route; no cap reset.
q "select $S.wai_v2_comercial_config_local('$s5','$l5','12025550105',false,null)" >/dev/null
expect "select coalesce($ctl5::text,'null')" null
q "update $S.wai_v2_metered_pc_control set habilitada=false where id" >/dev/null
expect "$admin select $S.wai_v2_metered_pc_revocar('$s5','$p5','$ep5',true)" t
q "update $S.wai_v2_metered_pc_control set habilitada=true where id;update $S.wai_v2_relevo_equipos set autorizado=true where equipo_id='$p5'" >/dev/null
expect "$admin select $auth5" f
expect "select $reserve5" f
expect "select $ack" f
expect "select revocado from $S.wai_v2_metered_pc where equipo='$p5'" t
for role in anon authenticated;do expect "select has_function_privilege('$role','public.gestlok_chat_wai_v2_metered_pc_control(uuid,uuid,uuid,uuid,uuid,integer,text,jsonb)','execute')" f;done
expect "select has_function_privilege('service_role','public.gestlok_chat_wai_v2_metered_pc_control(uuid,uuid,uuid,uuid,uuid,integer,text,jsonb)','execute')" t
echo 'QA metered PC: exact durable receipt digest, preparation OFF, separate admin enable, legacy/v2 epoch fence, shared cap and revocation'
