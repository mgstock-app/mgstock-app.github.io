import test from 'node:test';
import assert from 'node:assert/strict';
import {validatePilot,drawQr} from './v2-munro-pilot.mjs';
import {PROD_URL,TEST_URL} from './config.mjs';
test('special pilot runner rejects invalid environment, repeated test number and stale/oversized windows',()=>{
 const config={entorno:'produccion',url:PROD_URL,central:true,testOnly:false},now=Date.now(),ticket={line:'11111111-1111-4111-8111-111111111111',number:'+12025550111',tester:'+12025550112',instance:'22222222-2222-4222-8222-222222222222',deadline:now+300000};
 validatePilot(config,ticket,now);
 for(const altered of [{...ticket,deadline:now+300001},{...ticket,deadline:now},{...ticket,tester:ticket.number},{...ticket,instance:'bad'}])assert.throws(()=>validatePilot(config,altered,now));
 assert.throws(()=>validatePilot({...config,url:TEST_URL},ticket,now));
});
test('QR printed using existing vendored generator without plaintext',()=>{
 const secret='synthetic-qr-value-not-real';const rendered=drawQr(secret);
 assert.ok(rendered.includes('█')||rendered.includes('▀'));assert.ok(!rendered.includes(secret));assert.ok(rendered.startsWith('\x1b[37m\x1b[40m'));
});
