// Optional creator-only panel, no background reads, no auto-activation.
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const HASH=/^[a-f0-9]{64}$/;
function validId(x){return typeof x==='string'&&UUID.test(x);}
export function continuityTargets({stores=[],central=null}={}){
 const active=stores.filter(s=>s?.activo===true&&validId(s.id));
 const result=[];
 const centralStores=active.filter(s=>s.central===central&&s.central_preparado===true);
 if(validId(central)&&centralStores.length)result.push({key:'central',label:'Central del teléfono',kind:'central',central,locales:centralStores.map(s=>({id:s.id,nombre:s.nombre||s.slug||'Local'}))});
 for(const s of active.filter(s=>s.pc_preparado===true&&validId(s.pc_equipo)))result.push({key:'pc:'+s.id,label:'PC de '+(s.nombre||s.slug),kind:'equipo',sucursal:s.id,equipo:s.pc_equipo,locales:[{id:s.id,nombre:s.nombre||s.slug||'Local'}]});
 return result;
}
export function buildContinuityRequest({target,selected,days,code}={}){
 if(!target||!Array.isArray(selected)||!selected.length||selected.length>30||new Set(selected).size!==selected.length||selected.some(id=>!target.locales.some(l=>l.id===id))||!Number.isInteger(days)||days<1||days>30)return null;
 let x;try{x=JSON.parse(code);}catch{return null;}
 if(!x||x.kind!==target.kind||!HASH.test(x.prueba_hash||'')||Object.keys(x).length!==(target.kind==='central'?3:4)||target.kind==='central'&&x.central!==target.central||target.kind==='equipo'&&(x.sucursal!==target.sucursal||x.equipo!==target.equipo||selected.length!==1))return null;
 return {accion:'emitir',...(target.kind==='central'?{central:target.central}:{sucursal:target.sucursal,equipo:target.equipo}),locales:selected,prueba_hash:x.prueba_hash,dias:days,confirma:true};
}
export function continuityPanel({enabled=false,admin=false,stores,central,api,el,btn,input,card,act,confirm,say,copy}={}){
 if(enabled!==true||admin!==true)return null;
 const targets=continuityTargets({stores,central}),pick=el('select',{class:'wc-input','aria-label':'Equipo autorizado'}),scope=el('div',{class:'wc-row'}),days=el('select',{class:'wc-input','aria-label':'Duración del permiso'}),code=input('Código público de continuidad (JSON)','textarea'),out=input('Permiso firmado de continuidad','textarea'),listing=el('div'),message=el('p',{role:'status',class:'wc-note'});
 out.readOnly=true;for(const n of [1,7,30])days.append(el('option',{value:String(n)},n+' día'+(n===1?'':'s')));days.value='7';
 let boxes=[];
 for(const t of targets)pick.append(el('option',{value:t.key},t.label));
 if(targets.length)pick.value=targets[0].key;
 const target=()=>targets.find(t=>t.key===pick.value);
 function paint(){boxes=[];scope.replaceChildren();out.value='';code.value='';for(const l of target()?.locales??[]){const box=el('input',{type:'checkbox'});boxes.push({box,id:l.id});scope.append(el('label',{},box,l.nombre));}}
 pick.addEventListener('change',paint);paint();
 const submit=btn('Autorizar continuidad',()=>act(async()=>{
  const t=target(),selected=boxes.filter(x=>x.box.checked).map(x=>x.id),req=buildContinuityRequest({target:t,selected,days:Number(days.value),code:code.value.trim()});
  if(!req){message.textContent='Elegí el equipo, sus locales y el código público correcto.';return;}
  const names=t.locales.filter(l=>selected.includes(l.id)).map(l=>l.nombre).join(', ');
  if(!confirm('¿Autorizar renovación automática durante '+req.dias+' días para '+t.label+' ('+names+')? No enciende ni reactiva locales pausados; no aumenta límites. Podés revocar el permiso.'))return;
  const r=await api(req);if(!validId(r?.permiso)||typeof r?.credential!=='string'||typeof r?.firma!=='string')throw Error('Permiso no confirmado');
  out.value=JSON.stringify(r);code.value='';message.textContent='Permiso emitido. Copialo únicamente en el equipo indicado. WhatsApp no se enciende con este permiso.';
 }),true,!targets.length);
 const refresh=btn('Ver permisos de continuidad',()=>act(async()=>{
  const r=await api({accion:'listar'});if(!Array.isArray(r?.permisos))throw Error('No confirmado');
  listing.replaceChildren(...r.permisos.map(p=>{
   const labels=(p.locales||[]).map(id=>stores.find(s=>s.id===id)?.nombre||'Local registrado').join(', ');
   const row=el('div',{class:'wc-row'},el('span',{},(p.clase==='central'?'Central':'PC')+' · '+labels+' · Hasta '+new Date(p.hasta).toLocaleDateString('es-AR')));
   row.append(btn('Revocar continuidad',()=>act(async()=>{if(!confirm('¿Revocar renovación automática de '+labels+'? Para detener atención ahora, usá también Pausar bot.'))return;const result=await api({accion:'revocar',permiso:p.permiso,confirma:true});if(result?.revocado!==true)throw Error('No confirmado');row.remove();say('Continuidad revocada.');})));return row;
  }));if(!r.permisos.length)listing.append(el('p',{},'No hay permisos vigentes.'));
 }));
 return card(el('h2',{},'Continuidad opcional'),el('p',{},'Renovación de autorización sin repetir códigos cada día. Solo para equipos y locales ya activos. No cambia límites de consumo.'),
 targets.length?pick:el('p',{},'No hay equipos activos aptos para continuidad.'),scope,days,code,submit,out,
 btn('Copiar permiso firmado',()=>{if(out.value)copy(out.value)}),message,refresh,listing);
}
