import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const source=readFileSync('public/chat/wai/wai.js','utf8');
function harness(){
 class Element{
  constructor(tag,attrs={},...children){this.tag=tag;Object.assign(this,attrs);this.children=children.flat().filter(Boolean);this.isConnected=true;this.classList={add(){}};}
  replaceChildren(...children){this.children=children;}
 }
 const stores=['munro','torcuato','prueba'].map(name=>({id:'s-'+name,tenant:'empresa',local_id:name,nombre:name}));
 let links=stores.map(s=>({tenant:s.tenant,local_id:s.local_id,url:'https://example.com/'+s.local_id}));
 const templates=new Map();
 const original='¡Hola!\nHacé tu pedido: {{enlace}}';
 const calls=[];
 const node=(...args)=>new Element(...args);
 const c={node,button:(label,onclick)=>node('button',{onclick},label),URL,generation:1,sessionLocal:stores[0],portal:{administradora:true},drawerKind:'config',refresh:async()=>{},rpc:async(name,args)=>{
  calls.push({name,args});
  if(name==='wai_atencion_config')return {};
  if(name==='wai_admin_comercial')return stores;
  if(name==='wai_admin_enlace_pedidos'){
   if(args?.p_accion==='guardar')links=links.map(l=>l.tenant===args.p_tenant&&l.local_id===args.p_local?{...l,url:args.p_url}:l);
   return links;
  }
  if(name==='wai_admin_mensaje_pedido'){
   const store=stores.find(s=>s.tenant===args.p_tenant&&s.local_id===args.p_local);
   if(!store)throw Error('Local inválido');
   if(args.p_accion==='guardar')templates.set(store.id,args.p_plantilla);
   if(args.p_accion==='restaurar')templates.delete(store.id);
   return {sucursal_id:store.id,plantilla:templates.get(store.id)||original,predeterminado:original,personalizado:templates.has(store.id)};
  }
  throw Error('Unexpected RPC '+name);
 }};
 vm.createContext(c);vm.runInContext(source.slice(source.indexOf('function orderLinkForm('),source.indexOf('function closeDrawer(')),c);
 const find=(e,p)=>e&&typeof e==='object'?(p(e)?e:e.children?.map(x=>find(x,p)).find(Boolean)):null;
 const tick=()=>new Promise(r=>setImmediate(r));
 const open=async()=>{const host=node('div');await c.renderAttentionSettings(host);await tick();return host;};
 return {c,stores,calls,find,open,tick,links:()=>links};
}
test('Ajustes Bot Asistente y pedidos loads saved URLs and saves only the selected local',async()=>{
 const h=harness();
 for(const store of h.stores){
  h.c.sessionLocal=store;
  const host=await h.open();
  const input=h.find(host,e=>e.type==='url');assert.ok(input,'order link must be visible inside assistant settings');
  assert.equal(input.value,'https://example.com/'+store.local_id);
  input.value+='?nuevo=1';
  await h.find(host,e=>e.class==='wa-admin-order-link').onsubmit({preventDefault(){}});
  assert.equal(h.calls.at(-1).args.p_local,store.local_id);
  assert.equal(h.find(await h.open(),e=>e.type==='url').value,input.value);
 }
 assert.equal(h.calls.filter(x=>x.name==='wai_admin_enlace_pedidos'&&x.args?.p_accion==='guardar').length,3);
 assert.ok(h.links().every(l=>l.url.endsWith('?nuevo=1')));
});
test('non-admin cannot read or edit order links even when opening assistant settings',async()=>{
 const h=harness();h.c.portal.administradora=false;
 assert.equal(h.find(await h.open(),e=>e.type==='url'),undefined);
 assert.deepEqual(h.calls.map(x=>x.name),['wai_atencion_config']);
});
test('read failure never offers an empty editable form or overwrites stored URLs',async()=>{
 const h=harness(),rpc=h.c.rpc;
 h.c.rpc=(name,args)=>name==='wai_admin_enlace_pedidos'?Promise.reject(Error('Lectura fallida')):rpc(name,args);
 const host=await h.open();assert.equal(h.find(host,e=>e.type==='url'),undefined);
 assert.ok(h.find(host,e=>e.class==='error'));
 assert.equal(h.calls.filter(x=>x.args?.p_accion==='guardar').length,0);
});
test('late response after switching local does not render a foreign URL',async()=>{
 const h=harness(),rpc=h.c.rpc;let resolve;
 h.c.rpc=(name,args)=>name==='wai_admin_enlace_pedidos'?new Promise(r=>{resolve=r;}):rpc(name,args);
 const host=await h.open();h.c.sessionLocal=h.stores[1];resolve(h.links());await h.tick();
 assert.equal(h.find(host,e=>e.type==='url'),undefined);
});

