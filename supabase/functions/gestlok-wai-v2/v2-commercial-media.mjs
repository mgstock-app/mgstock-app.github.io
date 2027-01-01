import {Buffer} from 'node:buffer';
import {createHash} from 'node:crypto';
// Explicit publicity and scoped category media only, never inbox preview, prefetch or legacy download.
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const STATIC_CARTA=new Map([
 ['https://gestlok.com.ar/chat/carta-wai/almuerzos.jpg',275482],
 ['https://gestlok.com.ar/chat/carta-wai/empanadas-promos.jpg',286209],
 ['https://gestlok.com.ar/chat/carta-wai/pizzas-family.jpg',275544],
 ['https://gestlok.com.ar/chat/carta-wai/pizzas-indi-promos.jpg',324945],
]);
// Versioned, optimized copy of one shared public photo, limited to the two approved stores.
const OPTIMIZED_EMPANADAS='https://gestlok.com.ar/chat/carta-wai/empanadas-sabores-20261231.jpg';
const OPTIMIZED_STORES=new Set(['46f2c7f2-134a-4b03-bee0-d28eb4d1a5a5','6c910c3a-fc10-4ef9-84ab-61c7290aca6c']);
export function validCommercialMedia(m,sucursal){
 if(!UUID.test(sucursal||'')||typeof m?.url!=='string'||!Number.isSafeInteger(m.bytes)||m.bytes<1||m.bytes>409600||typeof m.caption!=='string'||m.caption.length>2048)return false;
 if(m.kind!==undefined&&(m.kind!=='carta'||m.sucursal!==sucursal))return false;
 if(m.url===OPTIMIZED_EMPANADAS)return m.kind==='carta'&&OPTIMIZED_STORES.has(sucursal)&&m.bytes===394374;
 if(m.kind==='carta'&&STATIC_CARTA.get(m.url)===m.bytes)return true;
 try{const u=new URL(m.url);return u.origin==='https://vgsepaaewbctjsjcpeta.supabase.co'&&!u.search&&!u.hash&&!u.username&&!u.password&&new RegExp('^/storage/v1/object/public/gestlok-chat-cartas/'+sucursal+'/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\\.(?:jpg|jpeg|png|webp)$').test(u.pathname)&&u.href===m.url}catch{return false}
}
export function validCommercialJobMedia(job,sucursal){
 if(job?.media==null)return true;
 return validCommercialMedia(job.media,sucursal)&&((job.tipo==='publicidad'&&job.media.kind===undefined)||(job.tipo==='texto'&&job.media.kind==='carta'));
}
// A failed category fetch can fall back to text before the first physical send only.
// Invalid descriptor and expired/revoked ownership never send; publicity remains fail-closed.
export async function resolveCommercialMediaContent({media,sucursal,texto,mediaBudget,signal,stillAllowed}){
 if(!validCommercialMedia(media,sucursal)||signal?.aborted||typeof stillAllowed!=='function'||!stillAllowed())return null;
 const data=await mediaBudget.download(media,sucursal,signal);
 if(signal?.aborted||!stillAllowed())return null;
 if(data)return {image:data,caption:media.caption};
 return media.kind==='carta'&&typeof texto==='string'&&texto.length>0&&texto.length<=2048?{text:texto}:null;
}

function magic(b,type){return type==='image/jpeg'?b[0]===0xff&&b[1]===0xd8&&b[2]===0xff:type==='image/png'?b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])):type==='image/webp'&&b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP'}
// Bounded in-memory LRU: never prefetch, only reuse a successful, validated
// image within its branch and TTL. No disk, no cross-store sharing, no Supabase poll.
export function createCommercialMediaBudget({maxBytes=10*1024*1024,cacheBytes=2*1024*1024,ttlMs=15*60000,fetchFn=fetch,now=Date.now,dailyBudget=null}={}){
 if(!Number.isSafeInteger(maxBytes)||maxBytes<1||maxBytes>16*1024*1024||!Number.isSafeInteger(cacheBytes)||cacheBytes<0||cacheBytes>4*1024*1024||!Number.isSafeInteger(ttlMs)||ttlMs<1000||ttlMs>30*60000)throw Error('Presupuesto de imágenes inválido');
 if(dailyBudget!==null&&(!['begin','settle','stats'].every(k=>typeof dailyBudget?.[k]==='function')||dailyBudget.stats().maxMedia>maxBytes))throw Error('Presupuesto diario de imágenes inválido');
 let bytes=0,reserved=0,cached=0,hits=0;
 const cache=new Map(),inFlight=new Map();
 function remove(k){const e=cache.get(k);if(e){cached-=e.data.length;cache.delete(k);}}
 function remember(k,data){if(cacheBytes<data.length)return;remove(k);while(cached+data.length>cacheBytes&&cache.size)remove(cache.keys().next().value);cache.set(k,{data:Buffer.from(data),until:now()+ttlMs});cached+=data.length;}
 async function fetchImage(m,signal){
  if(!dailyBudget&&bytes+reserved+m.bytes>maxBytes)return null;let reservation=null;if(dailyBudget){reservation=await dailyBudget.begin('media',m.bytes);if(!reservation)return null;}reserved+=m.bytes;
  try{
   const response=await fetchFn(m.url,{redirect:'error',signal,cache:'no-store'});
   if(!response.ok||!response.body)return null;
   const type=(response.headers.get('content-type')||'').split(';')[0],cl=response.headers.get('content-length');
   if(!['image/jpeg','image/png','image/webp'].includes(type)||cl!==null&&Number(cl)!==m.bytes){await response.body.cancel();return null;}
   const reader=response.body.getReader(),chunks=[];let n=0;
   try{for(;;){const r=await reader.read();if(r.done)break;n+=r.value.byteLength;bytes+=r.value.byteLength;if(n>m.bytes||!dailyBudget&&bytes>maxBytes||signal?.aborted){await reader.cancel();return null;}chunks.push(Buffer.from(r.value));}}finally{reader.releaseLock()}
   const data=Buffer.concat(chunks);if(data.length!==m.bytes||!magic(data,type))return null;
   if(m.url===OPTIMIZED_EMPANADAS&&(type!=='image/jpeg'||createHash('sha256').update(data).digest('hex')!=='4754bf95a316a7940974c351fc1b73e2043e8928d21835fe9f807d1441d67db2'))return null;
   return data;
  }catch{return null;}finally{reserved-=m.bytes;if(reservation&&!await dailyBudget.settle(reservation,reservation.amount))return null;}
 }
 async function download(m,sucursal,signal){
  if(!validCommercialMedia(m,sucursal)||signal?.aborted)return null;
  const k=sucursal+'|'+m.url+'|'+m.bytes,e=cache.get(k);
  if(e){if(e.until>now()){cache.delete(k);cache.set(k,e);hits++;return Buffer.from(e.data);}remove(k);}
  if(inFlight.has(k)){const data=await inFlight.get(k);if(!data||signal?.aborted)return null;hits++;return Buffer.from(data);}
  const p=fetchImage(m,signal).then(data=>{if(data)remember(k,data);return data;}).finally(()=>inFlight.delete(k));inFlight.set(k,p);
  const data=await p;return data&&!signal?.aborted?Buffer.from(data):null;
 }
 async function drain(){while(inFlight.size)await Promise.allSettled([...inFlight.values()]);}
 return{download,drain,stats:()=>({bytes,maxBytes,cachedBytes:cached,cacheHits:hits})};
}
