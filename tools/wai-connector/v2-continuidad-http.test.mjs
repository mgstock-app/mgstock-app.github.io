import test from'node:test';import assert from'node:assert/strict';
import {createHash,generateKeyPairSync,verify} from'node:crypto';
import {createSupabaseCommercialGateway} from '../../supabase/functions/gestlok-wai-v2/v2-supabase-commercial-gateway.mjs';
import {issueCommercialTicket,verifyCommercialTicket} from '../../supabase/functions/gestlok-wai-v2/v2-http-commercial.mjs';
import {createWaiHttpCommercialClient} from './v2-http-client-commercial.mjs';
import {createDailyBudget,initialDailyBudget} from './v2-continuidad-budget.mjs';
import {createContinuitySession} from './v2-continuidad-client.mjs';
import {issueContinuityCredential} from '../../supabase/functions/gestlok-wai-v2/v2-continuidad-credential.mjs';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),hash=x=>createHash('sha256').update(x).digest('hex');
const key='a'.repeat(64),token='b'.repeat(64),proof='c'.repeat(64);
const request=(path,body,ticket)=>new Request('https://fixture.invalid/functions/v1/gestlok-wai-v2/'+path,{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+token,'x-wai-ticket':ticket},body:JSON.stringify(body)});
function fixture(enabled,mode='renew',kind='central',ticketMs=600000){
 const {privateKey,publicKey}=generateKeyPairSync('ed25519'),now=1700000000000,calls=[];
 let clock=now;
 const scope=kind==='central'?{central:id(1)}:{sucursal:id(11),equipo:id(12)};
 const credential=issueContinuityCredential({key,kind,scope,permiso:id(2),epoca:id(3),tokenHash:hash(token),proofHash:hash(proof),expires:now+2*86400000,now});
 const ticket=issueCommercialTicket({key,kind,scope,raw:token,expires:now+ticketMs,now});
 const scopeCtl={sucursal:id(11),equipo:id(12),linea:id(13),instancia:id(14),token,accion:'solicitar',generacion:null};
 const body={...(kind==='central'?{central:id(1),version:-1}:{}),solicitudes:[scopeCtl],continuidad:{credencial:credential,prueba:proof,nonce:id(4)}};
 const controls={[id(11)]:{...scopeCtl,estado:'deshabilitado'}};
 const handler=createSupabaseCommercialGateway({enabled:true,continuityEnabled:enabled,privateKey,ticketKey:key,now:()=>clock,serviceClient:{rpc:async(name,args)=>{
  calls.push({name,args});const base=kind==='central'?{registro:{central:id(1),version:1,locales:[]},controles:controls}:{controles:controls};
  if(name.endsWith('_continuidad'))return {data:mode==='budget'?null:{...base,renovacion:mode==='renew'?{reservado:true,vence_ms:now+86400000,locales:[{sucursal:id(11)}]}:null,calendario:{dia:new Date(clock).toISOString().slice(0,10),servidor_ms:clock}}};
  return {data:kind==='central'?base:controls};
 }}});
 return{handler,body,ticket,calls,now,scope,publicKey,credential,advance:ms=>{clock+=ms;},clock:()=>clock,path:kind==='central'?'control/central':'control/equipo'};
}
test('default OFF does not call renewal SQL or issue replacement',async()=>{
 const x=fixture(false),r=await x.handler(request(x.path,x.body,x.ticket));assert.equal(r.status,200);assert(!Object.hasOwn(await r.json(),'continuidad'));assert.deepEqual(x.calls.map(c=>c.name),['gestlok_chat_wai_v2_gateway_central']);
});
test('central and PC renewal uses exactly one scoped RPC and signed response',async()=>{
 for(const kind of ['central','equipo']){
  const x=fixture(true,'renew',kind),r=await x.handler(request(x.path,x.body,x.ticket));assert.equal(r.status,200);const {continuidad}=await r.json();assert(continuidad);
  assert.deepEqual(x.calls.map(c=>c.name),['gestlok_chat_wai_v2_gateway_'+kind+'_continuidad']);assert.equal(x.calls[0].args.p_permiso,id(2));assert.equal(x.calls[0].args.p_epoca,id(3));assert.equal(x.calls[0].args.p_ticket_hasta,new Date(x.now+600000).toISOString());
  assert.equal(continuidad.nonce,id(4));assert.equal(continuidad.oldExpires,x.now+600000);const {firma,...signed}=continuidad;
  assert(verify(null,Buffer.from('WAI_V2_CONTINUIDAD_RESPUESTA\0'+JSON.stringify(signed)),x.publicKey,Buffer.from(firma,'base64url')));
  assert(verifyCommercialTicket(continuidad.ticket,{key,raw:token,kind,scope:x.scope,now:x.now}));
 }
});
test('invalid proof never queries database; revoked scope and exhausted budget never mint a ticket or fallback RPC',async()=>{
 const bad=fixture(true);bad.body.continuidad.prueba='d'.repeat(64);assert.equal((await bad.handler(request(bad.path,bad.body,bad.ticket))).status,503);assert.equal(bad.calls.length,0);
 const revoked=fixture(true,'revoked'),r=await revoked.handler(request(revoked.path,revoked.body,revoked.ticket));assert.equal(r.status,200);assert(!Object.hasOwn(await r.json(),'continuidad'));assert.equal(revoked.calls.length,1);
 const capped=fixture(true,'budget');assert.equal((await capped.handler(request(capped.path,capped.body,capped.ticket))).status,403);assert.equal(capped.calls.length,1);
});

