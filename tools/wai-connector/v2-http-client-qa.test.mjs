import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync} from 'node:crypto';
import {createWaiQaHttp,createQaHttpRateGate} from './v2-http-qa.mjs';
import {createWaiHttpQaClient} from './v2-http-client-qa.mjs';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const centralToken='a'.repeat(64),aToken='b'.repeat(64),bToken='c'.repeat(64);
const A={sucursal:id(1),linea:id(2),equipo:id(3),instancia:id(4),accion:'solicitar',generacion:null};
const B={sucursal:id(11),linea:id(12),equipo:id(13),instancia:id(14),accion:'solicitar',generacion:null};
const {privateKey}=generateKeyPairSync('ed25519');
test('HTTP client central uses own token and exact local tokens, one fetch; missing token denied locally, OFF quiet',async()=>{
 let requests=0,network=0;
 const handler=createWaiQaHttp({privateKey,rateGate:createQaHttpRateGate(),authenticateAdmin:async()=>null,authorizeAdmin:async()=>false,
 db:{centralControl:async(c,t,v,req)=>{requests++;assert.equal(c,id(99));assert.equal(t,centralToken);assert.equal(req[0].token,aToken);assert.equal(req[1].token,bToken);
  return {registro:{central:c,version:1,locales:[]},controles:Object.fromEntries(req.map(r=>[r.sucursal,{...r,estado:'titular',generacion:id(20),lease_ms:45000}]))};},
 deviceControl:async()=>null,operation:async()=>null,requestRetirement:async()=>null,confirm:async()=>false}});
 const client=createWaiHttpQaClient({base:'https://qa.invalid/',role:'central',central:id(99),centralToken,tokenFor:s=>s.equipo===A.equipo?aToken:s.equipo===B.equipo?bToken:null,
 fetchFn:(url,options)=>{network++;return handler(new Request(url,options));}});
 const result=await client.control([A,B,{...B,sucursal:id(21),linea:id(22),equipo:id(23),instancia:id(24)}]);
 assert.equal(result.controles.get(A.sucursal).estado,'titular');
 assert.equal(result.controles.get(id(21)).estado,'deshabilitado');assert.equal(network,1);assert.equal(requests,1);
 assert.equal(client.stats().calls,1);assert.ok(client.stats().bytes>0);
 client.stop();assert.equal(await client.control([A,B]),null);assert.equal(network,1);
});
test('HTTP explicit 403 or byte budget stops without retries even with later call',async()=>{
 let n=0;
 const c=createWaiHttpQaClient({base:'https://qa.invalid/',role:'pc',tokenFor:()=>aToken,fetchFn:async()=>{n++;return new Response('{}',{status:403});}});
 assert.equal(await c.control([A]),null);assert.equal(await c.control([A]),null);assert.equal(n,1);assert.equal(c.stats().stopped,true);
 const b=createWaiHttpQaClient({base:'https://qa.invalid/',role:'pc',tokenFor:()=>aToken,maxResponse:8,
 fetchFn:async()=>new Response(JSON.stringify({controles:{[A.sucursal]:A}}),{status:200})});
 assert.equal(await b.control([A]),null);assert.equal(b.stats().stopped,true);assert.equal(b.stats().calls,1);
});
