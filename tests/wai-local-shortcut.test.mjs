import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const src=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const central=src('public/stock/gestlok-chat-central.js'),navigation=src('public/stock/gestlok-navigation-editor.js');
const TENANT='cb0dc04a-9a13-434f-a3d0-47f1d8f39670';
const settle=async()=>{await new Promise(r=>setTimeout(r,15));await new Promise(r=>setTimeout(r,0));};
const defer=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};
// DOM fixture for the existing menu: verifies the actual reorder code and click handler.
function fixture({role='dueno',local='munro',tenant=TENANT,assigned=['munro','torcuato'],allowed=['munro','torcuato'],delay=null}={}){
 let moves=0;const opened=[],calls=[];
 class Element {
  constructor(tag='button',label='',dataset={}){this.tag=tag;this.dataset=dataset;this.children=[];this.parentNode=null;this.label={textContent:label};this.attrs={};this.hidden=false;this.listeners={};this.classList={remove(){},toggle(){}};this.style={getPropertyValue:()=>'',removeProperty(){},setProperty(){}};}
  get textContent(){return this.label.textContent;}
  get nextElementSibling(){const p=this.parentNode;return p?.children[p.children.indexOf(this)+1]||null;}
  get innerHTML(){return this._html||'';}
  set innerHTML(s){this._html=s;const m=s.match(/class="nl">([^<]+)/);if(m)this.label.textContent=m[1];}
  getAttribute(k){return k==='data-go'?this.dataset.go??null:this.attrs[k]??null;}
  hasAttribute(k){return k==='data-nav-custom'?!!this.dataset.navCustom:k==='data-daily-shortcut'?!!this.dataset.dailyShortcut:Object.hasOwn(this.attrs,k);}
  setAttribute(k,v){this.attrs[k]=v;}
  matches(){return false;}
  addEventListener(k,fn){this.listeners[k]=fn;}
  click(){this.listeners.click?.();}
  querySelector(s){
   if(s==='.nl')return this.label;
   if(s==='[data-wai-shortcut]')return this.children.find(x=>x.dataset.waiShortcut)||null;
   if(s==='[data-act="locales"]')return this.children.find(x=>x.dataset.act==='locales')||null;
   if(s.includes(':scope > button[data-go="cierre-online"]'))return this.children.find(x=>x.dataset.go==='cierre-online'&&!x.dataset.dailyShortcut)||null;
   return null;
  }
  querySelectorAll(){return [];}
  remove(){if(this.parentNode){const p=this.parentNode;p.children.splice(p.children.indexOf(this),1);this.parentNode=null;moves++;}}
  insertBefore(n,b){if(n===b)return;n.remove();const i=b?this.children.indexOf(b):this.children.length;this.children.splice(i,0,n);n.parentNode=this;moves++;}
  append(n){this.insertBefore(n,null);}
 }
 const nav=new Element('nav'),side=new Element('aside');
 for(const [go,name] of [['inicio','Inicio'],['cierre-online','Pagos Online'],['h-stock','Stock Local'],['h-cajas','Stock Cajas'],['proveedores','Proveedores']]){
  nav.append(new Element('button',name,{go}));
 }
 nav.insertBefore(new Element('button','Regresar',{act:'locales'}),nav.children[0]);
 let state={role,local,tenant,uid:'mock-user',assigned,allowed,delay};
 const document={getElementById:id=>id==='snav'?nav:id==='side'?side:null,querySelector:()=>null,addEventListener(){},createElement:tag=>new Element(tag)};
 const navigator={onLine:true};
 const window={GestLokNavContext:()=>({tenant:state.tenant,local:state.local,uid:state.uid,creator:false}),addEventListener(){},open:(...args)=>opened.push(args),GestLokSupabase:{rpc:async(name,args)=>{
  calls.push({name,args});if(name==='gestlok_navigation_read')return {data:[]};
  if(name==='gestlok_chat_wai_portal_inicio'){
   if(state.delay)return state.delay.promise;
   const l=args.p_slug==='mi-gusto-munro'?'munro':'torcuato';
   return {data:{locales:state.allowed.includes(l)?[{local_id:l,slug:args.p_slug,nivel:'configurar'}]:[]}};
  }
  throw Error('Unexpected RPC '+name);
 }}};
 const sandbox={window,document,navigator,MutationObserver:class{observe(){}},queueMicrotask,setTimeout,clearTimeout,console};
 runInNewContext(central,sandbox);
 const api=window.GestLokMiGustoOrders;
 api.attach({S:{get uid(){return state.uid},get local(){return state.local},get me(){return {tenant_id:state.tenant}}},miRol:()=>state.role,misLocales:()=>state.assigned,render(){}});
 runInNewContext(navigation,sandbox);
 return {state,api,nav,navigator,calls,opened,moves:()=>moves,refresh:()=>window.GestLokNavigation.refresh(),shortcut:()=>nav.querySelector('[data-wai-shortcut]')};
}
test('dueña: acceso correcto en Munro y Torcuato, justo debajo de Stock Cajas, una sola vez',async()=>{
 const f=fixture();await settle();const b=f.shortcut();assert.ok(b);
 assert.equal(f.api.waiShortcut(),'/wai/?local=mi-gusto-munro');
 assert.equal(f.nav.children.indexOf(b),f.nav.children.findIndex(x=>x.textContent==='Stock Cajas')+1);
 assert.equal(f.nav.children.filter(x=>x.dataset.waiShortcut).length,1);
 const moves=f.moves();f.refresh();await settle();assert.equal(f.moves(),moves,'el orden queda estable');
 b.click();assert.deepEqual(f.opened,[['/wai/?local=mi-gusto-munro','_blank','noopener,noreferrer']]);
 f.state.local='torcuato';f.refresh();await settle();assert.equal(f.api.waiShortcut(),'/wai/?local=mi-gusto-torcuato');
 f.shortcut().click();assert.equal(f.opened.at(-1)[0],'/wai/?local=mi-gusto-torcuato');
});
test('gerente de cada local: acceso propio y sin enlace de la otra sucursal',async()=>{
 for(const local of ['munro','torcuato']){
  const f=fixture({role:'gerente',local,assigned:[local],allowed:[local]});await settle();assert.ok(f.shortcut());
  f.state.local=local==='munro'?'torcuato':'munro';f.refresh();await settle();assert.equal(f.shortcut(),null);assert.equal(f.api.waiShortcut(),'');
 }
});
test('el backend deniega incluso cuando el rol local permitiría mostrar el botón',async()=>{
 const f=fixture({role:'gerente',assigned:['munro'],allowed:[]});await settle();assert.equal(f.shortcut(),null);assert.equal(f.api.waiShortcut(),'');
 assert.equal(f.calls.filter(c=>c.name==='gestlok_chat_wai_portal_inicio').length,1);
});
test('colaborador, lectura y otras empresas no consultan WAI ni reciben acceso',async()=>{
 for(const options of [{role:'colaborador'},{role:'lectura'},{tenant:'otra-empresa'}]){
  const f=fixture(options);await settle();assert.equal(f.shortcut(),null);
  assert.ok(f.calls.every(c=>c.name!=='gestlok_chat_wai_portal_inicio'));
 }
});
test('no se abre el enlace anterior al cambiar de local mientras llega la autorización',async()=>{
 const f=fixture();await settle();const old=f.shortcut();f.state.local='torcuato';f.state.delay=defer();
 old.click();assert.equal(f.opened.length,0);f.refresh();await settle();assert.equal(f.shortcut(),null);
 f.state.delay.resolve({data:{locales:[{local_id:'torcuato',slug:'mi-gusto-torcuato',nivel:'configurar'}]}});await settle();
 assert.ok(f.shortcut());assert.equal(f.api.waiShortcut(),'/wai/?local=mi-gusto-torcuato');
});
test('respuesta de autorización tardía de otra sucursal no crea un enlace cruzado',async()=>{
 const first=defer(),f=fixture({delay:first});await settle();
 f.state.local='torcuato';f.state.delay=null;f.refresh();await settle();
 assert.equal(f.api.waiShortcut(),'/wai/?local=mi-gusto-torcuato');
 first.resolve({data:{locales:[{local_id:'munro',slug:'mi-gusto-munro',nivel:'configurar'}]}});await settle();
 assert.equal(f.api.waiShortcut(),'/wai/?local=mi-gusto-torcuato');
});
test('el acceso fijo WAI no se envía a personalización de menú legado',()=>{
 assert.match(navigation,/draft\.filter\(x=>!\['pedidos-clientes','wai'\]\.includes\(x\.id\)\)/);
 assert.match(src('components/stock-runtime.tsx'),/gestlok-navigation-editor\.js\?rev=wai-atajo-local-20261214/);
});

test('WAI Web acceso propio sin ninguna consulta adicional de WAI, gerente/dueno y no colaborador',async()=>{
 const f=fixture({role:'gerente',assigned:['munro']});await settle();
 assert.equal(f.api.waiWebShortcut(),'/chat/panel/?local=munro&web=1');
 const b=f.nav.children.find(x=>x.dataset.waiWebShortcut);
 assert.ok(b);b.click();assert.equal(f.opened.at(-1)[0],'/chat/panel/?local=munro&web=1');
 const calls=f.calls.length;f.api.waiWebShortcut();f.api.waiWebShortcut();assert.equal(f.calls.length,calls);
 f.state.local='torcuato';f.refresh();await settle();assert.equal(f.api.waiWebShortcut(),'');assert.ok(!f.nav.children.some(x=>x.dataset.waiWebShortcut));
});