test('client verifies/persists before reusing new ticket, remains within after original expiry, does not reset caps',async()=>{
 for(const kind of ['central','equipo']){
  const x=fixture(true,'renew',kind),persisted=[],headers=[];let mono=0;
  const session=createContinuitySession({kind,scope:x.scope,token,ticket:x.ticket,deadline:x.now+600000,credential:x.credential,proof,until:x.now+2*86400000,publicKey:x.publicKey,wall:x.clock,mono:()=>mono,persist:async v=>{persisted.push(v);return true;},nonceFactory:()=>id(4)});
  const r=kind==='central'?[]:[x.body.solicitudes[0]];
  const client=createWaiHttpCommercialClient({base:'https://fixture.invalid/functions/v1/gestlok-wai-v2/',role:kind==='central'?'central':'pc',central:id(1),centralToken:token,centralTicket:x.ticket,tokenFor:()=>token,ticketFor:()=>x.ticket,continuitySession:session,maxCalls:2,fetchFn:async(url,init)=>{headers.push(init.headers['x-wai-ticket']);return x.handler(new Request(url,init));}});
  assert(await client.control(r));assert.equal(persisted.length,1);assert.equal(headers[0],x.ticket);
  assert.equal(session.deadline(),x.now+86400000);assert.notEqual(session.ticket(),x.ticket);
  // Actual previous expiry passed. Only the new signed, persisted authorization
  // keeps the same runtime window alive; local counters are not reset.
  x.advance(601000);mono+=601000;assert(session.within());assert(await client.control(r));assert.equal(headers[1],session.ticket());
  assert.equal(x.calls.length,2);assert.equal(x.calls[1].name,'gestlok_chat_wai_v2_gateway_'+kind);
  assert.equal(await client.control(r),null);assert.equal(x.calls.length,2);assert.equal(client.stats().calls,2);
 }
});
test('tampered response or persistence failure cannot extend deadline or reuse ticket',async()=>{
 for(const tamper of [true,false]){
  const x=fixture(true),persisted=[];const session=createContinuitySession({kind:'central',scope:x.scope,token,ticket:x.ticket,deadline:x.now+600000,credential:x.credential,proof,until:x.now+2*86400000,publicKey:x.publicKey,wall:x.clock,mono:()=>0,persist:async v=>{persisted.push(v);return false;},nonceFactory:()=>id(4)});
  const client=createWaiHttpCommercialClient({base:'https://fixture.invalid/functions/v1/gestlok-wai-v2/',role:'central',central:id(1),centralToken:token,centralTicket:x.ticket,continuitySession:session,fetchFn:async(url,init)=>{const response=await x.handler(new Request(url,init));if(!tamper)return response;const j=await response.json();j.continuidad.expires+=1;return new Response(JSON.stringify(j),{status:200});}});
  assert.equal(await client.control([]),null);assert.equal(session.ticket(),x.ticket);assert.equal(session.deadline(),x.now+600000);assert.equal(persisted.length,tamper?0:1);
  x.advance(601000);assert(!session.within());assert.equal(await client.control([]),null);assert.equal(x.calls.length,1);
 }
});

