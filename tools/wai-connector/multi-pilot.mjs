// Shared socket, isolated per-contact workers. Open intake is server-authorized
// for an explicit test line, ONLY from a fresh direct incoming message.
import {pilotTransport} from './pilot.mjs';
import {phoneKey} from './session.mjs';
const pn=jid=>{const m=/^([1-9]\d{7,14})(?::\d+)?@(?:s\.whatsapp\.net|hosted)$/.exec(jid||'');return m?m[1]+'@s.whatsapp.net':null;};
const phoneJid=jid=>pn(jid)?phoneKey('+'+pn(jid).split('@')[0]):null;
const isLid=jid=>/^\d{1,20}(?::\d+)?@(?:lid|hosted\.lid)$/.test(jid||'');
const usable=g=>g&&typeof g.id==='string'&&phoneKey(g.tester)&&Number.isFinite(Date.parse(g.vence_at))&&Number.isFinite(Date.parse(g.creado_at));
export function multiPilotTransport({rpc,active,initialGrants=[],initialOpen=false,initialRevision=null,centralAllowed=false,lightweight=false,diagnostic=()=>{},logger=()=>{},workerFactory=pilotTransport,now=Date.now,...opts}){
 const children=new Map(),admissions=new Map(),humanNotices=new Map(),recentAdmissions=new Map(),identityFlights=new Map();
 // Preserve immediate event-driven work; reduce redundant polling when verified and idle.
 const idleSweepMs=30000,idlePendingMs=5000;
 const pendingFreshMs=12000;
 let lastPendingOk=null,serverOffset=0;
 const serverNow=()=>now()+serverOffset;
 let inFlight=0,epoch=0,working=false,checkingPending=false,pendingRetryAt=0,open=initialOpen===true,lastRevision=initialRevision,sequence=0;
 function add(g,admitted=false){
  if(!usable(g))return null;
  if(lightweight&&children.size>=200&&!children.has(g.id)){
   const evict=[...children].find(([,c])=>c.worker.idle?.()===true);
   if(!evict)return null;children.delete(evict[0]);evict[1].worker.reset();
  }
  const old=children.get(g.id);
  if(old){if(phoneKey(old.grant.tester)!==phoneKey(g.tester)){children.delete(g.id);old.worker.reset();}else{old.grant=g;return old;}}
  const entry={grant:g,worker:null,lastTick:null,lastSeen:now(),added:admitted?++sequence:0};
  const localRpc=(name,args)=>{
   if(args.p_piloto&&args.p_piloto!==g.id)return Promise.resolve(null);
   if(name!=='gestlok_chat_wai_piloto_motor'&&name!=='gestlok_chat_wai_recibir_imagen')return Promise.resolve(null);
   return rpc(name,{...args,p_piloto:g.id});
  };
  entry.worker=workerFactory({...opts,lightweight,now,rpc:localRpc,active:()=>active()&&children.get(g.id)===entry,initialGrant:g,logger});
  children.set(g.id,entry);return entry;
 }
 function reconcile(grants,snapshot=sequence){
  // Inventory v2 is a server-authorized window of at most 200 contacts.
  // This is NOT a concurrency limit: the worker pool remains capped at eight.
  if(!Array.isArray(grants)||grants.length>(open?200:5)||grants.some(g=>!usable(g))||new Set(grants.map(g=>g.id)).size!==grants.length||new Set(grants.map(g=>phoneKey(g.tester))).size!==grants.length)grants=[];
  const ids=new Set(grants.map(g=>g.id));
  for(const [id,c] of children)if(!ids.has(id)&&c.added<=snapshot&&(!lightweight||!open||Date.parse(c.grant.vence_at)<=serverNow()||(c.worker.idle?.()===true&&now()-(c.lastSeen??c.lastTick??0)>300000))){children.delete(id);c.worker.reset();}
  for(const g of grants)add(g);
 }
 reconcile(initialGrants);
 async function identity(key){
  const remote=key?.remoteJid,direct=pn(remote);
  if(direct){const alt=pn(key?.remoteJidAlt);if(alt&&phoneJid(direct)!==phoneJid(alt)){diagnostic('identity_conflict');return null;}return direct;}
  if(!isLid(remote))return null;
  const alt=pn(key.remoteJidAlt);let task=identityFlights.get(remote);
  if(!task){
   task=Promise.resolve().then(()=>opts.socket?.signalRepository?.lidMapping?.getPNForLID?.(remote)).then(pn).catch(()=>null).finally(()=>{if(identityFlights.get(remote)===task)identityFlights.delete(remote);});
   identityFlights.set(remote,task);
  }
  const mapped=await task;
  if(alt&&mapped&&phoneJid(alt)!==phoneJid(mapped)){diagnostic('identity_conflict');return null;}
  return alt||mapped;
 }
 // Only live direct outgoing messages, never status/group/protocol/history.
 const routeKey=key=>phoneJid(key?.remoteJid)||phoneJid(key?.remoteJidAlt)||(isLid(key?.remoteJid)?key.remoteJid.replace(/(?::\d+)?@(?:hosted\.)?lid$/,'@lid'):null);
 function humanEvent(m){
  if(m?.key?.fromMe!==true||m.broadcast||!routeKey(m.key)||!/^[A-Za-z0-9_-]{1,200}$/.test(m.key.id||''))return false;
  const ts=Number(m.messageTimestamp),current=serverNow()/1000;
  if(!Number.isSafeInteger(ts)||ts<current-60||ts>current+10)return false;
  const c=m.message?.ephemeralMessage?.message??m.message;
  return !!(c?.conversation||c?.extendedTextMessage?.text||c?.imageMessage||c?.videoMessage||c?.audioMessage||c?.documentMessage||c?.stickerMessage);
 }
 function observeHuman(m,mine){
  if(!open||!lastRevision||!active()||!humanEvent(m))return;
  if([...children.values()].some(c=>c.worker.knowsMessage?.(m.key.id)))return; // WAI's own sends
  const route=routeKey(m.key),previous=humanNotices.get(route);
  if(!previous&&humanNotices.size>=40)return; // bounded metadata work
  const promise=(async()=>{
   if(previous)await previous;
   const jid=await identity(m.key);
   if(!jid||!active()||mine!==epoch||!open||!lastRevision)return;
   await rpc('gestlok_chat_wai_aviso_humano',{p_revision:lastRevision,p_jid:jid,p_evento:m.key.id,p_fecha:Number(m.messageTimestamp)});
  })().catch(()=>{/* Older backend/network: known text still mirrors normally. */});
  humanNotices.set(route,promise);
  void promise.finally(()=>{if(humanNotices.get(route)===promise)humanNotices.delete(route);});
 }
 async function waitHuman(key,number){
  const pending=[...new Set([humanNotices.get(routeKey(key)),humanNotices.get(number)].filter(Boolean))];
  if(pending.length)await Promise.allSettled(pending);
 }
 function intakeReason(message){
  if(message?.key?.fromMe!==false||message.broadcast)return 'intake_wrong_direction';
  if(!routeKey(message.key))return 'intake_route';
  const ts=Number(message.messageTimestamp),id=message.key.id,current=serverNow()/1000;
  if(!Number.isSafeInteger(ts)||ts<current-60||ts>current+10)return 'intake_stale';
  if(!/^[A-Za-z0-9_-]{1,200}$/.test(id||''))return 'intake_shape';
  const content=message.message?.ephemeralMessage?.message??message.message;
  const text=content?.conversation??content?.extendedTextMessage?.text;
  return ((typeof text==='string'&&text.trim()&&text.length<=1000)||content?.imageMessage||(lightweight&&(content?.audioMessage||content?.videoMessage||content?.documentMessage||content?.stickerMessage)))?null:'intake_shape';
 }
 const freshIntake=message=>intakeReason(message)===null;
 async function admit(message,mine,jid){
  if(!open||!lastRevision||!active()||mine!==epoch||!freshIntake(message)||!jid)return null;
  const id=message.key.id,ts=Number(message.messageTimestamp),number=phoneJid(jid);
  const event=number+'|'+id;
  // Repeated append/notify of a rejected event must not hammer Supabase.
  const previous=recentAdmissions.get(event);if(previous!=null&&now()-previous<15000)return null;
  recentAdmissions.set(event,now());if(recentAdmissions.size>1024)recentAdmissions.delete(recentAdmissions.keys().next().value);
  await waitHuman(message.key,number);
  if(!active()||mine!==epoch||!open||!freshIntake(message))return null;
  // Serialize admissions for a phone. A duplicate cannot create a second grant.
  let pending=admissions.get(number);
  if(!pending){
   if(admissions.size>=30)return null;
   pending=(async()=>{
    diagnostic('admission_attempt');const grant=await rpc('gestlok_chat_wai_admitir_entrada',{p_revision:lastRevision,p_jid:jid,p_evento:id,p_fecha:ts});
    if(!active()||mine!==epoch||!open||!usable(grant)||phoneKey(grant.tester)!==number)return null;
    return add(grant,true);
   })().catch(()=>null);
   admissions.set(number,pending);
  }
  try{return await pending;}finally{if(admissions.get(number)===pending)admissions.delete(number);}
 }
 async function receive(event){
  if(!active()||!['notify','append'].includes(event?.type))return;
  const mine=epoch;
  // Route known contacts independently; opaque LIDs are validated by the worker.
  const messages=event.messages||[];
  // If the administrator just enabled reception, confirm the mode before
  // dropping a fresh direct message. No sender data is sent while mode is off.
  if(!open&&!lightweight&&centralAllowed&&lastRevision&&messages.some(m=>freshIntake(m)||humanEvent(m))){
   try{
    const snapshot=sequence,result=await rpc('gestlok_chat_wai_ensayos_autorizados',{p_revision:lastRevision,p_activo:true});
    if(!active()||mine!==epoch)return;
    open=result?.recepcion_entrante===true;reconcile(result?.ensayos,snapshot);
   }catch{}
  }
  const existing=[...children.values()];
  if(open)for(const m of messages)observeHuman(m,mine);
  // New-contact admission and known-contact dispatch must not block one another.
  // Each worker keeps its own serialized send queue and atomic server claims.
  const admissionsWork=open?(async()=>{
   const intake=messages.filter(m=>{const rejected=intakeReason(m);if(rejected){diagnostic(rejected);if(rejected==='intake_stale'){const ts=Number(m.messageTimestamp);diagnostic(!Number.isSafeInteger(ts)?'intake_timestamp_invalid':ts<serverNow()/1000-60?'intake_timestamp_old':'intake_timestamp_future');}}return !rejected;});diagnostic('intake_candidate',intake.length);diagnostic('intake_filtered',messages.length-intake.length);let i=0;
   await Promise.allSettled(Array.from({length:Math.min(8,intake.length)},async()=>{while(i<intake.length&&active()&&mine===epoch){const m=intake[i++];
    const direct=await identity(m?.key);if(!direct){diagnostic('identity_missing');continue;}if(mine!==epoch||!active())continue;
    const key=phoneJid(direct);
    const found=existing.find(c=>phoneKey(c.grant.tester)===key&&Date.parse(c.grant.vence_at)>serverNow());
    if(found)continue; // Existing worker receives it in the normal dispatch below.
    const child=await admit(m,mine,direct);
    if(!child||!active()||mine!==epoch)continue;
    await child.worker.receive({...event,messages:[m]});
    if(lastRevision){await child.worker.tick(lastRevision);child.lastTick=now();child.lastSeen=now();}
   }}));
  })():Promise.resolve();
  if(!open&&messages.length)diagnostic('snapshot_reception_off',messages.length);
  const existingWork=Promise.allSettled(existing.map(async c=>{
   if(!active()||mine!==epoch)return;
   const phone=phoneKey(c.grant.tester);
   const matching=messages.filter(m=>{
    const remote=m?.key?.remoteJid;
    const direct=phoneJid(remote);
    if(direct){const alt=phoneJid(m?.key?.remoteJidAlt);return direct===phone&&(!alt||alt===direct);}
    if(!isLid(remote))return false;
    const alt=phoneJid(m?.key?.remoteJidAlt);
    return !alt||alt===phone;
   });
   if(matching.length){
    c.lastSeen=now();
    await Promise.all(matching.map(m=>waitHuman(m.key,phone)));
    if(active()&&mine===epoch)await c.worker.receive({...event,messages:matching});
   }
  }));
  await Promise.allSettled([admissionsWork,existingWork]);
 }
 async function receipt(events){if(active())await Promise.allSettled([...children.values()].map(c=>c.worker.receipt(events)));}
 async function contacts(events){if(active())await Promise.allSettled([...children.values()].map(c=>c.worker.contacts(events)));}
 async function tick(revision,snapshotResult){
  if(!active()||working)return;
  working=true;const mine=epoch,snapshot=sequence,revisionChanged=lastRevision!==revision;lastRevision=revision;
  if(revisionChanged)lastPendingOk=null;
  try{
   // El motor ligero recibe autorización y trabajo en la señal verificada.
   // Un snapshot explícitamente nulo es revocación, nunca otra consulta.
   const result=lightweight&&snapshotResult!==undefined?snapshotResult:await rpc('gestlok_chat_wai_ensayos_autorizados',{p_revision:revision,p_activo:true});
   if(!active()||mine!==epoch)return false;
   if(!Array.isArray(result?.ensayos)){if(lightweight)reset();return false;}
   if(lightweight){
    const server=Date.parse(result.hora_servidor);
    if(Number.isFinite(server)){
     const delta=server-now();
     if(Math.abs(delta)>600000){diagnostic('clock_invalid');reset();return false;}
     serverOffset=delta;
    }
   }
   open=result.recepcion_entrante===true;if(!open)diagnostic('snapshot_reception_off');
   reconcile(result.ensayos,snapshot);
   // A fresh, valid outbox signal permits skipping idle workers only. New or busy
   // workers, changed revisions and legacy/failed signals keep the normal cadence.
   const canSkipIdle=opts.immediate===true&&lastPendingOk!==null&&now()-lastPendingOk<pendingFreshMs&&!revisionChanged;
   const pendingIds=new Set(result.ensayos.map(g=>g.id));
   const batch=[...children.values()].filter(c=>lightweight?(pendingIds.has(c.grant.id)||c.worker.idle?.()!==true):(!canSkipIdle||c.lastTick===null||c.worker.idle?.()!==true||now()-c.lastTick>=idleSweepMs));let i=0;
   await Promise.allSettled(Array.from({length:Math.min(batch.length,8)},async()=>{while(i<batch.length&&active()&&mine===epoch){const c=batch[i++];await c.worker.tick(revision);c.lastTick=now();}}));
   return active()&&mine===epoch;
  }catch{/* Workers revalidate every control call; never send on unverified control. */
   return false;
  }
  finally{working=false;}
 }
 // One bounded, inexpensive poll per connected line. Only wake workers with
 // manual work, rather than running every customer's full control/take RPCs.
 async function checkPending(){
  if(lightweight)return;
  if(!active()||!lastRevision||!children.size||checkingPending||now()<pendingRetryAt)return;
  const mine=epoch,rev=lastRevision;checkingPending=true;
  try{
   const ids=await rpc('gestlok_chat_wai_trabajo_pendiente',{p_revision:rev});
   if(!active()||mine!==epoch||rev!==lastRevision)return;
   if(!Array.isArray(ids)||ids.length>30||ids.some(id=>typeof id!=='string')){lastPendingOk=null;return;}
   lastPendingOk=now();
   if(opts.immediate===true&&!ids.length)pendingRetryAt=now()+idlePendingMs;
   for(const id of new Set(ids))children.get(id)?.worker.wakeIfIdle?.();
  }catch{lastPendingOk=null;pendingRetryAt=now()+10000;/* Older backend/network: normal verified tick remains. */}
  finally{checkingPending=false;}
 }
 function reset(){epoch++;open=false;serverOffset=0;lastRevision=null;lastPendingOk=null;pendingRetryAt=0;for(const c of children.values())c.worker.reset();children.clear();admissions.clear();humanNotices.clear();recentAdmissions.clear();identityFlights.clear();}
 // Each event handler may await identity or admission before reaching the queue.
 const track=fn=>async event=>{inFlight++;try{await fn(event);}finally{inFlight--;}};
 return {receive:track(receive),receipt:track(receipt),contacts:track(contacts),tick,checkPending,reset,
  idle:()=>!working&&!checkingPending&&!inFlight&&!admissions.size&&!humanNotices.size&&[...children.values()].every(c=>c.worker.idle?.()===true)};
}
