import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
const S='gestlok_chat_private',id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),token='a'.repeat(64),wrong='b'.repeat(64);
const file=n=>readFile(new URL(n,import.meta.url),'utf8');
test('service-only gateway default OFF, scope and server cap, no stale or wrong-token usage',async()=>{
 const db=new PGlite();
 try{
  await db.exec('create schema '+S+';create role anon;create role authenticated;create role service_role;');
  for(const t of ['wai_piloto_entorno','wai_piloto_consumo','wai_respaldo_control'])await db.exec('create table '+S+'.'+t+'(id boolean primary key,habilitado boolean); insert into '+S+'.'+t+' values(true,false);');
  await db.exec('create table '+S+'.wai_piloto_ambito_v2(id boolean primary key,hasta timestamptz); insert into '+S+'.wai_piloto_ambito_v2 values(true,null);');
  for(const f of ['wai-v2-relevo-contract.sql','wai-v2-comercial-contract.sql','wai-v2-device-lifecycle-contract.sql','wai-v2-central-registry-contract.sql','wai-v2-producer-qa-contract.sql','wai-v2-gateway-qa.sql'])await db.exec(await file('./'+f));
  const q=async(s,p=[])=> (await db.query(s,p)).rows;
  const val=async(s,p=[])=> (await q(s,p))[0].v;
  const a={sucursal:id(1),linea:id(2),equipo:id(3),instancia:id(4),token,accion:'solicitar',generacion:null};
  await q('insert into '+S+'.wai_v2_relevo_lineas values($1,$2,true)',[a.sucursal,a.linea]);
  await q('insert into '+S+".wai_v2_relevo_equipos values($1,$2,'pc',encode(sha256(convert_to($3,'UTF8')),'hex'),true,true)",[a.sucursal,a.equipo,token]);
  const call=req=>val('select public.gestlok_chat_wai_v2_qa_gateway_equipo($1::jsonb) v',[JSON.stringify([req])]);
  const count=()=>val('select llamadas v from '+S+'.wai_v2_gateway_qa where id');
  assert.equal(await call(a),null);assert.equal(await count(),0);
  await q('update '+S+".wai_v2_gateway_qa set sucursal_id=$1,equipo_id=$2,desde=clock_timestamp(),hasta=clock_timestamp()+interval '4 minutes' where id",[a.sucursal,a.equipo]);
  assert.equal(await call({...a,token:wrong}),null);assert.equal(await call({...a,equipo:id(88)}),null);assert.equal(await count(),0);
  assert.equal((await call(a))[a.sucursal].estado,'deshabilitado');
  assert.equal(await count(),1);
  await q('update '+S+'.wai_v2_gateway_qa set llamadas=59 where id');
  assert.ok(await call(a));assert.equal(await count(),60);assert.equal(await call(a),null);
  const acl=await q("select has_function_privilege('anon','public.gestlok_chat_wai_v2_qa_gateway_equipo(jsonb)','EXECUTE') a,has_function_privilege('authenticated','public.gestlok_chat_wai_v2_qa_gateway_equipo(jsonb)','EXECUTE') b,has_function_privilege('service_role','public.gestlok_chat_wai_v2_qa_gateway_equipo(jsonb)','EXECUTE') c");
  assert.deepEqual(acl[0],{a:false,b:false,c:true});
 }finally{await db.close();}
});
