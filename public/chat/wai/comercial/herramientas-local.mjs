// Per-local legacy configuration data, accessed ONLY on explicit actions.
// This module does not import the legacy WAI panel, motor, timers, or queue.
export function createLocalTools({sucursal,nivel,rpc,el,btn,input,body,storage,storageOrigin='',menuWhatsapp=false,nativeButtons=false,canAdmin=false,randomUUID=()=>crypto.randomUUID(),onClose=()=>{},confirm=()=>false}={}){
 if(!['gestionar','configurar'].includes(nivel)||typeof rpc!=='function'||typeof sucursal!=='string')return null;
 let closed=false,busy=false,view=null;const configure=nivel==='configurar';
 const note=el('p',{role:'status',class:'wc-note'},'Elegí una sección. Nada se consulta hasta abrirla.'),slot=el('div',{class:'wc-tools-slot'});
 const say=t=>{if(!closed)note.textContent=t;};
 async function action(work){if(closed||busy)return;busy=true;try{await work();}catch{say('No se pudo confirmar. No se reintentará automáticamente.');}finally{busy=false;}}
 const call=(name,args={})=>rpc(name,{p_sucursal:sucursal,...args});
 function mount(...children){if(!closed)slot.replaceChildren(...children.filter(c=>c!=null));}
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
  if(!data||!Array.isArray(data.numeros)||data.numeros.length>500||data.numeros.some(n=>typeof n?.numero!=='string'||(n.nombre!=null&&typeof n.nombre!=='string')))throw Error('Respuesta inválida');
  const phone=input('+54 9 11…'),name=input('Identificador opcional');phone.type='tel';phone.maxLength=40;name.maxLength=60;
  const count=data.numeros.length;
  mount(el('h2',{},'Lista de números excluidos'),el('p',{},'El bot no responderá automáticamente a estos números de este local.'),el('p',{role:'status'},count===1?'1 número excluido':count+' números excluidos'),
   count===0?el('p',{class:'wc-note'},'Todavía no hay números excluidos en este local.'):null,
   ...list(data.numeros,n=>el('div',{class:'wc-tool-item'},el('span',{},n.nombre? n.nombre+' · '+n.numero:n.numero),btn('Quitar',()=>action(async()=>{
    if(!confirm('¿Quitar esta exclusión solo de este local?'))return;const next=await call('gestlok_chat_panel_whatsapp_excluidos',{p_accion:'quitar',p_numero:n.numero});excluded(next);say(next.cambio===false?'La exclusión ya no estaba en la lista.':'Exclusión eliminada.');
   })))),
   el('section',{class:'wc-tool-section'},el('h3',{},'Agregar número'),el('label',{},'Número internacional',phone),el('label',{},'Nombre o identificador (opcional)',name),btn('Agregar número',()=>action(async()=>{
    const numero=phone.value.trim().replace(/[\s()-]/g,''),nombre=name.value.trim();
    if(phone.value.length>40||!/^\+[1-9][0-9]{7,14}$/.test(numero)||(numero.startsWith('+54')&&!/^\+54(?:9)?[0-9]{10}$/.test(numero))||nombre.length>60){say('Ingresá un número internacional válido, por ejemplo +54 9 11…');return;}
    if(!confirm('¿Excluir este número solo del bot de este local?'))return;
    const next=await call('gestlok_chat_panel_whatsapp_excluidos',{p_accion:'agregar',p_numero:numero,p_nombre:nombre});excluded(next);say(next.cambio===false?'El número ya estaba excluido.':'Número guardado.');
   }),true)));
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
 function pedido(data){
  if(!configure||data?.sucursal_id!==sucursal||typeof data.url!=='string'||typeof data.plantilla!=='string')throw Error('Respuesta inválida');
  const url=input('https://…'),template=input('Mensaje de pedido','textarea');url.value=data.url;template.value=data.plantilla;
  mount(el('h2',{},'Enlace y mensaje de pedido'),el('label',{},'Enlace de pedido',url),btn('Guardar enlace',()=>action(async()=>{const out=await call('gestlok_chat_wai_pedidos_ajustes_local',{p_accion:'guardar_url',p_valor:url.value});if(out?.sucursal_id!==sucursal||typeof out.url!=='string')throw Error();url.value=out.url;say('Enlace guardado en este local.');})),el('label',{},'Mensaje de pedido · usá {{enlace}}',template),btn('Guardar mensaje de pedido',()=>action(async()=>{const out=await call('gestlok_chat_wai_pedidos_ajustes_local',{p_accion:'guardar_texto',p_valor:template.value});if(out?.sucursal_id!==sucursal||typeof out.plantilla!=='string')throw Error();template.value=out.plantilla;say('Mensaje guardado en este local.');})));
 }
 function mensajes(data){
  if(!configure||typeof data?.bienvenida!=='string'||typeof data.aviso_retira!=='string')throw Error('Respuesta inválida');
  const welcome=input('Bienvenida','textarea'),retira=input('Aviso Retira','textarea');welcome.value=data.bienvenida;retira.value=data.aviso_retira;let originalRetira=data.aviso_retira,personalizado=data.personalizado_aviso===true;
  mount(el('h2',{},'Mensajes automáticos'),el('label',{},'Bienvenida · usá {{enlace}}',welcome),el('label',{},'Aviso Retira · {{resena}} es opcional',retira),btn('Guardar mensajes',()=>action(async()=>{const out=await call('gestlok_chat_wai_v2_mensajes',{p_accion:'guardar',p_bienvenida:welcome.value,p_aviso:retira.value===originalRetira&&!personalizado?null:retira.value});if(typeof out?.bienvenida!=='string'||typeof out.aviso_retira!=='string')throw Error();welcome.value=out.bienvenida;retira.value=out.aviso_retira;originalRetira=out.aviso_retira;personalizado=out.personalizado_aviso===true;say('Mensajes guardados.');})));
 }
 function preference(data,which){
  if(!configure||typeof data?.activa!=='boolean')throw Error('Respuesta inválida');
  const menu=which==='menuWhatsapp',check=el('input',{type:'checkbox'});check.checked=data.activa;
  mount(el('h2',{},menu?'Atención por WhatsApp':'Botones interactivos'),el('label',{},check,menu?' Carta y promociones dentro de WhatsApp':' Usar botones interactivos en WhatsApp'),btn(menu?'Guardar atención por WhatsApp':'Guardar botones',()=>action(async()=>{const out=await call(menu?'gestlok_chat_wai_v2_menu_whatsapp_config':'gestlok_chat_wai_v2_botones_config',{p_activa:check.checked});if(typeof out?.activa!=='boolean')throw Error();check.checked=out.activa;say('Preferencia guardada. No se encendió el motor.');})));
 }
 function atencion(data){
  if(!configure||!canAdmin||typeof data?.agente_activo!=='boolean')throw Error('Respuesta inválida');
  const check=el('input',{type:'checkbox'});check.checked=data.agente_activo;
  mount(el('h2',{},'Configuración administrativa de bot'),el('label',{},check,' Respuesta automática habilitada (no activa WhatsApp)'),btn('Guardar bot',()=>action(async()=>{const out=await call('gestlok_chat_wai_atencion_config',{p_config:{...data,agente_activo:check.checked}});if(typeof out?.agente_activo!=='boolean')throw Error();check.checked=out.agente_activo;say('Preferencia guardada. No se encendió el motor.');})));
 }
 async function open(which){await action(async()=>{view=which;say('Cargando sección…');mount();if(which==='menu')menu(await call('gestlok_chat_wai_menu_ajustes',{p_accion:'ver',p_datos:{}}));else if(which==='excluidos')excluded(await call('gestlok_chat_panel_whatsapp_excluidos',{p_accion:'ver'}));else if(which==='canal')canal(await call('gestlok_chat_wai_canal_config',{p_accion:'obtener'}));else if(which==='publicidad')publicidad(await call('gestlok_chat_wai_publicidad_config',{p_accion:'obtener'}));else if(configure&&which==='pedido')pedido(await call('gestlok_chat_wai_pedidos_ajustes_local',{p_accion:'obtener'}));else if(configure&&which==='mensajes')mensajes(await call('gestlok_chat_wai_v2_mensajes',{p_accion:'obtener'}));else if(configure&&menuWhatsapp&&which==='menuWhatsapp')preference(await call('gestlok_chat_wai_v2_menu_whatsapp_config'),which);else if(configure&&nativeButtons&&which==='nativeButtons')preference(await call('gestlok_chat_wai_v2_botones_config'),which);else if(configure&&canAdmin&&which==='atencion')atencion(await call('gestlok_chat_wai_atencion_config',{p_config:null}));else return;say('');});}
 const nav=el('div',{class:'wc-row'},btn('Carta y disponibilidad',()=>open('menu')),btn('Números excluidos',()=>open('excluidos')),btn('Canal de WhatsApp',()=>open('canal')),btn('Publicidad',()=>open('publicidad')),configure?btn('Enlace y mensaje de pedido',()=>open('pedido')):null,configure?btn('Mensajes automáticos',()=>open('mensajes')):null,configure&&menuWhatsapp?btn('Atención por WhatsApp',()=>open('menuWhatsapp')):null,configure&&nativeButtons?btn('Botones interactivos',()=>open('nativeButtons')):null,configure&&canAdmin?btn('Configuración administrativa de bot',()=>open('atencion')):null);
 const panel=el('dialog',{class:'wc-dialog wc-tools-dialog'},el('div',{class:'wc-row'},el('h2',{},'Ajustes y herramientas del local'),btn('Cerrar',()=>{closed=true;panel.close();panel.remove();onClose();})),nav,note,slot);
 const close=()=>{if(!closed){closed=true;panel.close();panel.remove();onClose();}};panel.addEventListener?.('cancel',e=>{e.preventDefault();close();});body.append(panel);panel.showModal();
 return {open,close};
}
