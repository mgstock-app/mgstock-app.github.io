import {randomUUID} from 'node:crypto';

// Production-only, fixed technical signals. Never pass exception text, phone,
// session ID, message/media, URLs or configuration to the telemetry transport.
const monitorCodes=new Set([
 'whatsapp_disconnected','whatsapp_connect_failed','whatsapp_signal_lost','whatsapp_wrong_account',
 'control_unavailable','control_slow','control_rejected','inventory_unavailable','inventory_invalid',
 'pilot_tick_failed','credentials_save_failed','whatsapp_send_slow','whatsapp_send_uncertain',
 'foto_descarga_fallida','foto_sesion_no_vigente','foto_transporte_incierto','incoming_image_unavailable',
 'voto_no_descifrado','cola_llena','voto_no_registrado','entrada_no_registrada','sincronizacion_pendiente',
 'incoming_sync_slow','delivery_confirmation_delayed','outgoing_action_uncertain','outgoing_result_unconfirmed','worker_crash','worker_update_failed'
]);
// Local-only, bounded tracing for receipt QA. A log contains only aggregate
// counters from this fixed vocabulary; no JIDs, message IDs/text, QR, keys,
// error objects or extra network calls. Never run while production is paused.
const qaStages=new Set([
 'socket_open','pending_notifications','wire_message','wire_offline_message','wire_offline_preview','wire_offline_done','startup_buffer_flush','startup_buffer_empty','startup_buffer_error','upsert','upsert_buffered','upsert_dispatched','upsert_notify','upsert_append','snapshot_ready','snapshot_denied',
 'snapshot_reception_off','intake_candidate','intake_filtered','intake_wrong_direction','intake_route','intake_stale','intake_timestamp_old','intake_timestamp_future','intake_timestamp_invalid','intake_shape','clock_invalid','identity_missing','identity_conflict','admission_attempt','admission_rejected','admission_ok',
 'baileys_decrypt_error','baileys_receive_error','baileys_buffer_timeout','baileys_start_error',
 'auth_read_lid-mapping','auth_read_device-list','auth_read_identity-key','auth_read_tctoken','auth_read_other','auth_write','auth_other'
]);
export function createWaiReceiveDiagnostics({enabled=false,log=()=>{},now=Date.now}={}){
 const counts=Object.create(null);let last=now(),printed=0;
 function flush(force=false){
  if(!enabled||printed>=12||(!force&&now()-last<15000)||!Object.keys(counts).length)return;
  const out=Object.fromEntries([...qaStages].filter(k=>counts[k]).map(k=>[k,counts[k]]));
  try{log('[WAI QA recepción] '+JSON.stringify(out));}catch{}
  last=now();printed++;
 }
 function mark(stage,n=1){
  if(!enabled||!qaStages.has(stage)||!Number.isSafeInteger(n)||n<1)return;
  counts[stage]=Math.min(999999,(counts[stage]??0)+n);flush();
 }
 // pino's hook sees raw library arguments, but never forwards them or prints
 // any of their contents: classify only known static warnings.
 function library(args){
  const msg=Array.isArray(args)?args.findLast(x=>typeof x==='string'):'';
  if(typeof msg!=='string')return;
  if(/failed to decrypt message|message failed to decrypt|missing keys/i.test(msg))mark('baileys_decrypt_error');
  else if(/error in handling message|failed to ack message/i.test(msg))mark('baileys_receive_error');
  else if(/buffer timeout|timeout.*flushing buffer/i.test(msg))mark('baileys_buffer_timeout');
  else if(/failed to send initial passive iq|failed to run digest after login|init queries/i.test(msg))mark('baileys_start_error');
 }
 return {mark,flush,library};
}

