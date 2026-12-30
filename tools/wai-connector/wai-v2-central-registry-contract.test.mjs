import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
const S='gestlok_chat_private',id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),token='a'.repeat(64),other='b'.repeat(64);
const file=n=>readFile(new URL(n,import.meta.url),'utf8');
test('private central registry: explicit authorization, tiny unchanged marker, revoked device changes version, other central isolated',async()=>{
 const db=new PGlite();
 try{
  await db.exec('create schema '+S+'; create role anon; create role authenticated;');
  for(const t of ['wai_piloto_entorno','wai_piloto_consumo','wai_respaldo_control'])await db.exec('create table '+S+'.'+t+'(id boolean primary key,habilitado boolean); insert into '+S+'.'+t+' values(true,false);');
  await db.exec('create table '+S+'.wai_piloto_ambito_v2(id boolean primary key,hasta timestamptz); insert into '+S+'.wai_piloto_ambito_v2 values(true,null);');
  await db.exec(await file('./wai-v2-relevo-contract.sql'));await db.exec(await file('./wai-v2-comercial-contract.sql'));
  await db.exec(await file('./wai-v2-device-lifecycle-contract.sql'));await db.exec(await file('./wai-v2-central-registry-contract.sql'));
  const q=async (s,params=[])=> (await db.query(s,params)).rows;
  const val=async(s,p=[])=> (await q(s,p))[0].v;
  for(const n of [10,20,30,40]){
   await q('insert into '+S+'.wai_v2_relevo_lineas values($1,$2,true)',[id(n),id(n+1)]);
   await q('insert into '+S+".wai_v2_relevo_equipos values($1,$2,'central',encode(sha256(convert_to($3,'UTF8')),'hex'),true,true)",[id(n),id(n+2),token]);
  }
  for(const [i,t] of [[99,token],[98,other]])await q('insert into '+S+".wai_v2_centrales values($1,encode(sha256(convert_to($2,'UTF8')),'hex'),true,0)",[id(i),t]);
  const assign=(central,n,enable=true,confirm=true)=>val('select '+S+'.wai_v2_central_asignar($1,$2,$3,$4,$5,$6,$7,$8,$9) v',
   [id(central),id(n),id(n+2),id(n+3),id(n+1),'12025550'+String(n).padStart(3,'0'),'12025559'+String(n).padStart(3,'0'),enable,confirm]);
  const reg=(central=99,t=token,v=-1)=>val('select '+S+'.wai_v2_central_registro($1,$2,$3) v',[id(central),t,v]);
  assert.equal(await assign(99,10,true,false),false);
  for(const n of [10,20,30])assert.equal(await assign(99,n),true);
  assert.equal(await assign(98,40),true);
  let r=await reg();assert.equal(r.locales.length,3);assert.equal(r.version,3);assert.equal(JSON.stringify(r).includes(token),false);
  assert.deepEqual(await reg(99,token,3),{central:id(99),version:3,sin_cambios:true});
  assert.equal(await reg(99,other),null);assert.equal((await reg(98,other)).locales.length,1);
  const combined=(central,t,version,requests)=>val('select '+S+'.wai_v2_central_control($1,$2,$3,$4::jsonb) v',[id(central),t,version,JSON.stringify(requests)]);
  const request=n=>({sucursal:id(n),linea:id(n+1),equipo:id(n+2),instancia:id(n+3),token,accion:'solicitar',generacion:null});
  const idle=await combined(99,token,3,[]);assert.equal(idle.registro.sin_cambios,true);assert.deepEqual(idle.controles,{});
  // Turn on only the synthetic private gates, not any production setting.
  await q('select '+S+".wai_v2_comercial_config_global(true,clock_timestamp()+interval '1 hour')");
  for(const n of [10,20,30,40])await q('select '+S+".wai_v2_comercial_config_local($1,$2,$3,true,clock_timestamp()+interval '1 hour')",[id(n),id(n+1),'12025550'+String(n).padStart(3,'0')]);
  const both=await combined(99,token,3,[request(10),request(40)]);assert.equal(both.controles[id(10)].estado,'titular');
  assert.equal(both.controles[id(40)].estado,'deshabilitado','even a valid device token cannot cross central membership');
  assert.equal(await combined(99,other,3,[request(10)]),null);
  await q('update '+S+'.wai_v2_relevo_equipos set autorizado=false where sucursal_id=$1 and equipo_id=$2',[id(20),id(22)]);
  r=await reg(99,token,3);assert.equal(r.version,4);assert.equal(r.locales.find(x=>x.sucursal===id(20)).revocada,true);
  assert.equal(r.locales.filter(x=>x.autorizada).length,2);assert.equal((await reg(98,other)).version,1);
  assert.equal(await assign(99,20),false,'cannot reauthorize revoked equipment');
  await q('update '+S+'.wai_v2_centrales set activa=false where central_id=$1',[id(99)]);assert.equal(await reg(),null);
  assert.equal(await val("select has_function_privilege('authenticated','"+S+".wai_v2_central_registro(uuid,text,bigint)','EXECUTE') v"),false);
 }finally{await db.close();}
});
