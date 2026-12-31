import test from 'node:test';import assert from 'node:assert/strict';import {createCommercialPanel as enginePanel} from './v2-commercial-panel.mjs';import {createCommercialPanel as browserPanel} from '../../public/chat/wai/comercial/panel.mjs';
const branch='00000000-0000-4000-8000-000000000001',h='a'.repeat(64);
for(const [label,make] of [['engine',enginePanel],['browser',browserPanel]])test(label+' canonical keys preserve scope, selected refresh is one thread RPC, no polling',async()=>{
 const calls=[],timers=new Map(),errors=[],updates=[];let id=0,fail=false;
 const p=make({sucursal:branch,enabled:true,visible:()=>true,mayManage:true,eventId:()=>h,confirm:async()=>true,setTimer:(fn,ms)=>{timers.set(++id,{fn,ms});return id;},clearTimer:n=>timers.delete(n),rpc:async(name,args)=>{calls.push({name,args});if(name.endsWith('bandeja'))return{marca:h,senal:true,chats:[]};if(fail)throw Error('failure');return name.endsWith('hilo')?{mensajes:[]}:{ok:true}},onUpdate:r=>updates.push(r),onError:(t,detail)=>errors.push(detail)});
 await p.start();for(const clave of ['AR:1100000000','+14155550123','12025559010']){
  assert.equal(await p.openContact(clave),true);assert.equal(calls.at(-1).args.p_clave,clave);assert.equal(calls.at(-1).args.p_sucursal,branch);assert.equal(timers.size,0);
  const n=calls.length;assert.equal(await p.refresh(),true);assert.equal(calls.length,n+1);assert.equal(calls.at(-1).name,'gestlok_chat_wai_v2_hilo');
  assert.equal(await p.action('aviso_retira'),true);assert.equal(calls.at(-1).args.p_clave,clave);
 }
 fail=true;assert.equal(await p.openContact('AR:1100000000'),false);assert.equal(errors.at(-1).scope,'hilo');assert.equal(timers.size,0);fail=false;assert.equal(await p.refresh(),true);
 const n=calls.length;assert.equal(await p.openContact('AR:1234'),false);assert.equal(calls.length,n);p.stop();
});
for(const [label,make] of [['engine',enginePanel],['browser',browserPanel]])test(label+' thread deadline clears loading and allows explicit retry; no repeated request',async()=>{
 let n=0,seq=0,hang=true,errors=[],timers=new Map();
 const p=make({sucursal:branch,enabled:true,setTimer:(fn,ms)=>{timers.set(++seq,{fn,ms});return seq;},clearTimer:i=>timers.delete(i),rpc:async(name)=>name.endsWith('bandeja')?{marca:h,senal:true,chats:[]}:(n++,hang?new Promise(()=>{}):{mensajes:[]}),onError:(t,d)=>errors.push(d)});
 await p.start();const p1=p.openContact('AR:1100000000');assert.equal(p.openContact('AR:1100000000'),p1);assert.equal(n,1);
 [...timers.values()].find(t=>t.ms===12000).fn();assert.equal(await p1,false);assert.equal(errors.at(-1).scope,'hilo');assert.equal(timers.size,0);hang=false;assert.equal(await p.refresh(),true);assert.equal(n,2);p.stop();
});
