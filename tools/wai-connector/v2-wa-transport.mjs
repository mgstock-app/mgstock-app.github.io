// Transport QA adapter for a pre-paired, encrypted local Baileys session.
// No QR, remote auth, auto-reconnect, old RPC, or real socket creation in this module.
// The caller supplies an explicitly authorized test socket and trusted local auth.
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
export function normalizeQaInbound({message,scope,expected,tester,now=Date.now()}){
 if(!scope||!UUID.test(scope.linea||'')||!UUID.test(scope.sucursal||'')||!valid(expected)||!valid(tester)||phone(expected)===phone(tester)||
 !message?.key||message.key.fromMe!==false||typeof message.key.id!=='string'||message.key.id.length<1||message.key.id.length>150)return null;
 const remote=message.key.remoteJid,alternate=message.key.remoteJidAlt;
 const contact=jidNumber(remote)??((typeof remote==='string'&&/^[0-9]+(?::\d+)?@lid$/.test(remote))?jidNumber(alternate):null);
 if(!contact||contact!==phone(tester)||contact===phone(expected))return null;
 const seconds=timestamp(message.messageTimestamp),ms=seconds*1000;
 if(!Number.isFinite(ms)||ms<now-120000||ms>now+10000)return null;
 const t=textOf(message.message);
 // Text only in this QA; media/unknown routes require explicit policy and caps.
 if(t===null)return null;
 const event=createHash('sha256').update(JSON.stringify([scope.sucursal,scope.linea,contact,message.key.id])).digest('hex');
 return {evento:event,contacto:contact,texto:t,fecha:Math.floor(ms)};
}
export async function createQaWaTransport({assignment,scope,socket,auth,onInbound=async()=>{},onDelivery=async()=>{},now=Date.now,timeoutMs=7000}={}){
 if(!assignment||!scope||!valid(assignment.number)||!valid(assignment.tester)||!socket?.ev?.on||
 typeof socket.query!=='function'||typeof socket.sendMessage!=='function'||typeof socket.end!=='function'||
 auth?.state?.creds?.registered!==true||typeof auth.saveCreds!=='function'||typeof auth.flush!=='function'||typeof auth.close!=='function'||
 !Number.isSafeInteger(timeoutMs)||timeoutMs<20||timeoutMs>7000)throw Error('Transporte QA no vinculado');
 let connected=socket.ws?.isOpen===true,closed=false,confirmedClosed=false,closing=null,active=false,networkPending=null,draining=null;
 const queue=[],seen=new Set(),sent=new Map(),acknowledged=new Set(),receiptTasks=new Set();
 const currentNumber=()=>jidNumber(socket.user?.id??auth.state.creds.me?.id);
 const ready=()=>active&&connected&&!closed&&socket.ws?.isOpen===true&&currentNumber()===phone(assignment.number);
 const deactivateReceiver=()=>{active=false;};
 function drop(){active=false;connected=false;queue.length=0;}
 function drain(){
  if(draining||!ready())return draining??Promise.resolve();
  draining=(async()=>{while(ready()&&queue.length){const item=queue.shift();if(now()-item.fecha>120000||seen.has(item.evento))continue;
   if(seen.size>=2048){deactivateReceiver();break;}seen.add(item.evento);
   await onInbound(item);
  }})().catch(()=>{deactivateReceiver();}).finally(()=>{draining=null;});
  return draining;
 }
 const onUpsert=e=>{
  if(closed||!['notify','append'].includes(e?.type)||!Array.isArray(e.messages))return;
  for(const m of e.messages.slice(0,50)){
   if(queue.length>=50)break;
   const item=normalizeQaInbound({message:m,scope,expected:assignment.number,tester:assignment.tester,now:now()});
   if(item)queue.push(item);
  }
  if(active)void drain();
 };
 const onUpdate=updates=>{
  if(!ready()||!Array.isArray(updates))return;
  for(const u of updates.slice(0,50)){
   const id=u?.key?.id,ref=sent.get(id);
   if(!ref||acknowledged.has(id)||u.key.fromMe!==true||jidNumber(u.key.remoteJid)!==phone(assignment.tester)||
    !Number.isInteger(u.update?.status)||u.update.status<3||u.update.status>5)continue;
   acknowledged.add(id);const job=Promise.resolve().then(()=>onDelivery(ref)).catch(()=>{deactivateReceiver();});receiptTasks.add(job);void job.finally(()=>receiptTasks.delete(job));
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
 async function send({destino,texto,trabajo_id,reserva,signal}={}){
  if(!ready()||signal?.aborted||phone(destino)!==phone(assignment.tester)||typeof texto!=='string'||!texto||texto.length>2048||
   !UUID.test(trabajo_id||'')||!UUID.test(reserva||'')||networkPending)return {accepted:false};
  networkPending=(async()=>{
   try{const result=await socket.sendMessage(phone(destino)+'@s.whatsapp.net',{text:texto});
    const id=result?.key?.id;if(!id||typeof id!=='string'||sent.has(id)||sent.size>=1024)return {accepted:false};
    sent.set(id,{trabajo_id,reserva});return {accepted:!closed&&!signal?.aborted};
   }catch{return {accepted:false};}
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
