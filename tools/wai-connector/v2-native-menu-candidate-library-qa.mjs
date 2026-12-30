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
