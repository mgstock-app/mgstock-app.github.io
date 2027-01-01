import test from 'node:test';import assert from 'node:assert/strict';
import {issueMeteredPcTicket,verifyMeteredPcTicket} from './v2-migracion-ticket.mjs';
import {issueCommercialTicket,verifyCommercialTicket} from './v2-http-commercial.mjs';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),now=1700000000000,key='a'.repeat(64),token='b'.repeat(64),old='c'.repeat(64),scope={sucursal:id(1),linea:id(2),equipo:id(3),instancia:id(4),epoca:id(5)};
test('metered ticket domain, token, exact scope/epoch, expiry and legacy isolation',()=>{
 const ticket=issueMeteredPcTicket({key,scope,token,expires:now+600000,now});const args={key,scope,token,now};assert(verifyMeteredPcTicket(ticket,args));
 assert.equal(verifyMeteredPcTicket(ticket,{...args,token:old}),false);
 for(const k of Object.keys(scope))assert.equal(verifyMeteredPcTicket(ticket,{...args,scope:{...scope,[k]:id(90)}}),false);
 assert.equal(verifyMeteredPcTicket(ticket,{...args,now:now+600000}),false);
 assert.equal(verifyMeteredPcTicket(ticket.slice(0,-2)+'aa',args),false);
 const legacy=issueCommercialTicket({key,kind:'equipo',scope,raw:old,expires:now+600000,now});
 assert(verifyCommercialTicket(legacy,{key,kind:'equipo',scope,raw:old,now}));
 assert.equal(verifyMeteredPcTicket(legacy,{...args,token:old}),false);
 assert.equal(verifyCommercialTicket(ticket,{key,kind:'equipo',scope,raw:token,now}),false);
 assert.throws(()=>issueMeteredPcTicket({key,scope,token,expires:now+86400001,now}));
});