// Baileys starts buffering on a saved-device connection until the offline
// notification marker arrives. With history sync disabled its 30s fallback
// can delay otherwise live events. Release only the initial buffer, once,
// after a valid server snapshot AND an open verified socket; don't change the
// message freshness, direction, identity, lease, or deduplication gates.
export function createWaiStartupBufferGuard({enabled=false,events,wire,active=()=>false,diagnostic=()=>{},delay=8000,schedule=setTimeout,cancel=clearTimeout}={}){
 let opened=false,ready=false,offlineDone=false,used=false,stopped=false,timer=null;
 // Observe only event kinds/counts; do not retain or forward raw stanzas.
 const message=node=>{diagnostic('wire_message');if(node?.attrs&&Object.hasOwn(node.attrs,'offline'))diagnostic('wire_offline_message');};
 const preview=()=>diagnostic('wire_offline_preview');
 const done=()=>{diagnostic('wire_offline_done');completed();};
 const listeners=[['CB:message',message],['CB:ib,,offline_preview',preview],['CB:ib,,offline',done]];
 if(enabled&&typeof wire?.on==='function')for(const [name,handler] of listeners)wire.on(name,handler);
 function clear(){if(timer!==null){cancel(timer);timer=null;}}
 function completed(){offlineDone=true;clear();}
 function arm(){
  if(!enabled||stopped||!opened||!ready||offlineDone||used||timer!==null)return;
  timer=schedule(()=>{
   timer=null;
   if(stopped||offlineDone||used||!opened||!ready||!active())return;
   used=true;
   try{
    if(typeof events?.isBuffering!=='function'||typeof events?.flush!=='function')return;
    if(events.isBuffering()){events.flush();diagnostic('startup_buffer_flush');}
    else diagnostic('startup_buffer_empty');
   }catch{diagnostic('startup_buffer_error');}
  },delay);
  timer?.unref?.();
 }
 return {open(){opened=true;arm();},ready(value=true){ready=value;if(!value)clear();else arm();},completed,
  stop(){stopped=true;clear();if(enabled&&typeof wire?.off==='function')for(const [name,handler] of listeners)wire.off(name,handler);}
 };
}

const DSN='https://872775421f951f6552777748792a304d@o4512520586919936.ingest.us.sentry.io/4512520611692544';
const INGEST='https://o4512520586919936.ingest.us.sentry.io/api/4512520611692544/envelope/';
export function createWaiMonitor({environment,role,send=globalThis.fetch,now=Date.now}={}){
 // Test/CI execution must never contact the live project, even when using
 // a production fixture. Explicit injected mock transports remain testable.
 const isolated=Boolean(process.env.NODE_TEST_CONTEXT||process.env.CI||process.env.GITHUB_ACTIONS||process.env.NODE_ENV==='test');
 const allowed=environment==='produccion'&&['central','local','standalone','supervisor'].includes(role)&&(!isolated||send!==globalThis.fetch);
 const last=new Map();let recent=[],day=[],pending=0,lastHeartbeat=-Infinity;
 function report(code){
  if(!allowed||!monitorCodes.has(code))return;
  const t=now();recent=recent.filter(n=>t-n<3600000);day=day.filter(n=>t-n<86400000);
  if(t-(last.get(code)??-Infinity)<1800000||recent.length>=6||day.length>=20||pending>=2)return;
  last.set(code,t);recent.push(t);day.push(t);pending++;
  const event_id=randomUUID().replaceAll('-','');
  const event={event_id,timestamp:t/1000,platform:'node',level:'error',environment:'production',
   message:'GESTLOK WAI: '+code,tags:{app:'gestlok-wai-connector',component:role,wai_signal:code},
   fingerprint:['gestlok-wai-connector',role,code]};
  const body=JSON.stringify({dsn:DSN,event_id,sent_at:new Date(t).toISOString()})+'\n'+JSON.stringify({type:'event'})+'\n'+JSON.stringify(event)+'\n';
  // Observability is deliberately detached from message delivery.
  void Promise.resolve().then(()=>send(INGEST,{method:'POST',headers:{'Content-Type':'application/x-sentry-envelope'},body,signal:AbortSignal.timeout(3500),redirect:'error'})).catch(()=>{}).finally(()=>{pending--;});
 }
 function heartbeat(){
  if(!allowed||role!=='central')return;
  const t=now();if(t-lastHeartbeat<300000)return;lastHeartbeat=t;
  const checkIn={check_in_id:randomUUID().replaceAll('-',''),monitor_slug:'wai-central-heartbeat',status:'ok',environment:'production'};
  const body=JSON.stringify({dsn:DSN,sent_at:new Date(t).toISOString()})+'\n'+JSON.stringify({type:'check_in'})+'\n'+JSON.stringify(checkIn)+'\n';
  void Promise.resolve().then(()=>send(INGEST,{method:'POST',headers:{'Content-Type':'application/x-sentry-envelope'},body,signal:AbortSignal.timeout(3500),redirect:'error'})).catch(()=>{});
 }
 return {report,heartbeat};
}

