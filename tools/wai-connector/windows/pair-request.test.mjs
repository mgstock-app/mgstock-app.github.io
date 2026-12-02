import test from 'node:test';
import assert from 'node:assert/strict';
import {parsePairRequest} from './pair-request.mjs';
const secret='a'.repeat(64);
for(const env of ['P','T']){
 test('valid private payload '+env,()=>assert.deepEqual(parsePairRequest(env+'-'+secret,env),{codigo:env+'-'+secret}));
}
test('reject malformed and cross-environment requests',()=>{
 for(const value of [null,'','T-'+secret,'P-short','P-'+secret+'\n','P-'+secret+'?extra=1','gestlok-wai://vincular/P-'+secret])assert.throws(()=>parsePairRequest(value,'P'));
 assert.throws(()=>parsePairRequest('P-'+secret,'A'));
});
