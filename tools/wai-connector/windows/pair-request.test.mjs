import test from 'node:test';
import assert from 'node:assert/strict';
import {parsePairRequest} from './pair-request.mjs';
const secret='a'.repeat(64);
for(const env of ['P','T']){
 test('valid request '+env,()=>assert.deepEqual(parsePairRequest('gestlok-wai://vincular/'+env+'-'+secret),{codigo:env+'-'+secret}));
}
test('reject malformed requests',()=>{
 for(const value of [null,'', 'https://gestlok.com.ar/', 'gestlok-wai://vincular/P-short','gestlok-wai://vincular/P-'+secret+'?extra=1','gestlok-wai://vincular/P-'+secret+'\n','gestlok-wai://vincular/A-'+secret,'gestlok-wai://vincular/P-'+secret+';cmd','gestlok-wai://vincular/P-'+secret.repeat(5)]){
  assert.throws(()=>parsePairRequest(value));
 }
});
