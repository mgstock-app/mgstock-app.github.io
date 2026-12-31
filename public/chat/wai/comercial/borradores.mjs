// Manager draft/event ledger. Memory only, one instance per authorized local view.
// No storage, polling, background sending, transport or business-record access.
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const contactOK=k=>typeof k==='string'&&/^[A-Za-z0-9+_:-]{1,128}$/.test(k);
const eventOK=k=>typeof k==='string'&&/^[a-f0-9]{64}$/.test(k);
export function createCommercialDrafts({sucursal,makeEvent,confirm,enqueue,canSend,maxContacts=100}={}){
 if(!uuid.test(sucursal||'')||typeof makeEvent!=='function'||typeof confirm!=='function'||typeof enqueue!=='function'||typeof canSend!=='function'||!Number.isInteger(maxContacts)||maxContacts<1||maxContacts>256)throw Error('Borradores inválidos');
 const drafts=new Map();let closed=false,busy=false;
 const empty=()=>({texto:'',estado:'borrador',bloqueado:false});
 function view(clave){
  if(closed||!contactOK(clave))return empty();
  const d=drafts.get(clave);
  return d?{texto:d.pending?.texto??d.texto,estado:d.pending?(d.pending.enviando?'enviando':'incierto'):'borrador',bloqueado:!!d.pending}:empty();
 }
 function edit(clave,texto){
  if(closed||!contactOK(clave)||typeof texto!=='string'||texto.length>1000)return false;
  const d=drafts.get(clave);if(d?.pending)return false;
  if(!texto){drafts.delete(clave);return true;}
  if(!d&&drafts.size>=maxContacts)return false;
  drafts.set(clave,{texto,pending:null});return true;
 }
 function allowed(clave){try{return !closed&&canSend({sucursal,clave})===true;}catch{return false;}}
 async function send(clave){
  if(closed||busy||!contactOK(clave)||!allowed(clave))return {estado:'no_disponible'};
  const d=drafts.get(clave);if(!d||!d.texto.trim())return{estado:'vacio'};
  const retry=!!d.pending,texto=d.pending?.texto??d.texto.trim(),snapshot=d;
  busy=true;
  try{
   let ok=false;try{ok=await confirm({sucursal,clave,texto,reintento:retry});}catch{}
   if(!ok)return{estado:'cancelado'};
   // The view/authorization or contents may have changed while confirmation was open.
   if(!allowed(clave)||drafts.get(clave)!==snapshot)return{estado:'no_disponible'};
   if(!d.pending){const evento=makeEvent();if(!eventOK(evento))return{estado:'no_disponible'};d.pending={evento,texto,enviando:false};}
   const pending=d.pending;pending.enviando=true;
   let r;try{r=await enqueue({p_sucursal:sucursal,p_clave:clave,p_numero:null,p_texto:pending.texto,p_evento:pending.evento,p_confirma:true,p_consentimiento:false});}catch{}
   // Never write into a closed local view or clear a different contact's draft.
   if(closed||drafts.get(clave)!==d||d.pending!==pending)return{estado:'cerrado'};
   pending.enviando=false;
   if(r?.ok===true&&r?.clave===clave){drafts.delete(clave);return{estado:'confirmado',duplicado:r.duplicado===true,clave};}
   // Null, transport exception, or unexpected response: queue may already have committed.
   // Keep exact text and event; no automatic retry and no new event for this contact.
   return{estado:'incierto',clave};
  }finally{busy=false;}
 }
 function hasUncertain(){return !closed&&[...drafts.values()].some(d=>!!d.pending);}
 function close(){closed=true;drafts.clear();}
 return{view,edit,send,hasUncertain,close};
}
