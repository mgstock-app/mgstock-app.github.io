// DRAFT persistent per-UTC-day ledger. No timer, no network, no local-clock
// rollover. Charge before work; a crash burns full reserved capacity.
import {randomUUID} from'node:crypto';
const DAY=/^\d{4}-\d{2}-\d{2}$/;
const validDay=d=>typeof d==='string'&&DAY.test(d)&&Number.isFinite(Date.parse(d+'T00:00:00Z'))&&new Date(d+'T00:00:00Z').toISOString().slice(0,10)===d;
const limits={calls:6000,bytes:8*1024*1024,media:10*1024*1024};
const clone=x=>JSON.parse(JSON.stringify(x));
export function initialDailyBudget(day){if(!validDay(day))throw Error('Fecha de presupuesto inválida');return {v:2,day,calls:0,bytes:0,media:0,pending:[],confirmed:{calls:0,bytes:0,media:0}};}
export function validateDailyBudget(value,{maxCalls=limits.calls,maxBytes=limits.bytes,maxMedia=limits.media}={}){
 if(!value||value.v!==2||!validDay(value.day)||Object.keys(value).length!==7||!Array.isArray(value.pending)||value.pending.length>100||
 !Number.isSafeInteger(value.calls)||value.calls<0||value.calls>maxCalls||!Number.isSafeInteger(value.bytes)||value.bytes<0||value.bytes>maxBytes||!Number.isSafeInteger(value.media)||value.media<0||value.media>maxMedia)throw Error('Presupuesto persistente inválido');
 const ids=new Set();let reservedBytes=0,reservedMedia=0;
 for(const p of value.pending){
  if(!p||Object.keys(p).length!==3||typeof p.id!=='string'||!/^[-a-f0-9]{36}$/.test(p.id)||ids.has(p.id)||!['bytes','media'].includes(p.kind)||!Number.isSafeInteger(p.amount)||p.amount<1)throw Error('Reserva persistente inválida');
  ids.add(p.id);if(p.kind==='bytes')reservedBytes+=p.amount;else reservedMedia+=p.amount;
 }
 if(reservedBytes>value.bytes||reservedMedia>value.media||!value.confirmed||Object.keys(value.confirmed).length!==3||['calls','bytes','media'].some(k=>!Number.isSafeInteger(value.confirmed[k])||value.confirmed[k]<0||value.confirmed[k]>value[k]))throw Error('Reserva persistente inválida');
 return clone(value);
}
export async function createDailyBudget({load,save,maxCalls=limits.calls,maxBytes=limits.bytes,maxMedia=limits.media,makeId=randomUUID}={}){
 if(typeof load!=='function'||typeof save!=='function'||!Number.isSafeInteger(maxCalls)||maxCalls<1||maxCalls>limits.calls||!Number.isSafeInteger(maxBytes)||maxBytes<1||maxBytes>limits.bytes||!Number.isSafeInteger(maxMedia)||maxMedia<1||maxMedia>limits.media)throw Error('Límite persistente inválido');
 let current=validateDailyBudget(await load(),{maxCalls,maxBytes,maxMedia}),tail=Promise.resolve(),failed=false;
 // Pending crash reservations are already charged. Do not refund on startup.
 if(current.pending.length){const next={...current,pending:[]};if(await save(next)!==true)throw Error('No se pudo conservar consumo');current=next;}
 const serial=fn=>{const p=tail.then(fn);tail=p.catch(()=>{});return p;};
 async function put(next){try{if(await save(next)!==true)throw Error();current=next;return true;}catch{failed=true;return false;}}
 function begin(kind,amount){
  return serial(async()=>{
   if(failed||!['bytes','media'].includes(kind)||!Number.isSafeInteger(amount)||amount<1||current.pending.length>=100)return null;
   if(kind==='bytes'&&(current.calls+1>maxCalls||current.bytes+amount>maxBytes)||kind==='media'&&current.media+amount>maxMedia)return null;
   const id=makeId();if(typeof id!=='string'||!/^[-a-f0-9]{36}$/.test(id)||current.pending.some(p=>p.id===id))return null;
   const next=clone(current);if(kind==='bytes')next.calls++;next[kind]+=amount;next.pending.push({id,kind,amount});
   return await put(next)?{id,kind,amount}:null;
  });
 }
 function settle(r,actual){
  return serial(async()=>{
   if(failed||!r||!Number.isSafeInteger(actual)||actual<0||actual>r.amount)return false;
   const p=current.pending.find(x=>x.id===r.id&&x.kind===r.kind&&x.amount===r.amount);if(!p)return false;
   const next=clone(current);next[p.kind]-=p.amount-actual;next.pending=next.pending.filter(x=>x.id!==p.id);
   return put(next);
  });
 }
 function checkpoint(){
  // All settled usage at challenge creation definitely precedes the signed DB
  // timestamp. Do not credit in-flight reservations as old-day consumption.
  const b=current.pending.filter(p=>p.kind==='bytes'),m=current.pending.filter(p=>p.kind==='media');
  return Object.freeze({day:current.day,calls:current.calls-b.length,bytes:current.bytes-b.reduce((a,p)=>a+p.amount,0),media:current.media-m.reduce((a,p)=>a+p.amount,0)});
 }
 function rolloverVerifiedDay(day,before){
  return serial(async()=>{
   // Caller must verify server-signed identity/calendar challenge first.
   if(failed||!validDay(day)||day<current.day||!before||before.day!==current.day||['calls','bytes','media'].some(k=>!Number.isSafeInteger(before[k])||before[k]<0||before[k]>current[k]))return false;
   if(day===current.day){
    // Update only confirmed OLD-day usage; repeated same-day signatures never
    // return saldo. Later/current in-flight requests are not credited.
    const next=clone(current);for(const k of ['calls','bytes','media'])next.confirmed[k]=Math.max(current.confirmed[k],before[k]);
    return put(next);
   }
   if(current.pending.length)return false; // no cross-day refund/reclassification
   const next=initialDailyBudget(day);
   // Carry every unconfirmed request/byte since the last signed old-day
   // checkpoint: the rollover-triggering request may already belong to NEW
   // day. Conservative overcount is deliberate; never discard usage.
   for(const k of ['calls','bytes','media'])next[k]=current[k]-current.confirmed[k];
   return put(next);
  });
 }
 return Object.freeze({begin,settle,checkpoint,drain:()=>tail,rolloverVerifiedDay,day:()=>current.day,canRequest:()=>!failed&&current.calls<maxCalls&&current.bytes<maxBytes,stats:()=>({...clone(current),maxCalls,maxBytes,maxMedia,failed})});
}
