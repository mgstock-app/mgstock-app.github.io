import test from'node:test';import assert from'node:assert/strict';import{createCommercialDrafts}from'./borradores.mjs';
const sucursal='00000000-0000-4000-8000-000000000001';
const next=()=>new Promise(r=>setImmediate(r));
function fixture(){
 const calls=[],prompts=[],jobs=new Map();let selected='A',authorized=true,n=0,decision=true,lose=false,hold=null;
 const drafts=createCommercialDrafts({sucursal,makeEvent:()=>String(++n).padStart(64,'0'),canSend:x=>authorized&&x.sucursal===sucursal&&x.clave===selected,confirm:async x=>{prompts.push(x);return decision;},enqueue:async x=>{calls.push(x);if(hold)await hold;const old=jobs.get(x.p_evento);if(old)assert.deepEqual(x,old);else jobs.set(x.p_evento,x);if(lose){lose=false;throw Error('response lost');}return{ok:true,duplicado:!!old,clave:x.p_clave};}});
 return{drafts,calls,prompts,jobs,select:x=>selected=x,authorize:x=>authorized=x,decision:x=>decision=x,lose:()=>lose=true,hold:x=>hold=x,events:()=>n};
}
test('contact drafts independent; delayed A response never clears B; no new local state',async()=>{
 const f=fixture(),d=f.drafts;d.edit('A','mensaje A');f.select('B');assert.equal(d.view('B').texto,'');d.edit('B','mensaje B');f.select('A');assert.equal(d.view('A').texto,'mensaje A');
 let release;f.hold(new Promise(r=>release=r));const pending=d.send('A');await next();assert.equal(d.view('A').estado,'enviando');assert.equal(d.hasUncertain(),true);assert.equal(d.edit('A','otro'),false);
 f.select('B');assert.equal(d.view('B').texto,'mensaje B');d.edit('B','borrador nuevo B');assert.equal((await d.send('B')).estado,'no_disponible');
 release();assert.deepEqual(await pending,{estado:'confirmado',duplicado:false,clave:'A'});assert.equal(d.view('A').texto,'');assert.equal(d.view('B').texto,'borrador nuevo B');assert.equal(f.calls.length,1);
 d.close();assert.equal(d.hasUncertain(),false);assert.equal(d.view('B').texto,'');assert.equal(d.edit('B','no'),false);assert.equal((await d.send('B')).estado,'no_disponible');
 assert.equal(fixture().drafts.view('B').texto,'');
});
test('lost response after committed job: explicit retry exact same event/text; no second job',async()=>{
 const f=fixture(),d=f.drafts;d.edit('A','  texto exacto  ');f.lose();
 assert.deepEqual(await d.send('A'),{estado:'incierto',clave:'A'});assert.equal(d.view('A').bloqueado,true);assert.equal(d.view('A').texto,'texto exacto');assert.equal(d.edit('A','no cambiar'),false);assert.equal(f.calls.length,1);
 f.decision(false);assert.equal((await d.send('A')).estado,'cancelado');assert.equal(f.calls.length,1);
 f.decision(true);assert.deepEqual(await d.send('A'),{estado:'confirmado',duplicado:true,clave:'A'});assert.equal(f.calls.length,2);assert.deepEqual(f.calls[0],f.calls[1]);assert.equal(f.jobs.size,1);assert.equal(f.events(),1);assert.equal(d.hasUncertain(),false);assert.equal(f.prompts.at(-1).reintento,true);assert.equal(d.view('A').texto,'');
});
test('explicit confirmation checks view/authorization again; no event on cancel/changed/closed',async()=>{
 let selected='A',allow=true,complete,calls=0,events=0;
 const d=createCommercialDrafts({sucursal,makeEvent:()=>String(++events).padStart(64,'0'),canSend:x=>allow&&x.clave===selected,confirm:()=>new Promise(r=>complete=r),enqueue:async()=>{calls++;return{ok:true,clave:'A'}}});
 d.edit('A','a');let p=d.send('A');selected='B';complete(true);assert.equal((await p).estado,'no_disponible');assert.equal(calls,0);
 selected='A';p=d.send('A');d.edit('A','cambió');complete(true);assert.equal((await p).estado,'no_disponible');assert.equal(calls,0);
 p=d.send('A');allow=false;complete(true);assert.equal((await p).estado,'no_disponible');assert.equal(events,0);assert.equal(calls,0);
 allow=true;p=d.send('A');d.close();complete(true);assert.equal((await p).estado,'no_disponible');assert.equal(events,0);
});
test('wrong/null response stays uncertain; capacity never evicts nonempty or uncertain draft',async()=>{
 let n=0;const calls=[];const d=createCommercialDrafts({sucursal,maxContacts:2,makeEvent:()=>String(++n).padStart(64,'0'),canSend:()=>true,confirm:async()=>true,enqueue:async x=>{calls.push(x);return{ok:true,clave:'wrong'}}});
 assert.equal(d.edit('A','a'),true);assert.equal(d.edit('B','b'),true);assert.equal(d.edit('C','c'),false);assert.equal(d.view('A').texto,'a');assert.equal((await d.send('A')).estado,'incierto');assert.equal(d.edit('A',''),false);assert.equal(d.edit('B',''),true);assert.equal(d.edit('C','c'),true);assert.equal((await d.send('A')).estado,'incierto');assert.equal(calls[0].p_evento,calls[1].p_evento);assert.equal(n,1);
});

test('canonical AR key (not visible phone) is retained exactly in RPC',async()=>{const clave='AR:1100000000';let args;const d=createCommercialDrafts({sucursal,makeEvent:()=> 'a'.repeat(64),canSend:x=>x.clave===clave,confirm:async()=>true,enqueue:async x=>{args=x;return{ok:true,clave}}});assert.equal(d.edit(clave,'hola'),true);assert.equal((await d.send(clave)).estado,'confirmado');assert.equal(args.p_clave,clave);assert.equal(args.p_numero,null);});