// Fresh pairing uses the current public WhatsApp Web protocol version. Cache one
// lookup per engine; a failed or slow lookup leaves Baileys' bundled default.
// This never changes an already-open socket or bypasses explicit account denial.
export function createPairingVersion({lookup,now=Date.now,ttl=30*60*1000,timeout=4000}={}){
 let cached=null,expires=0,pending=null;
 return async function pairingVersion(){
  if(now()<expires)return cached;
  if(pending)return pending;
  pending=(async()=>{
   let timer;
   const controller=new AbortController();
   try{
    if(typeof lookup!=='function')return null;
    const timeoutResult=new Promise(resolve=>{timer=setTimeout(()=>{controller.abort();resolve(null);},timeout);});
    const result=await Promise.race([Promise.resolve().then(()=>lookup({signal:controller.signal,redirect:'error'})),timeoutResult]);
    const v=result?.version;
    cached=result?.isLatest===true&&Array.isArray(v)&&v.length===3&&v[0]===2&&v[1]===3000&&Number.isSafeInteger(v[2])&&v[2]>=1000000000&&v[2]<=2147483647?Object.freeze([...v]):null;
    return cached;
   }catch{cached=null;return null;}
   finally{clearTimeout(timer);expires=now()+(cached?ttl:Math.min(ttl,60000));}
  })();
  try{return await pending;}finally{pending=null;}
 };
}

