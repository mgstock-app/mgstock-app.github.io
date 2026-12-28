import {createLeaseFence} from '../tools/wai-connector/v2-lease-fence.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const generation='00000000-0000-4000-8000-000000000123';
const granted={estado:'titular',generacion:generation,lease_ms:45000,retry_ms:25000};
function fixture(onStop=()=>{}){
 let m=0,w=100000;
 let fence=createLeaseFence({mono:()=>m,wall:()=>w,onStop});
 return {fence,advance:(ms)=>{m+=ms;w+=ms;},sleep:(ms)=>w+=ms,shiftWall:(ms)=>w+=ms};
}
test('standby is passive and one in-flight request only',()=>{
 const {fence}=fixture();const r=fence.begin();
 assert.equal(fence.begin(),null);assert.equal(fence.canSend(),false);
 assert.equal(fence.accept(r,{estado:'espera'}),false);assert.equal(fence.closed(),false);
 const r2=fence.begin();assert.notEqual(r2,r);assert.equal(fence.accept(r,granted),false);
 assert.ok(fence.accept(r2,granted));assert.ok(fence.canSend());
});
test('local lease uses request timestamp and stops before server expiry, including delayed response',async()=>{
 let stopped=0;const h=fixture(()=>stopped++);const r=h.fence.begin();h.advance(10000);
 assert.ok(h.fence.accept(r,granted));assert.ok(h.fence.canSend());h.advance(10000);
 assert.equal(h.fence.canSend(),false,'reserve >=10s before any external dispatch');assert.ok(h.fence.check());
 h.advance(10000);assert.equal(h.fence.check(),false);assert.equal(h.fence.closed(),true);
 await h.fence.stop();assert.equal(stopped,1);assert.equal(h.fence.begin(),null);
 const late=fixture();const l=late.fence.begin();late.advance(31000);
 assert.equal(late.fence.accept(l,granted),false);assert.equal(late.fence.closed(),true);
});
test('renewal may not resurrect expired holder or accept a different generation',()=>{
 const h=fixture();assert.ok(h.fence.accept(h.fence.begin(),granted));h.advance(25000);const r=h.fence.begin();h.advance(1000);
 assert.ok(h.fence.accept(r,granted));h.advance(28000);
 assert.ok(h.fence.check());assert.equal(h.fence.canSend(),false);
 const r2=h.fence.begin();h.advance(2000);assert.equal(h.fence.accept(r2,granted),false);
 const changed=fixture();assert.ok(changed.fence.accept(changed.fence.begin(),granted));
 assert.equal(changed.fence.accept(changed.fence.begin(),{...granted,generacion:'00000000-0000-4000-8000-000000000999'}),false);
 assert.ok(changed.fence.closed());
});
test('phone suspend and clock drift cannot extend a lease',()=>{
 const sleeping=fixture();assert.ok(sleeping.fence.accept(sleeping.fence.begin(),granted));sleeping.sleep(45000);
 assert.equal(sleeping.fence.canSend(),false);assert.ok(sleeping.fence.closed());
 const shift=fixture();assert.ok(shift.fence.accept(shift.fence.begin(),granted));shift.shiftWall(-3600000);shift.advance(31000);
 assert.equal(shift.fence.canSend(),false);assert.ok(shift.fence.closed());
});
test('cede closes socket/drains before releasing; no new dispatch and duplicate release suppressed',async()=>{
 let finish;let stopped=0,released=0;const h=fixture(()=>{stopped++;return new Promise(resolve=>finish=resolve);});
 assert.ok(h.fence.accept(h.fence.begin(),granted));
 assert.equal(h.fence.accept(h.fence.begin(),{estado:'ceder'}),false);
 const release=()=>{released++;assert.equal(h.fence.canSend(),false);return {estado:'liberado'};};
 const a=h.fence.relinquish(release),b=h.fence.relinquish(release);
 await Promise.resolve();assert.equal(stopped,1);assert.equal(released,0);
 finish();assert.equal(await a,true);assert.equal(await b,true);assert.equal(released,1);
});
test('network failure fails closed; failed socket shutdown cannot release',async()=>{
 let released=0;
 const h=fixture(()=>{throw Error('transport not closed');});assert.ok(h.fence.accept(h.fence.begin(),granted));
 const req=h.fence.begin();h.fence.fail(req);assert.ok(h.fence.closed());
 assert.equal(h.fence.canSend(),false);assert.equal(await h.fence.relinquish(()=>released++),false);assert.equal(released,0);
});
