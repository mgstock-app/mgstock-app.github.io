// Isolated, NOT wired into any transport or gateway. No automatic downloads.
// The caller must verify a live server claim AND exact lease at each await boundary.
import{createHash,timingSafeEqual}from'node:crypto';
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const HEX=/^[a-f0-9]{64}$/;
const keys=['sucursal','linea','equipo','instancia','generacion'];
const exactScope=s=>keys.every(k=>UUID.test(s?.[k]||''));
const same=(a,b)=>exactScope(a)&&exactScope(b)&&keys.every(k=>a[k]===b[k]);
const allowedMimes=new Set(['image/jpeg','image/png','image/webp']);
const MAX=409600;
function bytes32(x){return (Buffer.isBuffer(x)||x instanceof Uint8Array)&&x.byteLength===32?Buffer.from(x):null}
function safeOrigin(x){
 if(x==null)return null;
 try{const u=new URL(x);if(u.protocol!=='https:'||u.username||u.password||u.hash||u.port&&!['443'].includes(u.port)||!u.hostname.endsWith('.whatsapp.net')||x.length>1024)return null;return u.href}catch{return null}
}
function safePath(x){return typeof x==='string'&&x.length<=1024&&x.startsWith('/')&&!x.startsWith('//')&&!/[\\\x00-\x20]/.test(x)&&!x.split('/').some(y=>y==='..'||y==='.')?x:null}
function magic(b,m){return m==='image/jpeg'?b[0]===255&&b[1]===216&&b[2]===255:m==='image/png'?b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])):m==='image/webp'&&b.subarray(0,4).toString()==='RIFF'&&b.subarray(8,12).toString()==='WEBP'}
function forget(entry){entry?.media?.mediaKey.fill(0);entry?.media?.fileSha256.fill(0);entry?.media?.fileEncSha256?.fill(0);}
export function classifyInboundImageMarker(message){
 // Direct, non-expiring images only. Never retain view-once/ephemeral, quoted
 // content, docs, audio, video, thumbnails, profile data or customer URLs.
 const raw=message?.message;
 if(!raw||raw.ephemeralMessage||raw.viewOnceMessage||raw.viewOnceMessageV2||raw.viewOnceMessageV2Extension)return null;
 const img=raw.imageMessage;
 if(!img||img.viewOnce===true||img.contextInfo?.expiration>0)return null;
 const caption=typeof img.caption==='string'?img.caption.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g,'').slice(0,1000):'';
 return {texto:'[Adjunto recibido en WhatsApp]'+(caption?'\n'+caption:''),tipo:'imagen'};
}
export function createPrivateInboundImageCandidate({enabled=false,now=Date.now,ttlMs=15*60000,maxEntries=128,maxPerLocal=24,maxBytes=8*1024*1024,maxPerLocalBytes=2*1024*1024,verifyClaim,download}={}){
 if(typeof now!=='function'||!Number.isSafeInteger(ttlMs)||ttlMs<15*60000||ttlMs>60*60000||!Number.isSafeInteger(maxEntries)||maxEntries<1||maxEntries>128||!Number.isSafeInteger(maxPerLocal)||maxPerLocal<1||maxPerLocal>24||!Number.isSafeInteger(maxBytes)||maxBytes<1||maxBytes>8*1024*1024||!Number.isSafeInteger(maxPerLocalBytes)||maxPerLocalBytes<1||maxPerLocalBytes>2*1024*1024)throw Error('Límites privados inválidos');
 if(enabled&&(typeof verifyClaim!=='function'||typeof download!=='function'))throw Error('Falta autoridad de adjuntos');
 const entries=new Map(),used=new Map(),spentByLocal=new Map();let spent=0,reserved=0,busy=false,closed=false;
 function prune(){const n=now();for(const [k,e] of entries)if(e.expires<=n){forget(e);entries.delete(k)}for(const [k,v] of used)if(v<=n)used.delete(k)}
 const key=(scope,event)=>keys.map(k=>scope[k]).join('|')+'|'+event;
 function remember({scope,event,message,admitted}={}){
  if(!enabled||closed||admitted!=='humano'||!exactScope(scope)||!HEX.test(event||'')||message?.key?.fromMe!==false||!classifyInboundImageMarker(message))return false;
  prune();const k=key(scope,event);if(entries.has(k)||entries.size>=maxEntries||[...entries.values()].filter(e=>e.scope.sucursal===scope.sucursal).length>=maxPerLocal)return false;
  const m=message.message.imageMessage,mime=m.mimetype;
  const length=typeof m.fileLength==='number'?m.fileLength:typeof m.fileLength==='bigint'?Number(m.fileLength):typeof m.fileLength?.toNumber==='function'?m.fileLength.toNumber():NaN;
  if(!allowedMimes.has(mime)||!Number.isSafeInteger(length)||length<12||length>MAX)return false;
  const url=safeOrigin(m.url),directPath=safePath(m.directPath),mediaKey=bytes32(m.mediaKey),fileSha256=bytes32(m.fileSha256),fileEncSha256=bytes32(m.fileEncSha256);
  if((m.url&&!url)||(m.directPath&&!directPath)||(!url&&!directPath)||!mediaKey||!fileSha256||!fileEncSha256)return false;
  // Minimal media descriptor: never keep original message, phone or thumbnail.
  entries.set(k,{scope:Object.fromEntries(keys.map(k=>[k,scope[k]])),expires:now()+ttlMs,media:{mimetype:mime,fileLength:length,mediaKey,fileSha256,fileEncSha256,...(url?{url}:{}),...(directPath?{directPath}:{})}});return true;
 }
 async function read({scope,event,claim,signal}={}){
  if(!enabled||closed||busy||signal?.aborted||!exactScope(scope)||!HEX.test(event||'')||!UUID.test(claim?.id||'')||!same(claim.scope,scope)||claim.event!==event||!Number.isSafeInteger(claim.expires)||claim.expires<=now()||claim.expires-now()>60000)return null;
  prune();const e=entries.get(key(scope,event));
  if(!e||e.expires<=now()||used.has(claim.id)||used.size>=256||spent+reserved+e.media.fileLength>maxBytes||(spentByLocal.get(scope.sucursal)||0)+e.media.fileLength>maxPerLocalBytes)return null;
  busy=true;reserved=e.media.fileLength;
  const current=()=>!closed&&!signal?.aborted&&claim.expires>now()&&e.expires>now()&&entries.get(key(scope,event))===e;
  const chunks=[];let data;
  try{
   if(await verifyClaim(claim)!==true||!current())return null;
   used.set(claim.id,claim.expires); // never retry a reserved fetch even if outcome uncertain
   if(e.attempted)return null;e.attempted=true;
   const localSignal=signal?AbortSignal.any([signal,AbortSignal.timeout(12000)]):AbortSignal.timeout(12000);
   const stream=await download(e.media,{signal:localSignal,redirect:'error'});
   let n=0;
   for await(const chunk of stream){
    if(!Buffer.isBuffer(chunk)&&!(chunk instanceof Uint8Array))return null;
    n+=chunk.byteLength;spent+=chunk.byteLength;spentByLocal.set(scope.sucursal,(spentByLocal.get(scope.sucursal)||0)+chunk.byteLength);
    if(n>e.media.fileLength||spent>maxBytes||spentByLocal.get(scope.sucursal)>maxPerLocalBytes||localSignal.aborted||!current())return null;
    chunks.push(Buffer.from(chunk));
   }
   data=Buffer.concat(chunks,n);
   if(n!==e.media.fileLength||!magic(data,e.media.mimetype)||!timingSafeEqual(createHash('sha256').update(data).digest(),e.media.fileSha256)||await verifyClaim(claim)!==true||!current())return null;
   const out={mime:e.media.mimetype,bytes:Buffer.from(data)};forget(e);entries.delete(key(scope,event));return out;
  }catch{return null}finally{for(const c of chunks)c.fill(0);data?.fill(0);busy=false;reserved=0;}
 }
 return{remember,read,clearScope(scope){for(const [k,e] of entries)if(same(e.scope,scope)){forget(e);entries.delete(k)}},close(){closed=true;for(const e of entries.values())forget(e);entries.clear();used.clear()},stats(){prune();return{entries:entries.size,spent,reserved,busy}}};
}
