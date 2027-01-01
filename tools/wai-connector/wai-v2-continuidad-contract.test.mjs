import test from'node:test';import assert from'node:assert/strict';import{PGlite}from'@electric-sql/pglite';import{readFile}from'node:fs/promises';
const S='gestlok_chat_private',id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),ct='a'.repeat(64),pt='b'.repeat(64),proof='c'.repeat(64),pcProof='d'.repeat(64),file=n=>readFile(new URL(n,import.meta.url),'utf8');
test('draft continuity never grants public execution, renews exact current scopes under existing budgets',async()=>{const db=new PGlite();try{
 await db.exec(`create schema ${S};create role anon;create role authenticated;create role service_role;create function ${S}.wai_v2_business_recibir(uuid,uuid,uuid,uuid,uuid,text,text,text,text,timestamptz) returns jsonb language sql as $$select '{}'::jsonb$$;create function ${S}.wai_v2_business_operacion(uuid,uuid,uuid,uuid,uuid,text,text,jsonb) returns jsonb language sql as $$select '{}'::jsonb$$;`);
 for(const t of ['wai_piloto_entorno','wai_piloto_consumo','wai_respaldo_control'])await db.exec(`create table ${S}.${t}(id boolean primary key,habilitado boolean);insert into ${S}.${t} values(true,false);`);
 await db.exec(`create table ${S}.wai_piloto_ambito_v2(id boolean primary key,hasta timestamptz);insert into ${S}.wai_piloto_ambito_v2 values(true,null);create table ${S}.sucursales(id uuid primary key,tenant_id uuid not null,local_id uuid not null,activa boolean not null);create table ${S}.whatsapp_premium_habilitaciones(id uuid primary key,tenant_id uuid not null,local_id uuid not null,habilitada boolean not null,numero text not null);`);
 for(const f of ['wai-v2-relevo-contract.sql','wai-v2-comercial-contract.sql','wai-v2-device-lifecycle-contract.sql','wai-v2-central-registry-contract.sql','wai-v2-gateway-commercial.sql'])await db.exec(await file('./'+f));
 await db.exec(`create table ${S}.wai_v2_comercial_pc(sucursal_id uuid primary key,equipo_id uuid not null,instancia uuid not null);`);
 await db.exec(await file('./wai-v2-continuidad-budget-contract.sql'));await db.exec(await file('./wai-v2-continuidad-contract.sql'));await db.exec(await file('./wai-v2-continuidad-gateway-contract.sql'));
 await db.exec("create schema auth;create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('qa.uid',true),'')::uuid$$;create function gestlok_chat_private.wai_v2_admin_ok() returns boolean language sql stable as $$select current_setting('qa.admin',true)='yes'$$;");
 await db.exec(await file('./wai-v2-continuidad-admin-contract.sql'));await db.exec(await file('./wai-v2-continuidad-baseline-contract.sql'));
 const q=async(s,p=[]) =>(await db.query(s,p)).rows,val=async(s,p=[]) => (await q(s,p))[0].v;
 const hash=x=>`encode(sha256(convert_to('${x}','UTF8')),'hex')`;
 await q(`insert into ${S}.wai_v2_centrales values($1,${hash(ct)},true,0)`,[id(90)]);
 await q(`select ${S}.wai_v2_comercial_config_global(true,clock_timestamp()+interval '10 min')`);await q(`update ${S}.wai_v2_gateway_comercial_control set habilitado=true,limite_dia=2,limite_min=2`);
 for(const n of [10,20,30,40,50,60]){const num='12025550'+String(n).padStart(3,'0');await q(`insert into ${S}.sucursales values($1,$2,$1,true)`,[id(n),id(501)]);await q(`insert into ${S}.whatsapp_premium_habilitaciones values($1,$2,$3,true,$4)`,[id(n+1),id(501),id(n),num]);await q(`insert into ${S}.wai_v2_relevo_lineas values($1,$2,true)`,[id(n),id(n+1)]);await q(`insert into ${S}.wai_v2_relevo_equipos values($1,$2,$3,${hash(n===50?pt:ct)},true,true)`,[id(n),id(n+2),n===50?'pc':'central']);await q(`select ${S}.wai_v2_comercial_config_local($1,$2,$3,true,(select hasta from ${S}.wai_v2_comercial_global where id))`,[id(n),id(n+1),num]);if(n===50)await q(`insert into ${S}.wai_v2_comercial_pc values($1,$2,$3)`,[id(n),id(n+2),id(n+3)]);else await q(`insert into ${S}.wai_v2_comercial_central_locales values($1,$2,$3,$4,$5,true)`,[id(90),id(n),id(n+2),id(n+3),id(n+1)]);}
 let seq=1000;const adminIssue=(central,sucursal,equipo,locales,confirma=true,dias=30,solicitud=id(seq++))=>val(`select public.gestlok_chat_wai_v2_admin_continuidad_emitir($1,$2,$3,$4::uuid[],${hash(proof)},$5,$6,$7) v`,[central?id(central):null,sucursal?id(sucursal):null,equipo?id(equipo):null,locales.map(id),dias,confirma,solicitud]);
 const adminRevoke=(permiso,confirma)=>val(`select public.gestlok_chat_wai_v2_admin_continuidad_revocar($1,$2) v`,[permiso,confirma]);
 const adminList=()=>val(`select public.gestlok_chat_wai_v2_admin_continuidad_listar() v`);
 assert.equal(await adminIssue(90,null,null,[10]),null);assert.equal(await adminList(),null);
 await q("select set_config('qa.uid',$1,false),set_config('qa.admin','no',false)",[id(777)]);assert.equal(await adminIssue(90,null,null,[10]),null);
 await q("select set_config('qa.admin','yes',false)");assert.equal(await adminIssue(90,null,null,[10]),null);await q(`update ${S}.wai_v2_continuidad_control set habilitada=true where id`);
 const baseline=()=>val(`select public.gestlok_chat_wai_v2_admin_continuidad_baseline(null,$1,$2,${hash(proof)},true) v`,[id(50),id(52)]);
 assert.equal(await baseline(),null); // branch is active
 await q(`select ${S}.wai_v2_comercial_config_local($1,$2,'12025550050',false,null)`,[id(50),id(51)]);
 const clean=await baseline();assert(clean?.day);assert.equal(clean.equipo,id(52));
 await q(`insert into ${S}.wai_v2_gateway_comercial_presupuesto values('equipo',$1,(clock_timestamp() at time zone 'UTC')::date,date_trunc('minute',clock_timestamp()),1,1)`,[id(52)]);assert.equal(await baseline(),null);
 await q(`delete from ${S}.wai_v2_gateway_comercial_presupuesto where identidad=$1`,[id(52)]);
 await q(`select ${S}.wai_v2_comercial_config_local($1,$2,'12025550050',true,(select hasta from ${S}.wai_v2_comercial_global where id))`,[id(50),id(51)]);
 const snapshot=await q(`select sucursal_id,activo,epoca,hasta from ${S}.wai_v2_comercial_locales order by sucursal_id`);
 assert.equal(await adminIssue(90,null,null,[10],false),null);
 assert.equal(await adminIssue(90,null,null,[10],true,31),null);
 assert.equal(await adminIssue(90,null,null,[10,10]),null);
 assert.equal(await adminIssue(90,null,null,[10,50]),null);
 await q(`update ${S}.whatsapp_premium_habilitaciones set numero='12025559999' where id=$1`,[id(11)]);assert.equal(await adminIssue(90,null,null,[10]),null);await q(`update ${S}.whatsapp_premium_habilitaciones set numero='12025550010' where id=$1`,[id(11)]);
 assert.equal(await adminIssue(null,50,52,[50,10]),null);
 await q(`update ${S}.wai_v2_comercial_central_locales set habilitada=false where sucursal_id=$1`,[id(20)]);
 assert.equal(await adminIssue(90,null,null,[10,20]),null);
 await q(`update ${S}.wai_v2_comercial_central_locales set habilitada=true where sucursal_id=$1`,[id(20)]);
 const reqId=id(888),creatorGrant=await adminIssue(90,null,null,[10,20],true,30,reqId);assert(creatorGrant?.permiso);assert.equal(creatorGrant.central,id(90));assert.equal(creatorGrant.kind,'central');assert.deepEqual(await adminIssue(90,null,null,[10,20],true,30,reqId),creatorGrant);assert.equal(await adminIssue(90,null,null,[10],true,30,reqId),null);
 assert.equal(await adminIssue(90,null,null,[10]),null);
 const pcGrant=await adminIssue(null,50,52,[50]);assert(pcGrant?.permiso);assert.equal(pcGrant.equipo,id(52));
 const list=await adminList();assert.equal(list.length,2);assert(list.every(x=>!Object.hasOwn(x,'hash')&&!Object.hasOwn(x,'proofHash')));assert.deepEqual(list.find(x=>x.permiso===creatorGrant.permiso).locales,[id(10),id(20)]);
 assert.equal(await adminRevoke(creatorGrant.permiso,false),false);
 // An expired unrevoked grant is not a dead end: only exact validated fresh
 // issuance audits/retires it. No change to old scope or business windows.
 await q(`update ${S}.wai_v2_continuidad_permiso set desde=clock_timestamp()-interval '2 days',hasta=clock_timestamp()-interval '1 minute' where permiso=$1`,[creatorGrant.permiso]);
 assert.equal(await adminIssue(90,null,null,[10,50]),null);assert.equal(await val(`select revocado v from ${S}.wai_v2_continuidad_permiso where permiso=$1`,[creatorGrant.permiso]),false);
 const replacement=await adminIssue(90,null,null,[10]);assert(replacement?.permiso);assert.notEqual(replacement.permiso,creatorGrant.permiso);
 const archived=await q(`select revocado,revocado_por,revocacion_motivo from ${S}.wai_v2_continuidad_permiso where permiso=$1`,[creatorGrant.permiso]);
 assert.deepEqual(archived,[{revocado:true,revocado_por:id(777),revocacion_motivo:'vencido_reemplazo'}]);
 assert.equal(await adminRevoke(replacement.permiso,true),true);assert.equal(await adminRevoke(pcGrant.permiso,true),true);assert.deepEqual(await adminList(),[]);
 assert.deepEqual(await q(`select sucursal_id,activo,epoca,hasta from ${S}.wai_v2_comercial_locales order by sucursal_id`),snapshot);
 assert.deepEqual(await q(`select * from ${S}.wai_v2_gateway_comercial_presupuesto`),[]);
 const grant=async(g,cl,identity,sucursal,token,renewProof,nums)=>{await q(`insert into ${S}.wai_v2_continuidad_permiso(permiso,clase,identidad,sucursal,token_hash,renovacion_hash,actor,epoca_global,desde,hasta) select $1,$2,$3,$4,${hash(token)},${hash(renewProof)},$5,epoca,clock_timestamp(),clock_timestamp()+interval '2 days' from ${S}.wai_v2_comercial_global where id`,[id(g),cl,id(identity),sucursal?id(sucursal):null,id(777)]);for(const n of nums)await q(`insert into ${S}.wai_v2_continuidad_local select $1,sucursal_id,linea_id,$2,$3,epoca from ${S}.wai_v2_comercial_locales where sucursal_id=$4`,[id(g),id(n+2),id(n+3),id(n)]);};
 await grant(91,'central',90,null,ct,proof,[10,20,40,60]);await grant(92,'equipo',52,50,pt,pcProof,[50]);
 const epoch=await val(`select epoca v from ${S}.wai_v2_comercial_global where id`);
 const renew=(g=91,c=90,s=null,e=null,t=ct,p=proof,h=10,ep=epoch)=>val(`select ${S}.wai_v2_continuidad_renovar($1,$2,$3,$4,$5,$6,$7,clock_timestamp()+make_interval(mins=>$8),clock_timestamp()+interval '2 days') v`,[id(g),ep,c?id(c):null,s?id(s):null,e?id(e):null,t,p,h]);
 const windows=async()=>q(`select sucursal_id,epoca,activo,floor(extract(epoch from hasta))::bigint deadline from ${S}.wai_v2_comercial_locales order by sucursal_id`);
 const budget=()=>q(`select clase,identidad,n_dia,n_min from ${S}.wai_v2_gateway_comercial_presupuesto order by clase`);
 const signName=S+'.wai_v2_continuidad_renovar(uuid,uuid,uuid,uuid,uuid,text,text,timestamptz,timestamptz)';
 for(const role of ['anon','authenticated','service_role']){assert.equal(await val('select has_function_privilege($1,$2,\'EXECUTE\') v',[role,signName]),false);assert.equal(await val('select has_table_privilege($1,$2,\'SELECT\') v',[role,S+'.wai_v2_continuidad_permiso']),false);}
 await q(`update ${S}.wai_v2_comercial_locales set activo=false,desde=null,hasta=null,epoca=gen_random_uuid() where sucursal_id=$1`,[id(20)]);
 await q(`update ${S}.whatsapp_premium_habilitaciones set habilitada=false where id=$1`,[id(41)]);
 await q(`update ${S}.wai_v2_comercial_locales set desde=clock_timestamp()-interval '1 hour',hasta=clock_timestamp()-interval '1 min' where sucursal_id=$1`,[id(60)]);
 const before=await windows();
 assert.equal(await renew(91,90,null,null,ct,'e'.repeat(64)),null);
 assert.equal(await renew(91,90,null,null,pt,proof),null);
 assert.equal(await renew(91,90,null,null,ct,proof,-1),null);
 assert.equal(await renew(91,90,null,null,ct,proof,10,id(999)),null);
 assert.equal(await renew(91,90,null,null,ct,proof,1441),null);
 assert.equal(await renew(92,90,null,null,ct,pcProof),null);
 assert.deepEqual(await budget(),[]);
 assert.deepEqual(await windows(),before);
 await q(`update ${S}.wai_v2_continuidad_control set habilitada=false where id`);assert.equal(await renew(),null);await q(`update ${S}.wai_v2_continuidad_control set habilitada=true where id`);
 await q(`update ${S}.wai_v2_comercial_locales set hasta=clock_timestamp()+interval '1 hour' where sucursal_id=$1`,[id(30)]);const longer=await windows();assert.equal(await renew(),null);assert.deepEqual(await windows(),longer);
 await q(`update ${S}.wai_v2_comercial_locales set hasta=to_timestamp($2) where sucursal_id=$1`,[id(30),Number(before[2].deadline)]); // restore exact second for comparison
 await q(`update ${S}.whatsapp_premium_habilitaciones set numero='12025559999' where id=$1`,[id(11)]);assert.equal(await renew(),null);await q(`update ${S}.whatsapp_premium_habilitaciones set numero='12025550010' where id=$1`,[id(11)]);
 assert.deepEqual(await budget(),[]);
 const centralRpc='public.gestlok_chat_wai_v2_gateway_central_continuidad(uuid,text,bigint,jsonb,uuid,uuid,text,timestamptz,timestamptz)';
 for(const role of ['anon','authenticated'])assert.equal(await val('select has_function_privilege($1,$2,\'EXECUTE\') v',[role,centralRpc]),false);
 assert.equal(await val('select has_function_privilege($1,$2,\'EXECUTE\') v',['service_role',centralRpc]),true);
 const ordinaryBefore=await windows();
 await q(`update ${S}.wai_v2_continuidad_control set habilitada=false where id`);
 const ordinary=await val(`select public.gestlok_chat_wai_v2_gateway_central_continuidad($1,$2,-1,'[]'::jsonb,null,null,null,null,null) v`,[id(90),ct]);
 assert(ordinary?.calendario?.dia);assert.equal(ordinary.renovacion,null);assert.deepEqual(await windows(),ordinaryBefore);assert.equal((await budget())[0].n_dia,1);
 await q(`delete from ${S}.wai_v2_gateway_comercial_presupuesto`);await q(`update ${S}.wai_v2_continuidad_control set habilitada=true where id`);
 const ticketUntil=await val(`select clock_timestamp()+interval '10 min' v`);
 const grantUntil=await val(`select hasta v from ${S}.wai_v2_continuidad_permiso where permiso=$1`,[id(91)]);
 const centralControl=()=>val(`select public.gestlok_chat_wai_v2_gateway_central_continuidad($1,$2,-1,'[]'::jsonb,$3,$4,$5,$6,$7) v`,[id(90),ct,id(91),epoch,proof,ticketUntil,grantUntil]);
 const reply=await centralControl(),a=reply?.renovacion;assert(a?.reservado);assert.deepEqual(a.locales.map(i=>i.sucursal),[id(10)]);assert.equal(reply.registro.locales.length,5);
 const after=await windows();assert.equal(after[0].epoca,before[0].epoca);assert(after[0].deadline>before[0].deadline);
 assert.deepEqual(after.slice(1),before.slice(1));assert.equal((await budget())[0].n_dia,1);
 // Existing day and minute cap, no reset. Valid duplicate check consumes one
 // original control; the subsequent overbudget renewal cannot extend anything.
 const retry=await centralControl();assert.deepEqual(retry?.renovacion,a);const capped=await windows();assert.equal(await centralControl(),null);assert.equal((await budget())[0].n_dia,2);assert.deepEqual(await windows(),capped);
 // Only the existing UTC day/minute transition resets the budget.
 await q(`update ${S}.wai_v2_gateway_comercial_presupuesto set dia=dia-1,minuto=minuto-interval '1 day' where clase='central'`);assert((await centralControl())?.renovacion?.reservado);assert.equal((await budget())[0].n_dia,1);
 const currentBudget=await budget();await q(`update ${S}.wai_v2_gateway_comercial_presupuesto set dia=dia+1,minuto=minuto+interval '1 day',n_dia=2,n_min=2 where clase='central'`);
 assert.deepEqual(await renew(),{reservado:false,estado:'presupuesto_denegado'});assert.equal((await budget())[0].n_dia,2);
 const pc=await renew(92,null,50,52,pt,pcProof);assert(pc?.reservado);assert.deepEqual(pc.locales.map(i=>i.sucursal),[id(50)]);
 await q(`update ${S}.wai_v2_continuidad_permiso set revocado=true where permiso=$1`,[id(92)]);assert.equal(await renew(92,null,50,52,pt,pcProof),null);
 await q(`update ${S}.wai_v2_continuidad_permiso set revocado=false where permiso=$1`,[id(92)]);await q(`update ${S}.wai_v2_relevo_equipos set autorizado=false where sucursal_id=$1`,[id(50)]);assert.equal(await renew(92,null,50,52,pt,pcProof),null);
 await q(`update ${S}.wai_v2_relevo_equipos set autorizado=true where sucursal_id=$1`,[id(50)]);await q(`update ${S}.wai_v2_continuidad_permiso set desde=clock_timestamp()-interval '2 days',hasta=clock_timestamp()-interval '1 min',ultimo_ticket_hasta=null,ultimo_fin=null where permiso=$1`,[id(92)]);assert.equal(await renew(92,null,50,52,pt,pcProof),null);
 await q(`update ${S}.wai_v2_comercial_global set desde=clock_timestamp()-interval '1 hour',hasta=clock_timestamp()-interval '1 min' where id`);assert.equal(await renew(),null);
 await q(`select ${S}.wai_v2_comercial_config_global(false,null)`);assert.equal(await renew(),null);assert.equal(await val(`select activo v from ${S}.wai_v2_comercial_global where id`),false);
 await q(`select ${S}.wai_v2_comercial_config_global(true,clock_timestamp()+interval '10 min')`);assert.equal(await renew(),null);
 }finally{await db.close()}});
