import test from 'node:test';import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {issueCommercialTicket,verifyCommercialTicket} from '../../supabase/functions/gestlok-wai-v2/v2-http-commercial.mjs';
import {issueContinuityCredential,verifyContinuityCredential,authorizeRenewal,signRenewedMachineTicket} from './v2-continuidad-credential.mjs';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),hash=x=>createHash('sha256').update(x).digest('hex');
const key='a'.repeat(64),token='b'.repeat(64),proof='c'.repeat(64),now=1700000000000,kind='central',scope={central:id(1)};
const creds={key,kind,scope,permiso:id(2),epoca:id(3),tokenHash:hash(token),proofHash:hash(proof),expires:now+86400000*2,now};
const credential=issueContinuityCredential(creds),ticket=issueCommercialTicket({key,kind,scope,raw:token,expires:now+600000,now}),io={credential,ticket,key,kind,scope,token,proof,now};
test('signed capability is distinct from machine ticket, scope-bound and proof-bound',()=>{
 assert.equal(verifyCommercialTicket(credential,{key,raw:token,kind,scope,now}),false);
 assert.equal(verifyContinuityCredential(ticket,io),null);
 assert.equal(verifyContinuityCredential(credential,{...io,scope:{central:id(4)}}),null);
 assert.equal(verifyContinuityCredential(credential,{...io,proof:'d'.repeat(64)}),null);
 assert.equal(verifyContinuityCredential(credential,{...io,token:'d'.repeat(64)}),null);
 assert.equal(verifyContinuityCredential(credential+'x',io),null);
 assert.equal(verifyContinuityCredential(credential,{...io,now:creds.expires}),null);
 assert.throws(()=>issueContinuityCredential({...creds,expires:now+31*86400000}));
 assert.equal(authorizeRenewal({...io,now:now+600001}),null);
 assert.equal(authorizeRenewal(io).oldExpires,now+600000);
});
test('only a bounded confirmed SQL renewal may mint a replacement signed ticket',()=>{
 const authorization=authorizeRenewal(io),params={key,kind,scope,token,authorization,now};
 assert.throws(()=>signRenewedMachineTicket(params));
 assert.throws(()=>signRenewedMachineTicket({...params,renewalResult:{reservado:true,locales:[{}],vence_ms:now+86400001}}));
 assert.throws(()=>signRenewedMachineTicket({...params,renewalResult:{reservado:true,locales:[],vence_ms:now+1000000}}));
 const grant=signRenewedMachineTicket({...params,renewalResult:{reservado:true,locales:[{sucursal:id(5)}],vence_ms:now+86400000}});
 assert.equal(verifyCommercialTicket(grant.ticket,{key,raw:token,kind,scope,now}),true);
 assert.equal(verifyCommercialTicket(grant.ticket,{key,raw:token,kind,scope:{central:id(4)},now}),false);
});