// Connection management; optional bounded test transport runs only after a verified heartbeat.
export const phoneKey = n => /^\+[1-9]\d{7,14}$/.test(n||'') ? n.replace(/^\+549(?=\d{10}$)/,'+54') : null;
export function createSession({id,number,exchange,transport,now=Date.now,logger=()=>{},immediate=false,monitor=()=>{}}){
  let revision=null, socket=null,state='sin_senal',actual=null,qr=null,qrAt=0,retryAt=0,attempt=0,busy=false,closed=false,epoch=0,connecting=null;
  let missedProbes=0,connectedAt=0;
  let pairingRequested=false,paused=false,ending=null,publishPending=false,publishScheduled=false,pilotWork=null;
  const wanted=phoneKey(number);
  if(!wanted)throw Error('Número inválido');
  const mark=(s)=>{state=s;actual=null;qr=null;qrAt=0;missedProbes=0;connectedAt=0;};
  // QR and real open events should not wait an entire heartbeat to reach the panel.
  function publishSoon(){
    if(!immediate||closed||paused)return;
    publishPending=true;
    if(busy||publishScheduled)return;
    publishScheduled=true;
    queueMicrotask(()=>{publishScheduled=false;if(!closed&&publishPending)void tick();});
  }
  async function end(){
    epoch++;
    const previous=socket;
    socket=null;
    if(previous)ending=Promise.resolve().then(()=>previous.close());
    return ending;
  }
  async function connect(reset=false){
    if(closed)return;
    const current=++epoch;
    mark('reconectando');
    const start=(async()=>{try{
      const nextSocket=await transport({reset,revision,pairingRequested,onEvent:event=>{
        if(closed||current!==epoch)return;
        if(event.type==='qr'){
          if(typeof event.qr==='string'&&event.qr.length>=16&&event.qr.length<=2048){mark('qr');qr=event.qr;qrAt=now();publishSoon();}
          else mark('desconectado');
        }else if(event.type==='open'){
          const key=phoneKey(event.number);
          if(key!==wanted){monitor('whatsapp_wrong_account');mark('desconectado');retryAt=Infinity;void end().catch(()=>{});return;}
          mark('conectado');actual=event.number;connectedAt=now();retryAt=0;publishSoon();
        }else if(event.type==='close'){
          if(state==='conectado'&&!paused)monitor('whatsapp_disconnected');
          // WhatsApp can require a new socket immediately after a successful QR scan.
          // Preserve credentials, await their save and open automatically (no new QR order).
          const paired=event.restartRequired===true&&event.retryable===true&&(state==='qr'||state==='reconectando');
          mark(paired?'reconectando':'desconectado');
          // Auth revoked (loggedOut) / account mismatch: never silently force a new QR.
          // Any other close (replaced, bad session, unknown code) retries the SAME saved
          // session by itself: 30 s, 1, 2 and then every 4 min. It never asks for a QR.
          if(event.retryable)retryAt=now()+(paired&&attempt===0?(attempt++,0):Math.min(60000,2000*2**Math.min(attempt++,5)));
          else if(event.loggedOut===true)retryAt=Infinity;
          else{const delay=Math.min(300000,30000*2**Math.min(attempt++,3));retryAt=now()+delay;logger('WhatsApp cerró la conexión; nuevo intento automático con la misma sesión en '+Math.round(delay/1000)+' s.');}
          void end().catch(()=>{});
          if(paired)publishSoon();
        }
      }});
      if(closed||current!==epoch){await nextSocket?.close();return;}
      socket=nextSocket;
    }catch{if(current===epoch){if(!paused)monitor('whatsapp_connect_failed');mark('desconectado');retryAt=now()+Math.min(60000,2000*2**Math.min(attempt++,5));}}})();
    connecting=start;try{await start;}finally{if(connecting===start)connecting=null;}
  }
  async function tick(){
    if(closed||paused||busy)return;
    busy=true;publishPending=false;
    try{
      // A control heartbeat is not proof of a live WhatsApp connection.
      let verified=true;
      if(state==='conectado'&&typeof socket?.verify==='function'){
        const current=epoch;
        const ok=await socket.verify().catch(()=>false);
        if(closed)return;
        if(current===epoch&&state==='conectado'){
          verified=ok;
          missedProbes=ok?0:missedProbes+1;
          // Brief opens during repeated disconnects do not reset backoff.
          if(ok&&connectedAt&&now()-connectedAt>=60000)attempt=0;
          if(missedProbes>=2){
            monitor('whatsapp_signal_lost');mark('desconectado');retryAt=now()+2000;await end();
            logger('WhatsApp no confirmó dos señales consecutivas; intentando recuperar la conexión.');
          }
        }
      }
      const report={p_id:id,p_revision:revision,p_estado:state==='sin_senal'?null:!verified&&state==='conectado'?'desconectado':state,p_numero:verified?actual:null,p_qr:qr&&now()-qrAt<40000?qr:null};
      if(report.p_estado==='qr'&&!report.p_qr){report.p_estado='desconectado';}
      const result=await exchange(report);
      if(closed)return;
      if(!result||result.habilitada!==true||phoneKey(result.numero)!==wanted){
        mark('sin_senal');await end();revision=null;return;
      }
      if(typeof result.revision!=='string')throw Error('Respuesta de control inválida');
      pairingRequested=result.orden==='qr'||result.orden==='qr_forzado';
      if(result.revision!==revision){
        attempt=0; // explicit new control revision can retry immediately
        const forced=result.orden==='qr_forzado';
        const reset=forced||(result.orden==='qr'&&revision!==null&&state!=='conectado');
        revision=result.revision;
        if(forced||state!=='conectado'){await end();await connect(reset);}
      }else if((state==='desconectado'||state==='reconectando'&&!socket&&!connecting)&&now()>=retryAt){
        await end();await connect(false);
      }
      if(verified&&state==='conectado'&&report.p_estado==='conectado'&&report.p_revision===revision){
        // The per-line transport serializes its own jobs. A slow send must not
        // block the verified heartbeat or discovery of a different line.
        const current=socket,rev=revision;
        if(current&&pilotWork?.socket!==current){
          const task={socket:current};pilotWork=task;
          void Promise.resolve().then(()=>{if(!closed&&socket===current&&revision===rev&&state==='conectado')return current.pilotTick?.(rev,result.piloto);}).catch(()=>monitor('pilot_tick_failed')).finally(()=>{if(pilotWork===task)pilotWork=null;});
        }
      }
    }catch{
      // If control cannot be reached, close the transport rather than leave an unmanaged account.
      monitor('control_unavailable');mark('sin_senal');revision=null;await end().catch(()=>{});logger('Sin acceso al control remoto; sesión pausada hasta nueva comprobación.');
    }finally{busy=false;if(publishPending)publishSoon();}
  }
  async function close(){closed=true;mark('sin_senal');await end();await connecting;}
  const idle=()=>!busy&&!connecting&&!pilotWork&&!publishPending&&!publishScheduled&&state!=='qr'&&(!socket||socket.idle?.()===true);
  function pauseForUpdate(){paused=true;socket?.pauseForUpdate?.();}
  return {tick,close,state:()=>state,idle,pauseForUpdate};
}
