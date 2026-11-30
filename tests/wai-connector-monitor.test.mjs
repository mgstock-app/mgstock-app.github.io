
import test from 'node:test';
import assert from 'node:assert/strict';
import {createWaiMonitor,createSession} from '../tools/wai-connector/session.mjs';
const settle=()=>new Promise(resolve=>setImmediate(resolve));
test('Connector sends only bounded, production-only static incident envelopes',async()=>{
 let clock=1700000000000;const requests=[];
 const send=async(url,opts)=>{requests.push({url,...opts});throw Error('network unavailable');};
 const monitor=createWaiMonitor({environment:'produccion',role:'local',now:()=>clock,send});
 monitor.report('private-phone-and-password');monitor.report('whatsapp_disconnected');
 monitor.report('whatsapp_disconnected');await settle();
 assert.equal(requests.length,1);
 const [header,item,event]=requests[0].body.trim().split('\n').map(JSON.parse);
 assert.equal(item.type,'event');
 assert.equal(event.event_id,header.event_id);
 assert.deepEqual(event.tags,{app:'gestlok-wai-connector',component:'local',wai_signal:'whatsapp_disconnected'});
 assert.equal(event.message,'GESTLOK WAI: whatsapp_disconnected');
 assert.ok(!requests[0].body.includes('private-phone'));
 assert.equal(requests[0].headers['Content-Type'],'application/x-sentry-envelope');
 clock+=1800000;monitor.report('whatsapp_disconnected');await settle();assert.equal(requests.length,2);
 const trial=createWaiMonitor({environment:'prueba',role:'central',send});trial.report('control_unavailable');trial.heartbeat();
 monitor.heartbeat();await settle();assert.equal(requests.length,2);
});
test('Central process sends only one heartbeat per five minutes, no line identifiers',async()=>{
 let clock=1700000000000;const requests=[];
 const monitor=createWaiMonitor({environment:'produccion',role:'central',now:()=>clock,send:async(_url,opts)=>requests.push(opts.body)});
 monitor.heartbeat();monitor.heartbeat();await settle();assert.equal(requests.length,1);
 let [,item,check]=requests[0].trim().split('\n').map(JSON.parse);
 assert.equal(item.type,'check_in');assert.equal(check.monitor_slug,'wai-central-heartbeat');
 assert.equal(check.status,'ok');assert.equal(check.environment,'production');
 assert.deepEqual(Object.keys(check).sort(),['check_in_id','environment','monitor_slug','status']);
 clock+=300000;monitor.heartbeat();await settle();assert.equal(requests.length,2);
});
test('Real verified disconnection raises a static alert; deliberate closure does not',async()=>{
 const signals=[];let listener;
 const session=createSession({id:'private-id',number:'+541112345678',monitor:code=>signals.push(code),
  exchange:async()=>({habilitada:true,numero:'+541112345678',revision:'r1'}),
  transport:async({onEvent})=>{listener=onEvent;return {close:async()=>{}};}});
 await session.tick();listener({type:'open',number:'+541112345678'});
 listener({type:'close',retryable:true});assert.deepEqual(signals,['whatsapp_disconnected']);
 await session.close();assert.deepEqual(signals,['whatsapp_disconnected']);
});

test('Production fixtures in node:test never contact the live project by default',async()=>{
 const original=globalThis.fetch;let calls=0;
 try{
  globalThis.fetch=async()=>{calls++;};
  const monitor=createWaiMonitor({environment:'produccion',role:'central'});
  monitor.report('worker_update_failed');monitor.heartbeat();await settle();
  assert.equal(calls,0);
 }finally{globalThis.fetch=original;}
});
