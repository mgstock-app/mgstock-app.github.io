import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {EventEmitter} from 'node:events';
import {generateKeyPairSync} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {createWaiQaHttp,createQaHttpRateGate} from './v2-http-qa.mjs';
import {createWaiHttpQaClient} from './v2-http-client-qa.mjs';
import {createQaWaTransport} from './v2-wa-transport.mjs';
import {createCommercialQa} from './v2-comercial-transport.mjs';
const S='gestlok_chat_private',id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),token='a'.repeat(64);
const file=n=>readFile(new URL(n,import.meta.url),'utf8');
test('synthetic full journey: WA fresh input → authenticated bounded HTTP → atomic per-location policy → correct link → one delivery → OFF',async(t)=>{
 const db=new PGlite();let controller;
 try{
  await db.exec('create schema '+S+';create role anon;create role authenticated;');
  for(const t of ['wai_piloto_entorno','wai_piloto_consumo','wai_respaldo_control'])await db.exec('create table '+S+'.'+t+'(id boolean primary key,habilitado boolean); insert into '+S+'.'+t+' values(true,false);');
  await db.exec('create table '+S+'.wai_piloto_ambito_v2(id boolean primary key,hasta timestamptz); insert into '+S+'.wai_piloto_ambito_v2 values(true,null);');
  for(const f of ['wai-v2-relevo-contract.sql','wai-v2-comercial-contract.sql','wai-v2-device-lifecycle-contract.sql','wai-v2-producer-qa-contract.sql'])await db.exec(await file('./'+f));
  const q=async(s,p=[])=> (await db.query(s,p)).rows;
  const val=async(s,p=[])=> (await q(s,p))[0].v;
  const a={sucursal:id(1),linea:id(2),equipo:id(3),instancia:id(4),number:'12025550111',tester:'12025550199'};
  await q('insert into '+S+'.wai_v2_relevo_lineas values($1,$2,true)',[a.sucursal,a.linea]);
  await q('insert into '+S+".wai_v2_relevo_equipos values($1,$2,'pc',encode(sha256(convert_to($3,'UTF8')),'hex'),true,true)",[a.sucursal,a.equipo,token]);
  await q('select '+S+".wai_v2_comercial_config_global(true,clock_timestamp()+interval '1 hour')");
  await q('select '+S+".wai_v2_comercial_config_local($1,$2,$3,true,clock_timestamp()+interval '1 hour')",[a.sucursal,a.linea,a.number]);
  await q('insert into '+S+'.wai_v2_policy_qa_local values($1,$2,true,$3,$4,$5,$6)',[a.sucursal,a.tester,'Hola https://web-qa.example.com','Para realizar tu pedido: https://pedido-qa.example.com','Retira','Publicidad']);
  await q('insert into '+S+'.wai_v2_policy_qa_contacto(sucursal_id) values($1)',[a.sucursal]);
  let m=0,w=Date.now(),network=[],sent=[],received=[],receipts=[];
  const {privateKey}=generateKeyPairSync('ed25519');
  const handle=createWaiQaHttp({privateKey,now:()=>w,rateGate:createQaHttpRateGate({now:()=>w}),authenticateAdmin:async()=>null,authorizeAdmin:async()=>false,
   db:{centralControl:async()=>null,deviceControl:req=>val('select '+S+'.wai_v2_dispositivo_control_lote($1::jsonb) v',[JSON.stringify(req)]),
   operation:async(scope,k,name,data)=>{
    const p=[scope.sucursal,scope.linea,scope.equipo,scope.instancia,scope.generacion,k];
    if(name==='recibir')return val('select '+S+'.wai_v2_producer_qa_recibir($1,$2,$3,$4,$5,$6,$7,$8,$9,to_timestamp($10::double precision/1000)) v',[...p,data.evento,data.contacto,data.texto,data.fecha]);
    return val('select '+S+'.wai_v2_producer_qa_operacion($1,$2,$3,$4,$5,$6,$7,$8::jsonb) v',[...p,name,JSON.stringify(data)]);
   },requestRetirement:async()=>null,confirm:async()=>false}});
  const client=createWaiHttpQaClient({base:'https://qa.invalid/',role:'pc',tokenFor:()=>token,fetchFn:(url,options)=>{network.push(new URL(url).pathname);return handle(new Request(url,options));}});
  const ev=new EventEmitter();
  const ws={isOpen:true},socket={ev,ws,user:{id:a.number+'@s.whatsapp.net'},query:async()=>({tag:'iq',attrs:{type:'result'}}),
   sendMessage:async(jid,data)=>{sent.push({jid,data});return {key:{id:'synthetic-wa-out'}};},end:()=>{ws.isOpen=false;ev.emit('connection.update',{connection:'close'});}};
  const auth={state:{creds:{registered:true}},saveCreds:async()=>{},flush:async()=>{},close:async()=>{}};
  controller=createCommercialQa({enabled:true,qaOnly:true,role:'pc',assignments:[a],authority:client,deadline:w+300000,mono:()=>m,wall:()=>w,timeoutMs:1000,authReady:async()=>true,
   openTransport:async({scope})=>createQaWaTransport({assignment:a,scope,socket,auth,now:()=>w,timeoutMs:100,
    onInbound:async x=>{received.push(await controller.receive(a.sucursal,x));},onDelivery:async x=>{receipts.push(await controller.receipt(a.sucursal,x));}})});
  const wait=async predicate=>{for(let i=0;i<100&&!predicate();i++)await new Promise(r=>setTimeout(r,5));assert.ok(predicate());};
  await controller.tick();
  const incoming={key:{id:'synthetic-wa-msg',fromMe:false,remoteJid:a.tester+'@s.whatsapp.net'},messageTimestamp:Math.floor(Date.now()/1000),message:{conversation:'Hola y el pedido'}};
  ev.emit('messages.upsert',{type:'notify',messages:[incoming,incoming]});assert.equal(received.length,0);
  m+=20000;w+=20000;await controller.tick();await wait(()=>received.length===1);
  assert.equal(received[0].estado,'admitido');assert.equal(sent.length,0);
  m+=20000;w+=20000;await controller.tick();assert.equal(sent.length,1);assert.equal(sent[0].data.text,'Para realizar tu pedido: https://pedido-qa.example.com');
  const receipt={key:{id:'synthetic-wa-out',fromMe:true,remoteJid:a.tester+'@s.whatsapp.net'},update:{status:3}};
  ev.emit('messages.update',[receipt,receipt]);await wait(()=>receipts.length===1);
  assert.equal(receipts[0].estado,'registrado');
  assert.equal(await val('select estado v from '+S+'.wai_v2_comercial_trabajos'),'entregado');
  await q('select '+S+".wai_v2_comercial_config_global(false,null)");
  m+=20000;w+=20000;await controller.tick();const n=network.length;await controller.tick();m+=20000;w+=20000;await controller.tick();
  assert.equal(network.length,n);assert.equal(sent.length,1);assert.equal(ws.isOpen,false);
  assert.ok(client.stats().calls<15);assert.ok(client.stats().bytes<20000);t.diagnostic(JSON.stringify({simulatedSeconds:m/1000,network:client.stats(),paths:network}));
 }finally{await controller?.stop();await db.close();}
});
