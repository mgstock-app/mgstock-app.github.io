import test from'node:test';import assert from'node:assert/strict';import{createHash,createHmac,createCipheriv,randomBytes}from'node:crypto';import{EventEmitter}from'node:events';
import{createCommercialPollMenu,pollMenuDefinition}from'./v2-commercial-poll-menu.mjs';
import{createActualCommercialRoom}from'./v2-actual-commercial-runtime.mjs';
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

test('real encrypted vote pipeline through room: greeting → long configured categories → photo → typed order, isolated two stores',async()=>{
 const categories=['Empanadas y promociones para compartir','Pizzas family ocho porciones especiales','Pizzas individuales con bebidas y promos','Almuerzos especiales y acompañamientos','Bebidas sin alcohol y variedades frescas','Postres artesanales y opciones dulces','Promos individuales y combos deliciosos','Promos para compartir con toda la familia'];
 const body='📋 Carta con fotos y precios\nElegí una categoría:\n'+categories.map(c=>'• '+c+'\n').join('')+'Escribí CATEGORÍA + nombre, PEDIDO o PERSONA.';
 assert(body.length>255);assert.equal(pollMenuDefinition({tipo:'texto',consulta:'carta',categorias:categories,texto:body}).name,'📋 Carta con fotos y precios\nElegí una categoría:');
 assert.equal(pollMenuDefinition({tipo:'texto',consulta:'carta',categorias:categories,texto:'Texto personalizado '+body}),null);
 async function fixture(base){
  const a={sucursal:uid(base),linea:uid(base+1),equipo:uid(base+2),instancia:uid(base+3),number:assignment.number},s={sucursal:a.sucursal,linea:a.linea,equipo:a.equipo,instancia:a.instancia,generacion:uid(base+4)};
  const sent=[],calls=[],jobs=[],events=new Set(),ev=new EventEmitter();let seq=0,job=base+10,downloaded=0;
  const socket={ev,user:{id:me},ws:{isOpen:true},query:async()=>({tag:'iq',attrs:{type:'result'}}),sendMessage:async(jid,content,opts)=>{sent.push({jid,content,opts});return{key:{id:opts?.messageId||'TEXT'+sent.length}}},end(){this.ws.isOpen=false}};
  const auth={state:{creds:{registered:true}},saveCreds:async()=>{},flush:async()=>{},close:async()=>{}};
  const room=createActualCommercialRoom({assignment:a,scope:s,allowed:()=>true,fence:{check:()=>true,canSend:()=>true},authReady:async()=>true,timeoutMs:1000,
   openTransport:async({canSend})=>createCommercialWaTransport({assignment:a,scope:s,socket,auth,authorized:true,canSend,pollCapability:{decryptVote:lib.decryptPollVote,newMessageId:()=> 'POLL'+base+'_'+(++seq)},now:()=>now,onInbound:x=>room.receive(x),mediaBudget:{download:async(m,local)=>{assert.equal(local,a.sucursal);assert.equal(m.sucursal,a.sucursal);downloaded++;return Buffer.from([255,216,255,217]);}}}),
   business:async(scope,name,data)=>{assert.deepEqual(scope,s);calls.push(name);
    if(name==='recibir'){
     if(events.has(data.evento))return{estado:'duplicado'};events.add(data.evento);
     const text=data.texto;let j={estado:'reservado',trabajo_id:uid(job++),reserva:uid(job++),tipo:'texto',destino:data.contacto,texto:'¡Hola! ¿En qué podemos ayudarte?',interaccion:{consulta:'inicio'},mas:false};
     if(text==='Carta')j={...j,texto:body,interaccion:{consulta:'carta',categorias:categories}};
     else if(text==='CATEGORÍA empanadas y promociones para compartir')j={...j,texto:'Precios y disponibilidad',interaccion:null,media:{kind:'carta',sucursal:a.sucursal,url:'https://gestlok.com.ar/chat/carta-wai/empanadas-promos.jpg',bytes:286209,caption:'Precios y disponibilidad'}};
     else if(text==='Pedido')j={...j,tipo:'pedido',texto:'Ingresá https://example.invalid/local-'+base,interaccion:null};
     jobs.push(j);return{estado:'admitido'};
    }
    if(name==='tomar')return jobs.shift()??{estado:'sin_trabajo'};
    if(name==='resultado'&&data.media_enviada===true){jobs.push({estado:'reservado',trabajo_id:uid(job++),reserva:uid(job++),tipo:'texto',destino:pn.split('@')[0],texto:'¿Qué te gustaría hacer ahora? Escribí CARTA.',interaccion:{consulta:'foto_nav',categoria:'empanadas y promociones para compartir',otras:true,promos:true,pedido:true},mas:false});return{estado:'registrado',mas:true};}
    return{estado:'registrado'};
   }});
  await room.tick();room.setControl({...s,estado:'titular',senal:true,pendiente:false});await room.tick();
  const emit=m=>ev.emit('messages.upsert',{type:'notify',messages:[m]});
  const flush=()=>new Promise(r=>setImmediate(r));
  const typed=(id,text)=>({key:{id,fromMe:false,remoteJid:pn},messageTimestamp:Math.floor(now/1000),message:{conversation:text}});
  return{room,sent,calls,emit,flush,typed,downloads:()=>downloaded};
 }
 const a=await fixture(100),b=await fixture(200);
 a.emit(a.typed('IN1','Hola'));b.emit(b.typed('IN1','Hola'));await a.flush();
 assert.equal(a.sent.length,1);assert.equal(b.sent.length,1);
 const first=a.sent[0];
 const vote=event(first.opts.messageId,first.content.poll.messageSecret,['Ver carta con fotos']);
 a.emit(vote);b.emit(vote);await a.flush();assert.equal(b.sent.length,1);assert.equal(a.sent.length,2);
 const second=a.sent[1],wire=await lib.generateWAMessageContent(second.content);
 assert.equal(wire.pollCreationMessageV3.selectableOptionsCount,1);
 assert.deepEqual(wire.pollCreationMessageV3.options.map(o=>o.optionName),categories);
 const choice=event(second.opts.messageId,second.content.poll.messageSecret,[categories[0]],pn,undefined,'VOTE2');
 a.emit(choice);a.emit(choice);await a.flush();assert.equal(a.sent.length,4);assert.equal(a.downloads(),1);assert.deepEqual(a.sent[2].content,{image:Buffer.from([255,216,255,217]),caption:'Precios y disponibilidad'});
 const nav=a.sent[3],navWire=await lib.generateWAMessageContent(nav.content);assert.equal(navWire.pollCreationMessageV3.name,'¿Qué te gustaría hacer ahora?');assert.deepEqual(navWire.pollCreationMessageV3.options.map(o=>o.optionName),['Ver otras promociones / carta','Ver productos y precios','Hacer un pedido','Hablar con una persona']);
 const next=event(nav.opts.messageId,nav.content.poll.messageSecret,['Hacer un pedido'],pn,undefined,'VOTE3');a.emit(next);a.emit(next);b.emit(next);await a.flush();assert.deepEqual(a.sent[4].content,{text:'Ingresá https://example.invalid/local-100'});
 assert.deepEqual(a.calls,['recibir','tomar','resultado','recibir','tomar','resultado','recibir','tomar','resultado','tomar','resultado','recibir','tomar','resultado']);
 assert.equal(b.calls.length,3);assert.equal(b.downloads(),0);
 await a.room.stop();await b.room.stop();
});
