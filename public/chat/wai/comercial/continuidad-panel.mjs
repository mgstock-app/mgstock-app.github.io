// Optional creator-only panel, no background reads, no auto-activation.
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const HASH=/^[a-f0-9]{64}$/;
function validId(x){return typeof x==='string'&&UUID.test(x);}
export function continuityTargets({stores=[],central=null,baseline=false}={}){
 const active=stores.filter(s=>(baseline?s?.activo!==true:s?.activo===true)&&validId(s.id));
 const result=[];
 const centralStores=active.filter(s=>s.central===central&&s.central_preparado===true);
 if(validId(central)&&(baseline?!stores.some(s=>s.central===central&&s.activo===true):centralStores.length))result.push({key:'central',label:'Central del teléfono',kind:'central',central,locales:centralStores.map(s=>({id:s.id,nombre:s.nombre||s.slug||'Local'}))});
 for(const s of active.filter(s=>s.pc_preparado===true&&validId(s.pc_equipo)))result.push({key:'pc:'+s.id,label:'PC de '+(s.nombre||s.slug),kind:'equipo',sucursal:s.id,equipo:s.pc_equipo,locales:[{id:s.id,nombre:s.nombre||s.slug||'Local'}]});
 return result;
}
export function buildContinuityRequest({target,selected,days,code,requestId}={}){
 if(!target||!validId(requestId)||!Array.isArray(selected)||!selected.length||selected.length>30||new Set(selected).size!==selected.length||selected.some(id=>!target.locales.some(l=>l.id===id))||!Number.isInteger(days)||days<1||days>30)return null;
 let x;try{x=JSON.parse(code);}catch{return null;}
 if(!x||x.kind!==target.kind||!HASH.test(x.prueba_hash||'')||Object.keys(x).length!==(target.kind==='central'?3:4)||target.kind==='central'&&x.central!==target.central||target.kind==='equipo'&&(x.sucursal!==target.sucursal||x.equipo!==target.equipo||selected.length!==1))return null;
 return {accion:'emitir',solicitud:requestId,...(target.kind==='central'?{central:target.central}:{sucursal:target.sucursal,equipo:target.equipo}),locales:selected,prueba_hash:x.prueba_hash,dias:days,confirma:true};
}
export function buildBaselineRequest({target,code}={}){
 if(!target)return null;let x;try{x=JSON.parse(code);}catch{return null;}
 if(!x||x.kind!==target.kind||!HASH.test(x.prueba_hash||'')||Object.keys(x).length!==(target.kind==='central'?3:4)||target.kind==='central'&&x.central!==target.central||target.kind==='equipo'&&(x.sucursal!==target.sucursal||x.equipo!==target.equipo))return null;
 return {accion:'baseline',...(target.kind==='central'?{central:target.central}:{sucursal:target.sucursal,equipo:target.equipo}),prueba_hash:x.prueba_hash,confirma:true};
}
export function continuityPanel({enabled=false,admin=false,stores,central,api,el,btn,input,card,act,confirm,say,copy}={}){
 if(enabled!==true||admin!==true)return null;
 const targets=continuityTargets({stores,central}),pick=el('select',{class:'wc-input','aria-label':'Equipo autorizado'}),scope=el('div',{class:'wc-row'}),days=el('select',{class:'wc-input','aria-label':'Duración del permiso'}),code=input('Código público de continuidad (JSON)','textarea'),out=input('Permiso firmado de continuidad','textarea'),listing=el('div'),message=el('p',{role:'status',class:'wc-note'});
 out.readOnly=true;for(const n of [1,7,30])days.append(el('option',{value:String(n)},n+' día'+(n===1?'':'s')));days.value='7';
 let boxes=[],pendingIssue=null;
 for(const t of targets)pick.append(el('option',{value:t.key},t.label));
 if(targets.length)pick.value=targets[0].key;
 const target=()=>targets.find(t=>t.key===pick.value);
 function paint(){if(pendingIssue)return;boxes=[];scope.replaceChildren();out.value='';code.value='';for(const l of target()?.locales??[]){const box=el('input',{type:'checkbox'});boxes.push({box,id:l.id});scope.append(el('label',{},box,l.nombre));}}
 pick.addEventListener('change',paint);paint();
 function markPending(on){pick.disabled=days.disabled=code.disabled=on;for(const {box} of boxes)box.disabled=on;submit.textContent=on?'Reintentar mismo permiso':'Autorizar continuidad';discard.disabled=!on;}
 const submit=btn('Autorizar continuidad',()=>act(async()=>{
  if(!pendingIssue){
   const t=target(),selected=boxes.filter(x=>x.box.checked).map(x=>x.id),req=buildContinuityRequest({target:t,selected,days:Number(days.value),code:code.value.trim(),requestId:crypto.randomUUID()});
   if(!req){message.textContent='Elegí el equipo, sus locales y el código público correcto.';return;}
   const names=t.locales.filter(l=>selected.includes(l.id)).map(l=>l.nombre).join(', ');
   if(!confirm('¿Autorizar renovación automática durante '+req.dias+' días para '+t.label+' ('+names+')? No enciende ni reactiva locales pausados; no aumenta límites. Podés revocar el permiso.'))return;
   pendingIssue=req;markPending(true);
  }else if(!confirm('¿Reintentar exactamente el mismo permiso? No se creará uno adicional.'))return;
  message.textContent='Si se pierde la confirmación, reintentá este mismo permiso.';
  const r=await api(pendingIssue);if(!validId(r?.permiso)||typeof r?.credential!=='string'||typeof r?.firma!=='string')throw Error('Permiso no confirmado');
  pendingIssue=null;markPending(false);out.value=JSON.stringify(r);code.value='';message.textContent='Permiso emitido. Copialo únicamente en el equipo indicado. WhatsApp no se enciende con este permiso.';
 }),true,!targets.length);
 const discard=btn('Descartar intento',()=>{if(pendingIssue&&confirm('¿Descartar este intento? Antes de emitir otro, verificá el listado de permisos.')){pendingIssue=null;markPending(false);message.textContent='Revisá los permisos vigentes antes de emitir otro.';}},false,true);
 const migration=continuityTargets({stores,central,baseline:true}),basePick=el('select',{class:'wc-input','aria-label':'Equipo apagado para presupuesto inicial'}),baseCode=input('Código público del equipo apagado','textarea'),baseOut=input('Constancia firmada de presupuesto inicial','textarea');
 baseOut.readOnly=true;for(const t of migration)basePick.append(el('option',{value:t.key},t.label));if(migration.length)basePick.value=migration[0].key;
 const baselineBtn=btn('Preparar presupuesto inicial',()=>act(async()=>{
  const target=migration.find(t=>t.key===basePick.value),req=buildBaselineRequest({target,code:baseCode.value.trim()});
  if(!req){message.textContent='Elegí el equipo apagado y su código público exacto.';return;}
  if(!confirm('¿Confirmás que el motor anterior de '+target.label+' está completamente apagado y no volverá a iniciarse? Se verificará que no tuvo consumo en el día UTC. No reinicia saldo ni activa WhatsApp.'))return;
  const r=await api(req);if(typeof r?.firma!=='string'||typeof r?.day!=='string')throw Error('Presupuesto inicial no confirmado');
  baseOut.value=JSON.stringify(r);baseCode.value='';message.textContent='Constancia válida por 5 minutos. Copiala al comando de autorización de presupuesto del equipo.';
 }),false,!migration.length);
 const refresh=btn('Ver permisos de continuidad',()=>act(async()=>{
  const r=await api({accion:'listar'});if(!Array.isArray(r?.permisos))throw Error('No confirmado');
  listing.replaceChildren(...r.permisos.map(p=>{
   const labels=(p.locales||[]).map(id=>stores.find(s=>s.id===id)?.nombre||'Local registrado').join(', ');
   const row=el('div',{class:'wc-row'},el('span',{},(p.clase==='central'?'Central':'PC')+' · '+labels+' · Hasta '+new Date(p.hasta).toLocaleDateString('es-AR')));
   row.append(btn('Revocar continuidad',()=>act(async()=>{if(!confirm('¿Revocar renovación automática de '+labels+'? Para detener atención ahora, usá también Pausar bot.'))return;const result=await api({accion:'revocar',permiso:p.permiso,confirma:true});if(result?.revocado!==true)throw Error('No confirmado');row.remove();say('Continuidad revocada.');})));return row;
  }));if(!r.permisos.length)listing.append(el('p',{},'No hay permisos vigentes.'));
 }));
 return card(el('h2',{},'Continuidad opcional'),el('h3',{},'Preparación inicial (una vez)'),el('p',{},'Solo después de apagar la versión anterior y verificar un día UTC sin consumo. El saldo anterior nunca se reinicia.'),migration.length?basePick:el('p',{},'No hay equipos apagados aptos.'),baseCode,baselineBtn,baseOut,btn('Copiar constancia',()=>{if(baseOut.value)copy(baseOut.value)}),el('p',{},'Renovación de autorización sin repetir códigos cada día. Solo para equipos y locales ya activos. No cambia límites de consumo.'),
 targets.length?pick:el('p',{},'No hay equipos activos aptos para continuidad.'),scope,days,code,submit,discard,out,
 btn('Copiar permiso firmado',()=>{if(out.value)copy(out.value)}),message,refresh,listing);
}
