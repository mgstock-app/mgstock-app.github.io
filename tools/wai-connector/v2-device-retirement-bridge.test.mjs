import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync} from 'node:crypto';
import {createRetirementBridge} from './v2-device-retirement-bridge.mjs';
import {verifyLifecycleCommand} from './v2-device-lifecycle.mjs';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const now=1700000000000;
const {publicKey,privateKey}=generateKeyPairSync('ed25519');
const a={sucursal:id(1),linea:id(2),equipo:id(3),instancia:id(4),token:'a'.repeat(64),accion:'renovar',generacion:id(5)};
const b={sucursal:id(11),linea:id(12),equipo:id(13),instancia:id(14),token:'b'.repeat(64),accion:'renovar',generacion:id(15)};
const req={sucursal:a.sucursal,equipo:a.equipo,orden:id(100),accion:'desinstalar',confirmar:true};
test('one batch, no extra retirement reads for active device; only signed scoped command on revoked device',async()=>{
 let calls=0;
 const bridge=createRetirementBridge({privateKey,now:()=>now,
 control:async()=>{calls++;return new Map([[b.sucursal,{sucursal:b.sucursal,linea:b.linea,equipo:b.equipo,instancia:b.instancia,estado:'titular'}],
 [a.sucursal,{sucursal:a.sucursal,linea:a.linea,equipo:a.equipo,instancia:a.instancia,estado:'deshabilitado',
 retiro_metadata:{version:1,sucursal:a.sucursal,equipo:a.equipo,instancia:a.instancia,orden:req.orden,secuencia:1,accion:'desinstalar',hidden:'never'}}]]);},
 authorizeAdmin:async()=>false,requestRetirement:async()=>null,confirm:async()=>false});
 const result=await bridge.batch([a,b]);assert.equal(calls,1);
 const resultA=result.get(a.sucursal);assert.equal(resultA.estado,'deshabilitado');
 assert.equal(verifyLifecycleCommand(resultA.retiro,{scope:a,publicKey,now}),true);
 assert.equal(verifyLifecycleCommand(resultA.retiro,{scope:b,publicKey,now}),false);
 assert.equal(JSON.stringify(resultA).includes('hidden'),false);assert.equal(JSON.stringify(resultA).includes(a.token),false);
 assert.equal(result.get(b.sucursal).estado,'titular');assert.equal(result.get(b.sucursal).retiro,undefined);
});
test('admin exact scope and confirmation; no request if permission denied',async()=>{
 let count=0;
 const bridge=createRetirementBridge({privateKey,control:async()=>new Map(),
 authorizeAdmin:async(actor,r)=>actor===id(99)&&r.sucursal===a.sucursal&&r.equipo===a.equipo,
 requestRetirement:async r=>{count++;assert.equal(r.actor,id(99));return {...r,secuencia:1,estado:'solicitado'};},confirm:async()=>true});
 assert.equal(await bridge.admin(id(98),req),null);
 assert.equal(await bridge.admin(id(99),{...req,equipo:b.equipo}),null);
 assert.equal(await bridge.admin(id(99),{...req,confirmar:false}),null);
 assert.equal(count,0);
 assert.equal((await bridge.admin(id(99),req)).equipo,a.equipo);assert.equal(count,1);
 assert.equal(await bridge.acknowledge({...req,token:a.token,secuencia:1,estado:'retirado_confirmado'}),true);
});
test('global OFF still delivers scoped retirement, never business permission',async()=>{
 const bridge=createRetirementBridge({privateKey,now:()=>now,
 control:async()=>new Map([[a.sucursal,{sucursal:a.sucursal,linea:a.linea,equipo:a.equipo,instancia:a.instancia,estado:'deshabilitado',retiro_metadata:{version:1,sucursal:a.sucursal,equipo:a.equipo,instancia:a.instancia,orden:req.orden,secuencia:1,accion:'apagar'}}]]),
 authorizeAdmin:async()=>false,requestRetirement:async()=>null,confirm:async()=>false});
 const out=(await bridge.batch([a])).get(a.sucursal);
 assert.equal(out.estado,'deshabilitado');
 assert.equal(verifyLifecycleCommand(out.retiro,{scope:a,publicKey,now}),true);
});
