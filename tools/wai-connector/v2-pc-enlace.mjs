// Explicit, bounded PC setup: no network, no sockets, never starts the bot.
// A browser sees only public device data and an ephemeral encryption key.
import {webcrypto,randomUUID} from 'node:crypto';
import {writeFile,readFile,lstat,rename,unlink,readdir} from 'node:fs/promises';
import {join} from 'node:path';
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const HASH=/^[a-f0-9]{64}$/;
const SLUG=/^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const B64=/^[A-Za-z0-9_-]+$/;
const b64=v=>Buffer.from(JSON.stringify(v),'utf8').toString('base64url');
const un64=(v,max)=>{if(typeof v!=='string'||v.length>max||!B64.test(v))throw Error('Enlace inválido');return JSON.parse(Buffer.from(v,'base64url').toString('utf8'));};
const offerPath=(dir,nonce)=>join(dir,'vinculacion-'+nonce+'.private.json');
function exactOffer(o,now){return o?.v===1&&UUID.test(o.equipo||'')&&UUID.test(o.instancia||'')&&HASH.test(o.hash||'')&&UUID.test(o.nonce||'')&&Number.isSafeInteger(o.vence)&&o.vence>now&&o.vence-now<=300000&&o.publicKey?.kty==='RSA'&&o.publicKey.e==='AQAB'&&/^[A-Za-z0-9_-]{342,344}$/.test(o.publicKey.n||'')&&(!o.local||(typeof o.local==='string'&&o.local.length<=60&&SLUG.test(o.local)));}
export function parsePcProtocol(uri){
 if(typeof uri!=='string'||uri.length>8000||/[\u0000-\u0020"\\]/.test(uri))throw Error('Enlace inválido');
 const u=new URL(uri);if(u.protocol!=='gestlok-wai:'||u.username||u.password||u.port||u.hash||!['','/'].includes(u.pathname))throw Error('Enlace inválido');
 if(u.host==='preparar'){
  const local=u.searchParams.get('local')||'';if([...u.searchParams].length>(local?1:0)||(local&&(!SLUG.test(local)||local.length>60)))throw Error('Local inválido');return {tipo:'preparar',local};
 }
 if(u.host!=='vincular'||[...u.searchParams].length!==1||!u.searchParams.has('d'))throw Error('Enlace inválido');
 const payload=un64(u.searchParams.get('d'),7500);
 if(payload?.v!==1||!['nonce','sucursal','equipo','instancia','orden'].every(k=>UUID.test(payload[k]||''))||!Number.isSafeInteger(payload.vence)||!payload.sobre||Object.keys(payload.sobre).length!==3||!/^[A-Za-z0-9_-]{342,344}$/.test(payload.sobre.clave||'')||!/^[A-Za-z0-9_-]{16}$/.test(payload.sobre.iv||'')||!(/^[A-Za-z0-9_-]{24,3500}$/.test(payload.sobre.cifrado||'')))throw Error('Enlace inválido');
 return {tipo:'vincular',payload};
}
export async function preparePcLink({root,identity,local='',now=Date.now()}){
 if(!UUID.test(identity?.equipo||'')||!UUID.test(identity?.instancia||'')||!HASH.test(identity?.hash||'')||(local&&(!SLUG.test(local)||local.length>60)))throw Error('Equipo inválido');
 // Reuse an unexpired request for this local; discard only our own expired files.
 for(const name of await readdir(root)){
  const match=/^vinculacion-([a-f0-9-]{36})\.private\.json$/.exec(name);if(!match||!UUID.test(match[1]))continue;
  const path=offerPath(root,match[1]);try{const st=await lstat(path);if(!st.isFile()||st.isSymbolicLink()||st.size>8000)continue;const old=JSON.parse(await readFile(path,'utf8'));if(!exactOffer(old.offer,now)){await unlink(path);continue;}if(old.offer.equipo===identity.equipo&&old.offer.instancia===identity.instancia&&old.offer.hash===identity.hash&&(old.offer.local||'')===local)return linkFor(old.offer);}catch{/* no fallback to other paths */}
 }
 const crypto=webcrypto.subtle,kp=await crypto.generateKey({name:'RSA-OAEP',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['encrypt','decrypt']);
 const pub=await crypto.exportKey('jwk',kp.publicKey),privateKey=await crypto.exportKey('jwk',kp.privateKey);
 const offer={v:1,equipo:identity.equipo,instancia:identity.instancia,hash:identity.hash,local,nonce:randomUUID(),vence:now+300000,publicKey:{kty:'RSA',e:pub.e,n:pub.n}};
 await writeFile(offerPath(root,offer.nonce),JSON.stringify({offer,privateKey}),{flag:'wx',mode:0o600});return linkFor(offer);
}
function linkFor(offer){const u=new URL('https://gestlok.com.ar/chat/wai/comercial/');if(offer.local)u.searchParams.set('local',offer.local);u.searchParams.set('pc_setup',b64(offer));return u.href;}
export async function consumePcLink({root,payload,identity,now=Date.now()}){
 if(!payload||!UUID.test(payload.nonce||''))throw Error('Vinculación inválida');
 const path=offerPath(root,payload.nonce),st=await lstat(path);if(!st.isFile()||st.isSymbolicLink()||st.size>8000)throw Error('Vinculación inválida');
 const {offer,privateKey}=JSON.parse(await readFile(path,'utf8'));
 if(!exactOffer(offer,now)||offer.nonce!==payload.nonce||offer.equipo!==identity.equipo||offer.instancia!==identity.instancia||offer.hash!==identity.hash||offer.equipo!==payload.equipo||offer.instancia!==payload.instancia||!Number.isSafeInteger(payload.vence)||payload.vence<=now||payload.vence>now+300000)throw Error('Vinculación vencida o de otro equipo');
 const k=await webcrypto.subtle.importKey('jwk',privateKey,{name:'RSA-OAEP',hash:'SHA-256'},false,['decrypt']);
 const raw=await webcrypto.subtle.decrypt({name:'RSA-OAEP'},k,Buffer.from(payload.sobre.clave,'base64url'));
 const aes=await webcrypto.subtle.importKey('raw',raw,'AES-GCM',false,['decrypt']);
 const value=JSON.parse(Buffer.from(await webcrypto.subtle.decrypt({name:'AES-GCM',iv:Buffer.from(payload.sobre.iv,'base64url'),additionalData:new TextEncoder().encode(JSON.stringify([payload.sucursal,payload.equipo,payload.orden]))},aes,Buffer.from(payload.sobre.cifrado,'base64url'))).toString('utf8'));
 new Uint8Array(raw).fill(0);
 if((value?.modo!=null&&!['qr-auto','manual'].includes(value.modo))||value?.nonce!==payload.nonce||value?.orden!==payload.orden||value?.vence!==payload.vence||value?.authorization?.sucursal!==payload.sucursal||value.authorization.equipo!==payload.equipo||value.authorization.instancia!==payload.instancia||(offer.local&&value.local!==offer.local))throw Error('Vinculación inválida');
 // Atomic one-time consumption; unrelated offers and saved authorizations untouched.
 const used=path+'.'+randomUUID()+'.consumido';await rename(path,used);await unlink(used);return value;
}