test('mensaje largo se guarda y restaura por local sin modificar su URL',async()=>{
 const h=harness();
 for(const store of h.stores){
  h.c.sessionLocal=store;const host=await h.open();
  const form=h.find(host,e=>e.class==='wa-admin-order-message'),area=h.find(form,e=>e.tag==='textarea');
  assert.ok(area);assert.match(area.value,/\{\{enlace\}\}/);
  area.value='Hola '+store.local_id+' 😊\n{{enlace}}';
  await form.onsubmit({preventDefault(){}});
  assert.equal(h.find(await h.open(),e=>e.tag==='textarea').value,area.value);
 }
 for(const store of h.stores){
  h.c.sessionLocal=store;const host=await h.open();
  assert.equal(h.find(host,e=>e.tag==='textarea').value,'Hola '+store.local_id+' 😊\n{{enlace}}');
  assert.equal(h.find(host,e=>e.type==='url').value,'https://example.com/'+store.local_id);
 }
 const host=await h.open(),form=h.find(host,e=>e.class==='wa-admin-order-message'),area=h.find(form,e=>e.tag==='textarea');
 const before=h.calls.length;
 area.value='Sin enlace';await form.onsubmit({preventDefault(){}});assert.equal(h.calls.length,before);
 h.find(form,e=>e.tag==='button'&&e.children.includes('Restaurar mensaje original')).onclick();
 await form.onsubmit({preventDefault(){}});
 assert.equal(h.calls.at(-1).args.p_accion,'restaurar');
 assert.match(h.find(await h.open(),e=>e.tag==='textarea').value,/^¡Hola!/);
 assert.equal(h.calls.filter(x=>x.name==='wai_admin_enlace_pedidos'&&x.args?.p_accion==='guardar').length,0);
});

function ownSettings(){
 const h=harness();
 h.c.portal.administradora=false;
 h.c.confirmInPanel=async()=>true;
 for(const s of h.stores)s.nivel='configurar';
 const configs=new Map(h.stores.map(s=>[s.id,{sucursal_id:s.id,url:'https://example.com/'+s.local_id,plantilla:'Pedido base {{enlace}}',personalizado:false,enlace_activo:true}]));
 const rpc=h.c.rpc;
 h.c.rpc=async(name,args)=>{
  if(name!=='wai_pedidos_ajustes_local')return rpc(name,args);
  h.calls.push({name,args});
  const d=configs.get(args.p_sucursal);
  if(!d)throw Error('Sin permiso');
  if(args.p_accion==='guardar_url'){d.url=args.p_valor;d.enlace_activo=!!d.url;}
  if(args.p_accion==='guardar_texto'){d.plantilla=args.p_valor;d.personalizado=true;}
  if(args.p_accion==='restaurar_texto'){d.plantilla='Pedido base {{enlace}}';d.personalizado=false;}
  return {...d};
 };
 return {...h,configs};
}
test('Gerentes y dueños configuradores ven su editor sin la lista global',async()=>{
 const h=ownSettings(),m=h.stores[0],t=h.stores[1];
 const host=await h.open();
 h.find(host,e=>e.tag==='textarea').value='Solo Munro {{enlace}}';
 await h.find(host,e=>e.class==='wa-admin-order-message').onsubmit({preventDefault(){}});
 assert.equal(h.calls.at(-1).args.p_sucursal,m.id);
 assert.equal(h.configs.get(m.id).plantilla,'Solo Munro {{enlace}}');
 assert.equal(h.configs.get(t.id).plantilla,'Pedido base {{enlace}}');
 h.c.sessionLocal=t;
 const next=await h.open();h.find(next,e=>e.type==='url').value='';
 await h.find(next,e=>e.class==='wa-admin-order-link').onsubmit({preventDefault(){}});
 assert.equal(h.configs.get(t.id).url,'');
 assert.equal(h.configs.get(m.id).url,'https://example.com/munro');
 assert.ok(h.calls.every(x=>['wai_atencion_config','wai_pedidos_ajustes_local'].includes(x.name)));
 assert.match(source,/nivel==='configurar'\?tab\('Bot',group\(\[\['Asistente y pedidos',h=>void renderOrderLinkSettings/);
});
test('El editor propio no guarda si se cambia de sucursal durante la confirmación',async()=>{
 const h=ownSettings(),t=h.stores[1];
 const host=await h.open();h.find(host,e=>e.type==='url').value='';
 h.c.confirmInPanel=async()=>{h.c.sessionLocal=t;return true;};
 await h.find(host,e=>e.class==='wa-admin-order-link').onsubmit({preventDefault(){}});
 assert.equal(h.calls.filter(x=>x.args?.p_accion==='guardar_url').length,0);
});
