import test from 'node:test';
import assert from 'node:assert/strict';
import {createCentral} from './central.mjs';
import {createSession} from './session.mjs';
import {multiPilotTransport} from './multi-pilot.mjs';
import {createPilotBudget} from './config.mjs';

test('QA 27/12: 59 operaciones de arranque, saludo y pedido en minuto cuatro, presupuesto 100',async()=>{
 const start=Date.parse('2026-12-27T16:00:00Z');let t=start,notify,receiver,multi,transportActive=true;
 const line={id:'10000000-0000-4000-8000-000000000001',number:'+5491100000001',key:'a'.repeat(64)};
 const customer='+5491100000011',jid=customer.slice(1)+'@s.whatsapp.net',jobs=[],sent=[],calls=[];
 const budget=createPilotBudget({now:()=>t,maxCalls:100,maxTotalCalls:100,maxWindowBytes:2*1024*1024,maxTotalBytes:2*1024*1024});
 const rpc=(name,fn)=>{const ticket=budget.begin();assert.ok(ticket,'el presupuesto debe alcanzar para la prueba real');calls.push(name);const r=fn();budget.finish(ticket,JSON.stringify(r??null).length);return r;};
 const grant=()=>({id:'qa-contact',tester:customer,creado_at:new Date(start).toISOString(),hora_servidor:new Date(t).toISOString(),vence_at:new Date(start+3600000).toISOString()});
 const central=createCentral({inventory:async(action)=>rpc('inventory',()=>action==='liberar'?{ok:true}:{ok:true,sessions:[line]}),create:l=>createSession({id:l.id,number:l.number,now:()=>t,immediate:true,
  exchange:async report=>rpc('signal+admissions',()=>({habilitada:true,revision:'r',orden:'reconectar',numero:line.number,piloto:report.p_estado==='conectado'?{ensayos:jobs.length?[grant()]:[],recepcion_entrante:true}:null})),
  transport:async({onEvent})=>{
   notify=onEvent;
   // Conservative replay of the exact measured startup query count in the prior failed trial.
   for(let i=0;i<59;i++)rpc('auth',()=>({ok:true}));
   multi=multiPilotTransport({active:()=>transportActive,lightweight:true,immediate:true,now:()=>t,initialRevision:'r',socket:{sendMessage:async(n,content)=>{sent.push([n,content.text]);return {key:{id:'msg-'+sent.length}};}},
   rpc:async(name,a)=>rpc(name==='gestlok_chat_wai_piloto_motor'?a.p_accion:name,()=>{
    if(name==='gestlok_chat_wai_admitir_entrada')return grant();
    if(name!=='gestlok_chat_wai_piloto_motor')throw Error('consulta de inventario separada no permitida');
    if(a.p_accion==='control')return {...grant(),siguiente_v2:true};
    if(a.p_accion==='recibir'){jobs.push({id:a.p_evento,jid,texto:a.p_texto==='Hola'?'https://gestlok.com.ar/chat/?s=mi-gusto-torcuato':'https://tepido.com.ar/pedir?a=Mi-Gusto-Don-Torcuato&qr=X'});return {ok:true};}
    if(a.p_accion==='tomar')return jobs.shift()??null;
    if(a.p_accion==='resultado')return {ok:true};
    return null;
   })});
   receiver=event=>multi.receive(event);
   return {verify:async()=>true,close:async()=>{transportActive=false;multi.reset();},pilotTick:(rev,snapshot)=>multi.tick(rev,snapshot??null),idle:()=>multi.idle()};
  }})});
 await central.tick();notify({type:'open',number:line.number});await new Promise(r=>setImmediate(r));
 for(let i=1;i<=9;i++){t=start+i*25000;await central.tick();await new Promise(r=>setImmediate(r));}
 t=start+240000;
 const message=(id,txt)=>({type:'notify',messages:[{key:{remoteJid:jid,id,fromMe:false},message:{conversation:txt},messageTimestamp:Math.floor(t/1000)}]});
 await receiver(message('hola','Hola'));await new Promise(r=>setImmediate(r));
 t=start+245000;await receiver(message('pedido','Quiero hacer un pedido'));await new Promise(r=>setImmediate(r));
 assert.deepEqual(sent,[[jid,'https://gestlok.com.ar/chat/?s=mi-gusto-torcuato'],[jid,'https://tepido.com.ar/pedir?a=Mi-Gusto-Don-Torcuato&qr=X']]);
 assert.equal(calls.filter(n=>n==='gestlok_chat_wai_ensayos_autorizados').length,0);assert.equal(calls.filter(n=>n==='tomar_accion').length,0);
 t=start+275000;await central.tick();await new Promise(r=>setImmediate(r));
 assert.ok(calls.length<100,`total ${calls.length}`);
 assert.equal(budget.reason(),null);console.log('QA: '+calls.length+' llamadas con arranque conservador de 59 y ambos mensajes. Sin reintentos ni polling por contacto.');
 await central.close();
});
