import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {localEncryptedAuth} from './v2-auth.mjs';
import {createFreshEngine} from './v2-engine.mjs';
import {checkQa} from './v2-run.mjs';
import {TEST_URL,PROD_URL} from './config.mjs';
import {BufferJSON,initAuthCreds,proto} from '@whiskeysockets/baileys';
import {makeEventBuffer} from '@whiskeysockets/baileys/lib/Utils/event-buffer.js';
const deps={BufferJSON,initAuthCreds,proto};
test('new auth uses encrypted local data, restores Baileys key types, rejects another process and tampering',async()=>{
 const path=await mkdtemp(join(tmpdir(),'wai-v2-auth-'));
 try{
  const dir=join(path,'session'),context='prueba:synthetic';
  const a=await localEncryptedAuth({directory:dir,context,deps});
  a.state.creds.me={id:'test-marker-never-plaintext'};
  await Promise.all([a.state.keys.set({'session':{'synthetic-id':Buffer.from('secret-example')}}),a.saveCreds()]);
  await assert.rejects(localEncryptedAuth({directory:dir,context,deps}),/EEXIST/);
  await a.close();
  const raw=await readFile(join(dir,'session.enc'));assert.ok(!raw.includes(Buffer.from('test-marker-never-plaintext'))&&!raw.includes(Buffer.from('secret-example')));
  await assert.rejects(localEncryptedAuth({directory:dir,context:'wrong-branch',deps}));
  const b=await localEncryptedAuth({directory:dir,context,deps});
  assert.equal(b.state.creds.me.id,'test-marker-never-plaintext');
  assert.deepEqual((await b.state.keys.get('session',['synthetic-id']))['synthetic-id'],Buffer.from('secret-example'));
  await b.state.keys.set({'session':{'synthetic-id':null}});await b.close();
  const changed=await readFile(join(dir,'session.enc'));changed[changed.length-1]^=1;await writeFile(join(dir,'session.enc'),changed);
  await assert.rejects(localEncryptedAuth({directory:dir,context,deps}));
 }finally{await rm(path,{recursive:true,force:true});}
});
const line='11111111-1111-4111-8111-111111111111',rev='22222222-2222-4222-8222-222222222222';
const number='+12025550111',client='+12025550112',jid=client.slice(1)+'@s.whatsapp.net';
const settle=async predicate=>{for(let i=0;i<100;i++){if(predicate())return;await new Promise(r=>setImmediate(r));}assert.fail('QA state not reached');};
function harness({branch='munro',allow=true,extra=false,onlyTester=false}={}){
 let now=Date.now(),granted=allow,wrong=extra,verified=true,reception=true,closed=0,openCount=0,authCalls=0;
 const start=now,calls=[],sent=[],received=[],events=[],jobs=[],seen=new Set(),receipts=[],stages=[],mediaLoads=[];
 const grant={id:'synthetic-contact',tester:client,creado_at:new Date(start-120000).toISOString(),vence_at:new Date(start+3600000).toISOString()};
 const auth={state:{creds:{}},saveCreds:async()=>{authCalls++;},flush:async()=>{},close:async()=>{}};
 const make=()=>{const ev=makeEventBuffer({trace(){},debug(){},warn(){}});events.push(ev);openCount++;return {ev,user:{id:number.slice(1)+'@s.whatsapp.net'},ws:{isOpen:true},query:async()=>verified?{tag:'iq',attrs:{type:'result'}}:null,end(){this.ws.isOpen=false;ev.destroy();closed++;},sendMessage:async(j,content)=>{sent.push([j,content.image?'<imagen>':content.text]);return {key:{id:'wa'+sent.length}};}}};
 const link='https://gestlok.com.ar/chat/?s=mi-gusto-'+branch,order='https://tepido.com.ar/pedir?a=Mi-Gusto-'+(branch==='munro'?'Munro':'Don-Torcuato')+'&qr=X';
 const engine=createFreshEngine({lineId:line,number,allowedTester:onlyTester?client:null,deadline:start+300000,now:()=>now,auth,menuImage:async url=>{mediaLoads.push(url);return {image:Buffer.from([255,216,255,217]),mimetype:'image/jpeg'};},report:s=>stages.push(s),openSocket:async()=>make(),
 lease:async()=>{calls.push('lease');return granted?{ok:true,lease_seconds:45,sessions:[{id:line,number},...(wrong?[{id:'other',number}]:[])]}:null;},
 signal:async args=>{calls.push('signal');assert.notEqual(args.p_qr,'secret-never-logged');return {habilitada:true,numero:number,revision:rev,piloto:args.p_estado==='conectado'?{ensayos:jobs.length?[grant]:[],recepcion_entrante:reception,hora_servidor:new Date(now).toISOString()}:null};},
 rpc:async(name,a)=>{
  calls.push(name+':'+(a.p_accion||''));
  assert.equal(a.p_revision,rev);
  if(name==='gestlok_chat_wai_admitir_entrada')return grant;
  assert.equal(name,'gestlok_chat_wai_piloto_motor');assert.equal(a.p_piloto,grant.id);
  if(a.p_accion==='control')return {...grant,hora_servidor:new Date(now).toISOString(),siguiente_v2:true};
  if(a.p_accion==='recibir'){if(!seen.has(a.p_evento)){seen.add(a.p_evento);received.push(a.p_texto);jobs.push({id:a.p_evento,jid,texto:a.p_texto==='Hola'?link:order});}return {ok:true};}
  if(a.p_accion==='tomar')return jobs.shift()??null;
  if(a.p_accion==='resultado')return {ok:true};
  if(a.p_accion==='entrega'){receipts.push(a.p_evento);return {ok:true};}
  return null;
 }});
 const message=(id,txt='Hola',timestamp=now,key={remoteJid:jid,fromMe:false})=>({key:{...key,id},message:{conversation:txt},messageTimestamp:Math.floor(timestamp/1000)});
 return {engine,auth,events,calls,sent,received,receipts,stages,mediaLoads,link,order,jobs,grant,message,advance:ms=>now+=ms,deny:()=>granted=false,noPing:()=>verified=false,counters:()=>({openCount,closed,authCalls})};
}
for(const branch of ['munro','torcuato'])test('fresh engine: '+branch+' real Baileys event buffer, incoming, links, duplicate suppression and manual notice, no remote auth',async()=>{
 const h=harness({branch});try{
  await h.engine.tick();const ev=h.events[0];assert.ok(ev);assert.equal(h.sent.length,0);
  ev.emit('creds.update',{});
  ev.buffer();ev.emit('messages.upsert',{type:'notify',messages:[h.message('hello')]});
  assert.equal(h.received.length,0);
  ev.emit('connection.update',{connection:'open'});await settle(()=>h.sent.length===1);
  assert.deepEqual(h.received,['Hola']);assert.deepEqual(h.sent[0],[jid,h.link]);await settle(()=>h.engine.idle());
  ev.emit('messages.update',[{key:{id:'wa1',remoteJid:jid,fromMe:true},update:{status:3}}]);await settle(()=>h.receipts.includes('wa1'));
  // Independent idle heartbeats yield no per-contact or auth queries.
  await settle(()=>h.engine.idle());const before=h.calls.length;
  for(let i=0;i<10;i++){h.advance(25000);await h.engine.tick();}
  assert.equal(h.calls.length-before,20);
  ev.emit('messages.upsert',{type:'notify',messages:[h.message('order','Quiero hacer un pedido')]});await settle(()=>h.sent.length===2);
  assert.equal(h.sent[1][1],h.order);await settle(()=>h.engine.idle());
  ev.emit('messages.upsert',{type:'append',messages:[h.message('order','Quiero hacer un pedido'),h.message('old','Hola',Date.now()-600000),h.message('group','Hola',Date.now(),{remoteJid:'123@g.us',fromMe:false})]});
  await settle(()=>h.engine.idle());assert.equal(h.received.length,2);
  h.jobs.push({id:'manual',jid,texto:'Aviso Retira ficticio'});await h.engine.tick();await settle(()=>h.sent.length===3);assert.equal(h.sent[2][1],'Aviso Retira ficticio');
  assert.equal(h.calls.filter(c=>/auth|respaldo|agenda|voto|tomar_accion/.test(c)).length,0);assert.ok(h.calls.length<60);
  console.log(branch+' RPC simuladas: '+h.calls.length+'; autenticación Supabase: 0');
 }finally{await h.engine.stop();}
});
test('deny lease, wrong/multiple lines and failed ping stop, no customer sends',async()=>{
 for(const h of [harness({allow:false}),harness({extra:true})]){await h.engine.tick();await h.engine.stop();assert.equal(h.counters().openCount,0);assert.equal(h.sent.length,0);}
 const h=harness();await h.engine.tick();h.events[0].emit('connection.update',{connection:'open'});await settle(()=>h.engine.active());await settle(()=>h.engine.idle());h.noPing();await h.engine.tick();await h.engine.stop();assert.equal(h.engine.stopped(),true);assert.equal(h.counters().closed,1);
});
test('expiry closes the engine without a further network request',async()=>{
 const h=harness();await h.engine.tick();const count=h.calls.length;h.advance(300000);await h.engine.tick();await h.engine.stop();assert.equal(h.calls.length,count);assert.equal(h.counters().closed,1);
});
test('explicit QA invocation rejects production, missing authorization and oversized windows',()=>{
 const cfg={entorno:'prueba',url:TEST_URL,central:true,testOnly:true,enableTestMessages:true};
 checkQa(cfg,line,number,5,'--ensayo');
 for(const args of [[{...cfg,entorno:'produccion',url:PROD_URL},line,number,5,'--ensayo'],[cfg,line,number,6,'--ensayo'],[cfg,line,number,5,'--produccion'],[{...cfg,enableTestMessages:false},line,number,5,'--ensayo']])assert.throws(()=>checkQa(...args));
});
test('fresh QR and normal 515 restart reuse only the new local session, then verify number',async()=>{
 const h=harness();try{
  await h.engine.tick();const old=h.events[0];
  old.emit('connection.update',{qr:'synthetic-qr-not-a-real-secret'});await settle(()=>h.stages.includes('qr_nuevo'));await settle(()=>h.engine.idle());
  old.emit('creds.update',{});old.emit('connection.update',{connection:'close',lastDisconnect:{error:{output:{statusCode:515}}}});
  await settle(()=>h.events.length===2);
  const newEv=h.events[1];newEv.emit('connection.update',{connection:'open'});await settle(()=>h.stages.includes('senal_verificada'));
  assert.equal(h.counters().openCount,2);assert.equal(h.counters().closed,1);assert.equal(h.counters().authCalls,1);
  assert.equal(h.calls.filter(c=>/auth|respaldo/.test(c)).length,0);
 }finally{await h.engine.stop();}
});
test('multiple key batches stay local and durable without remote operations',async()=>{
 const path=await mkdtemp(join(tmpdir(),'wai-v2-burst-'));try{
  const a=await localEncryptedAuth({directory:path,context:'synthetic-burst',deps});
  await Promise.all(Array.from({length:87},(_,i)=>a.state.keys.set({session:{['k'+i]:Buffer.from('synthetic-'+i)}})));
  await a.close();const b=await localEncryptedAuth({directory:path,context:'synthetic-burst',deps});
  const restored=await b.state.keys.get('session',Array.from({length:87},(_,i)=>'k'+i));
  assert.equal(Object.keys(restored).length,87);assert.equal(restored.k86.toString(),'synthetic-86');await b.close();
 }finally{await rm(path,{recursive:true,force:true});}
});

