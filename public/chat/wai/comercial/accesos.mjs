// Actions supported by the selected v2 organized thread only. No own reads, timers,
// queue loops or local storage; server is authoritative for consent/eligibility.
const canonical=/^(?:AR:[0-9]{10}|[+][1-9][0-9]{7,14})$/;
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const hash=/^[a-f0-9]{64}$/;
const defs={resena:{label:'Enviar reseña',confirm:'¿Enviar una invitación neutral a compartir su experiencia? No ofrece descuentos ni condiciona la reseña.'},canal:{label:'Enviar canal',confirm:'¿Confirmás que este contacto autorizó la publicidad y querés enviarle la invitación al canal de este local?'},transferencia:{label:'Enviar datos de transferencia',confirm:'¿Enviar los datos de transferencia configurados para este local a este contacto?'}};
export function availableAccesses({hilo,mayManage=false,clave}={}){
 if(!mayManage||!canonical.test(clave||'')||hilo?.clave!==clave||!hilo.accesos)return [];
 return Object.entries(defs).filter(([action])=>hilo.accesos[action]===true&&(action!=='canal'||hilo.publicidad_consentida===true)).map(([action,v])=>({action,label:v.label}));
}
export function createManualAccess({sucursal,rpc,context,confirm=()=>false,eventId=()=>crypto.randomUUID().replaceAll('-','')+crypto.randomUUID().replaceAll('-','')}={}){
 if(!uuid.test(sucursal||'')||typeof rpc!=='function'||typeof context!=='function')throw Error('Acceso inválido');
 let pending=new Map(),busy=false,closed=false;
 const allowed=(c,action)=>!closed&&c?.sucursal===sucursal&&c.signal===true&&c.ready===true&&availableAccesses(c).some(x=>x.action===action);
 async function send(action){
  const c=context();if(busy||!allowed(c,action))return {estado:'bloqueado'};
  const clave=c.clave,k=clave+':'+action;let item=pending.get(k);busy=true;
  try{
   if(await confirm((item?'No se confirmó el registro anterior. ¿Reintentar exactamente el mismo envío? ':'')+defs[action].confirm)!==true)return {estado:'cancelado'};
   const after=context();if(after?.clave!==clave||!allowed(after,action))return {estado:'bloqueado'};
   if(!item){if(pending.size>=100)return {estado:'bloqueado'};const evento=eventId();if(!hash.test(evento))throw Error();item={evento};pending.set(k,item);}
   const r=await rpc('gestlok_chat_wai_v2_enviar_acceso',{p_sucursal:sucursal,p_clave:clave,p_accion:action,p_evento:item.evento,p_confirma:true});
   if(r?.ok!==true||r.clave!==clave)return {estado:'incierto',clave};
   pending.delete(k);return {estado:'confirmado',clave,duplicado:r.duplicado===true};
  }catch{return {estado:'incierto',clave};}finally{busy=false;}
 }
 function close(){closed=true;pending.clear();}
 return {send,close};
}
