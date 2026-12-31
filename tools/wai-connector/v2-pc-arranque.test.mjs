import test from 'node:test';import assert from 'node:assert/strict';import{claimPcStart}from'./v2-commercial-cli.mjs';
test('local activation requires saved exact paired identity and one-shot server grant; never starts on a failure',async()=>{
 const events=[],config={role:'pc',device:{number:'12025550100'}},linkIntent={modo:'qr-auto',orden:'fixture',vence:2000},store={load:async()=>({estado:'activo'})};
 const opt={config,linkIntent,store,now:()=>1000,readPairedNumber:async()=>config.device.number,activation:{pair:async(s,a,o)=>{events.push([s,a,o.orden]);return{estado:'activado'}},stop:()=>events.push('closed')},persist:async()=>events.push('saved')};
 assert.equal(await claimPcStart({...opt,readPairedNumber:async()=>null}),false);assert.deepEqual(events,[]);
 assert.equal(await claimPcStart({...opt,linkIntent:{...linkIntent,vence:999}}),false);
 assert.equal(await claimPcStart({...opt,linkIntent:{...linkIntent,modo:null}}),false);
 assert.equal(await claimPcStart(opt),true);assert.deepEqual(events,[[config.device,'activar','fixture'],'saved','closed']);
 events.length=0;assert.equal(await claimPcStart({...opt,activation:{pair:async()=>null,stop:()=>events.push('closed')}}),false);assert.deepEqual(events,['closed']);
 assert.equal(await claimPcStart({...opt,linkIntent:{...linkIntent,modo:'manual'}}),true);
});
