// Isolated central registry contract. A single authenticated central receives a versioned
// inventory of authorized assignments; individual device tokens remain branch scoped.
// No network, timers, linking, or WhatsApp guest enrollment in this module.
const UUID=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const validId=x=>typeof x==='string'&&UUID.test(x);
const validAssignment=a=>a&&['sucursal','linea','equipo','instancia'].every(k=>validId(a[k]))&&
 typeof a.number==='string'&&/^[1-9][0-9]{7,14}$/.test(a.number)&&
 a.autorizada===true&&a.revocada===false&&Number.isSafeInteger(a.revision)&&a.revision>0;
function project(a){return {sucursal:a.sucursal,linea:a.linea,equipo:a.equipo,instancia:a.instancia,number:a.number,revision:a.revision};}
export function createActualCentralRegistry({central,enabled=false,maxStores=30}={}){
 if(!validId(central)||!Number.isSafeInteger(maxStores)||maxStores<1||maxStores>30)throw Error('Central inválida');
 let active=enabled===true,version=-1,assignments=new Map(),pairings=new Map();
 const offResult=()=>({estado:'apagado',add:[],remove:[],retain:[]});
 function reconcile(snapshot){
  if(!active)return offResult();
  if(!snapshot||snapshot.central!==central||!Number.isSafeInteger(snapshot.version)||snapshot.version<0||
   (snapshot.sin_cambios===true?false:(!Array.isArray(snapshot.locales)||snapshot.locales.length>maxStores||!snapshot.locales.every(a=>a&&validId(a.sucursal)&&
    typeof a.autorizada==='boolean'&&typeof a.revocada==='boolean')||
   new Set(snapshot.locales.map(a=>a.sucursal)).size!==snapshot.locales.length)))return null;
  if(snapshot.sin_cambios===true){if(snapshot.version!==version||Object.hasOwn(snapshot,'locales'))return null;return {estado:'sin_cambios',add:[],remove:[],retain:[...assignments.values()].map(project)};}
  if(snapshot.version<version)return null; // stale registry never reauthorizes revoked store
  const filtered=snapshot.locales.filter(a=>a.autorizada&&!a.revocada);
  if(!filtered.every(validAssignment)||new Set(filtered.map(a=>a.linea)).size!==filtered.length||new Set(filtered.map(a=>a.number)).size!==filtered.length)return null;
  const next=new Map(filtered.map(a=>[a.sucursal,project(a)])),add=[],remove=[],retain=[];
  if([...next].some(([s,a])=>assignments.has(s)&&a.revision<assignments.get(s).revision))return null;
  const unchanged=(a,b)=>['sucursal','linea','equipo','instancia','number','revision'].every(k=>a[k]===b[k]);
  if(snapshot.version===version){if(next.size!==assignments.size||[...next].some(([s,a])=>!assignments.has(s)||!unchanged(assignments.get(s),a)))return null;return {estado:'sin_cambios',add:[],remove:[],retain:[...assignments.values()].map(project)};}
  for(const [s,old] of assignments){const n=next.get(s);if(!n||!unchanged(old,n))remove.push(project(old));}
  for(const [s,n] of next){const old=assignments.get(s);if(!old||!unchanged(old,n))add.push(project(n));else retain.push(project(n));}
  pairings=new Map(snapshot.locales.filter(a=>a.pareo&&!a.revocada&&validId(a.pareo.orden)&&Number.isSafeInteger(a.pareo.vence_ms)&&['sucursal','equipo','linea','instancia'].every(k=>validId(a[k]))).map(a=>[a.sucursal,{sucursal:a.sucursal,equipo:a.equipo,linea:a.linea,instancia:a.instancia,number:a.number,orden:a.pareo.orden,vence_ms:a.pareo.vence_ms}]));
  version=snapshot.version;assignments=next;
  return {estado:'actualizado',version,add,remove,retain};
 }
 function stop(){
  const remove=[...assignments.values()].map(project);
  active=false;assignments.clear();pairings.clear();return {...offResult(),remove};
 }
 return {reconcile,stop,active:()=>active,registryVersion:()=>version,assignments:()=>[...assignments.values()].map(project),pairings:()=>[...pairings.values()].map(x=>({...x}))};
}
