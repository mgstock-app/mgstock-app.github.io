import test from 'node:test';
import assert from 'node:assert/strict';
import {findSecrets} from './scan-secrets.mjs';
const jwt=role=>'eyJhbGciOiJIUzI1NiJ9.'+Buffer.from(JSON.stringify({role,ref:'abcdefgh'})).toString('base64url')+'.firmaFirmaFirma';
test('only public anon keys pass the package scan',()=>{
 assert.deepEqual(findSecrets('key:"'+jwt('anon')+'" // nunca service_role'),[]);
 assert.deepEqual(findSecrets(jwt('service_role')),['JWT con rol service_role']);
 assert.equal(findSecrets('sb_secret_'+'x'.repeat(30)).length,1);
 assert.equal(findSecrets('-----BEGIN PRIVATE KEY-----\nabc').length,1);
});
