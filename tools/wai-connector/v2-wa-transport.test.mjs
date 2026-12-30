import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {normalizeQaInbound,createQaWaTransport} from './v2-wa-transport.mjs';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),now=1700000000000;
const assignment={number:'12025550111',tester:'12025550199'};
const scope={sucursal:id(1),linea:id(2)};
const msg=(extra={})=>({key:{id:'test-message',fromMe:false,remoteJid:assignment.tester+'@s.whatsapp.net'},messageTimestamp:now/1000,message:{conversation:'Hola'},...extra});
test('fresh exact tester only; rejects own account, history and groups; supports safe LID alternate',()=>{
 const run=m=>normalizeQaInbound({message:m,scope,expected:assignment.number,tester:assignment.tester,now});
 assert.ok(run(msg()).evento);assert.equal(run(msg()).texto,'Hola');
 assert.equal(run(msg({messageTimestamp:now/1000-1000})),null);
 for(const key of [{id:'x',fromMe:true,remoteJid:assignment.tester+'@s.whatsapp.net'},{id:'x',fromMe:false,remoteJid:'12025550000@g.us'},
 {id:'x',fromMe:false,remoteJid:assignment.number+'@s.whatsapp.net'},{id:'x',fromMe:false,remoteJid:'12345@lid'}])assert.equal(run(msg({key})),null);
 assert.equal(run(msg({key:{id:'test-message',fromMe:false,remoteJid:'12345@lid',remoteJidAlt:assignment.tester+'@s.whatsapp.net'}})).evento,run(msg()).evento);
});
test('buffered fresh upsert admitted after verified receiver, one send, one delivery, confirmed close',async()=>{
 let flushes=0,closed=0,sent=[],inbound=[],delivery=[],buffer=true;
 const ev=new EventEmitter();ev.isBuffering=()=>buffer;ev.flush=()=>{buffer=false;flushes++;ev.emit('messages.upsert',{type:'notify',messages:[msg(),msg()]});};
 const socket={ev,user:{id:assignment.number+'@s.whatsapp.net'},ws:{isOpen:true},query:async()=>({tag:'iq',attrs:{type:'result'}}),
 sendMessage:async(jid,data)=>{sent.push({jid,data});return {key:{id:'out-1'}};},end:()=>{socket.ws.isOpen=false;ev.emit('connection.update',{connection:'close'});}};
 const auth={state:{creds:{registered:true}},saveCreds:async()=>{},flush:async()=>{},close:async()=>{closed++;}};
 const t=await createQaWaTransport({assignment,scope,socket,auth,now:()=>now,timeoutMs:50,onInbound:async x=>inbound.push(x),onDelivery:async x=>delivery.push(x)});
 ev.emit('messages.upsert',{type:'notify',messages:[msg()]});await new Promise(r=>setImmediate(r));assert.equal(inbound.length,0);
 assert.equal((await t.probe()).ok,true);assert.equal(t.activateReceiver(),true);await new Promise(r=>setImmediate(r));
 assert.equal(flushes,1);assert.equal(inbound.length,1);
 const data={destino:assignment.tester,texto:'Prueba',trabajo_id:id(20),reserva:id(21)};
 assert.equal((await t.send({...data,destino:'12025550000'})).accepted,false);
 assert.equal((await t.send(data)).accepted,true);assert.equal(sent.length,1);
 const receipt={key:{id:'out-1',fromMe:true,remoteJid:assignment.tester+'@s.whatsapp.net'},update:{status:3}};
 ev.emit('messages.update',[receipt,receipt]);await new Promise(r=>setImmediate(r));assert.equal(delivery.length,1);
 assert.equal(await t.close(),true);assert.equal(t.isClosed(),true);assert.equal(closed,1);
 assert.equal((await t.send(data)).accepted,false);
});
import {createCommercialQa} from './v2-comercial-transport.mjs';
test('full synthetic supervisor -> WA buffered input -> one authority admission, OFF no more calls',async()=>{
 let m=0,w=now,calls=[],opens=0,inbound=0;const ev=new EventEmitter();
 const a={...assignment,...scope,equipo:id(3),instancia:id(4)};let controller;
 const socket={ev,user:{id:assignment.number+'@s.whatsapp.net'},ws:{isOpen:true},query:async()=>({tag:'iq',attrs:{type:'result'}}),
 sendMessage:async()=>{throw Error('no jobs');},end:()=>{socket.ws.isOpen=false;ev.emit('connection.update',{connection:'close'});}};
 const auth={state:{creds:{registered:true}},saveCreds:async()=>{},flush:async()=>{},close:async()=>{}};
 controller=createCommercialQa({enabled:true,qaOnly:true,role:'pc',assignments:[a],deadline:w+300000,mono:()=>m,wall:()=>w,timeoutMs:1000,authReady:async()=>true,
 authority:{control:async req=>{calls.push('control');return new Map(req.map(r=>[r.sucursal,{...r,estado:r.accion==='liberar'?'liberado':'titular',generacion:id(10),
 lease_ms:45000,retry_ms:25000,senal:r.accion==='renovar',pendiente:false}]));},operation:async(_,name,data)=>{calls.push(name);assert.equal(name,'recibir');assert.ok(data.evento);assert.equal(data.texto,'Hola');return {estado:'admitido'};}},
 openTransport:async({scope})=>{opens++;return createQaWaTransport({assignment:a,scope,socket,auth,now:()=>w,timeoutMs:50,
 onInbound:async x=>{inbound++;await controller.receive(a.sucursal,x);}});}});
 await controller.tick();assert.equal(opens,1);ev.emit('messages.upsert',{type:'notify',messages:[msg(),msg()]});
 assert.equal(inbound,0);m+=20000;w+=20000;await controller.tick();await new Promise(r=>setImmediate(r));
 assert.equal(inbound,1);assert.equal(calls.filter(x=>x==='recibir').length,1);
 await controller.stop();const n=calls.length;ev.emit('messages.upsert',{type:'notify',messages:[msg()]});
 await controller.tick();assert.equal(calls.length,n);
});
