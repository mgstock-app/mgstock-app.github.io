// Isolated WAI v2 device lifecycle contract. No network, subprocess, or auto-start.
// The signed command must have been issued by an authorized, device-scoped backend.
import {verify, createPublicKey} from 'node:crypto';
import {Buffer} from 'node:buffer';
const UUID=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const actions=new Set(['apagar','desinstalar']);
const scopeKeys=['sucursal','equipo','instancia'];
const keys=['version',...scopeKeys,'orden','secuencia','accion','emitida','vence','firma'];
function validScope(x){return scopeKeys.every(k=>typeof x?.[k]==='string'&&UUID.test(x[k]));}
function message(c){return Buffer.from(JSON.stringify([c.version,...scopeKeys.map(k=>c[k]),c.orden,c.secuencia,c.accion,c.emitida,c.vence]),'utf8');}
export const lifecycleSigningBytes=message;
export function verifyLifecycleCommand(command,{scope,publicKey,now=Date.now()}={}){
 try{
  if(!validScope(scope)||!command||Object.keys(command).length!==keys.length||!keys.every(k=>Object.hasOwn(command,k))||
    command.version!==1||!scopeKeys.every(k=>scope[k]===command[k])||!UUID.test(command.orden)||
    !Number.isSafeInteger(command.secuencia)||command.secuencia<=0||!actions.has(command.accion)||
    !Number.isSafeInteger(command.emitida)||!Number.isSafeInteger(command.vence)||command.emitida>now+5000||
    command.vence<now||command.vence<=command.emitida||command.vence-command.emitida>300000||
    typeof command.firma!=='string'||!(/^[A-Za-z0-9_-]{86}$/).test(command.firma))return false;
  const key=publicKey?.type==='public'?publicKey:createPublicKey(publicKey);
  return key.asymmetricKeyType==='ed25519'&&verify(null,message(command),key,Buffer.from(command.firma,'base64url'));
 }catch{return false;}
}
const validState=s=>s&&Number.isSafeInteger(s.secuencia)&&s.secuencia>=0&&
 ['activo','apagado','retiro_pendiente','retirado','cierre_pendiente'].includes(s.estado)&&
 (s.orden===null||UUID.test(s.orden));
export function createDeviceLifecycle({scope,publicKey,load,save,stopMotor,localUninstall,now=Date.now}={}){
 if(!validScope(scope)||typeof load!=='function'||typeof save!=='function'||typeof stopMotor!=='function'||typeof localUninstall!=='function')throw Error('Control de equipo inválido');
 let current={estado:'cierre_pendiente',secuencia:0,orden:null}; // fail closed until checked
 let ready=false,busy=null,failed=false,finishing=null;
 async function initialize(){
  if(failed)return false;
  if(ready)return current.estado==='activo';
  try{const saved=await load();if(!validState(saved))return false; current={...saved};ready=true;return current.estado==='activo';}
  catch{return false;}
 }
 // The caller must provision a new active record deliberately; never infer active from missing state.
 function canStart(){return ready&&!failed&&current.estado==='activo';}
 async function finishPending(){
  if(finishing)return finishing;
  finishing=finishOnce();try{return await finishing;}finally{finishing=null;}
 }
 async function finishOnce(){
  // A reboot may resume only the already-authorized, pending local shutdown/removal.
  if(!ready||failed||!['cierre_pendiente','retiro_pendiente'].includes(current.estado))return current.estado;
  const removal=current.estado==='retiro_pendiente';
  try{
   if(await stopMotor()!==true)return current.estado;
   if(removal&&await localUninstall()!==true)return current.estado;
   const next={...current,estado:removal?'retirado':'apagado'};
   await save(next);current=next;return current.estado;
  }catch{return current.estado;}
 }
 async function apply(command){
  if(busy)return {estado:'ocupado'};
  busy=(async()=>{
   if(!ready)await initialize();
   if(!ready||!verifyLifecycleCommand(command,{scope,publicKey,now:now()}))return {estado:'rechazado'};
   if(command.secuencia<=current.secuencia||current.estado==='retirado')return {estado:'repetido',local:current.estado};
   if(current.estado==='retiro_pendiente'&&command.accion!=='desinstalar')return {estado:'rechazado'};
   const next={estado:command.accion==='desinstalar'?'retiro_pendiente':'cierre_pendiente',secuencia:command.secuencia,orden:command.orden};
   // Prevent local business work synchronously, then persist before invoking the fixed adapter.
   current=next;
   try{await save(next);}catch{
    await Promise.resolve().then(stopMotor).catch(()=>false);
    ready=false;failed=true;
    return {estado:'cierre_no_confirmado'};
   }
   const estado=await finishPending();
   return {estado,orden:command.orden,secuencia:command.secuencia};
  })();
  try{return await busy;}finally{busy=null;}
 }
 async function deny(){
  // Missing/denied lease: never keep network traffic alive to ask for new permission.
  if(busy){await busy;return deny();}
  if(failed){await Promise.resolve().then(stopMotor).catch(()=>false);return false;}
  if(!ready)await initialize();
  if(!ready){await Promise.resolve().then(stopMotor).catch(()=>false);return false;}
  if(current.estado==='activo'){
   current={...current,estado:'cierre_pendiente'};
   try{await save(current);}catch{ready=false;failed=true;}
  }
  if(!ready){await Promise.resolve().then(stopMotor).catch(()=>false);return false;}
  return (await finishPending())==='apagado'||current.estado==='retirado';
 }
 return {initialize,canStart,apply,deny,finishPending,state:()=>({...current})};
}
