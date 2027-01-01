import test from'node:test';import assert from'node:assert/strict';
import{createCommercialMediaBudget}from'./v2-commercial-media.mjs';
import{createDailyBudget,initialDailyBudget}from'./v2-continuidad-budget.mjs';
const day='2027-01-01';
function state(){let stored=initialDailyBudget(day);return {load:async()=>structuredClone(stored),save:async x=>{stored=structuredClone(x);return true;},snapshot:()=>structuredClone(stored)}}
test('persistent budget never resets on same date, retry, or restart; crash burns reserved capacity',async()=>{
 const disk=state(),options={load:disk.load,save:disk.save,maxCalls:2,maxBytes:100,maxMedia:100};let b=await createDailyBudget(options);
 const r=await b.begin('bytes',60);assert(r);assert.equal(b.stats().calls,1);assert.equal(await b.settle(r,10),true);assert.equal(b.stats().bytes,10);assert(await b.rolloverVerifiedDay(day,b.checkpoint()));
 const crash=await b.begin('bytes',50);assert(crash);assert.equal(await b.begin('bytes',1),null);
 assert.equal(await b.rolloverVerifiedDay('2027-01-02',b.checkpoint()),false); // inflight cannot roll
 const afterCrash=await createDailyBudget(options);assert.equal(afterCrash.stats().calls,2);assert.equal(afterCrash.stats().bytes,60);assert.deepEqual(afterCrash.stats().pending,[]);
 assert.equal(await afterCrash.rolloverVerifiedDay(day,{day,calls:1,bytes:10,media:0}),true);assert.equal(afterCrash.stats().calls,2);
 assert.equal(await afterCrash.rolloverVerifiedDay('2026-12-31',afterCrash.checkpoint()),false);assert(!afterCrash.canRequest());
 assert.equal(await afterCrash.rolloverVerifiedDay('2027-01-02',afterCrash.checkpoint()),true);assert.equal(afterCrash.stats().calls,1);assert.equal(afterCrash.stats().bytes,50);assert(afterCrash.canRequest());
 const media=await afterCrash.begin('media',90);assert(media);assert.equal(await afterCrash.begin('media',11),null);assert.equal(await afterCrash.settle(media,20),true);assert.equal(afterCrash.stats().media,20);
});
test('failed persistence prevents work and cannot be reset by a later date',async()=>{
 const b=await createDailyBudget({load:async()=>initialDailyBudget(day),save:async()=>false});
 assert.equal(await b.begin('bytes',1),null);assert(!b.canRequest());assert.equal(await b.rolloverVerifiedDay('2027-01-02',b.checkpoint()),false);
});

test('media ledger preserves 10 MiB cap path and cache hits do not fetch or spend twice',async()=>{
 const disk=state(),b=await createDailyBudget({load:disk.load,save:disk.save,maxMedia:12});let fetches=0;
 const s='00000000-0000-4000-8000-000000000001',id='00000000-0000-4000-8000-000000000002',data=Buffer.from([255,216,255,1,2,3,4,5,6,7,8,9]);
 const media={url:'https://vgsepaaewbctjsjcpeta.supabase.co/storage/v1/object/public/gestlok-chat-cartas/'+s+'/'+id+'.jpg',bytes:data.length,caption:'Promo'};
 const budget=createCommercialMediaBudget({dailyBudget:b,fetchFn:async()=>{fetches++;return new Response(data,{headers:{'content-type':'image/jpeg','content-length':String(data.length)}})}});
 assert.deepEqual(await budget.download(media,s),data);assert.deepEqual(await budget.download(media,s),data);assert.equal(fetches,1);assert.equal(b.stats().media,12);
 assert.equal(await budget.download({...media,url:media.url.replace(id,'00000000-0000-4000-8000-000000000003')},s),null);assert.equal(fetches,1);
});
