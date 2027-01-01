import test from 'node:test';import assert from 'node:assert/strict';import{createHash,generateKeyPairSync,verify}from'node:crypto';
import{continuityAdmin}from'../../supabase/functions/gestlok-wai-v2-admin/v2-continuidad-admin.mjs';
import{verifyContinuityCredential}from'./v2-continuidad-credential.mjs';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),hash=x=>createHash('sha256').update(x).digest('hex');
const now=1700000000000,key='a'.repeat(64),token='b'.repeat(64),proof='c'.repeat(64);
const {privateKey,publicKey}=generateKeyPairSync('ed25519');
test('admin continuity is optional, requires exact explicit confirmation, and signs only SQL-confirmed scope',async()=>{
 const calls=[],body={accion:'emitir',solicitud:id(19),central:id(1),locales:[id(2),id(3)],prueba_hash:hash(proof),dias:30,confirma:true};
 const client={rpc:async(name,args)=>{calls.push({name,args});return {data:{kind:'central',central:id(1),permiso:id(4),epoca:id(5),hash:hash(token),proofHash:hash(proof),expires:now+30*86400000}}}};
 const params={enabled:true,client,body,ticketKey:key,privateKey,now:()=>now};
 assert.equal((await continuityAdmin({...params,enabled:false})).status,403);
 assert.equal((await continuityAdmin({...params,body:{...body,confirma:false}})).status,400);
 assert.equal((await continuityAdmin({...params,body:{...body,locales:[id(2),id(2)]}})).status,400);
 assert.equal((await continuityAdmin({...params,body:{...body,dias:31}})).status,400);
 assert.equal(calls.length,0);
 const r=await continuityAdmin(params);assert.equal(r.status,200);assert.equal(calls.length,1);assert.deepEqual(calls[0].args.p_locales,[id(2),id(3)]);
 const {firma,...envelope}=r.body;
 assert(verify(null,Buffer.from('WAI_V2_CONTINUIDAD_PERMISO\0'+JSON.stringify(envelope)),publicKey,Buffer.from(firma,'base64url')));
 assert(verifyContinuityCredential(envelope.credential,{key,kind:'central',scope:{central:id(1)},token,proof,now}));
 assert.equal((await continuityAdmin({...params,client:{rpc:async()=>({data:null})}})).status,403);
 assert.equal((await continuityAdmin({...params,client:{rpc:async()=>({data:{kind:'central',central:id(9)}})}})).status,403);
});
test('manual list strips secrets and permission revocation requires confirmation',async()=>{
 const calls=[],client={rpc:async(name,args)=>{calls.push({name,args});return {data:name.endsWith('listar')?[{permiso:id(4),clase:'equipo',identidad:id(2),sucursal:id(3),hasta:new Date(now).toISOString(),locales:[id(3)],hash:hash(token),proofHash:hash(proof)}]:true}}};
 const p={enabled:true,client,body:{accion:'listar'}},r=await continuityAdmin(p);
 assert.equal(r.status,200);assert.equal(r.body.permisos.length,1);assert(!Object.hasOwn(r.body.permisos[0],'hash'));
 assert.equal((await continuityAdmin({...p,body:{accion:'revocar',permiso:id(4),confirma:false}})).status,400);assert.equal(calls.length,1);
 assert.equal((await continuityAdmin({...p,body:{accion:'revocar',permiso:id(4),confirma:true}})).body.revocado,true);assert.equal(calls.length,2);
});
