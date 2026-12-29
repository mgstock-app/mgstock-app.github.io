import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign} from 'node:crypto';
import {createDeviceLifecycle,lifecycleSigningBytes} from './v2-device-lifecycle.mjs';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const now=1700000000000;
const scope={sucursal:id(1),equipo:id(2),instancia:id(3)};
const {publicKey,privateKey}=generateKeyPairSync('ed25519');
function signed(accion='apagar',secuencia=1,extra={}){
 const c={version:1,...scope,orden:id(10+secuencia),secuencia,accion,emitida:now-10,vence:now+60000,...extra};
 return {...c,firma:sign(null,lifecycleSigningBytes(c),privateKey).toString('base64url')};
}
function fixture(options={}){
 let stored=options.stored??{estado:'activo',secuencia:0,orden:null};
 let stops=0,removals=0;
 const make=()=>createDeviceLifecycle({scope,publicKey,now:()=>now,load:async()=>stored,save:async s=>{if(options.saveFails)throw Error('disk');stored={...s};},
 stopMotor:async()=>{stops++;return options.close!==false;},localUninstall:async()=>{removals++;return options.remove!==false;}});
 return {make,stats:()=>({stored,stops,removals})};
}
test('remote stop persists across restart, cannot retry or reopen automatically',async()=>{
 const f=fixture();let d=f.make();assert.equal(await d.initialize(),true);
 assert.equal((await d.apply(signed())).estado,'apagado');assert.equal(d.canStart(),false);
 d=f.make();assert.equal(await d.initialize(),false);assert.equal((await d.apply(signed())).estado,'repetido');assert.equal(f.stats().stops,1);assert.equal(f.stats().removals,0);
});
test('uninstall only via fixed local adapter; wrong device, tampering and expired reject',async()=>{
 const f=fixture(),d=f.make();await d.initialize();
 for(const c of [signed('desinstalar',1,{equipo:id(4)}),{...signed(),accion:'desinstalar'},signed('desinstalar',1,{emitida:now-3000,vence:now-1}),{...signed('desinstalar'),cmd:'any'}])assert.equal((await d.apply(c)).estado,'rechazado');
 assert.equal(d.canStart(),true);assert.equal(f.stats().stops,0);
 assert.equal((await d.apply(signed('desinstalar'))).estado,'retirado');assert.equal(d.canStart(),false);assert.equal(f.stats().removals,1);
 assert.equal((await d.apply(signed('desinstalar',2))).estado,'repetido');assert.equal(f.stats().removals,1);
});
test('unconfirmed close never claims removal; restart persists blocked state',async()=>{
 const f=fixture({close:false}),d=f.make();await d.initialize();assert.equal((await d.apply(signed('desinstalar'))).estado,'retiro_pendiente');
 assert.equal(f.stats().removals,0);assert.equal(await f.make().initialize(),false);
});
test('authorization failure persists OFF and never marks uninstalled',async()=>{
 const f=fixture(),d=f.make();await d.initialize();assert.equal(await d.deny(),true);assert.equal(d.canStart(),false);assert.equal(f.stats().removals,0);
 assert.equal(await f.make().initialize(),false);
});
test('missing/corrupt persistent state is fail closed',async()=>{
 const f=fixture({stored:{estado:'wrong'}}),d=f.make();assert.equal(await d.initialize(),false);assert.equal(d.canStart(),false);
 assert.equal((await d.apply(signed('desinstalar'))).estado,'rechazado');assert.equal(f.stats().removals,0);
});
test('save error fails closed and does not run uninstall',async()=>{
 const f=fixture({saveFails:true}),d=f.make();await d.initialize();assert.equal((await d.apply(signed('desinstalar'))).estado,'cierre_no_confirmado');assert.equal(d.canStart(),false);assert.equal(f.stats().stops,1);assert.equal(f.stats().removals,0);
});
test('confirmed pending removal resumes locally without a network request',async()=>{
 const f=fixture({stored:{estado:'retiro_pendiente',secuencia:1,orden:id(11)}}),d=f.make();assert.equal(await d.initialize(),false);
 assert.equal((await d.apply(signed('apagar',2))).estado,'rechazado');
 assert.equal(await d.finishPending(),'retirado');assert.equal(d.canStart(),false);assert.equal(f.stats().removals,1);
});
test('disk failure latches process OFF even if stale persisted state still says active',async()=>{
 const f=fixture({saveFails:true}),d=f.make();await d.initialize();await d.apply(signed());
 assert.equal(await d.initialize(),false);assert.equal(d.canStart(),false);
});
test('concurrent local completion does not invoke uninstaller twice',async()=>{
 const f=fixture({stored:{estado:'retiro_pendiente',secuencia:1,orden:id(11)}}),d=f.make();await d.initialize();
 assert.deepEqual(await Promise.all([d.finishPending(),d.finishPending()]),['retirado','retirado']);
 assert.equal(f.stats().removals,1);
});