test('signed UTC day rollover uses existing control only, carries unconfirmed usage, rejects calendar tampering',async()=>{
 const x=fixture(true,'calendar','central',86400000),initialDay=new Date(x.now).toISOString().slice(0,10);
 let disk=initialDailyBudget(initialDay),mono=0,tamper=false;
 const dailyBudget=await createDailyBudget({load:async()=>structuredClone(disk),save:async v=>{disk=structuredClone(v);return true;},maxCalls:4});
 const session=createContinuitySession({kind:'central',scope:x.scope,token,ticket:x.ticket,deadline:x.now+86400000,credential:x.credential,proof,until:x.now+2*86400000,publicKey:x.publicKey,wall:x.clock,mono:()=>mono,persist:async()=>true,dailyBudget,nonceFactory:()=>id(4)});
 const client=createWaiHttpCommercialClient({base:'https://fixture.invalid/functions/v1/gestlok-wai-v2/',role:'central',central:id(1),centralToken:token,centralTicket:x.ticket,continuitySession:session,dailyBudget,maxCalls:4,fetchFn:async(url,init)=>{const response=await x.handler(new Request(url,init));if(!tamper)return response;const j=await response.json();j.calendario.day='2024-01-01';return new Response(JSON.stringify(j),{status:200});}});
 assert(await client.control([]));assert.equal(dailyBudget.stats().calls,1);assert.equal(dailyBudget.day(),initialDay);
 x.advance(3600001);mono+=3600001;assert(await client.control([]));assert.equal(dailyBudget.stats().calls,2);assert.equal(dailyBudget.stats().confirmed.calls,1);
 x.advance(3600001);mono+=3600001;assert(await client.control([]));assert.notEqual(dailyBudget.day(),initialDay);
 assert.equal(dailyBudget.stats().calls,2); // old unconfirmed + rollover-triggering call
 assert(dailyBudget.stats().bytes>0);assert.equal(x.calls.length,3);assert(x.calls.every(c=>c.name.endsWith('_continuidad')));
 x.advance(4000);mono+=4000;assert(await client.control([]));assert.equal(dailyBudget.stats().calls,3);assert.equal(x.calls.length,4);assert.equal(x.calls[3].name,'gestlok_chat_wai_v2_gateway_central');
 // A forged date cannot reset the ledger even though one existing call was charged.
 x.advance(3600001);mono+=3600001;tamper=true;const realDay=dailyBudget.day();assert.equal(await client.control([]),null);assert.equal(dailyBudget.day(),realDay);assert.equal(dailyBudget.stats().calls,4);assert.equal(x.calls.length,5);
});
test('rejected renewal is backed off five minutes with no new control calls',()=>{
 const x=fixture(true);let mono=0,n=0;const session=createContinuitySession({kind:'central',scope:x.scope,token,ticket:x.ticket,deadline:x.now+600000,credential:x.credential,proof,until:x.now+2*86400000,publicKey:x.publicKey,wall:x.clock,mono:()=>mono,persist:async()=>true,nonceFactory:()=>id(++n)});
 assert(session.request());session.cancel();x.advance(30000);mono+=30000;assert.equal(session.request(),null);x.advance(270000);mono+=270000;assert(session.request());assert.equal(x.calls.length,0);
});
test('ordinary machine ticket obtains signed day in the existing control, no renewal or additional RPC',async()=>{
 for(const kind of ['central','equipo']){
  const x=fixture(true,'calendar',kind,86400000),today=new Date(x.now).toISOString().slice(0,10),yesterday=new Date(x.now-86400000).toISOString().slice(0,10);
  let disk={...initialDailyBudget(yesterday),calls:2,bytes:200,confirmed:{calls:2,bytes:200,media:0}};
  const dailyBudget=await createDailyBudget({load:async()=>disk,save:async v=>{disk=v;return true;},maxCalls:4});
  const session=createContinuitySession({calendarOnly:true,kind,scope:x.scope,token,ticket:x.ticket,deadline:x.now+86400000,publicKey:x.publicKey,wall:x.clock,mono:()=>0,dailyBudget,nonceFactory:()=>id(6)});
  const client=createWaiHttpCommercialClient({base:'https://fixture.invalid/functions/v1/gestlok-wai-v2/',role:kind==='central'?'central':'pc',central:id(1),centralToken:token,centralTicket:x.ticket,tokenFor:()=>token,ticketFor:()=>x.ticket,continuitySession:session,dailyBudget,maxCalls:4,fetchFn:async(url,init)=>{const b=JSON.parse(init.body);assert.equal(b.continuidad,undefined);assert.deepEqual(b.calendario,{nonce:id(6)});return x.handler(new Request(url,init));}});
  assert(await client.control(kind==='central'?[]:[x.body.solicitudes[0]]));assert.equal(dailyBudget.day(),today);assert.equal(dailyBudget.stats().calls,1);assert.equal(session.ticket(),x.ticket);assert.equal(session.deadline(),x.now+86400000);
  assert.equal(x.calls.length,1);assert.equal(x.calls[0].args.p_permiso,null);assert.equal(x.calls[0].args.p_ticket_hasta,null);assert.equal(x.calls[0].args.p_prueba,null);
 }
});
test('PC and central drain waits for complete signed control persistence, drops controls after stop',async()=>{
 for(const kind of ['central','equipo']){
  const x=fixture(true,'renew',kind);let entered,release,finished=false,drained=false;const ready=new Promise(r=>entered=r),hold=new Promise(r=>release=r);
  const session=createContinuitySession({kind,scope:x.scope,token,ticket:x.ticket,deadline:x.now+600000,credential:x.credential,proof,until:x.now+2*86400000,publicKey:x.publicKey,wall:x.clock,mono:()=>0,persist:async()=>{entered();await hold;finished=true;return true;},nonceFactory:()=>id(4)});
  const client=createWaiHttpCommercialClient({base:'https://fixture.invalid/functions/v1/gestlok-wai-v2/',role:kind==='central'?'central':'pc',central:id(1),centralToken:token,centralTicket:x.ticket,tokenFor:()=>token,ticketFor:()=>x.ticket,continuitySession:session,fetchFn:async(url,init)=>x.handler(new Request(url,init))});
  const control=client.control(kind==='central'?[]:[x.body.solicitudes[0]]);await ready;client.stop();const drain=client.drain().then(()=>{drained=true;});await new Promise(r=>setImmediate(r));assert.equal(drained,false);assert.equal(finished,false);release();assert.equal(await control,null);await drain;assert(finished&&drained);
 }
});
test('aborted control with late successful HTTP response never accepts or persists ticket',async()=>{
 const x=fixture(true,'renew','equipo');let release,entered,persisted=0;const ready=new Promise(r=>entered=r),hold=new Promise(r=>release=r);
 const session=createContinuitySession({kind:'equipo',scope:x.scope,token,ticket:x.ticket,deadline:x.now+600000,credential:x.credential,proof,until:x.now+2*86400000,publicKey:x.publicKey,wall:x.clock,mono:()=>0,persist:async()=>{persisted++;return true;},nonceFactory:()=>id(4)});
 const client=createWaiHttpCommercialClient({base:'https://fixture.invalid/functions/v1/gestlok-wai-v2/',role:'pc',tokenFor:()=>token,ticketFor:()=>x.ticket,continuitySession:session,fetchFn:async(url,init)=>{const response=await x.handler(new Request(url,{...init,signal:undefined}));entered();await hold;return response;}});
 const abort=new AbortController(),control=client.control([x.body.solicitudes[0]],{signal:abort.signal});await ready;abort.abort();client.stop();release();assert.equal(await control,null);await client.drain();assert.equal(persisted,0);assert.equal(session.ticket(),x.ticket);
});
