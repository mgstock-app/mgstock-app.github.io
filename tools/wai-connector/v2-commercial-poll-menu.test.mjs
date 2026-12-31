import test from'node:test';import assert from'node:assert/strict';import{createHash,createHmac,createCipheriv,randomBytes}from'node:crypto';import{EventEmitter}from'node:events';
import{createCommercialPollMenu,pollMenuDefinition}from'./v2-commercial-poll-menu.mjs';
import{createCommercialWaTransport}from'./v2-wa-commercial.mjs';
const lib=await import(process.env.WAI_POLL_BAILEYS||'@whiskeysockets/baileys');
const me='5491100000001@s.whatsapp.net',pn='5491100000002@s.whatsapp.net',lid='123456789@lid',uid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const now=Date.now(),scope={linea:uid(1),sucursal:uid(2)},assignment={number:me.split('@')[0]};
function encrypted(id,secret,labels,voter=pn){
 const hm=(data,key)=>createHmac('sha256',key).update(data).digest();
 const sign=Buffer.concat([Buffer.from(id),Buffer.from(me),Buffer.from(voter),Buffer.from('Poll Vote'),Buffer.from([1])]);
 const key=hm(sign,hm(secret,Buffer.alloc(32))),iv=randomBytes(12);
 const plain=lib.proto.Message.PollVoteMessage.encode({selectedOptions:labels.map(x=>createHash('sha256').update(x).digest())}).finish();
 const cipher=createCipheriv('aes-256-gcm',key,iv);cipher.setAAD(Buffer.from(id+'\0'+voter));
 return{encPayload:Buffer.concat([cipher.update(plain),cipher.final(),cipher.getAuthTag()]),encIv:iv};
}
function event(id,secret,labels,remote=pn,alt,vid='VOTE1'){
 return {key:{id:vid,fromMe:false,remoteJid:remote,remoteJidAlt:alt},messageTimestamp:Math.floor(now/1000),message:{pollUpdateMessage:{pollCreationMessageKey:{id,fromMe:true,remoteJid:remote},vote:encrypted(id,secret,labels,remote)}}};
}
test('real Baileys protocol poll, single selection, LID/PN scope, repeat/tamper/TTL',async()=>{
 let t=now,id=0;const p=createCommercialPollMenu({decryptVote:lib.decryptPollVote,newMessageId:()=> 'POLL'+(++id),ownJids:()=>[me],now:()=>t});
 const menu={tipo:'texto',texto:'¡Hola! Elegí escribiendo 1, 2, 3 o 4.',consulta:'inicio'};
 const definition=pollMenuDefinition(menu);assert.equal(definition.name,'¡Hola! ¿En qué podemos ayudarte?');assert.deepEqual(definition.choices,[['Ver carta con fotos','Carta'],['Horarios y ubicación','Horarios y ubicación'],['Hacer un pedido','Pedido'],['Hablar con una persona','Persona']]);
 let x=p.prepare(pn.split('@')[0],menu);assert.ok(x);const wire=await lib.generateWAMessageContent(x.content);
 assert.equal(wire.pollCreationMessageV3.selectableOptionsCount,1);assert.equal(wire.pollCreationMessageV3.name,'¡Hola! ¿En qué podemos ayudarte?');assert.deepEqual(wire.pollCreationMessageV3.options.map(o=>o.optionName),definition.choices.map(o=>o[0]));assert.deepEqual(Buffer.from(wire.messageContextInfo.messageSecret),x.content.poll.messageSecret);
 assert.equal(p.settle(x.id,x.id),true);const secret=x.content.poll.messageSecret;
 assert.equal(p.vote(event(x.id,secret,['Hacer un pedido'],'5491100000003@s.whatsapp.net'),pn.split('@')[0]),null);
 assert.equal(p.vote(event(x.id,secret,['Carta'],lid),pn.split('@')[0]),null);
 assert.equal(p.vote(event(x.id,secret,['Ver carta con fotos','Hacer un pedido']),pn.split('@')[0]),null);
 const tampered=event(x.id,secret,['Hacer un pedido']);tampered.message.pollUpdateMessage.vote.encPayload[0]^=1;assert.equal(p.vote(tampered,pn.split('@')[0]),null);
 assert.deepEqual(p.vote(event(x.id,secret,['Hacer un pedido'],lid,pn),pn.split('@')[0]),{id:x.id,text:'Pedido'});
 assert.equal(p.vote(event(x.id,secret,['Ver carta con fotos'],pn,undefined,'VOTE2'),pn.split('@')[0]),null);
 x=p.prepare(pn.split('@')[0],menu);p.settle(x.id,x.id);assert.deepEqual(p.vote(event(x.id,x.content.poll.messageSecret,['Horarios y ubicación']),pn.split('@')[0]),{id:x.id,text:'Horarios y ubicación'});
 x=p.prepare(pn.split('@')[0],{...menu,consulta:'carta',categorias:['Empanadas','Pizzas']});p.settle(x.id,x.id);t+=1800001;
 assert.equal(p.vote(event(x.id,x.content.poll.messageSecret,['Pizzas']),pn.split('@')[0]),null);
 assert.equal(pollMenuDefinition({...menu,texto:'Pedido https://example.invalid'}),null);assert.equal(pollMenuDefinition({...menu,consulta:'pedido'}),null);
});
test('v2 transport sends one poll, canonical event once, direct order text unchanged, closed forgets',async()=>{
 let seq=0;const ev=new EventEmitter(),sent=[],inbound=[],socket={ev,user:{id:me},ws:{isOpen:true},query:async()=>({tag:'iq',attrs:{type:'result'}}),sendMessage:async(jid,content,opts)=>{sent.push({jid,content,opts});return{key:{id:opts?.messageId||'TEXT'+sent.length}}},end(){this.ws.isOpen=false}};
 const auth={state:{creds:{registered:true}},saveCreds:async()=>{},flush:async()=>{},close:async()=>{}};
 const transport=await createCommercialWaTransport({assignment,scope,socket,auth,authorized:true,canSend:()=>true,pollCapability:{decryptVote:lib.decryptPollVote,newMessageId:()=> 'POLL'+(++seq)},now:()=>now,onInbound:async x=>{inbound.push(x);return{estado:'admitido'}},timeoutMs:50});
 transport.activateReceiver();const dest=pn.split('@')[0],send=(n,text,consulta)=>transport.send({destino:dest,texto:text,trabajo_id:uid(n),reserva:uid(n+50),tipo:'texto',interaccion:{consulta}});
 assert.equal((await send(3,'¡Hola! ¿En qué podemos ayudarte?','inicio')).accepted,true);assert.equal(sent.length,1);
 const x=sent[0];const evt=event(x.opts.messageId,x.content.poll.messageSecret,['Hacer un pedido']);
 ev.emit('messages.upsert',{type:'notify',messages:[evt,{...evt,key:{...evt.key,id:'VOTE2'}}]});await new Promise(r=>setImmediate(r));assert.equal(inbound.length,1);assert.equal(inbound[0].texto,'Pedido');
 assert.equal((await send(4,'Ingresá https://example.invalid','pedido')).accepted,true);assert.deepEqual(sent[1].content,{text:'Ingresá https://example.invalid'});
 await transport.close();ev.emit('messages.upsert',{type:'notify',messages:[evt]});assert.equal(inbound.length,1);
});
