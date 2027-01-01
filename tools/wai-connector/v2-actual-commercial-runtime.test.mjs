import test from'node:test';import assert from'node:assert/strict';import{createActualCommercialRoom,createActualCommercialRuntime}from'./v2-actual-commercial-runtime.mjs';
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

const deferred=()=>{let resolve;const promise=new Promise(r=>{resolve=r;});return {promise,resolve};};
async function fastRoom(n=1,{cost=250,sendHook,claimHook,admitHook}={}){
 let clock=0,closed=false,live=true,lease=45000,seq=1000;const a={sucursal:id(n),linea:id(n+1),equipo:id(n+2),instancia:id(n+3),number:'12025550111'},scope={sucursal:a.sucursal,linea:a.linea,equipo:a.equipo,instancia:a.instancia,generacion:id(n+4)};
 const calls=[],sent=[],queue=[],events=new Set();
 const room=createActualCommercialRoom({assignment:a,scope,fence:{check:()=>live&&clock<lease,canSend:ms=>live&&clock+ms<lease},allowed:()=>live,authReady:async()=>true,timeoutMs:1000,
 business:async(s,name,x)=>{assert.deepEqual(s,scope);calls.push(name);clock+=cost;
  if(name==='recibir'){await admitHook?.(x);if(events.has(x.evento))return {estado:'duplicado'};events.add(x.evento);if(x.texto==='humano')return {estado:'humano'};queue.push({estado:'reservado',trabajo_id:id(seq++),reserva:id(seq++),tipo:'pedido',destino:x.contacto,texto:'Enlace local '+n});return {estado:'admitido'};}
  if(name==='tomar'){await claimHook?.();const item=queue.shift();return item?{...item,mas:queue.length>0}:{estado:'sin_trabajo'};}return {estado:'registrado'};
 },openTransport:async({canSend})=>({registered:true,isClosed:()=>closed,probe:async()=>{calls.push('probe');return {ok:true,numero:a.number};},activateReceiver:()=>true,deactivateReceiver:()=>{},close:async()=>{closed=true;return true;},send:async j=>{assert(canSend({scope,...j}));calls.push('send');clock+=cost;await sendHook?.(j);sent.push({dest:j.destino,text:j.texto,at:clock});return {accepted:true};}})});
 async function control(pendiente=false){room.setControl({...scope,estado:'titular',senal:true,pendiente});await room.tick();}
 await room.tick();await control();
 const receive=(i,texto='Hola')=>room.receive({evento:String(i).padStart(64,'0'),contacto:'12025550'+String(200+i),texto,fecha:1700000000000});
 return {room,receive,control,calls,sent,queue,time:()=>clock,expire:()=>{live=false;},short:()=>{lease=clock+8000;}};
}
test('admitted inbound immediately sends five different contacts, no control wait, idle/duplicate/handoff no extra claim; isolated room',async()=>{
 const a=await fastRoom(10),b=await fastRoom(20);
 await Promise.all([1,2,3,4,5].map(i=>a.receive(i)));
 assert.deepEqual(a.sent.map(x=>x.at),[750,1750,2750,3750,4750]);assert.equal(a.time(),5000);
 assert.equal(a.calls.filter(x=>x==='tomar').length,5);assert.equal(a.calls.length,20);
 assert.equal(new Set(a.sent.map(x=>x.dest)).size,5);
 assert.equal((await a.receive(1)).estado,'duplicado');assert.equal((await a.receive(6,'humano')).estado,'humano');
 await a.control();assert.equal(a.calls.filter(x=>x==='tomar').length,5);
 await b.receive(1);assert.equal(b.sent.length,1);assert.equal(b.sent[0].text,'Enlace local 20');assert(a.sent.every(x=>x.text==='Enlace local 10'));
 await a.room.stop();await b.room.stop();
});
test('renewal waits exact in-flight reservation, then blocks new admission until fresh control; no overlapping sends',async()=>{
 const entered=deferred(),release=deferred();
 const a=await fastRoom(10,{sendHook:async()=>{entered.resolve();await release.promise;}});
 const p=a.receive(1);await entered.promise;const probe=a.room.probe(),next=a.receive(2);
 assert.equal(a.calls.includes('probe'),false);release.resolve();
 assert.equal((await p).estado,'admitido');assert.equal((await probe).ping_ok,true);assert.equal(await next,null);
 assert(a.calls.indexOf('resultado')<a.calls.indexOf('probe'));await a.control();
 assert.equal((await a.receive(2)).estado,'admitido');assert.equal(a.sent.length,2);await a.room.stop();
});
test('short lease, lost claim and stop do not send or blindly replay',async()=>{
 const a=await fastRoom(10);a.short();assert.equal((await a.receive(1)).estado,'admitido');assert.equal(a.calls.filter(x=>x==='tomar').length,0);await a.room.stop();
 const entering=deferred(),release=deferred();const b=await fastRoom(20,{claimHook:async()=>{entering.resolve();await release.promise;}});
 const p=b.receive(1);await entering.promise;b.expire();release.resolve();await p;assert.equal(b.sent.length,0);assert.equal(b.calls.filter(x=>x==='tomar').length,1);await b.room.stop();
 const c=await fastRoom(30,{claimHook:async()=>{throw Error('claim uncertain');}});await c.receive(1);assert.equal(c.sent.length,0);assert.equal(c.room.stopped(),true);assert.equal(await c.receive(2),null);assert.equal(c.calls.filter(x=>x==='tomar').length,1);await c.room.stop();
});

