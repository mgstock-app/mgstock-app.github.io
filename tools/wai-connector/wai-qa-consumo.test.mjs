import test from 'node:test';
import assert from 'node:assert/strict';
import {createCentral} from './central.mjs';
import {createSession,createWaiStartupBufferGuard} from './session.mjs';
import {multiPilotTransport} from './multi-pilot.mjs';
import {createPilotBudget} from './config.mjs';
import {createRemoteStore,useRemoteAuthState as loadRemoteAuthState} from './remote-auth.mjs';
import {makeEventBuffer} from '@whiskeysockets/baileys/lib/Utils/event-buffer.js';
import {EventEmitter} from 'node:events';

const fixtures=[
 {slug:'mi-gusto-munro',line:1,link:'https://tepido.com.ar/pedir?a=Mi-Gusto-Munro&qr=X'},
 {slug:'mi-gusto-torcuato',line:2,link:'https://tepido.com.ar/pedir?a=Mi-Gusto-Don-Torcuato&qr=X'}
];
// Both stores use the real session, buffer, admission, worker, reservation and
// response controllers; only WhatsApp socket and Supabase RPCs are mocked.
// No real messages, credentials, database, traffic, or production switches.
async function runScenario({slug,line:index,link},conservative){
 const start=Date.parse('2026-12-27T16:00:00Z');let t=start,notify,receiver,multi,transportActive=true,closed=0,verified=0,guard,events;
 const line={id:'10000000-0000-4000-8000-00000000000'+index,number:'+549110000000'+index,key:'a'.repeat(64)};
 const customer='+549110000001'+index,jid=customer.slice(1)+'@s.whatsapp.net',jobs=[],sent=[],calls=[],processed=new Set(),ack=[],errors=[];
 let bytes=0;
 const budget=createPilotBudget({now:()=>t,maxCalls:99,maxTotalCalls:99,maxWindowBytes:2*1024*1024,maxTotalBytes:2*1024*1024});
 const rpc=async(name,fn)=>{const ticket=budget.begin();assert.ok(ticket,'presupuesto de 99 + un RPC reservado al corte');calls.push(name);try{const r=await fn();const n=Buffer.byteLength(JSON.stringify(r??null));bytes+=n;budget.finish(ticket,n);return r;}catch(e){errors.push(e);throw e;}};
 const grant=()=>({id:'qa-contact-'+index,tester:customer,creado_at:new Date(start).toISOString(),hora_servidor:new Date(t).toISOString(),vence_at:new Date(start+3600000).toISOString()});
 const central=createCentral({inventory:async(action)=>rpc('inventory',()=>action==='liberar'?{ok:true}:{ok:true,sessions:[line]}),create:l=>createSession({id:l.id,number:l.number,now:()=>t,immediate:true,
  exchange:async report=>rpc('signal+admissions',()=>({habilitada:true,revision:'r',orden:'reconectar',numero:line.number,piloto:report.p_estado==='conectado'?{ensayos:jobs.length?[grant()]:[],hora_servidor:new Date(t).toISOString(),recepcion_entrante:true}:null})),
  transport:async({onEvent})=>{
   notify=onEvent;
   if(conservative){
    // Keep the old worst-case replay intact; count each of the 59 attempts.
    for(let i=0;i<59;i++)await rpc('auth',()=>({ok:true}));
   }else{
    // Identical number of synthetic credential/key operations; use the actual
    // encrypted remote-auth implementation and count every emitted RPC.
    const rows=new Map(),store=createRemoteStore({lineId:l.id,centralKey:'c'.repeat(64),call:(action,args)=>rpc('auth',()=>{
     if(action==='leer')return {ok:true,valores:Object.fromEntries(args.p_claves.filter(k=>rows.has(args.p_tipo+'|'+k)).map(k=>[k,rows.get(args.p_tipo+'|'+k)]))};
     if(action==='guardar'){for(const c of args.p_cambios)rows.set(c.t+'|'+c.k,c.v);return {ok:true};}
     throw Error('unexpected auth action');
    })});
    const auth=await loadRemoteAuthState(store,{batchKeys:true,deps:{initAuthCreds:()=>({counter:-1}),BufferJSON:{replacer:(k,v)=>v,reviver:(k,v)=>v}}});
    for(let i=0;i<29;i++){auth.state.creds.counter=i;await Promise.all([auth.state.keys.set({session:{['qa'+i]:{i}}}),auth.saveCreds()]);}
    assert.equal(rows.size,30);
   }
   multi=multiPilotTransport({active:()=>transportActive,lightweight:true,immediate:true,now:()=>t,initialRevision:'r',socket:{sendMessage:async(n,content)=>{assert.equal(n,jid);sent.push([n,content.text]);return {key:{id:'msg-'+sent.length}};}},
    rpc:async(name,a)=>rpc(name==='gestlok_chat_wai_piloto_motor'?a.p_accion:name,()=>{
     if(name==='gestlok_chat_wai_admitir_entrada')return a.p_jid===jid?grant():null;
     if(name!=='gestlok_chat_wai_piloto_motor')throw Error('RPC no autorizada');
     assert.equal(a.p_piloto,grant().id);
     if(a.p_accion==='control')return {...grant(),siguiente_v2:true};
     if(a.p_accion==='recibir'){assert.equal(a.p_jid,jid);assert.ok(!processed.has(a.p_evento),'no duplicate RPC');processed.add(a.p_evento);jobs.push({id:a.p_evento,jid,texto:a.p_texto==='Hola'?'https://gestlok.com.ar/chat/?s='+slug:link});return {ok:true};}
     if(a.p_accion==='tomar')return jobs.shift()??null;
     if(a.p_accion==='resultado'){ack.push(a.p_mensaje);return {ok:true};}
     throw Error('unexpected pilot action '+a.p_accion);
    })});
   const wire=new EventEmitter();events=makeEventBuffer({trace(){},debug(){},warn(){}});const scheduled=new Map();let next=0,ready=false,delivery=Promise.resolve();
   guard=createWaiStartupBufferGuard({enabled:true,events,wire,active:()=>transportActive&&ready,schedule:fn=>{scheduled.set(++next,fn);return next;},cancel:id=>scheduled.delete(id)});
   events.on('messages.upsert',e=>{delivery=delivery.then(()=>multi.receive(e));});
   events.buffer();
   receiver=async event=>{events.emit('messages.upsert',event);await delivery;};
   return {verify:async()=>{verified++;return true;},close:async()=>{closed++;transportActive=false;guard.stop();events.destroy();multi.reset();},pilotTick:async(rev,snapshot)=>{ready=await multi.tick(rev,snapshot??null);guard.ready(ready);for(const [id,fn] of [...scheduled]){scheduled.delete(id);fn();}await delivery;},idle:()=>multi.idle()};
  }})});
 const settle=()=>new Promise(r=>setImmediate(r));
 try{
  await central.tick();guard.open();notify({type:'open',number:line.number});await settle();
  for(let i=1;i<=9;i++){t=start+i*25000;await central.tick();await settle();}
  t=start+240000;
  const message=(id,txt,extra={})=>({type:'notify',messages:[{key:{remoteJid:jid,id,fromMe:false},message:{conversation:txt},messageTimestamp:Math.floor(t/1000),...extra}]});
  await receiver(message('hola','Hola'));await settle();
  t=start+245000;await receiver(message('pedido','Quiero hacer un pedido'));await settle();
  // The replay must never consume more RPCs or generate another response.
  const before=calls.length;
  await receiver({...message('hola','Hola'),type:'append'});await receiver(message('pedido','Quiero hacer un pedido'));await settle();
  assert.equal(calls.length,before,'duplicate events must not consume RPCs');
  assert.deepEqual(sent,[[jid,'https://gestlok.com.ar/chat/?s='+slug],[jid,link]]);
  assert.deepEqual(ack,['hola','pedido']);assert.equal(verified,10);
  assert.equal(calls.filter(n=>n==='gestlok_chat_wai_ensayos_autorizados').length,0);assert.equal(calls.filter(n=>n==='tomar_accion').length,0);
  t=start+275000;await central.tick();await settle();
  assert.equal(budget.reason(),null);assert.deepEqual(errors,[]);
 }finally{await central.close();}
 assert.equal(closed,1);assert.equal(budget.reason(),null);
 assert.equal(calls.filter(n=>n==='auth').length,conservative?59:30);
 assert.ok(calls.length<=(conservative?92:63),'total including clean shutdown: '+calls.length);
 console.log('QA '+slug+' '+(conservative?'conservador':'auth agrupada')+': '+calls.length+' RPC, '+bytes+' bytes de respuesta simulada, margen '+(100-calls.length)+', cierre incluido.');
}
for(const f of fixtures){
 test('QA aislada '+f.slug+' · 59 RPC de arranque conservadoras',()=>runScenario(f,true));
 test('QA aislada '+f.slug+' · autenticación agrupada y dos respuestas',()=>runScenario(f,false));
}
