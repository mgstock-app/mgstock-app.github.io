import test from 'node:test';
import assert from 'node:assert/strict';
import {createWaiReceiveDiagnostics} from './session.mjs';
test('local QA counters never log customer content, keys or raw library errors, and are bounded',()=>{
 let t=0;const lines=[];
 const q=createWaiReceiveDiagnostics({enabled:true,now:()=>t,log:x=>lines.push(x)});
 q.mark('upsert',1);
 q.library([{jid:'5491100000000@s.whatsapp.net',key:'PRIVATE'},'error in handling message']);
 q.library([{text:'Hola cliente'},'failed to decrypt message']);
 q.mark('unknown-secret-pii');q.flush(true);
 assert.equal(lines.length,1);
 assert.match(lines[0],/"upsert":1/);assert.match(lines[0],/"baileys_receive_error":1/);assert.match(lines[0],/"baileys_decrypt_error":1/);
 assert.doesNotMatch(lines[0],/5491100000000|PRIVATE|Hola cliente|unknown-secret/);
 for(let i=0;i<100;i++){t+=20000;q.mark('socket_open');q.flush(true);}
 assert.equal(lines.length,12);
 const off=createWaiReceiveDiagnostics({enabled:false,log:()=>assert.fail('must be silent')});off.mark('upsert');off.flush(true);
});

import {createWaiStartupBufferGuard} from './session.mjs';
import {EventEmitter} from 'node:events';
import {makeEventBuffer} from '@whiskeysockets/baileys/lib/Utils/event-buffer.js';
function fakeTiming(){
 let next=0;const jobs=new Map();
 return {schedule(fn){const id=++next;jobs.set(id,fn);return id;},cancel(id){jobs.delete(id);},run(){for(const [id,fn] of [...jobs]){jobs.delete(id);fn();}},count(){return jobs.size;}};
}
test('release the actual Baileys initial event buffer once, after verified lease; preserve messages and normal offline completion',()=>{
 const timing=fakeTiming(),wire=new EventEmitter(),events=makeEventBuffer({trace(){},debug(){},warn(){}}),stages=[],received=[];
 events.on('messages.upsert',e=>received.push(...e.messages));
 const guard=createWaiStartupBufferGuard({enabled:true,events,wire,active:()=>true,diagnostic:s=>stages.push(s),...timing});
 try{
  events.buffer();
  const m={key:{remoteJid:'5491100000000@s.whatsapp.net',fromMe:false,id:'synthetic-only'},message:{conversation:'Hola ficticio'},messageTimestamp:1700000000};
  wire.emit('CB:message',{attrs:{offline:'1',from:'private-not-logged'}});
  events.emit('messages.upsert',{type:'notify',messages:[m]});
  guard.open();timing.run();assert.equal(received.length,0,'no release before verified server snapshot');
  guard.ready();assert.equal(timing.count(),1);timing.run();
  assert.equal(received.length,1);assert.equal(received[0].key.id,m.key.id);
  assert.ok(stages.includes('startup_buffer_flush'));assert.ok(stages.includes('wire_offline_message'));
  assert.ok(!stages.includes('private-not-logged'));
  guard.ready();timing.run();assert.equal(received.length,1,'one initial release only');
 }finally{guard.stop();events.destroy();}
 assert.equal(wire.listenerCount('CB:message'),0);
});
test('initial buffer release is cancelled by normal sync, lease denial, socket closure or disabled production guard',()=>{
 for(const cause of ['offline','deny','inactive','stop','disabled']){
  const timing=fakeTiming(),wire=new EventEmitter();let active=true,flush=0;
  const guard=createWaiStartupBufferGuard({enabled:cause!=='disabled',events:{isBuffering:()=>true,flush:()=>{flush++;}},wire,active:()=>active,...timing});
  guard.open();guard.ready();
  if(cause==='offline')wire.emit('CB:ib,,offline',{attrs:{count:'1'}});
  if(cause==='deny')guard.ready(false);
  if(cause==='inactive')active=false;
  if(cause==='stop')guard.stop();
  timing.run();assert.equal(flush,0,cause);guard.stop();
 }
});
