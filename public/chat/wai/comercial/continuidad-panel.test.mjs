import test from'node:test';import assert from'node:assert/strict';import{continuityTargets,buildContinuityRequest,continuityPanel}from'./continuidad-panel.mjs';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),hash='a'.repeat(64);
const stores=[{id:id(1),nombre:'A',activo:true,central:id(90),central_preparado:true},{id:id(2),nombre:'B',activo:false,central:id(90),central_preparado:true},{id:id(3),nombre:'C',activo:true,central:id(91),central_preparado:true},{id:id(4),nombre:'D',activo:true,pc_preparado:true,pc_equipo:id(44)}];
test('continuity is hidden by default and for non-admin, exact active targets only',()=>{
 assert.equal(continuityPanel({}),null);assert.equal(continuityPanel({enabled:true,admin:false}),null);
 const t=continuityTargets({stores,central:id(90)});assert.equal(t.length,2);assert.deepEqual(t[0].locales.map(x=>x.id),[id(1)]);assert.deepEqual(t[1].locales.map(x=>x.id),[id(4)]);
 const code=JSON.stringify({kind:'central',central:id(90),prueba_hash:hash});
 assert.equal(buildContinuityRequest({target:t[0],selected:[id(2)],days:7,code,requestId:id(99)}),null);
 assert.equal(buildContinuityRequest({target:t[0],selected:[id(1)],days:31,code,requestId:id(99)}),null);
 assert.equal(buildContinuityRequest({target:t[0],selected:[id(1)],days:7,code:JSON.stringify({kind:'central',central:id(91),prueba_hash:hash}),requestId:id(99)}),null);
 assert.deepEqual(buildContinuityRequest({target:t[0],selected:[id(1)],days:7,code,requestId:id(99)}),{accion:'emitir',solicitud:id(99),central:id(90),locales:[id(1)],prueba_hash:hash,dias:7,confirma:true});
});
