import test from 'node:test';
import assert from 'node:assert/strict';
import {createCentralRegistry} from './v2-central-registry.mjs';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const row=n=>({sucursal:id(n),linea:id(n+1),equipo:id(n+2),instancia:id(n+3),
 number:'12025550'+String(n).padStart(3,'0'),tester:'12025559'+String(n).padStart(3,'0'),autorizada:true,revocada:false,revision:1});
const r1=row(10),r2=row(20),r3=row(30),r4=row(40),rev={...r2,revocada:true};
test('three stores independent: revoked store excluded without blocking others, new store explicit, stale version denied',()=>{
 const x=createCentralRegistry({central:id(99),enabled:true});
 const d=(version,locales)=>x.reconcile({central:id(99),version,locales});
 let a=d(1,[r1,rev,r3]);assert.deepEqual(a.add.map(x=>x.sucursal),[r1.sucursal,r3.sucursal]);
 a=d(2,[r1,rev,r3,r4]);assert.deepEqual(a.add.map(x=>x.sucursal),[r4.sucursal]);assert.equal(a.retain.length,2);
 a=d(3,[{...r1,autorizada:false},rev,r3,r4]);assert.deepEqual(a.remove.map(x=>x.sucursal),[r1.sucursal]);
 assert.equal(d(2,[r1,r2,r3]),null);assert.equal(x.assignments().length,2);
 assert.equal(x.stop().remove.length,2);assert.equal(d(4,[r1,r2,r3]).estado,'apagado');
});
test('wrong central, shared number and unexpected duplicate branch rejected',()=>{
 const x=createCentralRegistry({central:id(99),enabled:true});
 assert.equal(x.reconcile({central:id(98),version:1,locales:[r1]}),null);
 assert.equal(x.reconcile({central:id(99),version:1,locales:[r1,r1]}),null);
 assert.equal(x.reconcile({central:id(99),version:1,locales:[r1,{...r3,number:r1.number}]}),null);
 assert.equal(x.assignments().length,0);
});
