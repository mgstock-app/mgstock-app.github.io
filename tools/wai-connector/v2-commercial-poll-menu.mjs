// Single-choice WAI polls. Socket-local secrets only; no storage, network or RPC.
import{randomBytes,createHash}from'node:crypto';
const normalized=s=>typeof s==='string'?s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim():'';
const pn=x=>/^([1-9]\d{7,14})(?::\d+)?@s\.whatsapp\.net$/.exec(x||'')?.[1]??null;
const route=x=>pn(x)?pn(x)+'@s.whatsapp.net':/^\d{1,20}(?::\d+)?@lid$/.test(x||'')?x.replace(/:\d+@/,'@'):null;
const idOK=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,150}$/.test(x);
export function pollMenuDefinition({tipo,texto,consulta,categorias,categoria,otras,promos,pedido}={}){
 if(tipo!=='texto'||typeof texto!=='string'||!texto.trim()||texto.length>2048||/https?:\/\//i.test(texto))return null;
 let choices;
 if(consulta==='inicio')choices=[['Ver carta con fotos','Carta'],['Horarios y ubicación','Horarios y ubicación'],['Hacer un pedido','Pedido'],['Hablar con una persona','Persona']];
 else if(consulta==='promos')choices=[['Ver carta con fotos','Carta'],['Hacer un pedido','Pedido'],['Hablar con una persona','Persona']];
 else if(consulta==='foto_nav'&&typeof categoria==='string'&&categoria.length<=90&&/^[a-z0-9]+(?: [a-z0-9]+)*$/.test(categoria)&&[otras,promos,pedido].every(x=>typeof x==='boolean'))choices=[...(otras?[[promos?'Ver otras promociones / carta':'Ver otras opciones de la carta','Carta']]:[]),['Ver productos y precios','PRECIOS '+categoria],...(pedido?[['Hacer un pedido','Pedido']]:[]),['Hablar con una persona','Persona']];
 else if(consulta==='carta'&&Array.isArray(categorias)&&categorias.length>=2&&categorias.length<=8){
  choices=categorias.map(x=>[typeof x==='string'?x.trim():'','CATEGORÍA '+normalized(x)]);
 }else return null;
 if(choices.some(([label,value])=>!label||label.length>60||value.length>100||value==='CATEGORÍA '||/[\u0000-\u001f\u007f]/.test(label))||new Set(choices.map(x=>normalized(x[0]))).size!==choices.length)return null;
 // The initial poll reproduces the customer-confirmed historical title and exact order.
 // Other menus preserve their reserved text; no truncation or second send.
 let name=consulta==='inicio'?'¡Hola! ¿En qué podemos ayudarte?':consulta==='foto_nav'?'¿Qué te gustaría hacer ahora?':texto.trim();
 // The authoritative carta body repeats its exact categories as bullets. In a
 // poll the options already display those labels, so retain the known heading
 // and avoid unintentionally disabling valid long category lists (255 limit).
 // Do not compact arbitrary/custom bodies or promotion price lists.
 if(consulta==='carta'&&name.length>255){
  const heading=name.split('\n')[0];
  if(['📋 Carta con fotos y precios','📋 Carta y precios'].includes(heading)&&choices.every(([label])=>name.split('\n').includes('• '+label)))name=heading+'\nElegí una categoría:';
 }
 if(name.length>255)return null;
 return {name,choices};
}
export function createCommercialPollMenu({decryptVote,newMessageId,ownJids,now=Date.now,max=256,ttl=1800000}={}){
 if(typeof decryptVote!=='function'||typeof newMessageId!=='function'||typeof ownJids!=='function'||max<1||max>256||ttl<1||ttl>3600000)throw Error('Poll capability invalid');
 const records=new Map();
 function prune(){for(const [id,r] of records)if(r.expires<=now()){r.secret.fill(0);records.delete(id);}}
 function prepare(destino,input){
  prune();const spec=pollMenuDefinition(input),id=newMessageId();
  if(!spec||!idOK(id)||records.has(id)||records.size>=max||!/^\d{8,15}$/.test(destino))return null;
  const creators=[...new Set(ownJids().map(route).filter(Boolean))];if(!creators.length)return null;
  const secret=randomBytes(32);
  records.set(id,{destino,creators,secret,choices:spec.choices,expires:now()+ttl,committed:false,used:false});
  return {id,content:{poll:{name:spec.name,values:spec.choices.map(x=>x[0]),selectableCount:1,messageSecret:Buffer.from(secret)}}};
 }
 function settle(id,result){const r=records.get(id);if(!r)return false;if(result!==id){r.secret.fill(0);records.delete(id);return false;}r.committed=true;return true;}
 function vote(message,contact){
  prune();const key=message?.key,v=message?.message?.ephemeralMessage?.message?.pollUpdateMessage??message?.message?.pollUpdateMessage,id=v?.pollCreationMessageKey?.id;
  if(key?.fromMe!==false||!idOK(id)||!idOK(key.id)||v.pollCreationMessageKey.fromMe!==true)return null;
  const r=records.get(id);if(!r?.committed||r.used||r.destino!==contact)return null;
  const sender=route(key.remoteJid),alt=route(key.remoteJidAlt),creation=route(v.pollCreationMessageKey.remoteJid);
  if(!sender||!creation||creation!==sender&&pn(creation)!==contact)return null;
  if(pn(sender)!==contact&&!(sender.endsWith('@lid')&&pn(alt)===contact))return null;
  const voters=[...new Set([sender,alt,contact+'@s.whatsapp.net'].filter(Boolean))];
  const enc=v.vote;if(!enc?.encPayload||!enc?.encIv||enc.encPayload.length>256||enc.encIv.length!==12)return null;
  for(const pollCreatorJid of r.creators)for(const voterJid of voters){
   let decoded;try{decoded=decryptVote(enc,{pollCreatorJid,pollMsgId:id,pollEncKey:r.secret,voterJid});}catch{continue;}
   if(!Array.isArray(decoded?.selectedOptions)||decoded.selectedOptions.length!==1)return null;
   const hash=Buffer.from(decoded.selectedOptions[0]);if(hash.length!==32)return null;
   const choice=r.choices.find(([label])=>createHash('sha256').update(label).digest().equals(hash));
   if(!choice)return null;r.used=true;r.secret.fill(0);return {id,text:choice[1]};
  }
  return null;
 }
 function clear(){for(const r of records.values())r.secret.fill(0);records.clear();}
 return{prepare,settle,vote,clear};
}
