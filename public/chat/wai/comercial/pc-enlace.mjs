import{sealQr}from'./qr-crypto.mjs';
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const HASH=/^[a-f0-9]{64}$/;
const enc=o=>{const bytes=new TextEncoder().encode(JSON.stringify(o));let s='';for(const b of bytes)s+=String.fromCharCode(b);return btoa(s).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');};
function decode(v){if(typeof v!=='string'||v.length>2400||!/^[A-Za-z0-9_-]+$/.test(v))return null;try{return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(v.replaceAll('-','+').replaceAll('_','/')+'='.repeat((4-v.length%4)%4)),c=>c.charCodeAt(0))));}catch{return null;}}
export function pcOffer(url,now=Date.now()){
 try{const o=decode(new URL(url).searchParams.get('pc_setup'));if(o?.v!==1||!['equipo','instancia','nonce'].every(k=>UUID.test(o[k]||''))||!HASH.test(o.hash||'')||!Number.isSafeInteger(o.vence)||o.vence<=now||o.vence-now>300000||typeof o.local!=='string'||o.local.length>60||(o.local&&!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(o.local))||o.publicKey?.kty!=='RSA'||o.publicKey.e!=='AQAB'||!/^[A-Za-z0-9_-]{342,344}$/.test(o.publicKey.n||''))return null;return {v:1,equipo:o.equipo,instancia:o.instancia,hash:o.hash,nonce:o.nonce,vence:o.vence,local:o.local,publicKey:{kty:'RSA',e:'AQAB',n:o.publicKey.n}};}catch{return null;}
}
export async function pcHandoff({offer,sucursal,slug,authorization,orden,vence,modo=null},now=Date.now()){
 if((modo!==null&&!['qr-auto','manual'].includes(modo))||!offer||offer.vence<=now||!UUID.test(sucursal)||!UUID.test(orden)||!Number.isSafeInteger(vence)||vence<=now||vence-now>300000||authorization?.sucursal!==sucursal||authorization.equipo!==offer.equipo||authorization.instancia!==offer.instancia||typeof authorization.ticket!=='string'||authorization.ticket.length>800||!UUID.test(authorization.linea||'')||!Number.isSafeInteger(authorization.expires)||authorization.expires<=now||authorization.expires-now>86400000||typeof authorization.publicKey!=='string'||authorization.publicKey.length>1000||!/^[1-9][0-9]{7,14}$/.test(authorization.number||'')||(offer.local&&offer.local!==slug))throw Error('Vinculación inválida');
 const scope={sucursal,equipo:offer.equipo,orden},payload={v:1,nonce:offer.nonce,sucursal,equipo:offer.equipo,instancia:offer.instancia,orden,vence};
 const a={sucursal:authorization.sucursal,linea:authorization.linea,equipo:authorization.equipo,instancia:authorization.instancia,number:authorization.number,ticket:authorization.ticket,expires:authorization.expires,publicKey:authorization.publicKey};
 payload.sobre=await sealQr(JSON.stringify({nonce:offer.nonce,local:slug,authorization:a,orden,vence,...(modo?{modo}:{})}),offer.publicKey,scope);return 'gestlok-wai://vincular?d='+enc(payload);
}
export function pcStartLink(slug=''){return 'gestlok-wai://preparar'+(typeof slug==='string'&&slug.length<=60&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)?'?local='+encodeURIComponent(slug):'');}

// Only called by the explicit Vincular click. Chromium/Edge may request the
// standard one-time permission to contact this computer, never a background probe.
const localBase='http://127.0.0.1:17485';
const localOpts={mode:'cors',credentials:'omit',cache:'no-store',redirect:'error',targetAddressSpace:'loopback'};
export async function pcLocalOffer(slug,fetchFn=fetch,signal){
 if(typeof slug!=='string'||slug.length>60||!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug))throw Error('Local inválido');
 const timeout=AbortSignal.timeout(25000),r=await fetchFn(localBase+'/status?local='+encodeURIComponent(slug),{...localOpts,signal:signal?AbortSignal.any([signal,timeout]):timeout});
 if(!r.ok)throw Error('Asistente no disponible');const data=await r.json();
 const u=new URL(data.setupUrl);if(data.version!==1||u.origin!=='https://gestlok.com.ar'||u.pathname!=='/chat/wai/comercial/'||u.searchParams.get('local')!==slug)throw Error('Asistente inválido');
 const o=pcOffer(u.href);if(!o||o.local!==slug)throw Error('Equipo inválido');return o;
}
export async function pcLocalPair(enlace,fetchFn=fetch,signal){
 if(typeof enlace!=='string'||!enlace.startsWith('gestlok-wai://vincular?d=')||enlace.length>8000)throw Error('Vinculación inválida');
 const timeout=AbortSignal.timeout(12000),r=await fetchFn(localBase+'/pair',{...localOpts,method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({enlace}),signal:signal?AbortSignal.any([signal,timeout]):timeout});
 if(r.status!==202||(await r.json())?.ok!==true)throw Error('Asistente no confirmó');return true;
}
