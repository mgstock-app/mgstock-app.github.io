// A single explicitly authorized line, independent of the old central/socket/auth workers.
// Business policies (exclusions, human attention, atomic claims) remain in the existing backend.
import {phoneKey} from './session.mjs';
import {multiPilotTransport} from './multi-pilot.mjs';
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const permitted=new Set(['gestlok_chat_wai_piloto_motor','gestlok_chat_wai_admitir_entrada','gestlok_chat_wai_aviso_humano']);
const actions=new Set(['control','recibir','recibir_salida','tomar','resultado','entrega','alerta']);
const numberFrom=id=>{const m=/^(\d+)(?::\d+)?@s\.whatsapp\.net$/.exec(id||'');return m?'+'+m[1]:null;};
export function createFreshEngine({lineId,number,lease,signal,rpc,openSocket,auth,menuImage,allowedTester=null,onQr=()=>{},newMessageId=()=>null,now=Date.now,deadline,report=()=>{},workerFactory=multiPilotTransport}){
 if(allowedTester!==null&&(!phoneKey(allowedTester)||phoneKey(allowedTester)===phoneKey(number)))throw Error('Contacto de ensayo inválido');
 if(!uuid.test(lineId)||!phoneKey(number)||!Number.isFinite(deadline)||deadline<=now()||deadline-now()>300000)throw Error('Ventana de QA inválida');
 let leaseUntil=0,socket=null,worker=null,granted=false,revision=null,ready=false,dispatchReady=false,connected=false,ended=false,busy=null,closing=null,qr=null,qrAt=0,retry=false,scheduled=false,queue=[],draining=null,retryAt=0,attempts=0,epoch=0,disconnecting=null;
 const grantIds=new Set();
 const testerPhone=allowedTester===null?null:phoneKey(allowedTester);
 const jidPhone=jid=>phoneKey(numberFrom(jid));
 const active=()=>!ended&&granted&&connected&&ready&&!!socket&&socket.ws?.isOpen===true&&now()<deadline&&now()<leaseUntil;
 function note(stage){report(stage);}
 const restricted=(name,args)=>{
  if(!active()||!permitted.has(name)||name==='gestlok_chat_wai_piloto_motor'&&!actions.has(args?.p_accion)||args?.p_revision!==revision)return Promise.resolve(null);
  if(testerPhone){
   if(args?.p_jid&&jidPhone(args.p_jid)!==testerPhone&&name!=='gestlok_chat_wai_piloto_motor')return Promise.resolve(null);
   if(name==='gestlok_chat_wai_piloto_motor'&&!grantIds.has(args.p_piloto))return Promise.resolve(null);
   if(name==='gestlok_chat_wai_admitir_entrada')return Promise.resolve(rpc(name,args)).then(g=>{if(phoneKey(g?.tester)!==testerPhone||typeof g.id!=='string')return null;grantIds.add(g.id);return g;});
  }
  return rpc(name,args);
 };
 function drain(){
  if(draining||!active()||!dispatchReady)return draining||Promise.resolve();
  const mine=epoch;
  draining=(async()=>{while(active()&&dispatchReady&&epoch===mine&&queue.length){const e=queue.shift();await worker.receive(e);note('entrada_despachada');}})().catch(()=>note('entrada_error')).finally(()=>{draining=null;if(active()&&dispatchReady&&queue.length)void drain();});
  return draining;
 }
 function enqueue(e){
  if(ended||!['notify','append'].includes(e?.type))return;
  // Never retain old history or unbounded arrays. The server adapter rechecks fresh timestamp, route and consent.
  const messages=(e.messages||[]).filter(m=>Number.isFinite(Number(m?.messageTimestamp))).slice(0,100);
  if(!messages.length)return;
  if(queue.length>=20){note('cola_llena');return;}
  queue.push({type:e.type,messages});note('entrada_socket');void drain();
 }
 function soon(){if(ended)return;retry=true;if(busy||scheduled)return;scheduled=true;queueMicrotask(()=>{scheduled=false;if(retry&&!ended)void tick();});}
 function disconnect(){
  if(disconnecting)return disconnecting;
  granted=false;leaseUntil=0;ready=false;dispatchReady=false;connected=false;qr=null;queue=[];grantIds.clear();epoch++;
  const old=socket;socket=null;const w=worker;worker=null;w?.reset();
  if(old){try{old.end(undefined);}catch{}}
  disconnecting=auth.flush().finally(()=>{disconnecting=null;});return disconnecting;
 }
 async function start(){
  if(ended||socket||disconnecting||now()>=deadline)return;
  const mine=++epoch;
  socket=await openSocket(auth.state);if(ended||epoch!==mine){socket?.end(undefined);socket=null;return;}
  const current=socket;
  worker=workerFactory({socket:current,active,rpc:restricted,now,lightweight:true,immediate:true,initialOpen:false,initialRevision:revision,centralAllowed:true,menuImage,newMessageId:()=>newMessageId(current.user?.id),diagnostic:stage=>note(stage),ownJids:()=>[current.user?.id,current.user?.lid,auth.state.creds.me?.id,auth.state.creds.me?.lid]});
  const valid=()=>!ended&&socket===current&&epoch===mine&&now()<deadline&&now()<leaseUntil;
  current.ev.on('creds.update',()=>{if(valid())void auth.saveCreds().catch(()=>{note('auth_local_error');void stop();});});
  current.ev.on('messages.upsert',e=>{if(valid())enqueue(e);});
  current.ev.on('messages.update',e=>{if(valid()&&active())void worker.receipt(e).catch(()=>note('recibo_error'));});
  current.ev.on('connection.update',update=>{
   if(!valid())return;
   if(update.qr&&typeof update.qr==='string'&&update.qr.length<=2048){qr=update.qr;qrAt=now();note('qr_nuevo');onQr(qr);soon();}
   if(update.connection==='open'){
    if(phoneKey(numberFrom(current.user?.id??auth.state.creds.me?.id))!==phoneKey(number)){note('numero_incorrecto');void stop();return;}
    qr=null;connected=true;note('socket_abierto');soon();
   }
   if(update.connection==='close'){
    const code=update.lastDisconnect?.error?.output?.statusCode;
    connected=false;ready=false;dispatchReady=false;granted=false;
    if([401,403,440,500].includes(code)){note('sesion_revocada');void stop();return;}
    retryAt=now()+Math.min(30000,2000*2**Math.min(attempts++,4));
    // 515 is normal after fresh QR; save state before any new socket.
    if(code===515)retryAt=now();
    void disconnect().then(()=>soon()).catch(()=>stop());
   }
  });
 }
 async function cycle(){
  if(now()>=deadline){void stop();return;}
  if(disconnecting)await disconnecting;
  if(ended)return;
  const leaseStarted=now();
  const l=await lease();
  if(ended)return;
  if(l?.ok!==true||!Array.isArray(l.sessions)||l.sessions.length!==1||l.sessions[0].id!==lineId||phoneKey(l.sessions[0].number)!==phoneKey(number)){note('turno_denegado');void stop();return;}
  // The authority grants at most 45s. Count from BEFORE the RPC, with a safety margin.
  // A paused or slow process must not send from a locally expired lease.
  const leaseSeconds=Number(l.lease_seconds);
  if(!Number.isFinite(leaseSeconds)||leaseSeconds<=1||leaseSeconds>45){note('turno_invalido');void stop();return;}
  leaseUntil=Math.min(deadline,leaseStarted+leaseSeconds*1000-1000);
  if(now()>=leaseUntil){note('turno_vencido');void stop();return;}
  granted=true;
  // Verify actual authenticated transport; process alive or stale open is insufficient.
  let verified=false;
  if(connected&&socket?.ws?.isOpen){try{const r=await socket.query({tag:'iq',attrs:{to:'s.whatsapp.net',type:'get',xmlns:'w:p'},content:[{tag:'ping',attrs:{}}]},7000);verified=r?.tag==='iq'&&r.attrs?.type==='result';}catch{}}
  if(ended)return;
  const current=socket;
  if(qr&&now()-qrAt>=40000)qr=null;
  const s=await signal({p_revision:revision,p_estado:verified?'conectado':qr?'qr':socket?'reconectando':null,p_numero:verified?number:null,p_qr:qr});
  if(ended)return;
  if(now()>=leaseUntil){note('turno_vencido');void stop();return;}
  if(!s||s.habilitada!==true||phoneKey(s.numero)!==phoneKey(number)||!uuid.test(s.revision)){note('control_denegado');void stop();return;}
  if(revision&&revision!==s.revision){note('revision_cambiada');void stop();return;}
  revision=s.revision;
  if(connected&&!verified){note('senal_no_verificada');void stop();return;}
  if(!socket){if(now()>=retryAt){await start();}return;}
  if(!verified||socket!==current)return;
  // Auth is purely local. Verify the server snapshot before releasing any buffered input.
  if(!s.piloto||!Array.isArray(s.piloto.ensayos)){note('recepcion_denegada');void stop();return;}
  ready=true;
  const snapshot=testerPhone?{...s.piloto,ensayos:s.piloto.ensayos.filter(g=>phoneKey(g?.tester)===testerPhone)}:s.piloto;
  if(testerPhone)for(const g of snapshot.ensayos)if(typeof g.id==='string')grantIds.add(g.id);
  const applied=await worker.tick(revision,snapshot);
  if(!applied||ended||socket!==current){note('recepcion_denegada');void stop();return;}
  dispatchReady=true;note('senal_verificada');
  // Baileys can buffer initial incoming upserts; release only after authorization.
  if(current.ev.isBuffering?.())current.ev.flush();
  await drain();
 }
 function tick(){
  if(ended)return Promise.resolve();
  if(busy)return busy;
  retry=false;busy=cycle().catch(()=>{note('control_error');void stop();}).finally(()=>{busy=null;if(retry&&!ended)soon();});
  return busy;
 }
 function stop(){
  if(closing)return closing;
  ended=true;granted=false;ready=false;dispatchReady=false;connected=false;
  closing=(async()=>{try{await disconnect();}catch{note('auth_local_error');}finally{try{await auth.close();}catch{note('auth_local_error');}note('motor_detenido');}})();
  return closing;
 }
 return {tick,stop,active,stopped:()=>ended,idle:()=>!busy&&!draining&&worker?.idle?.()!==false};
}
