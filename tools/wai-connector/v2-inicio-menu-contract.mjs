// Strict transport projection; never derive command from an editable label.
const actions=Object.freeze({catalogo:'Carta',horario:'Horarios y ubicación',pedido:'Pedido',humano:'Persona',promos:'Promos'});
const normalize=x=>x.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const clean=(x,n)=>typeof x==='string'&&x===x.trim()&&x.length>=1&&x.length<=n&&!/[\u0000-\u001f\u007f]|https?:\/\//i.test(x);
export function projectInitialMenu(menu){
 if(!menu||typeof menu!=='object'||Array.isArray(menu)||!clean(menu.pregunta,255)||!Array.isArray(menu.opciones)||menu.opciones.length<2||menu.opciones.length>5)return null;
 const ids=new Set(),labels=new Set(),opciones=[];
 for(const o of menu.opciones){
  if(!o||typeof o!=='object'||Array.isArray(o)||!Object.hasOwn(actions,o.id)||typeof o.id!=='string'||!clean(o.label,60))return null;
  const k=normalize(o.label);if(!k||ids.has(o.id)||labels.has(k))return null;
  ids.add(o.id);labels.add(k);opciones.push({id:o.id,label:o.label});
 }
 return {pregunta:menu.pregunta,opciones};
}
export function initialPollDefinition(menu){
 const valid=projectInitialMenu(menu);
 return valid?{name:valid.pregunta,choices:valid.opciones.map(o=>[o.label,actions[o.id]])}:null;
}
