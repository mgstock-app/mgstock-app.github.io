import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign} from 'node:crypto';
import {createCommercialQa} from './v2-comercial-transport.mjs';
import {createDeviceLifecycle,lifecycleSigningBytes} from './v2-device-lifecycle.mjs';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const A={sucursal:id(1),linea:id(2),equipo:id(3),instancia:id(4),number:'12025550111',tester:'12025550199'};
const B={sucursal:id(11),linea:id(12),equipo:id(13),instancia:id(14),number:'12025550121',tester:'12025550198'};
const {publicKey,privateKey}=generateKeyPairSync('ed25519');
test('signed revoke closes exact PC and persists no requests after restart; other local continues',async()=>{
 let m=0,w=1700000000000,retire=false,calls=[],closed=[],uninstalled=[];
 const states=new Map([[A.sucursal,{estado:'activo',secuencia:0,orden:null}],[B.sucursal,{estado:'activo',secuencia:0,orden:null}]]);
 function order(r){
  const x={version:1,sucursal:r.sucursal,equipo:r.equipo,instancia:r.instancia,orden:id(999),secuencia:1,accion:'desinstalar',emitida:w,vence:w+120000};
  return {...x,firma:sign(null,lifecycleSigningBytes(x),privateKey).toString('base64url')};
 }
 const authority={control:async req=>{
  calls.push(req.map(x=>x.sucursal));return new Map(req.map(r=>[r.sucursal,retire&&r.sucursal===A.sucursal?
   {...r,estado:'deshabilitado',retiro:order(r)}:{...r,estado:r.accion==='liberar'?'liberado':'titular',
   generacion:id(r.sucursal===A.sucursal?50:51),senal:r.accion==='renovar',pendiente:false,lease_ms:45000,retry_ms:25000}]));
 },operation:async()=>{throw Error('unexpected business');}};
 const build=(role,assignments)=>createCommercialQa({enabled:true,qaOnly:true,role,assignments,authority,deadline:w+300000,mono:()=>m,wall:()=>w,timeoutMs:1000,authReady:async()=>true,
  deviceLifecycleFactory:({assignment,stopMotor})=>createDeviceLifecycle({scope:assignment,publicKey,now:()=>w,load:async()=>states.get(assignment.sucursal),
   save:async s=>states.set(assignment.sucursal,{...s}),stopMotor,localUninstall:async()=>{uninstalled.push(assignment.sucursal);return true;}}),
  openTransport:async({assignment})=>{let done=false;return {registered:true,isClosed:()=>done,probe:async()=>({ok:!done,numero:assignment.number}),
   close:async()=>{done=true;closed.push(assignment.sucursal);},send:async()=>{throw Error('unexpected send');}};}});
 // Two independent branch assignments are synthetic; no real WhatsApp or uninstaller.
 const pc=build('pc',[A]);const other=build('pc',[B]);await pc.tick();await other.tick();
 retire=true;m+=20000;w+=20000;await pc.tick();await other.tick();
 assert.equal(pc.state()[0].blocked,true);assert.equal(states.get(A.sucursal).estado,'retirado');
 assert.deepEqual(uninstalled,[A.sucursal]);assert.ok(closed.includes(A.sucursal));
 assert.equal(other.state()[0].titular,true);
 const prior=calls.length;m+=20000;w+=20000;await pc.tick();assert.equal(calls.length,prior);
 await pc.stop();const restarted=build('pc',[A]);await restarted.tick();assert.equal(restarted.state()[0].blocked,true);
 assert.equal(calls.length,prior,'persisted OFF must not contact server on restart');
 await restarted.stop();await other.stop();
});
