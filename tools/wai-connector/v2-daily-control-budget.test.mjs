import test from'node:test';import assert from'node:assert/strict';import{createCommercialSupervisor}from'./v2-commercial-supervisor.mjs';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),day=86400000;
function fixture({margin=12000,n=1,latency=1500,failAt=Infinity}={}){
 let t=0,calls=0,closed=0,failed=false;const refs=[],assignments=Array.from({length:n},(_,i)=>({sucursal:id(10+i*10),linea:id(11+i*10),equipo:id(12+i*10),instancia:id(13+i*10),number:'120255501'+String(i).padStart(2,'0')}));
 const supervisor=createCommercialSupervisor({role:'central',assignments,deadline:day,mono:()=>t,wall:()=>t,fenceMarginMs:margin,coordinate:async req=>{
  calls++;if(calls===failAt){failed=true;t+=latency;throw Error('timeout');}
  t+=latency;return new Map(req.map(r=>[r.sucursal,{...r,estado:r.accion==='liberar'?'liberado':'titular',generacion:id(90+assignments.findIndex(a=>a.sucursal===r.sucursal)),lease_ms:45000,retry_ms:25000}]));
 },createMotor:async({fence})=>{let stopped=false;refs.push(fence);return{tick:async()=>assert(fence.canSend(10000)),stop:async()=>{if(!stopped)closed++;stopped=true;return true;},stopped:()=>stopped};}});
 return {supervisor,refs,get t(){return t},set t(x){t=x},get calls(){return calls},get closed(){return closed},get failed(){return failed}};
}
async function runDay(f){while(f.t<day){await f.supervisor.tick();f.t+=1000;}await f.supervisor.stop({release:false});}
test('24h simulated low latency central: 12s close margin saves daily control calls, room batching and 300 x 4 operations leave budget',async()=>{
 const before=fixture({margin:15000});await runDay(before);const after=fixture({margin:12000,n:3});await runDay(after);
 // Same 45s lease, no extra control call per co-scheduled store, no retry storm.
 assert(after.calls<before.calls*0.9);assert(after.calls>3500&&after.calls<4500,{after:after.calls,before:before.calls});assert(after.calls+300*4<6000);assert.equal(after.closed,3);
 console.log(JSON.stringify({control_24h_before:before.calls,control_24h_after_three_stores:after.calls,hypothetical_300_messages_4_operations:after.calls+1200,not_live_consumption:true}));
});
test('failed renewal or deadline disables sends and closes before authoritative 45s expiry',async()=>{
 const f=fixture({failAt:2});await f.supervisor.tick();assert(f.refs[0].canSend(10000));f.t=21000;await f.supervisor.tick();assert(f.failed);assert.equal(f.refs[0].canSend(0),false);assert(f.closed===1);
 const g=fixture({latency:0});await g.supervisor.tick();g.t=33000;g.supervisor.watchdog();await new Promise(r=>setImmediate(r));assert.equal(g.refs[0].canSend(0),false);assert.equal(g.closed,1);assert(g.t<45000);await g.supervisor.stop({release:false});
});
