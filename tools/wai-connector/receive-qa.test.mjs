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
