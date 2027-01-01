// DRAFT signed transition envelope + durable isolated PC baseline import.
// No network, no WhatsApp, no operating ticket issuance. Only synthetic QA.
import {createHash,createPrivateKey,createPublicKey,sign,verify} from 'node:crypto';
import {open,readFile,lstat} from 'node:fs/promises';
import {join} from 'node:path';
import {protectQaDirectory} from './v2-private-root.mjs';
import {initialDailyBudget} from './v2-continuidad-budget.mjs';
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/,HEX=/^[a-f0-9]{64}$/;
const fields=['sucursal','linea','equipo','instancia','migracion','epoca','nonce'];
const hash=x=>createHash('sha256').update(x).digest('hex');
const bytes=x=>Buffer.from('WAI_V2_METERED_PC_BASELINE\0'+JSON.stringify(x));
export const meteredInitialLedgerHash=day=>hash(JSON.stringify(initialDailyBudget(day)));
function normalized(raw,now){
 if(raw?.kind!=='equipo'||raw.protocol!==2||!fields.every(k=>UUID.test(raw[k]||''))||!HEX.test(raw.tokenHash||'')||!HEX.test(raw.proofHash||'')||raw.tokenHash===raw.proofHash||!Number.isSafeInteger(raw.issued)||!Number.isSafeInteger(raw.expires)||raw.expires<=raw.issued||raw.expires-raw.issued>300000||raw.issued>now+2000||raw.expires<=now||!/^\d{4}-\d\d-\d\d$/.test(raw.day||''))throw Error('Baseline inválido');
 const day=Date.parse(raw.day+'T00:00:00Z');if(!Number.isFinite(day)||new Date(day).toISOString().slice(0,10)!==raw.day||raw.issued<day||raw.issued>=day+86400000||now>=day+86400000||now<day)throw Error('Día inválido');
 return {v:2,kind:'equipo',protocol:2,...Object.fromEntries(fields.map(k=>[k,raw[k]])),tokenHash:raw.tokenHash,proofHash:raw.proofHash,day:raw.day,issued:raw.issued,expires:raw.expires,ledgerHash:meteredInitialLedgerHash(raw.day)};
}
export function signMeteredPcBaseline({metadata,privateKey,now=Date.now()}){
 const key=privateKey?.type==='private'?privateKey:createPrivateKey(privateKey);if(key.asymmetricKeyType!=='ed25519')throw Error('Controlador inválido');
 const x=normalized(metadata,now);return {...x,firma:sign(null,bytes(x),key).toString('base64url')};
}
export function verifyMeteredPcBaseline({envelope,scope,token,proof,publicKey,now=Date.now()}){
 if(!HEX.test(token||'')||!HEX.test(proof||'')||token===proof||!scope||!fields.every(k=>scope[k]===envelope?.[k]))return null;
 try{const key=publicKey?.type==='public'?publicKey:createPublicKey(publicKey),x=normalized(envelope,now);
 if(key.asymmetricKeyType!=='ed25519'||Object.keys(envelope).length!==Object.keys(x).length+1||envelope.v!==2||envelope.ledgerHash!==x.ledgerHash||x.tokenHash!==hash(token)||x.proofHash!==hash(proof)||!(/^[A-Za-z0-9_-]{86}$/.test(envelope.firma||''))||!verify(null,bytes(x),key,Buffer.from(envelope.firma,'base64url')))return null;
 return x;}catch{return null;}
}
async function writeNew(path,content){const f=await open(path,'wx',0o600);try{await f.writeFile(content);await f.sync();}finally{await f.close();}}
async function readPrivate(path){const st=await lstat(path);if(!st.isFile()||st.isSymbolicLink()||st.size>24000||(process.platform!=='win32'&&(st.mode&0o077)))throw Error('Estado inválido');return readFile(path,'utf8');}
export async function importMeteredPcBaseline({root,envelope,scope,token,proof,publicKey,now=Date.now()}){
 const x=verifyMeteredPcBaseline({envelope,scope,token,proof,publicKey,now});if(!x)throw Error('Baseline no autorizado');
 // Anchor in existing protected parent; deleting the entire per-epoch child
 // cannot recreate a zero ledger. Never rewrite legacy authorization.
 const parent=await protectQaDirectory(root),name='metered-'+x.equipo+'-'+x.epoca,anchor=join(parent,name+'.anchor.json');
 const markerText=JSON.stringify({v:2,epoch:x.epoca,migration:x.migracion,nonce:x.nonce,baselineHash:hash(bytes(x)),ledgerHash:x.ledgerHash});
 const ledgerText=JSON.stringify(initialDailyBudget(x.day)),credsText=JSON.stringify({v:2,...Object.fromEntries(fields.map(k=>[k,x[k]])),token,proof,protocol:2});
 async function syncDir(path){if(process.platform!=='win32'){const d=await open(path,'r');try{await d.sync();}finally{await d.close();}}}
 let newImport=false;
 try{await writeNew(anchor,markerText);newImport=true;await syncDir(parent);}catch(e){if(e.code!=='EEXIST')throw e;}
 if(await readPrivate(anchor)!==markerText)throw Error('Ancla de baseline inválida');
 if(!newImport)await lstat(join(parent,name)); // never recreate a missing child
 const folder=await protectQaDirectory(join(parent,name)),marker=join(folder,'baseline.marker.json'),ledger=join(folder,'budget.metered.json'),creds=join(folder,'autorizacion.metered.private.json');
 // Anchor first, marker second: interruption or concurrent duplicate fails
 // closed instead of giving a second initial allowance.
 if(newImport){await writeNew(marker,markerText);await writeNew(ledger,ledgerText);await writeNew(creds,credsText);await syncDir(folder);await syncDir(parent);}
 if(await readPrivate(marker)!==markerText||await readPrivate(ledger)!==ledgerText||await readPrivate(creds)!==credsText)throw Error('Baseline incompleto o ya utilizado');
 return {v:2,...Object.fromEntries(fields.map(k=>[k,x[k]])),ledgerHash:x.ledgerHash};
}
