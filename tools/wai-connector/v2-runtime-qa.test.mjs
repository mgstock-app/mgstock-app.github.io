import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,createHash} from 'node:crypto';
import {mkdtemp,rm,realpath} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {EventEmitter} from 'node:events';
import {validateRuntimeQaConfig,createRuntimeQa} from './v2-runtime-qa.mjs';
import {localEncryptedAuth} from './v2-auth-standalone.mjs';
import {createDeviceStateStore} from './v2-device-state.mjs';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),token='a'.repeat(64);
const {publicKey}=generateKeyPairSync('ed25519');
const a={sucursal:id(1),linea:id(2),equipo:id(3),instancia:id(4),number:'12025550111',tester:'12025550199',token};
const config=now=>({version:1,qaOnly:true,role:'pc',base:'https://fakeqa.supabase.co/functions/v1/gestlok-wai-v2-qa/',deadline:now+300000,
 publicKey:publicKey.export({type:'spki',format:'pem'}),publicKeySha256:createHash('sha256').update(publicKey.export({type:'spki',format:'der'})).digest('hex'),devices:[a]});
const deps={initAuthCreds:()=>({registered:true}),BufferJSON:{replacer:(_,v)=>v,reviver:(_,v)=>v},proto:{Message:{AppStateSyncKeyData:{fromObject:x=>x}}}};
test('production endpoint, unbounded window, wrong key and multiple live test devices rejected before network',()=>{
 const now=Date.now(),c=config(now);
 assert.throws(()=>validateRuntimeQaConfig({...c,base:'https://vgsepaaewbctjsjcpeta.supabase.co/functions/v1/gestlok-wai-v2-qa/'},{now}),/no autorizado/);
 assert.throws(()=>validateRuntimeQaConfig({...c,deadline:now+300001},{now}),/no autorizado/);
 assert.throws(()=>validateRuntimeQaConfig({...c,publicKeySha256:'b'.repeat(64)},{now}),/Firma/);
 assert.throws(()=>validateRuntimeQaConfig({...c,devices:[a,a]},{now}),/no autorizado/);
});
test('missing enrolled state is zero fetch and zero socket',async()=>{
 const root=await mkdtemp(join(await realpath(tmpdir()),'wai-runtime-qa-'));
 let calls=0;
 try{
  const runtime=await createRuntimeQa({root,config:config(Date.now()),deps,fetchFn:async()=>{calls++;throw Error('unexpected');},makeSocket:async()=>{calls++;throw Error('unexpected');}});
  await runtime.tick();assert.equal(calls,0);assert.equal(runtime.state()[0].blocked,true);await runtime.stop();
 }finally{await rm(root,{recursive:true,force:true});}
});
test('pre-provisioned synthetic auth only opens after server lease; close drains and releases local lock',async()=>{
 const root=await mkdtemp(join(await realpath(tmpdir()),'wai-runtime-qa-'));let opened=0,calls=0,m=0,w=Date.now();
 try{
  const store=createDeviceStateStore({directory:root,sucursal:a.sucursal,equipo:a.equipo});await store.provision();
  const directory=join(root,'sesion-'+a.sucursal+'-'+a.equipo);
  const auth=await localEncryptedAuth({directory,context:'wai-v2:'+a.sucursal+':'+a.equipo,deps});await auth.close();
  const runtime=await createRuntimeQa({root,config:config(w),deps,now:()=>w,mono:()=>m,
   fetchFn:async(url,options)=>{calls++;const body=JSON.parse(options.body);const r=body.solicitudes[0];return new Response(JSON.stringify({controles:{[a.sucursal]:{...r,estado:'titular',generacion:id(9),lease_ms:45000,retry_ms:25000,senal:r.accion==='renovar',pendiente:false}}}),{status:200});},
   makeSocket:async()=>{opened++;assert.ok(calls>0);const ev=new EventEmitter(),ws={isOpen:true};return {ev,ws,user:{id:a.number+'@s.whatsapp.net'},query:async()=>({tag:'iq',attrs:{type:'result'}}),sendMessage:async()=>{throw Error('unexpected');},end:()=>{ws.isOpen=false;}};}});
  await runtime.tick();assert.equal(opened,1);await runtime.stop();
  const after=calls;await runtime.tick();assert.equal(calls,after);
  // Reopening the encrypted file confirms the previous local lock was released.
  const check=await localEncryptedAuth({directory,context:'wai-v2:'+a.sucursal+':'+a.equipo,deps});await check.close();
 }finally{await rm(root,{recursive:true,force:true});}
});
