import test from 'node:test';
import assert from 'node:assert/strict';
import {validateConfig,TEST_URL,PROD_URL,privateRoot} from './config.mjs';
const key=(role='anon',ref='irqeitzbfyerxcrogkyh')=>'e30.'+Buffer.from(JSON.stringify({role,ref})).toString('base64url')+'.signature-test';
const valid=()=>({url:TEST_URL,anonKey:key(),testOnly:true,sessions:[{id:'10000000-0000-4000-8000-000000000001',number:'+5491100000001',key:'a'.repeat(64)}]});
test('importación del piloto: limita proyecto, credenciales y números válidos',()=>{
 assert.equal(validateConfig(valid()).enableTestMessages,false);
 assert.throws(()=>validateConfig({...valid(),url:'https://vgsepaaewbctjsjcpeta.supabase.co'}),/Prueba/);
 assert.throws(()=>validateConfig({...valid(),anonKey:key('service_role')}),/pública/);
 assert.throws(()=>validateConfig({...valid(),url:TEST_URL+'/?x=1'}),/Prueba/);
 const d=valid();d.sessions.push({...d.sessions[0],id:'20000000-0000-4000-8000-000000000001',number:'+541100000001'});
 assert.throws(()=>validateConfig(d),/repetida/);
});
test('configuración central única no requiere números ni permite mezclarlos',()=>{
 const c={...valid(),sessions:[],central:true,centralKey:'b'.repeat(64)};
 assert.deepEqual(validateConfig(c).sessions,[]);
 assert.throws(()=>validateConfig({...c,sessions:valid().sessions}),/central/);
 assert.throws(()=>validateConfig({...c,centralKey:'wrong'}),/central/);
});
const prodKey=(role='anon')=>'e30.'+Buffer.from(JSON.stringify({role,ref:'vgsepaaewbctjsjcpeta'})).toString('base64url')+'.signature-test';
const prod=()=>({entorno:'produccion',url:PROD_URL,anonKey:prodKey(),central:true,centralKey:'c'.repeat(64),sessions:[]});
test('producción: solo servidor central de gestlok.com.ar con clave pública',()=>{
 const c=validateConfig(prod());
 assert.equal(c.entorno,'produccion');assert.equal(c.testOnly,false);assert.equal(c.enableTestMessages,true);assert.equal(c.central,true);
 assert.throws(()=>validateConfig({...prod(),url:TEST_URL}),/producción/);
 assert.throws(()=>validateConfig({...prod(),anonKey:key()}),/pública/);
 assert.throws(()=>validateConfig({...prod(),anonKey:prodKey('service_role')}),/pública/);
 assert.throws(()=>validateConfig({...prod(),testOnly:true}),/ensayo/);
 assert.throws(()=>validateConfig({...prod(),central:false}),/central/);
 assert.throws(()=>validateConfig({...prod(),sessions:valid().sessions}),/central/);
 assert.throws(()=>validateConfig({...prod(),entorno:'otro'}),/Entorno/);
});
test('Prueba y Producción usan carpetas privadas distintas y Prueba sigue igual',()=>{
 assert.notEqual(privateRoot('prueba'),privateRoot('produccion'));
 assert.equal(privateRoot(),privateRoot('prueba'));
 assert.equal(validateConfig(valid()).entorno,'prueba');
 assert.throws(()=>validateConfig({...valid(),entorno:'prueba',url:PROD_URL}),/Prueba/);
});

test('production pilot has a hard 24-hour UTC window and waits without polling',async()=>{
 const {PRODUCTION_PILOT,pilotDeadline,pilotScheduledStart}=await import('./config.mjs');
 const start=Date.parse('2026-12-27T02:00:00Z'),end=start+86400000;
 const permit={desde:new Date(start).toISOString(),hasta:new Date(end).toISOString()};
 assert.deepEqual(PRODUCTION_PILOT.locales,['mi-gusto-munro']);
 assert.equal(Date.parse(PRODUCTION_PILOT.hasta)-Date.parse(PRODUCTION_PILOT.desde),300000);
 assert.equal(pilotDeadline(PRODUCTION_PILOT,Date.parse(PRODUCTION_PILOT.hasta)),0);
 assert.equal(pilotScheduledStart(permit,start-1000),start);
 assert.equal(pilotScheduledStart(permit,start),0);
 assert.equal(pilotScheduledStart(permit,start-86400001),0);
 assert.equal(pilotScheduledStart(null,start),0);
 assert.equal(pilotDeadline(permit,start-1),0);
 assert.equal(pilotDeadline(permit,start),end);
 assert.equal(pilotDeadline(permit,end-1),end);
 assert.equal(pilotDeadline(permit,end),0);
 assert.equal(pilotDeadline({...permit,hasta:new Date(end+1).toISOString()},start),0);
 assert.equal(pilotDeadline({desde:'bad',hasta:'bad'},start),0);
});

test('circuit budget cuts repeated requests or measured response bytes without resetting after the window',async()=>{
 const {createPilotBudget}=await import('./config.mjs');let t=0;
 const b=createPilotBudget({now:()=>t,windowMs:100,maxCalls:3,maxWindowBytes:100,maxTotalBytes:1000});
 assert.ok(b.begin());assert.ok(b.begin());assert.ok(b.begin());assert.equal(b.begin(),null);assert.equal(b.reason(),'rpc_limit');t=200;assert.equal(b.begin(),null);
 const c=createPilotBudget({now:()=>t,windowMs:100,maxCalls:100,maxWindowBytes:100,maxTotalBytes:1000});
 assert.equal(c.finish(c.begin(),60),null);assert.equal(c.finish(c.begin(),40),'response_bytes_limit');assert.equal(c.begin(),null);
});
