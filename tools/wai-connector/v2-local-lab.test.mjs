import test from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {createLocalLab,makeLocalLabConfig} from './v2-local-lab.mjs';
import {createWaiHttpQaClient} from './v2-http-client-qa.mjs';
const local='12025550111',tester='12025550199';
test('local lab uses memory DB and exactly scoped pairing with zero Supabase traffic, no actual WA',async()=>{
 const db=new PGlite();let lab;
 try{
  const c=makeLocalLabConfig(local,tester);lab=await createLocalLab({db,config:c,prepared:false});
  const a=c.devices[0],client=createWaiHttpQaClient({base:'https://qa.invalid/',role:'pc',tokenFor:()=>a.token,fetchFn:lab.fetchFn,maxCalls:3});
  const grant=await client.pair(a,'solicitar');assert.equal(grant.estado,'autorizado');assert.equal(grant.numero,local);
  assert.equal((await client.pair(a,'confirmar',{orden:grant.orden,numero:local})).estado,'confirmado');
  assert.deepEqual(lab.stats(),{solicitudesLocales:2,consultasSupabase:0});
  assert.equal((await db.query('select activo from gestlok_chat_private.wai_v2_comercial_global where id')).rows[0].activo,false);
  assert.throws(()=>lab.fetchFn('https://supabase.co/',{}),/prohibida/);
 }finally{if(lab)await lab.close();else await db.close();}
});
test('local central after synthetic pairing performs one combined registry batch and remains fictitious',async()=>{
 const db=new PGlite();let lab;
 try{
  const c=makeLocalLabConfig(local,tester);lab=await createLocalLab({db,config:c,prepared:true});
  const a=c.devices[0],client=createWaiHttpQaClient({base:'https://qa.invalid/',role:'central',central:c.central,centralToken:c.centralToken,tokenFor:()=>a.token,fetchFn:lab.fetchFn});
  const first=await client.control([]);assert.equal(first.registro.locales.length,1);assert.equal(first.registro.locales[0].sucursal,a.sucursal);
  await new Promise(r=>setTimeout(r,0));
  assert.deepEqual(lab.stats(),{solicitudesLocales:1,consultasSupabase:0});
  client.stop();assert.equal(await client.control([]),null);assert.equal(lab.stats().solicitudesLocales,1);
 }finally{if(lab)await lab.close();else await db.close();}
});
