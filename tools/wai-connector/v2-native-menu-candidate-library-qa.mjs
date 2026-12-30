// Run only with the isolated candidate dependency, not the production connector.
import assert from 'node:assert/strict';import{createRequire}from'node:module';import{pathToFileURL}from'node:url';import{nativeMenuContent,nativeMenuReply}from'./v2-native-menu-candidate.mjs';
const root=process.env.WAI_NATIVE_CANDIDATE_ROOT;if(!root)throw Error('Isolated candidate required');
const req=createRequire(root+'/package.json'),b=await import(pathToFileURL(req.resolve('baileys')).href);
assert.equal(typeof b.generateWAMessageContent,'function');assert.equal(typeof b.getInteractiveResponse,'function');
const body='Elegí Carta, Promociones, Pedido o Persona';
const content=nativeMenuContent({tipo:'texto',texto:body,consulta:'inicio',capable:true});
const generated=await b.generateWAMessageContent(content,{upload:()=>{throw Error('No se permite subir media')}});
const interactive=generated.interactiveMessage??generated.viewOnceMessage?.message?.interactiveMessage;
assert.ok(interactive?.nativeFlowMessage?.buttons?.length===4,'Expected real native quick replies protobuf');
for(const btn of interactive.nativeFlowMessage.buttons){assert.equal(btn.name,'quick_reply');const p=JSON.parse(btn.buttonParamsJson);assert(p.id.startsWith('wai2:'));}
const raw={key:{id:'test',remoteJid:'12025550199@s.whatsapp.net',fromMe:false},message:{templateButtonReplyMessage:{selectedId:'wai2:carta',selectedDisplayText:'Carta'}}};
const reply=b.getInteractiveResponse(raw);assert.equal(nativeMenuReply(reply),'Carta');
console.log('Real candidate native button encoding and decoded reply verified offline; no socket, auth, WhatsApp or Supabase.');

// Verify candidate can reopen an rc14-created synthetic encrypted store; no customer credentials.
import {mkdtemp,rm,realpath} from 'node:fs/promises';import{join}from'node:path';import{tmpdir}from'node:os';import{localEncryptedAuth}from'./v2-auth-standalone.mjs';
const old=await import(pathToFileURL(req.resolve('@whiskeysockets/baileys')).href);
const deps=x=>({initAuthCreds:x.initAuthCreds,BufferJSON:x.BufferJSON,proto:x.proto});
for(const name of ['makeWASocket','initAuthCreds','fetchLatestWaWebVersion'])assert.equal(typeof b[name],'function',name);
const dir=await mkdtemp(join(await realpath(tmpdir()),'wai-native-auth-fixture-'));let opened;
try{
 opened=await localEncryptedAuth({directory:dir,context:'test-only-no-real-session',deps:deps(old)});
 const registrationId=opened.state.creds.registrationId;
 await opened.state.keys.set({'message-secret':{'fixture':{secret:Buffer.alloc(32,7),timestampS:1}}});await opened.close();opened=null;
 opened=await localEncryptedAuth({directory:dir,context:'test-only-no-real-session',deps:deps(b)});
 assert.equal(opened.state.creds.registrationId,registrationId);assert.deepEqual((await opened.state.keys.get('message-secret',['fixture'])).fixture.secret,Buffer.alloc(32,7));
 const ids=[];for await(const k of opened.state.keys.listIds('message-secret'))ids.push(k);assert.deepEqual(ids,['fixture']);
 await opened.close();opened=null;
 console.log('Synthetic rc14 encrypted store compatible with candidate read and local enumeration.');
}finally{if(opened)await opened.close().catch(()=>{});await rm(dir,{recursive:true,force:true});}