test('restricted live pilot admits only prior test contact; no customer RPC',async()=>{
 const h=harness({onlyTester:true});try{
  await h.engine.tick();h.events[0].emit('connection.update',{connection:'open'});await settle(()=>h.stages.includes('senal_verificada'));await settle(()=>h.engine.idle());
  const before=h.calls.length;
  h.events[0].emit('messages.upsert',{type:'notify',messages:[h.message('unrelated','Hola',Date.now(),{remoteJid:'12025550199@s.whatsapp.net',fromMe:false})]});
  await settle(()=>h.engine.idle());assert.equal(h.calls.length,before);assert.equal(h.sent.length,0);
  h.events[0].emit('messages.upsert',{type:'notify',messages:[h.message('test')]});await settle(()=>h.sent.length===1);assert.equal(h.sent[0][1],h.link);
 }finally{await h.engine.stop();}
});

test('manual publicity image is loaded only on explicit queued work, then text, without idle media',async()=>{
 const h=harness({onlyTester:true});try{
  await h.engine.tick();h.events[0].emit('connection.update',{connection:'open'});await settle(()=>h.engine.active());await settle(()=>h.engine.idle());
  for(let i=0;i<3;i++){h.advance(25000);await h.engine.tick();}
  assert.equal(h.mediaLoads.length,0);assert.equal(h.sent.length,0);
  h.jobs.push({id:'manual-image',jid,texto:'',imagen_url:'https://example.invalid/publicidad.jpg'},{id:'manual-text',jid,texto:'Publicidad ficticia'});
  await h.engine.tick();await settle(()=>h.sent.length>=1);await settle(()=>h.engine.idle());
  h.advance(25000);await h.engine.tick();await settle(()=>h.sent.length===2);
  assert.deepEqual(h.sent,[[jid,'<imagen>'],[jid,'Publicidad ficticia']]);
  assert.deepEqual(h.mediaLoads,['https://example.invalid/publicidad.jpg']);
  assert.equal(h.calls.filter(c=>/auth|respaldo/.test(c)).length,0);
 }finally{await h.engine.stop();}
});

test('a suspended process loses the local lease before its next server request and cannot dispatch',async()=>{
 const h=harness({onlyTester:true});
 try{
  await h.engine.tick();h.events[0].emit('connection.update',{connection:'open'});
  await settle(()=>h.engine.active());await settle(()=>h.engine.idle());
  const before=h.calls.length;
  h.advance(45000);
  assert.equal(h.engine.active(),false);
  h.events[0].emit('messages.upsert',{type:'notify',messages:[h.message('after-lease')]});
  await settle(()=>h.engine.idle());assert.equal(h.calls.length,before);assert.equal(h.sent.length,0);
  h.deny();await h.engine.tick();await h.engine.stop();assert.equal(h.engine.stopped(),true);
 }finally{await h.engine.stop();}
});
