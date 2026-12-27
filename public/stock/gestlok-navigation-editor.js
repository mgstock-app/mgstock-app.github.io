/* GESTLOK: menú sin cabecera Hojas, personalización exclusiva de creadora. */
(()=>{
'use strict';
const nav=document.getElementById('snav'),side=document.getElementById('side');
if(!nav||!side)return;
const html=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const permitted=['inicio','stock','stock-cajas','proveedores','chat','adm-local','vencimientos','avisos','ingreso','pedido','conteo','fabrica','historial','motos','resenas','reclamos-internos','cierre-online','pedidos-clientes','pedidos-online','tienda-online','wai','wai-web'];
const targets=['stock','proveedores','chat','vencimientos','avisos','pedido','conteo','historial'];
const preferred=['inicio','cierre-online','pedidos-clientes','stock','stock-cajas','proveedores','chat','adm-local','vencimientos','avisos','ingreso'];
const isMiGusto=c=>c?.tenant==='cb0dc04a-9a13-434f-a3d0-47f1d8f39670'&&['munro','torcuato'].includes(c?.local);
const pinned=()=>{
 const fixed=isMiGusto(ctx())?['inicio','cierre-online','stock','stock-cajas']:['inicio','stock'];
 return [...fixed,...(nav.querySelector('[data-wai-shortcut]')?['wai']:[]),...([...nav.children].some(b=>b.dataset?.waiWebShortcut)?['wai-web']:[])];
}; // Siempre priorizar accesos diarios, sin alterar otros negocios.
let current='',data=[],draft=[],overlay=null,busy=false,error='',sequence=0,tick=false;
const ctx=()=>window.GestLokNavContext?.()||null;
const idOf=el=>el.dataset?.navBuiltin||(el.matches?.('.snav-folder')?'adm-local':el.getAttribute?.('data-go')||'');
const nameOf=el=>el.querySelector?.('.nl')?.textContent?.trim()||el.textContent?.trim()||'';
// Cada categoría se asocia a UN solo botón: el primero del menú. Si un local tiene
// otra hoja llamada «Stock» (o «Stock Cajas»), antes los dos botones se turnaban
// como «Stock Local» y el menú se reordenaba sin fin hasta congelar la página.
const nodes=()=>{
 const found=new Map();
 for(const el of nav.children){
  if(el.hasAttribute('data-nav-custom')||el.hasAttribute('data-daily-shortcut'))continue;
  const name=nameOf(el),id=/^(stock local|stock)$/i.test(name)?'stock':/^stock cajas$/i.test(name)?'stock-cajas':idOf(el);
  if(permitted.includes(id)&&!found.has(id))found.set(id,el);
 }
 return found;
};
const trim=s=>String(s||'').trim().replace(/\s+/g,' ').slice(0,45);
function baseline(){
 const known=nodes(),ids=[...new Set([...preferred,...known.keys()])].filter(id=>known.has(id));
 return ids.map(id=>({id,label:id==='stock'?'Stock Local':nameOf(known.get(id))}));
}
function shown(){
 const base=baseline(),byId=new Map(base.map(x=>[x.id,x])),out=[];
 for(const x of data){
  if(!x||typeof x.id!=='string'||out.some(y=>y.id===x.id))continue;
  if(byId.has(x.id))out.push({id:x.id,label:x.id==='wai'?'Gestlok WAI':x.id==='wai-web'?'WAI Web':trim(x.label)||byId.get(x.id).label});
  else if(x.id.startsWith('custom-')&&targets.includes(x.target)&&trim(x.label))
   out.push({id:x.id,label:trim(x.label),target:x.target});
 }
 for(const x of base)if(!out.some(y=>y.id===x.id))out.push(x);
 // Inicio y Stock Local no se pueden perder debajo de otras categorías.
 const fixed=pinned();return [...fixed.flatMap(id=>out.filter(x=>x.id===id)),...out.filter(x=>!fixed.includes(x.id))];
}
// Botón real del menú (no data-go): la aplicación del local permanece abierta.
function syncWaiShortcut(c){
 let button=nav.querySelector('[data-wai-shortcut]');
 const href=isMiGusto(c)?window.GestLokMiGustoOrders?.waiShortcut?.():'';
 if(!href){button?.remove();return;}
 if(!button){
  button=document.createElement('button');button.type='button';button.dataset.navBuiltin='wai';button.dataset.waiShortcut='1';
  button.title='Abrir Gestlok WAI en otra pestaña';
  button.setAttribute('aria-label','Gestlok WAI · abrir en otra pestaña');
  button.innerHTML='<svg class="i" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 5h14v11H10l-5 4z"/><path d="M9 9h6M9 12h4"/></svg><span class="nl">Gestlok WAI</span>';
  button.addEventListener('click',()=>{
   // Revalidar contexto al pulsar: nunca reutilizar la URL de otra sucursal.
   if(!isMiGusto(ctx()))return;
   const url=window.GestLokMiGustoOrders?.waiShortcut?.();
   if(url)window.open(url,'_blank','noopener,noreferrer');
  });
  nav.append(button);
 }
}
function syncWaiWebShortcut(c){
 let b=[...nav.children].find(n=>n.dataset?.waiWebShortcut);
 const href=isMiGusto(c)?window.GestLokMiGustoOrders?.waiWebShortcut?.():'';
 if(!href){b?.remove();return;}
 if(!b){
  b=document.createElement('button');b.type='button';b.dataset.navBuiltin='wai-web';b.dataset.waiWebShortcut='1';
  b.title='Abrir WAI Web de este local';
  b.setAttribute('aria-label','WAI Web · abrir en otra pestaña');
  b.innerHTML='<svg class="i" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 5h14v11H10l-5 4z"/><path d="M9 9h6M9 12h4"/></svg><span class="nl">WAI Web</span>';
  b.addEventListener('click',()=>{if(!isMiGusto(ctx()))return;const url=window.GestLokMiGustoOrders?.waiWebShortcut?.();if(url)window.open(url,'_blank','noopener,noreferrer');});
  nav.append(b);
 }
}
function draw(){
 const c=ctx();syncWaiShortcut(c);syncWaiWebShortcut(c);if(!c?.tenant||!c.local)return;
 // Mi Gusto: retirar únicamente accesos del menú, sin borrar datos ni servicios.
 // La identificación de Mi Gusto se toma del módulo de pagos autorizado.
 const miGusto=!!nav.querySelector('.snav-sub button[data-go="cierre-online"]');
 for(const id of ['ingreso','avisos']){
  const button=[...nav.children].find(el=>el.dataset?.go===id);
  if(button){button.hidden=miGusto;if(miGusto)button.style.setProperty('display','none','important');else button.style.removeProperty('display');}
 }
 nav.querySelector('.snav-l')?.remove();
 // Las hojas siguen accesibles: se elimina solo el título, jamás su botón de alta.
 const known=nodes(),order=shown(),back=nav.querySelector('[data-act="locales"]');
 // Stock Local es una hoja real: mantener su data-go y reemplazar solo el ícono.
 const stock=known.get('stock');
 if(stock){
  const productIcon=nav.querySelector('button[data-go="proveedores"] svg');
  const oldIcon=stock.querySelector('svg');
  if(productIcon&&oldIcon&&oldIcon.outerHTML!==productIcon.outerHTML)oldIcon.replaceWith(productIcon.cloneNode(true));
 }
 // Reutilizar SIEMPRE el botón autorizado generado por app.js.
 // Solo para versiones antiguas con el botón anidado, crear un acceso directo.
 const directPayment=nav.querySelector(':scope > button[data-go="cierre-online"]:not([data-daily-shortcut])');
 const nestedPayment=nav.querySelector('.snav-sub button[data-go="cierre-online"]');
 let shortcut=nav.querySelector('[data-daily-shortcut="pagos"]');
 let payment=directPayment||null;
 if(directPayment){
  shortcut?.remove();
  if(directPayment.hidden)directPayment.hidden=false;
  if(directPayment.style.getPropertyValue('display'))directPayment.style.removeProperty('display');
 }else if(nestedPayment){
  if(!nestedPayment.hidden)nestedPayment.hidden=true;
  if(nestedPayment.style.getPropertyValue('display')!=='none')nestedPayment.style.setProperty('display','none','important');
  if(!shortcut){
   shortcut=document.createElement('button');shortcut.type='button';
   shortcut.dataset.go='cierre-online';shortcut.dataset.dailyShortcut='pagos';
   shortcut.className='gl-daily-shortcut';
  }
  if(shortcut.innerHTML!==nestedPayment.innerHTML)shortcut.innerHTML=nestedPayment.innerHTML;
  const name=shortcut.querySelector('.nl');if(name&&name.textContent!=='Pagos Online')name.textContent='Pagos Online';
  payment=shortcut;
 }else shortcut?.remove();
 let last=back;
 const existing=new Map([...nav.querySelectorAll('[data-nav-custom]')].map(x=>[x.dataset.navCustom,x]));
 for(const item of order){
  let n=known.get(item.id);
  if(!n&&item.id.startsWith('custom-')&&targets.includes(item.target)&&known.has(item.target)){
   n=existing.get(item.id);
   if(!n){n=document.createElement('button');n.type='button';n.dataset.navCustom=item.id;n.dataset.go=item.target;}
   if(n.textContent!==item.label)n.textContent=item.label;
  }
  if(!n)continue;
  if(!item.id.startsWith('custom-')){
   const txt=n.querySelector('.nl');if(txt&&txt.textContent!==item.label)txt.textContent=item.label;
  }
  if(last?.nextElementSibling!==n)nav.insertBefore(n,last?.nextElementSibling||null);
  last=n;
 }
 // Munro y Don Torcuato: Inicio → Pagos Online → Stock Local (la Central se usa desde WAI).
 // Respeta los permisos existentes y prevalece sobre órdenes antiguos guardados.
 const inicio=known.get('inicio'),stockLocal=known.get('stock'),stockCajas=known.get('stock-cajas');
 if(stockCajas)stockCajas.dataset.navBuiltin='stock-cajas';
 if(isMiGusto(c)&&inicio&&payment){
  if(inicio.nextElementSibling!==payment)nav.insertBefore(payment,inicio.nextElementSibling);
  const afterPayment=payment;
  if(stockLocal&&afterPayment.nextElementSibling!==stockLocal)nav.insertBefore(stockLocal,afterPayment.nextElementSibling);
 }else if(inicio&&stockLocal&&inicio.nextElementSibling!==stockLocal){
  nav.insertBefore(stockLocal,inicio.nextElementSibling);
 }
 if(isMiGusto(c)&&stockLocal&&stockCajas&&stockLocal.nextElementSibling!==stockCajas)nav.insertBefore(stockCajas,stockLocal.nextElementSibling);
 for(const [id,b] of existing)if(!order.some(x=>x.id===id))b.remove();
 // Empresas con menú propio (El Molino Café): sin categorías heredadas para editar.
 const fixedMenu=!!window.GestLokMenuEmpresa?.();
 const can=!!c.creator&&!fixedMenu;
 let edit=nav.querySelector('#gl-edit-menu');
 if(can){
  if(!edit){edit=document.createElement('button');edit.type='button';edit.id='gl-edit-menu';
   edit.textContent='⚙ Editar categorías';edit.addEventListener('click',open);}
  if(edit.parentNode!==nav)nav.append(edit);
 }else edit?.remove();
 // La creadora ve exactamente el mismo menú que el dueño (pedido 08/11/2026):
 // ya no se ocultan categorías detrás de «Más herramientas».
 nav.classList.remove('gl-admin-simple','gl-admin-tools-open');
 nav.querySelector('[data-admin-tools]')?.remove();
 for(const node of nav.querySelectorAll(':scope > .gl-admin-essential'))node.classList.remove('gl-admin-essential');
 if(c.creator){
  if(back){
   const label=back.querySelector('.nl');if(label&&label.textContent!=='Locales')label.textContent='Locales';
   const hint=back.querySelector('small');if(hint&&hint.textContent!=='Empresas y sucursales')hint.textContent='Empresas y sucursales';
   if(back.getAttribute('aria-label')!=='Locales: empresas y sucursales')back.setAttribute('aria-label','Locales: empresas y sucursales');
  }
 }
 const footer=side.querySelector('.side-f');
 if(footer){
  // Reutilizar el cierre de sesión original: evita dos botones y mantiene
  // la salida local segura de Supabase, sin desconectar otros dispositivos.
  const logout=footer.querySelector('#logout-wrap');
  const button=logout?.querySelector('[data-au="out"]');
  if(button){
   button.id='gl-nav-logout';button.textContent='↪ Cerrar sesión';
   logout.hidden=false;
  }
 }
}
function scopeCheck(){
 const c=ctx(),key=c?.tenant&&c.local?c.tenant+'|'+c.local:'';
 if(key===current)return;
 current=key;data=[];sequence++;close();
 if(key)void fetchLayout(c,sequence);
}
async function fetchLayout(c,seq){
 try{
  const result=await window.GestLokSupabase?.rpc('gestlok_navigation_read',{p_tenant:c.tenant,p_local:c.local});
  if(seq===sequence&&!result?.error&&Array.isArray(result?.data))data=result.data;
 }catch{}finally{refresh();}
}
// Defensa adicional: si el menú se redibujara muchas veces seguidas en la misma
// tarea, ceder el hilo para que la app siga respondiendo.
let burst=0,burstReset=false;
function refresh(){
 if(tick)return;tick=true;
 if(!burstReset){burstReset=true;setTimeout(()=>{burst=0;burstReset=false;},0);}
 const run=()=>{tick=false;scopeCheck();draw();};
 if(++burst>20)setTimeout(run,100);else queueMicrotask(run);
}
function close(){overlay?.remove();overlay=null;error='';}
function open(){
 if(!ctx()?.creator)return;
 draft=shown().map(x=>({...x}));error='';
 overlay=document.createElement('div');overlay.className='gl-nav-modal';
 overlay.innerHTML='<section class="gl-nav-dialog" role="dialog" aria-modal="true" aria-labelledby="gl-nav-heading">'+
  '<header><h2 id="gl-nav-heading">Editar categorías</h2><button type="button" data-nav-close>✕</button></header>'+
  '<p>Renombrá y ordená los accesos sin borrar información ni alterar los permisos.</p>'+
  '<div id="gl-nav-rows"></div><div class="gl-nav-add"><input type="text" maxlength="45" placeholder="Nueva categoría" aria-label="Nueva categoría">'+
  '<select aria-label="Pantalla que se abrirá"></select><button type="button" data-nav-add>Agregar</button></div>'+
  '<p id="gl-nav-err" role="alert"></p><footer><button type="button" data-nav-close>Cancelar</button>'+
  '<button class="gl-nav-save" type="button" data-nav-save>Guardar cambios</button></footer></section>';
 document.body.append(overlay);overlay.addEventListener('click',actions);
 overlay.addEventListener('input',e=>{const el=e.target.closest('[data-nav-name]');if(el)draft[Number(el.dataset.index)].label=el.value;});
 paint();
}
function paint(){
 if(!overlay)return;
 const rows=overlay.querySelector('#gl-nav-rows');
 rows.innerHTML=draft.map((x,i)=>'<div class="gl-nav-item"><input maxlength="45" data-nav-name data-index="'+i+'" aria-label="Nombre de categoría" value="'+html(x.label)+'"'+(['wai','wai-web'].includes(x.id)?' readonly':'')+'>'+
 '<button type="button" data-nav-up="'+i+'" '+(i<pinned().length?'disabled':'')+' aria-label="Subir categoría">↑</button>'+
 '<button type="button" data-nav-down="'+i+'" '+(i===draft.length-1||i<pinned().length?'disabled':'')+' aria-label="Bajar categoría">↓</button>'+
 (x.id.startsWith('custom-')?'<button type="button" data-nav-remove="'+i+'" aria-label="Eliminar acceso">×</button>':'')+'</div>').join('');
 const known=nodes();
 overlay.querySelector('select').innerHTML=targets.filter(x=>known.has(x)).map(x=>'<option value="'+x+'">'+html(nameOf(known.get(x)))+'</option>').join('');
 overlay.querySelector('#gl-nav-err').textContent=error;
 overlay.querySelector('[data-nav-save]').disabled=busy;
}
function actions(e){
 if(e.target===overlay||e.target.closest('[data-nav-close]')){close();return;}
 const b=e.target.closest('button');if(!b)return;
 if(b.hasAttribute('data-nav-up')||b.hasAttribute('data-nav-down')){
  const up=b.hasAttribute('data-nav-up'),i=Number(b.dataset[up?'navUp':'navDown']),j=i+(up?-1:1);
  if(i>=pinned().length&&j>=pinned().length&&j<draft.length)[draft[i],draft[j]]=[draft[j],draft[i]];
  paint();return;
 }
 if(b.hasAttribute('data-nav-remove')){draft.splice(Number(b.dataset.navRemove),1);paint();return;}
 if(b.hasAttribute('data-nav-add')){
  const input=overlay.querySelector('.gl-nav-add input'),label=trim(input.value),target=overlay.querySelector('select').value;
  if(label.length<2||!targets.includes(target)){error='Ingresá un nombre y elegí una pantalla.';paint();return;}
  draft.push({id:'custom-'+Date.now().toString(36)+Math.random().toString(36).slice(2,6),label,target});
  error='';input.value='';paint();return;
 }
 if(b.hasAttribute('data-nav-save'))void save();
}
async function save(){
 const c=ctx();if(!c?.creator||busy)return;
 // La Central de mensajes es un acceso fijo del turno; el backend de personalización
 // todavía guarda el resto de categorías. No enviar este ID nuevo al guardado legado.
 const items=draft.filter(x=>!['pedidos-clientes','wai'].includes(x.id)).filter(x=>x.id!=='wai-web').map(x=>({id:x.id,label:trim(x.label),...(x.target?{target:x.target}:{})}));
 if(items.some(x=>x.label.length<2||x.label.length>45)){error='Cada nombre debe tener entre 2 y 45 caracteres.';paint();return;}
 busy=true;paint();
 try{
  const result=await window.GestLokSupabase.rpc('gestlok_navigation_save',{p_tenant:c.tenant,p_local:c.local,p_items:items});
  if(result.error)throw result.error;
  if(current!==c.tenant+'|'+c.local)throw Error('Cambiaste de local.');
  data=items;close();refresh();
 }catch(e){error=e?.message||'No se pudo guardar.';}finally{busy=false;paint();}
}
document.addEventListener('click',e=>{
 if(ctx()?.creator&&e.target.closest('[data-act="locales"]'))window.GestLokCreatorHome?.setTab?.('locales');
},true);
const observer=new MutationObserver(()=>refresh());
observer.observe(nav,{childList:true,subtree:true,characterData:true});
window.addEventListener('online',refresh);
window.addEventListener('offline',refresh);
window.addEventListener('focus',refresh);
setTimeout(refresh,0);
window.GestLokNavigation={refresh};
})();