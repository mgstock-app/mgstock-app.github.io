import test from'node:test';import assert from'node:assert/strict';import{createActualCommercialRuntime}from'./v2-actual-commercial-runtime.mjs';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
test('actual commercial runtime: off is zero, multiple direct contacts, exact reservation and early receipt, no legacy calls',async()=>{let m=0,w=1700000000000,calls=[],closed=false,sends=0,room;
 const a={sucursal:id(1),linea:id(2),equipo:id(3),instancia:id(4),number:'12025550111'};const dest='12025550199';const off=createActualCommercialRuntime({enabled:false});assert.equal(off.start(),false);assert.equal(off.stats().calls,0);
 room=createActualCommercialRuntime({enabled:true,authorized:true,role:'pc',assignments:[a],deadline:w+86400000,mono:()=>m,wall:()=>w,timeoutMs:1000,authReady:async()=>true,
 authority:{control:async req=>{calls.push('control');return new Map(req.map(r=>[r.sucursal,{...r,estado:r.accion==='liberar'?'liberado':'titular',generacion:id(10),lease_ms:45000,retry_ms:25000,senal:r.accion==='renovar',pendiente:r.accion==='renovar'&&sends===0}]));},operation:async(_,name)=>{calls.push(name);if(name==='tomar')return{estado:'reservado',trabajo_id:id(20),reserva:id(21),tipo:'pedido',destino:dest,texto:'Pedido real configurado'};if(name==='recibir')return{estado:'admitido'};return{estado:'registrado'};}},
 openTransport:async({scope,canSend})=>({registered:true,probe:async()=>({ok:true,numero:a.number}),activateReceiver:()=>true,deactivateReceiver:()=>{},isClosed:()=>closed,close:async()=>{closed=true;return true;},send:async j=>{assert.equal(canSend({scope,...j,destino:'12025550200'}),false);assert.equal(canSend({scope,...j}),true);sends++;await room.receipt(a.sucursal,{trabajo_id:j.trabajo_id,reserva:j.reserva});return{accepted:true}}})});
 await room.tick();m+=25000;w+=25000;await room.tick();assert.equal(sends,1);assert(calls.indexOf('resultado')<calls.indexOf('entrega'));assert.equal(calls.filter(x=>x==='entrega').length,1);
 assert.equal((await room.receive(a.sucursal,{evento:'a'.repeat(64),contacto:dest,texto:'Hola',fecha:w})).estado,'admitido');assert.equal((await room.receive(a.sucursal,{evento:'b'.repeat(64),contacto:'12025550200',texto:'Hola',fecha:w})).estado,'admitido');assert.equal(await room.receive(a.sucursal,{evento:'b'.repeat(64),contacto:a.number,texto:'Hola',fecha:w}),null);
 await room.stop();const n=calls.length;await room.tick();assert.equal(calls.length,n);assert.equal(closed,true);
});

import {createActualCentralRegistry} from './v2-actual-central-registry.mjs';
test('commercial central paces roster to first lease, never trips 3-second gateway or persists transient OFF',async()=>{
 let m=0,w=1700000000000,previous=-Infinity,calls=[],denies=0,opened=0;const version=1;
 const central=id(90),a={sucursal:id(91),linea:id(92),equipo:id(93),instancia:id(94),number:'12025550111',autorizada:true,revocada:false,revision:1},registry=createActualCentralRegistry({central,enabled:true});
 const runtime=createActualCommercialRuntime({enabled:true,authorized:true,role:'central',assignments:[],deadline:w+300000,mono:()=>m,wall:()=>w,timeoutMs:1000,dynamicRegistry:registry,registryViaControl:true,authReady:async()=>true,
  deviceLifecycleFactory:()=>({initialize:async()=>true,canStart:()=>true,deny:async()=>{denies++},apply:async()=>{},finishPending:async()=>{}}),
  authority:{control:async(req,{registryVersion})=>{assert(m-previous>=3000,'gateway 429');previous=m;calls.push(req.length);if(calls.length===3)return null;
   return {registro:registryVersion===version?{central,version,sin_cambios:true}:{central,version,locales:[a]},controles:new Map(req.map(r=>[r.sucursal,{...r,estado:'titular',generacion:id(95),lease_ms:45000,retry_ms:25000,senal:false,pendiente:false}]))};},operation:async()=>{throw Error('no work')}},
  openTransport:async()=>{opened++;let closed=false;return {registered:true,probe:async()=>({ok:true,numero:a.number}),isClosed:()=>closed,close:async()=>{closed=true;return true;},send:async()=>{throw Error('no send')}}}});
 await runtime.tick();assert.deepEqual(calls,[0]);m=1000;w+=1000;await runtime.tick();assert.deepEqual(calls,[0]);
 m=4000;w+=3000;await runtime.tick();assert.deepEqual(calls,[0,1]);assert.equal(opened,1);
 m+=25000;w+=25000;await runtime.tick();assert.deepEqual(calls,[0,1,1]);assert.equal(denies,0);await runtime.stop();assert.equal(runtime.stopped(),true);
});

test('actual runtime transmits media job tipo even without interaction; publicity and category remain distinct',async()=>{
 for(const tipo of ['texto','publicidad']){
  let m=0,w=1700000000000,closed=false,sends=0;
  const a={sucursal:id(1),linea:id(2),equipo:id(3),instancia:id(4),number:'12025550111'};
  const media=tipo==='texto'?{kind:'carta',sucursal:a.sucursal,url:'https://gestlok.com.ar/chat/carta-wai/almuerzos.jpg',bytes:275482,caption:'Carta'}:{url:'https://vgsepaaewbctjsjcpeta.supabase.co/storage/v1/object/public/gestlok-chat-cartas/'+a.sucursal+'/'+id(5)+'.jpg',bytes:4,caption:'Promo'};
  const room=createActualCommercialRuntime({enabled:true,authorized:true,role:'pc',assignments:[a],deadline:w+60000,mono:()=>m,wall:()=>w,timeoutMs:1000,authReady:async()=>true,
   authority:{control:async req=>new Map(req.map(r=>[r.sucursal,{...r,estado:r.accion==='liberar'?'liberado':'titular',generacion:id(10),lease_ms:45000,retry_ms:25000,senal:r.accion==='renovar',pendiente:r.accion==='renovar'&&sends===0}])),operation:async(_,name)=>name==='tomar'?{estado:'reservado',trabajo_id:id(20),reserva:id(21),tipo,destino:'12025550199',texto:'Texto',media}:{estado:'registrado'}},
   openTransport:async({scope,canSend})=>({registered:true,probe:async()=>({ok:true,numero:a.number}),activateReceiver:()=>true,deactivateReceiver:()=>{},isClosed:()=>closed,close:async()=>{closed=true;return true;},send:async j=>{assert(canSend({scope,...j}));assert.equal(j.tipo,tipo);assert.deepEqual(j.media,media);assert.equal(j.interaccion,undefined);sends++;return{accepted:true}}})});
  await room.tick();m+=25000;w+=25000;await room.tick();assert.equal(sends,1);await room.stop();
 }
});
