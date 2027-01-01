// DRAFT client: opt-in only, no timer, no calls of its own. Verify the pinned
// Ed25519 controller response before persisting/replacing a machine ticket.
import {createHash,createPublicKey,randomUUID,verify} from 'node:crypto';
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;const HEX=/^[a-f0-9]{64}$/;const DAY=86400000;
const digest=x=>createHash('sha256').update(x).digest('hex');
const scopeFor=(kind,s)=>kind==='central'&&UUID.test(s?.central||'')?{central:s.central}:kind==='equipo'&&UUID.test(s?.equipo||'')&&UUID.test(s?.sucursal||'')?{sucursal:s.sucursal,equipo:s.equipo}:null;
function validTicket(t){return typeof t==='string'&&t.length>0&&t.length<=800&&/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(t);}
export function createContinuitySession({kind,scope,token,ticket,deadline,credential,proof,until,publicKey,persist,wall=Date.now,mono=()=>performance.now(),nonceFactory=randomUUID,dailyBudget=null,calendarOnly=false}){
 const exact=scopeFor(kind,scope),start=wall(),key=publicKey?.type==='public'?publicKey:createPublicKey(publicKey);
 if(!exact||!HEX.test(token||'')||!validTicket(ticket)||!Number.isSafeInteger(deadline)||deadline<=start||deadline-start>DAY||(!calendarOnly&&(typeof credential!=='string'||credential.length>1400||!HEX.test(proof||'')||!Number.isSafeInteger(until)||until<=start||until-start>30*DAY||typeof persist!=='function'))||(calendarOnly&&!dailyBudget)||key.asymmetricKeyType!=='ed25519')throw Error('Continuidad no autorizada');
 if(dailyBudget!==null&&!['day','checkpoint','rolloverVerifiedDay'].every(k=>typeof dailyBudget?.[k]==='function'))throw Error('Presupuesto no autorizado');
 let expires=deadline,endMono=mono()+deadline-start,currentTicket=ticket,pending=null,lastCalendarAttempt=-Infinity,lastRenewAttempt=-Infinity;
 const within=()=>wall()<expires&&mono()<endMono;
 function request(){
  const near=!calendarOnly&&expires-wall()<=30*60000&&until>expires&&mono()-lastRenewAttempt>=5*60000,calendarDue=dailyBudget&&mono()-lastCalendarAttempt>=15*60000;
  if(pending||!within()||!near&&!calendarDue)return null;
  const nonce=nonceFactory();if(!UUID.test(nonce||''))return null;pending={nonce,started:mono(),oldExpires:expires,checkpoint:dailyBudget?.checkpoint()};if(dailyBudget)lastCalendarAttempt=mono();if(near)lastRenewAttempt=mono();
  return near?{credencial:credential,prueba:proof,nonce}:{nonce};
 }
 function cancel(){pending=null;}
 async function acceptCalendar(response){
  if(!dailyBudget)return true;const p=pending;if(!p||!within()||!response||typeof response!=='object')return false;
  const x={v:response.v,kind:response.kind,...Object.fromEntries(Object.keys(exact).map(k=>[k,response[k]])),tokenHash:response.tokenHash,nonce:response.nonce,day:response.day,issued:response.issued};
  const day=typeof x.day==='string'?Date.parse(x.day+'T00:00:00Z'):NaN;
  if(Object.keys(response).length!==Object.keys(x).length+1||x.v!==1||x.kind!==kind||Object.entries(exact).some(([k,v])=>x[k]!==v)||x.tokenHash!==digest(token)||x.nonce!==p.nonce||!Number.isSafeInteger(x.issued)||!Number.isFinite(day)||new Date(day).toISOString().slice(0,10)!==x.day||day>x.issued||x.issued-day>=DAY+10000||x.issued>wall()+10000||wall()-x.issued>mono()-p.started+20000||!(/^[A-Za-z0-9_-]{86}$/.test(response.firma||'')))return false;
  if(!verify(null,Buffer.from('WAI_V2_CONTINUIDAD_CALENDARIO\0'+JSON.stringify(x)),key,Buffer.from(response.firma,'base64url')))return false;
  // A valid signed date can still fail rollover if prior work is pending.
  // Preserve old cap and wait for next normal control; never make an extra poll.
  await dailyBudget.rolloverVerifiedDay(x.day,p.checkpoint);return true;
 }
 async function accept(response){
  const p=pending;if(calendarOnly||!p||!within()||!response||typeof response!=='object')return false;
  // Reconstruct signed fields in exact server order; reject unexpected keys.
  const x={v:response.v,kind:response.kind,...Object.fromEntries(Object.keys(exact).map(k=>[k,response[k]])),tokenHash:response.tokenHash,nonce:response.nonce,oldExpires:response.oldExpires,expires:response.expires,issued:response.issued,ticket:response.ticket};
  const t=wall(),m=mono(),elapsed=Math.max(0,m-p.started);
  if(Object.keys(response).length!==Object.keys(x).length+1||x.v!==1||x.kind!==kind||Object.entries(exact).some(([k,v])=>x[k]!==v)||x.tokenHash!==digest(token)||x.nonce!==p.nonce||x.oldExpires!==p.oldExpires||!Number.isSafeInteger(x.expires)||!Number.isSafeInteger(x.issued)||x.expires<=expires||x.expires>until||x.expires-x.issued>DAY||x.issued>t+2000||t-x.issued>elapsed+10000||!validTicket(x.ticket)||!/^[A-Za-z0-9_-]{86}$/.test(response.firma||''))return false;
  if(!verify(null,Buffer.from('WAI_V2_CONTINUIDAD_RESPUESTA\0'+JSON.stringify(x)),key,Buffer.from(response.firma,'base64url')))return false;
  // Conservative monotonic deadline prevents extending from a clock rollback.
  const remaining=Math.min(x.expires-t,x.expires-x.issued-elapsed)-1000;if(remaining<=0)return false;
  try{if(await persist({ticket:x.ticket,deadline:x.expires,oldExpires:x.oldExpires})!==true)return false;}catch{return false;}
  if(pending!==p||!within()||m+remaining<=mono())return false;
  currentTicket=x.ticket;expires=x.expires;endMono=m+remaining;pending=null;return true;
 }
 return Object.freeze({request,cancel,accept,acceptCalendar,ticket:()=>currentTicket,deadline:()=>expires,within});
}
