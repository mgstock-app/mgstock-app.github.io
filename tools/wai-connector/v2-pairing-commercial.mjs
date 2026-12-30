// Commercial one-off QR relay. No business handler, no plaintext QR upload or logging.
// The encrypted grant belongs to a requesting manager session and closes before prepared.
import {sealQr} from './v2-commercial-qr-crypto.mjs';
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const phone=x=>typeof x==='string'?x.replace(/^\+/,''):'';
const jidNumber=x=>/^([1-9][0-9]{7,14})(?::\d+)?@s\.whatsapp\.net$/.exec(x||'')?.[1]??null;
const signedIdentity=c=>!!c?.account&&['details','accountSignatureKey','accountSignature','deviceSignature'].every(k=>c.account[k] instanceof Uint8Array&&c.account[k].length>0)&&Array.isArray(c.signalIdentities)&&c.signalIdentities.length>0;
export async function pairOnceCommercial({assignment,scope,orden,authority,auth,openSocket,provision,deadline,signal,now=Date.now,timeoutMs=7000}={}){
 if(!assignment||!scope||!['sucursal','linea','equipo','instancia'].every(k=>UUID.test(scope[k]||''))||
 !/^[1-9][0-9]{7,14}$/.test(phone(assignment.number))||typeof authority?.pair!=='function'||
 typeof openSocket!=='function'||!UUID.test(orden||'')||typeof provision!=='function'||
 !auth?.state?.creds||typeof auth.saveCreds!=='function'||typeof auth.flush!=='function'||typeof auth.close!=='function'||
 !Number.isSafeInteger(deadline)||deadline<=now()||deadline-now()>300000)throw Error('Vinculación comercial no autorizada');
 // Existing registered state is not overwritten by a new QR.
 if(auth.state.creds.registered===true){await auth.close();return {estado:'ya_vinculado'};}
 let grant=null,socket=null,done=false,settle,closing=null,deadlineTimer=null,starting=null,uncertain=false,reconnected=false,pairAccepted=false,qrCount=0,hooks=[],qrQueue=Promise.resolve(),qrValid=false;
 const final=new Promise(r=>{settle=r;});
 const active=()=>!done&&!signal?.aborted&&now()<deadline&&grant&&now()<grant.vence_ms;
 function detach(current){for(const [n,f] of hooks){if(typeof current.ev.off==='function')current.ev.off(n,f);else current.ev.removeListener?.(n,f);}hooks=[];}
 async function closeSocket(){
  const current=socket;socket=null;if(!current)return !uncertain;
  detach(current);try{current.end(undefined);}catch{uncertain=true;return false;}
  const until=Date.now()+timeoutMs;
  while(current.ws?.isOpen!==false&&Date.now()<until)await new Promise(r=>setTimeout(r,20));
  if(current.ws?.isOpen!==false)uncertain=true;return !uncertain;
 }
 async function finish(status,{cancel=false}={}){
  if(closing)return closing;done=true;signal?.removeEventListener('abort',abort);if(deadlineTimer!==null)clearTimeout(deadlineTimer);
  closing=(async()=>{
   let closed=false;try{
    if(starting){const pending=starting;const opened=await Promise.race([pending.catch(()=>null),new Promise(r=>setTimeout(()=>r(null),timeoutMs))]);if(opened)socket??=opened;else uncertain=true;}
    closed=await closeSocket();if(closed){await auth.flush();await auth.close();}}catch{closed=false;}
   try{if(cancel&&grant&&now()<deadline&&now()<grant.vence_ms)await authority.pair(scope,'cancelar',{orden:grant.orden});}catch{}
   authority.stop?.();
   const result={estado:closed?status:'cierre_pendiente'};settle(result);return result;
  })();return closing;
 }
 const abort=()=>void finish('cancelado',{cancel:true});
 if(signal?.aborted){await auth.close();return {estado:'cancelado'};}signal?.addEventListener('abort',abort,{once:true});
 try{grant=await authority.pair(scope,'solicitar',{orden});}catch{grant=null;}
 if(grant?.estado!=='autorizado'||grant.orden!==orden||!grant.clave_publica||!Number.isSafeInteger(grant.vence_ms)||
 grant.vence_ms<=now()||grant.vence_ms>deadline||phone(grant.numero)!==phone(assignment.number)){
  signal?.removeEventListener('abort',abort);await auth.close();authority.stop?.();return {estado:'denegado'};
 }
 // A 401 can leave a partially-paired identity; never reuse it as a fresh registration.
 if(auth.state.creds.me?.id){return finish('sesión_parcial',{cancel:true});}
 async function startSocket(){
  if(!active())return finish('vencido');
  let current;starting=Promise.resolve().then(()=>openSocket(auth.state));
  try{current=await starting;}catch{uncertain=true;starting=null;return finish('error',{cancel:true});}
  starting=null;socket=current;
  if(done){try{current?.end(undefined);}catch{}return;}
  if(!active())return finish('vencido');
  if(!current?.ev?.on||typeof current.query!=='function'||typeof current.end!=='function')return finish('error',{cancel:true});
  const valid=()=>active()&&socket===current;
  let confirming=false;
  const onCreds=update=>{if(!valid())return;if(update&&typeof update==='object'){Object.assign(auth.state.creds,update);if(update.me?.id&&update.account&&signedIdentity(auth.state.creds)){if(jidNumber(update.me.id)!==phone(assignment.number)){void finish('número_incorrecto',{cancel:true});return;}pairAccepted=true;}}void auth.saveCreds().catch(()=>finish('error',{cancel:true}));};
  const onConnection=update=>{
   if(!valid())return;
   if(typeof update?.qr==='string'&&update.qr.length<=2048&&update.qr.length>0){
    if(qrCount>=5){void finish('límite_QR',{cancel:true});return;}
    qrCount++;const value=update.qr;qrQueue=qrQueue.then(async()=>{if(!valid())return;const sobre=await sealQr(value,grant.clave_publica,{...scope,orden});if(!valid())return;const published=await authority.pair(scope,'publicar',{orden,sobre});if(published?.estado!=='qr')throw Error('Vinculación cerrada');qrValid=true;}).catch(()=>{void finish('error',{cancel:true});});
   }
   if(update?.connection==='open'&&!confirming){
    confirming=true;
    void (async()=>{
     const number=jidNumber(current.user?.id??auth.state.creds.me?.id);
     if(number!==phone(assignment.number)||!pairAccepted||!signedIdentity(auth.state.creds))return finish('número_o_identidad_no_verificados',{cancel:true});
     let pong;try{pong=await current.query({tag:'iq',attrs:{to:'s.whatsapp.net',type:'get',xmlns:'w:p'},content:[{tag:'ping',attrs:{}}]},timeoutMs);}catch{}
     if(!valid()||current.ws?.isOpen!==true||pong?.tag!=='iq'||pong.attrs?.type!=='result')return finish('señal_no_verificada',{cancel:true});
     try{
      await qrQueue;if(!qrValid||!valid())return finish('qr_no_confirmado',{cancel:true});
      // Mark WAI's own authorization only after the scanned signed identity and live ping agree.
      auth.state.creds.registered=true;await auth.saveCreds();await auth.flush();
      // Close the pairing socket before reporting prepared and provisioning the state.
      // It must never be used as a live bot without a new separate server grant.
      const physicallyClosed=await closeSocket();
      if(!physicallyClosed)return finish('cierre_pendiente',{cancel:true});
      const response=await authority.pair(scope,'confirmar',{orden:grant.orden,numero:number});
      if(response?.estado!=='confirmado')return finish('confirmación_pendiente');
      await provision();return finish('vinculado_no_activo');
     }catch{return finish('confirmación_pendiente');}
    })();
   }
   if(update?.connection==='close'&&!confirming){
    const code=update.lastDisconnect?.error?.output?.statusCode;
    if(code===515&&!reconnected&&pairAccepted&&signedIdentity(auth.state.creds)&&jidNumber(auth.state.creds.me?.id)===phone(assignment.number)){
     // Baileys rc14 pair-success provides me/account/signatures, not registered:true.
     reconnected=true;void (async()=>{await qrQueue;if(!qrValid)return finish('qr_no_confirmado',{cancel:true});if(!await closeSocket())return finish('cierre_pendiente');await auth.saveCreds();await auth.flush();return startSocket();})().catch(()=>finish('error',{cancel:true}));
    }else void finish('desconectado',{cancel:true});
   }
  };
  hooks=[['creds.update',onCreds],['connection.update',onConnection]];
  for(const [n,f] of hooks)current.ev.on(n,f);
 }
 deadlineTimer=setTimeout(()=>void finish('vencido'),Math.max(1,Math.min(deadline,grant.vence_ms)-now()));
 await startSocket();return final;
}
