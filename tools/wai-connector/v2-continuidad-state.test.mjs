import test from'node:test';import assert from'node:assert/strict';
import{mkdtemp,writeFile,readFile,rm,stat,realpath}from'node:fs/promises';import{tmpdir}from'node:os';import{join}from'node:path';import{createHash,generateKeyPairSync}from'node:crypto';
import{createDailyBudget}from'./v2-continuidad-budget.mjs';
import{openContinuityState}from'./v2-continuidad-state.mjs';
import{continuityAdmin}from'../../supabase/functions/gestlok-wai-v2-admin/v2-continuidad-admin.mjs';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),hash=x=>createHash('sha256').update(x).digest('hex');
const now=1700000000000,token='a'.repeat(64),ticket='fixture.ticket';
test('private state: stable public proof hash, exact signed import, kernel exclusion, atomic stale-write rejection',async()=>{
 const root=await mkdtemp(join(await realpath(tmpdir()),'wai-cont-state-'));let state;
 try{
  const {privateKey,publicKey}=generateKeyPairSync('ed25519'),pub=publicKey.export({type:'spki',format:'pem'}).toString(),authPath=join(root,'autorizacion.private.json');
  const config={version:2,role:'central',central:id(1),centralToken:token,centralTicket:ticket,deadline:now+600000,publicKey:pub,authorized:true,base:'https://fixture.invalid/'};
  await writeFile(authPath,JSON.stringify(config),{mode:0o600});
  state=await openContinuityState({root,role:'central',publicKey,now:()=>now});
  await assert.rejects(()=>openContinuityState({root,role:'central',publicKey,now:()=>now}));
  const code=await state.prepare();assert.deepEqual(await state.prepare(),code);assert.equal(code.central,id(1));assert(!Object.hasOwn(code,'proof'));assert(!Object.hasOwn(code,'token'));
  const proof=JSON.parse(await readFile(join(root,'continuidad-central.private.json'),'utf8')).proof;assert.equal(hash(proof),code.prueba_hash);
  const r=await continuityAdmin({enabled:true,client:{rpc:async()=>({data:{kind:'central',central:id(1),permiso:id(2),epoca:id(3),hash:hash(token),proofHash:code.prueba_hash,expires:now+86400000*7}})},body:{accion:'emitir',solicitud:id(19),central:id(1),locales:[id(4)],prueba_hash:code.prueba_hash,dias:7,confirma:true},ticketKey:'d'.repeat(64),privateKey,now:()=>now});
  assert.equal(r.status,200);
  await assert.rejects(()=>state.importPermit(r.body)); // a permit never initializes or resets saldo
  const day=new Date(now).toISOString().slice(0,10),baseline=await continuityAdmin({enabled:true,client:{rpc:async()=>({data:{kind:'central',central:id(1),hash:hash(token),proofHash:code.prueba_hash,day,issued:now}})},body:{accion:'baseline',central:id(1),prueba_hash:code.prueba_hash,confirma:true},privateKey,now:()=>now});
  assert.equal(baseline.status,200);await assert.rejects(()=>state.importBaseline({...baseline.body,day:'2028-01-01'}));assert.equal(await state.importBaseline(baseline.body),true);await assert.rejects(()=>state.importBaseline(baseline.body));
  await assert.rejects(()=>state.importPermit({...r.body,expires:r.body.expires+1}));assert.deepEqual(JSON.parse(await readFile(authPath,'utf8')),config);
  await state.importPermit(r.body);const authorized=JSON.parse(await readFile(authPath,'utf8'));assert.equal(authorized.deadline,config.deadline);assert.equal(authorized.centralTicket,ticket);assert.equal(authorized.continuidad.proof,proof);
  const next={...authorized,deadline:now+86400000,centralTicket:'replacement.ticket'};
  assert.equal(await state.persist(next,authorized.deadline+1),false);assert.equal(await state.persist({...next,central:id(9)},authorized.deadline),false);
  assert.equal(await state.persist(next,authorized.deadline),true);assert.deepEqual(JSON.parse(await readFile(authPath,'utf8')),next);if(process.platform!=='win32')assert.equal((await stat(authPath)).mode&0o077,0);
  assert.equal(await state.persist(next,authorized.deadline),false); // old compare cannot overwrite newer ticket
  const ledger=await createDailyBudget({load:state.loadBudget,save:state.saveBudget});assert(await ledger.begin('bytes',123));await state.close();state=null;
  const reopened=await openContinuityState({root,role:'central',publicKey,now:()=>now});assert.deepEqual(await reopened.prepare(),code);const afterCrash=await createDailyBudget({load:reopened.loadBudget,save:reopened.saveBudget});assert.equal(afterCrash.stats().calls,1);assert.equal(afterCrash.stats().bytes,123);assert.deepEqual(afterCrash.stats().pending,[]);await rm(join(root,'continuidad-central.budget.json'));await assert.rejects(()=>reopened.importPermit(r.body));await assert.rejects(()=>reopened.loadBudget());await reopened.close();
 }finally{await state?.close();await rm(root,{recursive:true,force:true});}
});
