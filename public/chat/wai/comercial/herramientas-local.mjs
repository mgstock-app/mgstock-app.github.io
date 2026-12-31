// Per-local legacy configuration data, accessed ONLY on explicit actions.
// This module does not import the legacy WAI panel, motor, timers, or queue.
export function createLocalTools({sucursal,nivel,rpc,el,btn,input,body,storage,storageOrigin='',randomUUID=()=>crypto.randomUUID(),onClose=()=>{},confirm=()=>false}={}){
 if(!['gestionar','configurar'].includes(nivel)||typeof rpc!=='function'||typeof sucursal!=='string')return null;
 let closed=false,busy=false,view=null;
 const note=el('p',{role:'status',class:'wc-note'},'Elegí una sección. Nada se consulta hasta abrirla.'),slot=el('div',{class:'wc-tools-slot'});
 const say=t=>{if(!closed)note.textContent=t;};
 async function action(work){if(closed||busy)return;busy=true;try{await work();}catch{say('No se pudo confirmar. No se reintentará automáticamente.');}finally{busy=false;}}
 const call=(name,args={})=>rpc(name,{p_sucursal:sucursal,...args});
 function mount(...children){if(!closed)slot.replaceChildren(...children);}
 const list=(items,render)=>Array.isArray(items)?items.map(render):[];
 function menu(data){
  if(!data||!Array.isArray(data.categorias))throw Error('Respuesta inválida');
  const groups=list(data.categorias,c=>el('section',{class:'wc-tool-section'},el('h3',{},c.nombre),...list(c.productos,p=>el('div',{class:'wc-tool-item'},el('span',{},p.nombre),btn(p.disponible?'Disponible ✓':'Sin stock',()=>action(async()=>{
   const target=!p.disponible;
   if(!confirm((target?'Marcar disponible: ':'Marcar sin stock: ')+p.nombre+'?'))return;
   const next=await call('gestlok_chat_wai_menu_ajustes',{p_accion:'stock',p_datos:{id:p.id,disponible:target}});if(!next)throw Error();menu(next);say('Disponibilidad guardada en este local.');
  }),p.disponible===true)))));
  mount(el('h2',{},'Carta · Disponibilidad'),el('p',{},'El stock se guarda para esta sucursal. No modifica otros locales.'),...groups);
 }
 function excluded(data){
  if(!data||!Array.isArray(data.numeros))throw Error('Respuesta inválida');
  const phone=input('+54 9 11…'),name=input('Identificador opcional');
  mount(el('h2',{},'Números excluidos'),el('p',{},'El bot no responderá automáticamente a estos números de este local.'),phone,name,btn('Agregar número',()=>action(async()=>{
   if(!phone.value.trim())return;const next=await call('gestlok_chat_panel_whatsapp_excluidos',{p_accion:'agregar',p_numero:phone.value,p_nombre:name.value});excluded(next);say('Número guardado.');
  }),true),...list(data.numeros,n=>el('div',{class:'wc-tool-item'},el('span',{},n.nombre? n.nombre+' · '+n.numero:n.numero),btn('Quitar',()=>action(async()=>{
   if(!confirm('¿Quitar esta exclusión solo de este local?'))return;excluded(await call('gestlok_chat_panel_whatsapp_excluidos',{p_accion:'quitar',p_numero:n.numero}));say('Exclusión eliminada.');
  })))));
 }
 function canal(data){
  if(!data||typeof data.url!=='string'||typeof data.plantilla!=='string')throw Error('Respuesta inválida');
  const url=input('https://whatsapp.com/channel/…'),msg=input('Mensaje del canal','textarea');url.value=data.url;msg.value=data.plantilla;
  mount(el('h2',{},'Canal de WhatsApp'),el('p',{},'Configuración independiente del local. Incluí {{enlace}} una sola vez. No envía invitaciones.'),el('label',{},'Enlace',url),el('label',{},'Mensaje',msg),btn('Guardar canal',()=>action(async()=>{
   const next=await call('gestlok_chat_wai_canal_config',{p_accion:'guardar',p_url:url.value,p_plantilla:msg.value});canal(next);say('Canal guardado. No se envió ningún mensaje.');
  }),true));
 }
 function publicidad(data){
  if(data?.sucursal_id!==sucursal||typeof data.texto!=='string'||typeof data.imagen_url!=='string'||!['ambos','publicidad','canal'].includes(data.modo))throw Error('Respuesta inválida');
  const msg=input('Texto publicitario (opcional)','textarea');msg.value=data.texto;msg.maxLength=1000;
  const mode=el('select',{'aria-label':'Botones disponibles'},el('option',{value:'ambos'},'Publicidad y canal'),el('option',{value:'publicidad'},'Solo publicidad'),el('option',{value:'canal'},'Solo canal'));mode.value=data.modo;
  let url=data.imagen_url;
  const photoLabel=el('p',{},url?'Imagen guardada.':'Sin imagen.'),preview=el('div',{}),file=el('input',{type:'file',accept:'image/jpeg,image/png,image/webp','aria-label':'Foto publicitaria'});
  const sameLocal=value=>{try{const u=new URL(value),root='/storage/v1/object/public/gestlok-chat-cartas/'+sucursal+'/';return u.origin===storageOrigin&&u.pathname.startsWith(root)&&/^(?:ad[0-9a-f]{6}|[0-9a-f]{8})-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.](jpg|png|webp)$/.test(u.pathname.slice(root.length))&&!u.search&&!u.hash&&!u.username&&!u.password;}catch{return false;}};
  const imageTools=el('div',{class:'wc-row'},storage?file:null,storage?btn('Subir foto',()=>action(async()=>{
   const f=file.files?.[0],ext={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'}[f?.type];if(!ext||!f.size||f.size>409600){say('Elegí JPG, PNG o WebP de hasta 400 KB (409.600 bytes).');return;}
   if(!confirm('¿Subir esta foto publicitaria de este local?'))return;
   const id=randomUUID();if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id))throw Error();
   const path=sucursal+'/ad'+id.slice(2)+'.'+ext,bucket=storage.from('gestlok-chat-cartas');const result=await bucket.upload(path,f,{contentType:f.type,upsert:false});if(result?.error||!result?.data)throw Error();
   if(closed)return;const next=bucket.getPublicUrl(path)?.data?.publicUrl;if(!sameLocal(next))throw Error();url=next;preview.replaceChildren();photoLabel.textContent='Foto lista, falta guardar.';say('Foto subida. Guardá la configuración para aplicarla.');
  })):null,btn('Ver foto',()=>{if(closed||busy||!sameLocal(url))return;preview.replaceChildren(el('img',{src:url,alt:'Foto publicitaria',loading:'lazy',style:'max-width:100%;max-height:220px;object-fit:contain'}));}),btn('Quitar foto',()=>{if(closed||busy)return;url='';preview.replaceChildren();photoLabel.textContent='Sin imagen.';say('Guardá para quitar la asociación; la foto original se conserva.');}));
  mount(el('h2',{},'Publicidad'),el('p',{},'Editá solo este local. Guardar no envía mensajes. Enviá promociones únicamente con autorización del cliente.'),el('label',{},'Botones manuales',mode),el('label',{},'Texto (opcional)',msg),photoLabel,imageTools,preview,btn('Guardar publicidad',()=>action(async()=>{
   const value=msg.value.trim();if(value.length>1000||!['ambos','publicidad','canal'].includes(mode.value)){say('Revisá el texto y el modo.');return;}
   if(url&&!sameLocal(url)){say('La foto guardada no pertenece a este local. Quitala o subí otra.');return;}
   const next=await call('gestlok_chat_wai_publicidad_config',{p_accion:'guardar',p_texto:value,p_imagen_url:url,p_modo:mode.value});publicidad(next);say('Publicidad guardada solo en este local. No se envió ningún mensaje.');
  }),true));
 }
 async function open(which){await action(async()=>{view=which;say('Cargando sección…');mount();if(which==='menu')menu(await call('gestlok_chat_wai_menu_ajustes',{p_accion:'ver',p_datos:{}}));else if(which==='excluidos')excluded(await call('gestlok_chat_panel_whatsapp_excluidos',{p_accion:'ver'}));else if(which==='canal')canal(await call('gestlok_chat_wai_canal_config',{p_accion:'obtener'}));else if(which==='publicidad')publicidad(await call('gestlok_chat_wai_publicidad_config',{p_accion:'obtener'}));else return;say('');});}
 const nav=el('div',{class:'wc-row'},btn('Carta y disponibilidad',()=>open('menu')),btn('Números excluidos',()=>open('excluidos')),btn('Canal de WhatsApp',()=>open('canal')),btn('Publicidad',()=>open('publicidad')));
 const panel=el('dialog',{class:'wc-dialog wc-tools-dialog'},el('div',{class:'wc-row'},el('h2',{},'Herramientas del local'),btn('Cerrar',()=>{closed=true;panel.close();panel.remove();onClose();})),nav,note,slot);
 body.append(panel);panel.showModal();
 return {open,close:()=>{if(!closed){closed=true;panel.close();panel.remove();onClose();}}};
}