test('opt-in authorization window permits existing room past old deadline, without resetting caps or extending lease',async()=>{
 let m=0,w=1700000000000,deadline=w+30000,closed=false,opened=0,calls=0;
 const old=deadline,a={sucursal:id(1),linea:id(2),equipo:id(3),instancia:id(4),number:'12025550111'},window={deadline:()=>deadline,within:()=>w<deadline};
 const runtime=createActualCommercialRuntime({enabled:true,authorized:true,role:'pc',assignments:[a],deadline:old,authorizationWindow:window,mono:()=>m,wall:()=>w,maxCalls:3,timeoutMs:1000,authReady:async()=>true,
 authority:{control:async req=>{calls++;return new Map(req.map(r=>[r.sucursal,{...r,estado:'titular',generacion:id(10),lease_ms:45000,retry_ms:25000,senal:r.accion==='renovar',pendiente:false}]))},operation:async()=>{throw Error('no work')}},
 openTransport:async()=>{opened++;return {registered:true,probe:async()=>({ok:true,numero:a.number}),activateReceiver:()=>true,deactivateReceiver:()=>{},isClosed:()=>closed,close:async()=>{closed=true;return true;},send:async()=>{throw Error('no send')}}}});
 await runtime.tick();assert.equal(opened,1);assert.equal(calls,1);
 // In the real driver only a locally verified, persisted signed envelope
 // changes this window. The independent lease still comes from each control.
 m+=25000;w+=25000;deadline=old+60000;await runtime.tick();assert.equal(calls,2);assert.equal(opened,1);
 m+=25000;w+=25000;assert(w>old);await runtime.tick();assert.equal(calls,3);assert.equal(opened,1);
 m+=25000;w+=25000;await runtime.tick();assert.equal(calls,3);assert.equal(runtime.stats().calls,3);await runtime.stop();assert.equal(closed,true);
});
test('concurrent stop waits the same central control and never releases before drain',async()=>{
 const entered=deferred(),release=deferred();const w=1700000000000,central=id(100),registry=createActualCentralRegistry({central,enabled:true});
 const runtime=createActualCommercialRuntime({enabled:true,authorized:true,role:'central',assignments:[],deadline:w+300000,mono:()=>0,wall:()=>w,timeoutMs:1000,dynamicRegistry:registry,registryViaControl:true,authReady:async()=>true,authority:{control:async()=>{entered.resolve();await release.promise;return {registro:{central,version:1,locales:[]},controles:new Map()};},operation:async()=>{throw Error('no work');}},openTransport:async()=>{throw Error('no transport');}});
 const tick=runtime.tick();await entered.promise;const a=runtime.stop(),b=runtime.stop();assert.equal(a,b);let finished=false;a.then(()=>{finished=true;});await Promise.resolve();assert.equal(finished,false);release.resolve();await Promise.all([a,b,tick]);assert.equal(runtime.stopped(),true);
});
