// DRAFT pure contract; never accepts/emits actual operating tickets. V2 token
// audience/domain separate from legacy, exact epoch and PC instance.
import {createHmac,createHash,timingSafeEqual} from 'node:crypto';
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/,HEX=/^[a-f0-9]{64}$/;
const keys=['sucursal','linea','equipo','instancia','epoca'];
const digest=x=>createHash('sha256').update(x).digest('hex');
function sig(key,encoded){return createHmac('sha256',Buffer.from(key,'hex')).update('WAI_V2_METERED_TICKET\0'+encoded).digest();}
export function issueMeteredPcTicket({key,scope,token,expires,now=Date.now()}){
 if(!HEX.test(key||'')||!HEX.test(token||'')||!keys.every(k=>UUID.test(scope?.[k]||''))||!Number.isSafeInteger(expires)||expires<=now||expires-now>86400000)throw Error('Ticket metered no autorizado');
 const p={v:2,kind:'equipo',protocol:2,...Object.fromEntries(keys.map(k=>[k,scope[k]])),h:digest(token),expires};
 const enc=Buffer.from(JSON.stringify(p)).toString('base64url');return enc+'.'+sig(key,enc).toString('base64url');
}
export function verifyMeteredPcTicket(ticket,{key,scope,token,now=Date.now()}={}){
 if(typeof ticket!=='string'||ticket.length>1000||!HEX.test(key||'')||!HEX.test(token||'')||!keys.every(k=>UUID.test(scope?.[k]||'')))return false;
 try{
  const [enc,mac,extra]=ticket.split('.');if(extra!==undefined||!enc||!mac||!(/^[A-Za-z0-9_-]+$/.test(enc)&&/^[A-Za-z0-9_-]{43}$/.test(mac)))return false;
  const a=Buffer.from(mac,'base64url'),b=sig(key,enc);if(a.length!==b.length||!timingSafeEqual(a,b))return false;
  const p=JSON.parse(Buffer.from(enc,'base64url').toString());return Object.keys(p).length===10&&p.v===2&&p.kind==='equipo'&&p.protocol===2&&keys.every(k=>p[k]===scope[k])&&p.h===digest(token)&&Number.isSafeInteger(p.expires)&&p.expires>now&&p.expires-now<=86400000;
 }catch{return false;}
}
