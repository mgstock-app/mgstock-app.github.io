// Native menu candidate: pure functions, deliberately not connected to the live motor.
// WhatsApp interactive quick_reply API in Baileys >=7.3; no polls, no fetch, no Supabase.
const MENU='wai2:';
const fixed=new Map([['carta','Carta'],['promos','Promociones'],['pedido','Pedido'],['persona','Persona']]);
const norm=s=>typeof s==='string'?s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim():'';
const label=s=>String(s).trim().slice(0,20);
const catRX=/^[a-z0-9]+(?: [a-z0-9]+)*$/;
export function nativeMenuContent({tipo,texto,consulta,categorias,capable=false}={}){
 if(typeof texto!=='string'||!texto.trim()||texto.length>2048)throw Error('Texto inseguro');
 const fallback={text:texto};
 // Never attach buttons to order link, publicity, manual alerts, or arbitrary messages.
 if(!capable||tipo!=='texto'||!['inicio','carta','promos'].includes(consulta))return fallback;
 let choices=[];
 if(consulta==='inicio')choices=['carta','promos','pedido','persona'].map(id=>({type:'quick_reply',id:MENU+id,text:fixed.get(id)}));
 if(consulta==='carta'){
  if(!Array.isArray(categorias)||categorias.length<1||categorias.length>8)return fallback;
  const keys=new Set();
  for(const category of categorias){
   if(typeof category!=='string'||category.length>90)return fallback;
   const k=norm(category);if(!catRX.test(k)||k.length>90||keys.has(k))return fallback;
   keys.add(k);
   choices.push({type:'quick_reply',id:MENU+'c:'+k,text:label(category)});
  }
 }
 if(consulta==='promos')choices=['carta','pedido','persona'].map(id=>({type:'quick_reply',id:MENU+id,text:fixed.get(id)}));
 if(!choices.length||choices.some(x=>!x.text)||new Set(choices.map(x=>x.text)).size!==choices.length)return fallback;
 return {interactive:{body:texto,nativeFlow:{buttons:choices}}};
}
// Never accept the display text or arbitrary JSON as an instruction.
// The resulting text goes through the same scope, dedup, exclusion and human-handoff checks as typed text.
export function nativeMenuReply(response){
 const types=new Set(['template','buttons','list','native_flow']);
 if(!response||!types.has(response.type)||typeof response.id!=='string'||response.id.length>100||!response.id.startsWith(MENU))return null;
 const k=response.id.slice(MENU.length);
 if(fixed.has(k))return fixed.get(k)==='Promociones'?'Promos':fixed.get(k);
 if(k.startsWith('c:')){const cat=k.slice(2);if(cat.length<=90&&catRX.test(cat))return 'CATEGORÍA '+cat;}
 return null;
}
