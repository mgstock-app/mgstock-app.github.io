// New per-location deterministic response policy, isolated; no AI, no network, no legacy RPC.
// Authority, message freshness, exclusions, consent, manual priority and dedup must be
// established by caller with a verified branch config and event before any enqueue.
const norm=t=>typeof t==='string'?t.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim().replace(/\s+/g,' '):'';
const slugPattern=/^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const greet=/^(hola|buenas|buen dia|buenas tardes|buenas noches|hola como estas|hola buenas)$/;
const human=/\b(persona|humano|gerente|operador|reclamo|problema|queja|cancelar|devolver|reembolso|ayuda|error|no puedo|no me deja|no funciona|ya pague|ya pedi|ya compre|comprobante|mi pedido|seguimiento|estado del pedido|cuando llega|cuanto tarda)\b/;
const order=/\b(quiero|quisiera|necesito|queria|me gustaria|puedo|podria) (hacer |realizar )?(un |otro )?(pedido|pedir|comprar|encargar)\b|\b(te pido|les pido|te encargo|les encargo|hacer un pedido|realizar un pedido)\b/;
const inquiry=/\b(cuanto (sale|salen|cuesta|cuestan)|que precio|precio de|tienen|hay stock|esta abierto|horario)\b/;
const foodOrder=/\b([1-9][0-9]?|un|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|doce|media docena|una docena|docena) (de )?(empanadas?|pizzas?|carne|pollo|jamon|queso|verdura|humita|caprese|latas?|bebidas?|gaseosas?|salsas?|combos?|packs?)\b|\b(quiero|quisiera|queria|necesito|encargar) (un |una |unas |unos )?(empanadas?|pizzas?|combos?|packs?)\b/;
const explicit=/^(?:(?:hola|buenas|buen dia|buenas tardes|buenas noches)(?: y)? )?(?:el |un |otro )?(pedido|pedir)$/;
function url(v){
 if(typeof v!=='string'||v.length>900||v!==v.trim()||/[\s\\]/.test(v))return null;
 try{const u=new URL(v);if(u.protocol!=='https:'||u.username||u.password||u.port||!u.hostname.includes('.')||
 /^[\d.]+$/.test(u.hostname)||u.hostname.endsWith('.local')||u.hostname==='localhost')return null;return u;}catch{return null;}
}
function ownWeb(v,slug){
 const u=url(v);if(!u)return false;
 if(u.hostname==='gestlok.com.ar'||u.hostname==='www.gestlok.com.ar')return slugPattern.test(slug||'')&&v==='https://gestlok.com.ar/chat/?s='+slug;
 return true; // External destinations must be ownership verified by administrator, not by URL syntax.
}
function template(t,link,fallback){
 const s=typeof t==='string'?t.trim():'';
 if(s.length<=850&&s.split('{{enlace}}').length===2&&!/https?:\/\//i.test(s)){
  const result=s.replace('{{enlace}}',link);if(result.length<=1000)return result;
 }
 return fallback+link;
}
export function resolveLightResponse({message,scope,config,verified=false,excluded=false,manual=false,duplicate=false,old=false,welcomeSent=false,orderRecentlySent=false}={}){
 if(verified!==true||excluded||manual||duplicate||old||!scope||scope.sucursal!==config?.sucursal||config?.authorized!==true)return {action:'none'};
 if(typeof message!=='string'||message.length===0||message.length>4096)return {action:'human'};
 const text=norm(message);
 if(!text)return {action:'human'};
 if(human.test(text))return {action:'human'};
 if(explicit.test(text)||order.test(text)||(!inquiry.test(text)&&foodOrder.test(text))){
  if(orderRecentlySent)return {action:'none'};
  if(!url(config.orderUrl)||config.orderVerified!==true)return {action:'human'};
  return {action:'reply',kind:'pedido',text:template(config.orderTemplate,config.orderUrl,'Para realizar tu pedido, ingresá a: ')};
 }
 if(greet.test(text)){
  if(welcomeSent)return {action:'none'};
  if(!ownWeb(config.welcomeUrl,config.slug)||config.welcomeVerified!==true)return {action:'human'};
  return {action:'reply',kind:'enlace_web',text:template(config.welcomeTemplate,config.welcomeUrl,'¡Hola! Para consultar nuestra información y realizar tu pedido, ingresá a: ')};
 }
 return {action:'human'};
}
