import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync} from 'node:crypto';
import {createWaiQaHttp,createQaHttpRateGate} from './v2-http-qa.mjs';
import {verifyLifecycleCommand} from './v2-device-lifecycle.mjs';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const token='a'.repeat(64),wrong='b'.repeat(64),userJwt='synthetic-user';
const {privateKey,publicKey}=generateKeyPairSync('ed25519');
const A={sucursal:id(1),linea:id(2),equipo:id(3),instancia:id(4),token,accion:'solicitar',generacion:null};
function fixture(){
 let now=1700000000000,calls=[];
 const db={
 centralControl:async (central,secret,version,requests)=>{calls.push('central');if(secret!==token)return null;return {
 registro:{central,version:2,locales:[{...A,number:'12025550111',tester:'12025550199',autorizada:false,revocada:true,revision:1}]},
 controles:Object.fromEntries(requests.map(r=>[r.sucursal,{...r,estado:'deshabilitado',retiro_metadata:{version:1,sucursal:A.sucursal,equipo:A.equipo,instancia:A.instancia,orden:id(9),secuencia:1,accion:'desinstalar'}}]))};},
 deviceControl:async r=>{calls.push('pc');return {[A.sucursal]:{...A,estado:'titular',generacion:id(7),lease_ms:45000,senal:false,pendiente:false}};},
 operation:async (scope,secret,name,data)=>{calls.push('op');return name==='tomar'?{estado:'reservado',trabajo_id:id(9),reserva:id(10),tipo:'pedido',destino:'12025550199',texto:'Texto ficticio'}:{estado:'admitido'};},
 requestRetirement:async r=>{calls.push('admin');assert.equal(r.actor,id(99));return {...r,estado:'solicitado',secuencia:1};},
 confirm:async r=>{calls.push('confirm');return r.token===token;}
 };
 const handle=createWaiQaHttp({db,privateKey,now:()=>now,rateGate:createQaHttpRateGate({now:()=>now}),
 authenticateAdmin:async s=>s===userJwt?id(99):null,authorizeAdmin:async(actor,r)=>actor===id(99)&&r.equipo===A.equipo&&r.sucursal===A.sucursal});
 const req=(path,body,secret=token,method='POST')=>handle(new Request('https://qa.invalid'+path,{method,headers:{authorization:'Bearer '+secret,'content-type':'application/json'},body:method==='POST'?JSON.stringify(body):undefined}));
 return {req,calls,advance:ms=>now+=ms,now:()=>now};
}
test('central HTTP returns one sanitized signed response, rejects burst before DB, never leaks token',async()=>{
 const f=fixture();const input={central:id(90),version:-1,solicitudes:[A]};
 const response=await f.req('/control/central',input);assert.equal(response.status,200);const out=await response.json();
 assert.equal(out.controles[A.sucursal].estado,'deshabilitado');assert.equal(verifyLifecycleCommand(out.controles[A.sucursal].retiro,{scope:A,publicKey,now:f.now()}),true);
 assert.equal(JSON.stringify(out).includes(token),false);
 assert.deepEqual(f.calls,['central']);assert.equal((await f.req('/control/central',input)).status,429);assert.equal(f.calls.length,1);
 f.advance(3001);assert.equal((await f.req('/control/central',input)).status,200);assert.equal(f.calls.length,2);
});
test('invalid, excessive, unauthenticated and wrong admin scope never invoke mutation',async()=>{
 const f=fixture();
 assert.equal((await f.req('/control/equipo',{solicitudes:[A,A]})).status,400);
 assert.equal((await f.req('/control/equipo',{solicitudes:[A]},wrong)).status,400);
 assert.equal((await f.req('/control/central',{central:id(90),version:-1,solicitudes:[A],extra:'x'.repeat(25000)})).status,400);
 const order={sucursal:A.sucursal,equipo:A.equipo,orden:id(20),accion:'desinstalar',confirmar:true};
 assert.equal((await f.req('/admin/retirar',order,'wrong')).status,403);
 assert.equal((await f.req('/admin/retirar',{...order,equipo:id(88)},userJwt)).status,403);
 assert.equal((await f.req('/admin/retirar',{...order,confirmar:false},userJwt)).status,400);
 assert.deepEqual(f.calls,[]);
 const result=await f.req('/admin/retirar',order,userJwt);assert.equal(result.status,200);
 assert.deepEqual(f.calls,['admin']);assert.equal((await result.json()).equipo,A.equipo);
});
test('operation exact scope and allowlisted shape; no arbitrary execution path',async()=>{
 const f=fixture(),scope={...A,generacion:id(7)};
 assert.equal((await f.req('/operacion',{scope,name:'exec',data:{command:'anything'}})).status,400);
 assert.equal((await f.req('/operacion',{scope,name:'admitir',data:{evento:'a'.repeat(64),otro:'x'}})).status,400);
 const res=await f.req('/operacion',{scope,name:'tomar',data:{peticion:id(3)}});assert.equal(res.status,200);
 assert.equal((await res.json()).texto,'Texto ficticio');assert.deepEqual(f.calls,['op']);
});
