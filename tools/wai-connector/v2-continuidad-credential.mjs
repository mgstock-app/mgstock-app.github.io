// DRAFT, only connected to opt-in gateway; not deployed. Separate server-key
// domain, identity/proof/epoch-bound renewal capability, not a machine ticket.
import {createHash,createHmac,timingSafeEqual} from 'node:crypto';

const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const HEX=/^[a-f0-9]{64}$/;
const DAY=86400000;
const digest=x=>createHash('sha256').update(x).digest('hex');
const scopeFor=(kind,s)=>kind==='central'&&UUID.test(s?.central||'')?{central:s.central}:kind==='equipo'&&UUID.test(s?.equipo||'')&&UUID.test(s?.sucursal||'')?{sucursal:s.sucursal,equipo:s.equipo}:null;
const signed=(key,payload)=>createHmac('sha256',Buffer.from(key,'hex')).update('WAI_V2_CONTINUIDAD\0').update(payload).digest();
export function issueContinuityCredential({key,kind,scope,permiso,epoca,tokenHash,proofHash,expires,now=Date.now()}){
 const exactScope=scopeFor(kind,scope);
 if(!HEX.test(key||'')||!exactScope||!UUID.test(permiso||'')||!UUID.test(epoca||'')||!HEX.test(tokenHash||'')||!HEX.test(proofHash||'')||!Number.isSafeInteger(expires)||expires<=now||expires-now>30*DAY)throw Error('Permiso inválido');
 const enc=Buffer.from(JSON.stringify({v:1,uso:'renovacion',kind,...exactScope,permiso,epoca,tokenHash,proofHash,expires})).toString('base64url');
 return enc+'.'+signed(key,enc).toString('base64url');
}
export function verifyContinuityCredential(credential,{key,kind,scope,token,proof,now=Date.now()}){
 const exactScope=scopeFor(kind,scope);
 if(!HEX.test(key||'')||!HEX.test(token||'')||!HEX.test(proof||'')||!exactScope||typeof credential!=='string'||credential.length>1400)return null;
 try{
  const parts=credential.split('.');if(parts.length!==2||!parts.every(p=>/^[A-Za-z0-9_-]+$/.test(p)))return null;
  const [enc,sig]=parts,got=Buffer.from(sig,'base64url'),expected=signed(key,enc);
  if(got.length!==expected.length||!timingSafeEqual(got,expected))return null;
  const p=JSON.parse(Buffer.from(enc,'base64url').toString('utf8'));
  if(p.v!==1||p.uso!=='renovacion'||p.kind!==kind||Object.keys(exactScope).some(k=>p[k]!==exactScope[k])||!UUID.test(p.permiso||'')||!UUID.test(p.epoca||'')||p.tokenHash!==digest(token)||p.proofHash!==digest(proof)||!Number.isSafeInteger(p.expires)||p.expires<=now||p.expires-now>30*DAY)return null;
  return {permiso:p.permiso,epoca:p.epoca,expires:p.expires,...exactScope};
 }catch{return null;}
}
// Future trusted control route: derive the previous ticket expiry from its
// verified signature; never trust a claimed expiry sent separately by device.
export function authorizeRenewal({credential,ticket,key,kind,scope,token,proof,now=Date.now(),verifyCommercialTicket}){
 if(typeof verifyCommercialTicket!=='function'||!verifyCommercialTicket(ticket,{key,raw:token,kind,scope,now}))return null;
 const grant=verifyContinuityCredential(credential,{key,kind,scope,token,proof,now});if(!grant)return null;
 const oldExpires=JSON.parse(Buffer.from(ticket.split('.')[0],'base64url').toString('utf8')).expires;
 return {...grant,kind,tokenHash:digest(token),oldExpires};
}
// Only after SQL has accepted exact global and local epochs and spent one
// existing control reservation. No issuance if SQL response is absent.
export function signRenewedMachineTicket({key,kind,scope,token,authorization,renewalResult,now=Date.now(),issueCommercialTicketFromHash}){
 const expiry=renewalResult?.vence_ms;
 if(typeof issueCommercialTicketFromHash!=='function'||!authorization||authorization.kind!==kind||authorization.tokenHash!==digest(token)||!scopeFor(kind,scope)||Object.entries(scopeFor(kind,scope)).some(([k,v])=>authorization[k]!==v)||renewalResult?.reservado!==true||!Array.isArray(renewalResult.locales)||renewalResult.locales.length<1||renewalResult.locales.length>30||!Number.isSafeInteger(expiry)||expiry<=authorization.oldExpires||expiry>authorization.expires||expiry-now>DAY||expiry<=now)throw Error('Renovación no confirmada');
 return {ticket:issueCommercialTicketFromHash({key,kind,scope,hash:digest(token),expires:expiry,now}),expires:expiry};
}
