import test from 'node:test';import assert from 'node:assert/strict';import{mkdtemp,rm,readdir}from'node:fs/promises';import{tmpdir}from'node:os';import{join}from'node:path';import{randomUUID,generateKeyPairSync}from'node:crypto';import {EventEmitter}from'node:events';import{startPcAssistant}from'./v2-pc-asistente.mjs';import{pcOffer,pcHandoff}from'../../public/chat/wai/comercial/pc-enlace.mjs';
test('loopback assistant waits offline, only official origin, one explicit status/handoff and closes cleanly',async()=>{
 const root=await mkdtemp(join(tmpdir(),'wai-asistente-')),id={equipo:randomUUID(),instancia:randomUUID(),hash:'a'.repeat(64)},origin='https://gestlok.com.ar',slug='local-demo';let reads=0,launches=0,killed=0;
 const child=Object.assign(new EventEmitter(),{kill:()=>{killed++;child.emit('exit');},exitCode:null});
 const s=await startPcAssistant({root,identity:async()=>{reads++;return id;},launch:()=>{launches++;return child;},port:0});
 const base='http://127.0.0.1:'+s.port,head={origin};try{
 assert.equal(reads,0);assert.equal(launches,0);assert.equal((await fetch(base+'/status?local='+slug,{headers:{origin:'https://other.example'}})).status,403);assert.equal(reads,0);
 const pre=await fetch(base+'/pair',{method:'OPTIONS',headers:{origin,'access-control-request-private-network':'true'}});assert.equal(pre.status,204);assert.equal(pre.headers.get('access-control-allow-origin'),origin);assert.equal(pre.headers.get('access-control-allow-private-network'),'true');assert.equal(reads,0);
 const r=await fetch(base+'/status?local='+slug,{headers:head});assert.equal(r.status,200);const offer=pcOffer((await r.json()).setupUrl);assert.equal(offer.equipo,id.equipo);assert.equal(reads,1);assert.equal(launches,0);
 const scope={sucursal:randomUUID(),orden:randomUUID()},kp=generateKeyPairSync('ed25519');const authorization={...scope,number:'12025550100',linea:randomUUID(),equipo:id.equipo,instancia:id.instancia,ticket:'fixture',expires:Date.now()+360000,publicKey:kp.publicKey.export({type:'spki',format:'pem'})};const enlace=await pcHandoff({offer,sucursal:scope.sucursal,slug,authorization,orden:scope.orden,vence:Date.now()+240000});
 const submit=(orig=origin)=>fetch(base+'/pair',{method:'POST',headers:{origin:orig,'content-type':'application/json'},body:JSON.stringify({enlace})});
 assert.equal((await submit('https://unknown.test')).status,403);assert.equal(launches,0);assert.equal((await submit()).status,202);assert.equal(launches,1);assert.equal((await submit()).status,429);assert.equal(launches,1);
 assert.equal((await fetch(base+'/stop',{method:'POST',headers:{origin}})).status,404);
 }finally{await s.close();assert.equal(killed,1);assert(!(await readdir(root)).includes('asistente-pc.private.json'));await rm(root,{recursive:true,force:true});}
});
