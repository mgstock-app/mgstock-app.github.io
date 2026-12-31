// Draft commercial WhatsApp transport for pre-paired encrypted auth.
// No legacy RPC, QR, socket creation, downloads or unsolicited sending in this module.
// Every send requires an exact reserved job checked by the caller and current lease authority.
import{nativeMenuContent,nativeMenuReply}from'./v2-native-menu-candidate.mjs';
import{createCommercialPollMenu}from'./v2-commercial-poll-menu.mjs';
import{validCommercialJobMedia,resolveCommercialMediaContent}from'./v2-commercial-media.mjs';
import {createHash} from 'node:crypto';
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const phone=x=>typeof x==='string'?x.replace(/^\+/,''):'';
const valid=x=>/^[1-9][0-9]{7,14}$/.test(phone(x));
function jidNumber(jid){const m=/^([1-9][0-9]{7,14})(?::\d+)?@s\.whatsapp\.net$/.exec(jid||'');return m?.[1]??null;}
function textOf(message){
 const m=message?.ephemeralMessage?.message??message;
 const x=m?.conversation??m?.extendedTextMessage?.text;
 return typeof x==='string'&&x.length>0&&x.length<=4096?x:null;
}
function timestamp(v){try{if(typeof v==='bigint')return Number(v);if(typeof v==='number')return v;if(typeof v?.toNumber==='function')return v.toNumber();return NaN;}catch{return NaN;}}
function delay(ms){return new Promise(r=>setTimeout(r,ms));}
export function normalizeCommercialInbound({message,scope,expected,now=Date.now(),nativeReply=null,pollVote=null}){
 if(!scope||!UUID.test(scope.linea||'')||!UUID.test(scope.sucursal||'')||!valid(expected)||
 !message?.key||message.key.fromMe!==false||typeof message.key.id!=='string'||message.key.id.length<1||message.key.id.length>150)return null;
 const remote=message.key.remoteJid,alternate=message.key.remoteJidAlt;
 const contact=jidNumber(remote)??((typeof remote==='string'&&/^[0-9]+(?::\d+)?@lid$/.test(remote))?jidNumber(alternate):null);
 if(!contact||contact===phone(expected))return null;
 const seconds=timestamp(message.messageTimestamp),ms=seconds*1000;
 if(!Number.isFinite(ms)||ms<now-120000||ms>now+10000)return null;
 const raw=message.message?.ephemeralMessage?.message??message.message;
 // No download, no media bytes in RPC. Only a non-content marker for manager review.
 let selected=null;if(typeof nativeReply==='function'){try{selected=nativeMenuReply(nativeReply(message));}catch{}}
 const t=pollVote?.text??textOf(message.message)??selected??(raw?.imageMessage||raw?.documentMessage||raw?.videoMessage||raw?.audioMessage?'[Adjunto recibido en WhatsApp]':null);
 if(t===null)return null;
 const event=createHash('sha256').update(JSON.stringify([scope.sucursal,scope.linea,contact,pollVote?'poll:'+pollVote.id:message.key.id])).digest('hex');
 return {evento:event,contacto:contact,texto:t,fecha:Math.floor(ms)};
}
export async function createCommercialWaTransport({assignment,scope,socket,auth,authorized=false,canSend,mediaBudget=null,nativeReply=null,pollCapability=null,onInbound=async()=>null,onDelivery=async()=>{},onOverflow=()=>{},now=Date.now,timeoutMs=7000}={}){
 if(authorized!==true||typeof canSend!=='function'||!assignment||!scope||!valid(assignment.number)||!socket?.ev?.on||
 typeof socket.query!=='function'||typeof socket.sendMessage!=='function'||typeof socket.end!=='function'||
 auth?.state?.creds?.registered!==true||typeof auth.saveCreds!=='function'||typeof auth.flush!=='function'||typeof auth.close!=='function'||
 !Number.isSafeInteger(timeoutMs)||timeoutMs<20||timeoutMs>7000)throw Error('Transporte comercial no autorizado');
 let connected=socket.ws?.isOpen===true,closed=false,confirmedClosed=false,closing=null,active=false,networkPending=null,draining=null;
 const queue=[],seen=new Map(),sent=new Map(),reservations=new Set(),acknowledged=new Set(),receiptTasks=new Set();
 const polls=pollCapability?createCommercialPollMenu({...pollCapability,ownJids:()=>[socket.user?.id,socket.user?.lid,auth.state.creds.me?.id,auth.state.creds.me?.lid],now}):null;
 const currentNumber=()=>jidNumber(socket.user?.id??auth.state.creds.me?.id);
 const ready=()=>active&&connected&&!closed&&socket.ws?.isOpen===true&&currentNumber()===phone(assignment.number);
 const deactivateReceiver=()=>{active=false;};
 function drop(){active=false;connected=false;queue.length=0;polls?.clear();}
 function drain(){
  if(draining||!ready()||!queue.length)return draining??Promise.resolve();
  draining=(async()=>{while(ready()&&queue.length){const item=queue.shift();if(now()-item.fecha>120000||seen.has(item.evento))continue;
   for(const [key,time] of seen)if(now()-time>120000)seen.delete(key);
   if(seen.size>=2048){queue.unshift(item);deactivateReceiver();onOverflow();break;}
   let result;try{result=await onInbound(item);}catch{}
   if(!['admitido','duplicado','excluido','humano','sin_respuesta'].includes(result?.estado)){if(now()-item.fecha<=120000)queue.unshift(item);deactivateReceiver();break;}
   seen.set(item.evento,item.fecha);
  }})().catch(()=>{deactivateReceiver();}).finally(()=>{draining=null;if(ready()&&queue.length)void drain();});
  return draining;
 }
 const onUpsert=e=>{
  if(closed||!['notify','append'].includes(e?.type)||!Array.isArray(e.messages))return;
  for(const m of e.messages.slice(0,200)){
   if(queue.length>=200){onOverflow();break;}
   const raw=m.message?.ephemeralMessage?.message??m.message;
   let pollVote=null;
   if(raw?.pollUpdateMessage){
    if(!connected||closed||!polls)continue;
    // Apply all normal ingress guards before consuming a poll.
    const envelope=normalizeCommercialInbound({message:{...m,message:{conversation:'poll-check'}},scope,expected:assignment.number,now:now()});
    if(!envelope)continue;
    pollVote=polls.vote(m,envelope.contacto);if(!pollVote)continue;
   }
   const item=normalizeCommercialInbound({message:m,scope,expected:assignment.number,now:now(),nativeReply:polls?null:nativeReply,pollVote});
   if(item&&!seen.has(item.evento)&&!queue.some(q=>q.evento===item.evento))queue.push(item);
  }
  if(active)void drain();
 };
 const onUpdate=updates=>{
  if(!ready()||!Array.isArray(updates))return;
  for(const u of updates.slice(0,50)){
   const id=u?.key?.id,ref=sent.get(id);
   if(!ref||acknowledged.has(id)||u.key.fromMe!==true||jidNumber(u.key.remoteJid)!==ref.destino||
    !Number.isInteger(u.update?.status)||u.update.status<3||u.update.status>5)continue;
   acknowledged.add(id);const job=Promise.resolve().then(()=>onDelivery({trabajo_id:ref.trabajo_id,reserva:ref.reserva})).catch(()=>{deactivateReceiver();});receiptTasks.add(job);void job.finally(()=>receiptTasks.delete(job));
  }
 };
 const onConnection=u=>{
  if(u?.connection==='open')connected=currentNumber()===phone(assignment.number)&&!closed;
  else if(u?.connection==='close')drop();
 };
 const onCreds=()=>{if(!closed)void auth.saveCreds().catch(()=>{drop();void close();});};
 const hooks=[['messages.upsert',onUpsert],['messages.update',onUpdate],['connection.update',onConnection],['creds.update',onCreds]];
 for(const [name,fn] of hooks)socket.ev.on(name,fn);
 function activateReceiver(){
  if(closed||!connected||socket.ws?.isOpen!==true||currentNumber()!==phone(assignment.number))return false;
  active=true;
  // Initial Baileys event buffer can keep fresh upserts until verified signal.
  if(socket.ev.isBuffering?.())socket.ev.flush();
  void drain();return true;
 }
 async function probe({signal}={}){
  if(closed||signal?.aborted||!connected||socket.ws?.isOpen!==true||currentNumber()!==phone(assignment.number))return {ok:false};
  deactivateReceiver();
  try{const r=await socket.query({tag:'iq',attrs:{to:'s.whatsapp.net',type:'get',xmlns:'w:p'},content:[{tag:'ping',attrs:{}}]},timeoutMs);
   return {ok:!closed&&!signal?.aborted&&connected&&r?.tag==='iq'&&r.attrs?.type==='result',numero:currentNumber()};
  }catch{return {ok:false};}
 }
 async function send({destino,texto,trabajo_id,reserva,media=null,tipo=null,interaccion=null,signal}={}){
  if(!ready()||signal?.aborted||!valid(destino)||phone(destino)===phone(assignment.number)||typeof texto!=='string'||!texto||texto.length>2048||
   !UUID.test(trabajo_id||'')||!UUID.test(reserva||'')||networkPending||reservations.has(reserva)||reservations.size>=1024||sent.size>=1024||canSend({scope,destino:phone(destino),trabajo_id,reserva})!==true)return {accepted:false};
  if(media!==null&&(!validCommercialJobMedia({tipo,media},scope.sucursal)||typeof mediaBudget?.download!=='function'))return {accepted:false,attempted:false};
  reservations.add(reserva); // Never attempt a reserved send twice, even if network acknowledgement is lost.
  networkPending=(async()=>{
   let poll=null;
   try{let content=nativeMenuContent({tipo,texto,consulta:interaccion?.consulta,categorias:interaccion?.categorias,capable:!polls&&typeof nativeReply==='function'&&!media});if(media){content=await resolveCommercialMediaContent({media,sucursal:scope.sucursal,texto,mediaBudget,signal,stillAllowed:()=>ready()&&canSend({scope,destino:phone(destino),trabajo_id,reserva})===true});if(!content||!ready()||signal?.aborted||canSend({scope,destino:phone(destino),trabajo_id,reserva})!==true)return{accepted:false,attempted:false};}if(polls&&!media){poll=polls.prepare(phone(destino),{tipo,texto,consulta:interaccion?.consulta,categorias:interaccion?.categorias,categoria:interaccion?.categoria,otras:interaccion?.otras,promos:interaccion?.promos,pedido:interaccion?.pedido});if(poll)content=poll.content;}
    const result=await socket.sendMessage(phone(destino)+'@s.whatsapp.net',content,poll?{messageId:poll.id}:undefined);if(poll&&!polls.settle(poll.id,result?.key?.id))return {accepted:false};
    const id=result?.key?.id;if(!id||typeof id!=='string'||sent.has(id)||sent.size>=1024)return {accepted:false};
    sent.set(id,{trabajo_id,reserva,destino:phone(destino)});const accepted=!closed&&!signal?.aborted;return {accepted,...(accepted&&polls&&media?.kind==='carta'&&content.image?{mediaEnviada:true}:{})};
   }catch{if(poll)polls?.settle(poll.id,null);return {accepted:false};}
  })();
  try{return await networkPending;}finally{networkPending=null;}
 }
 function close(){
  if(closing)return closing;closed=true;drop();
  closing=(async()=>{
   try{socket.end(undefined);
    const deadline=Date.now()+timeoutMs;
    while(socket.ws?.isOpen!==false&&Date.now()<deadline)await delay(20);
    if(socket.ws?.isOpen!==false)return false;
    if(networkPending||draining||receiptTasks.size){
     const work=Promise.allSettled([networkPending,draining,...receiptTasks].filter(Boolean)).then(()=>true);
     if(await Promise.race([work,delay(timeoutMs).then(()=>false)])!==true)return false;
    }
    await auth.flush();await auth.close();
    for(const [name,fn] of hooks){if(typeof socket.ev.off==='function')socket.ev.off(name,fn);else socket.ev.removeListener?.(name,fn);}
    confirmedClosed=true;return true;
   }catch{return false;}
  })();
  return closing;
 }
 return {registered:true,probe,send,close,isClosed:()=>confirmedClosed&&socket.ws?.isOpen===false,activateReceiver,deactivateReceiver};
}
