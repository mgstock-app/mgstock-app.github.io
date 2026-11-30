import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=readFileSync(new URL('../public/stock/gestlok-mobile-dock.js',import.meta.url),'utf8');
const TENANT='cb0dc04a-9a13-434f-a3d0-47f1d8f39670';

function mount({tenant=TENANT,local='torcuato',authorized=true,creator=false,stock=false}={}){
 const clicks=[],events=[],frames=[];
 const button=(id,label=id)=>({dataset:{go:id},click(){clicks.push(id);},querySelector:()=>({textContent:label}),closest:()=>null});
 const buttons=new Map([['inicio',button('inicio','Inicio')],['cierre-online',button('cierre-online','Pagos Online')]]);
 // El menú real excluye la Central de estas dos sucursales, no de otras empresas.
 if(tenant!==TENANT||!['munro','torcuato'].includes(local))buttons.set('pedidos-clientes',button('pedidos-clientes','Central de mensajes'));
 if(authorized)buttons.set('conteo-munro',button('conteo-munro','Conteo'));
 if(stock)buttons.set('stock',button('stock','Stock Local'));
 const staff=button('staff','Colaboradores');
 const root={hidden:false,querySelector(sel){
  const m=sel.match(/^#snav button\[data-go="([^"]+)"\]$/);
  if(m)return buttons.get(m[1])||null;
  if(sel.includes('data-gerente-empleados'))return staff;
  return null;
 },querySelectorAll(sel){return sel==='#snav button[data-go]'?[...buttons.values()]:[];}};
 const elements=[];
 const makeNode=()=>({hidden:false,innerHTML:'',setAttribute(){},querySelector(){return null;},querySelectorAll(){return [];},addEventListener(event,fn){this[event]=fn;}});
 const document={getElementById:id=>id==='app'?root:id==='hub'?{...root,hidden:true}:null,
  createElement(){const el=makeNode();elements.push(el);return el;},body:{append(){}},documentElement:{classList:{contains:()=>false,toggle(){}}},addEventListener:(type,fn)=>events.push([type,fn])};
 const window={matchMedia:()=>({matches:true}),GestLokNavContext:()=>({tenant,local,creator,uid:'test-user'}),addEventListener(){}};
 vm.runInNewContext(source,{window,document,location:{search:'',href:'https://gestlok.com.ar/'},URLSearchParams,URL,history:{replaceState(){}},localStorage:{setItem(){}},MutationObserver:class {observe(){}},requestAnimationFrame:fn=>{frames.push(fn);return frames.length;},Date,console});
 frames.shift()();
 const [dock,sheet]=elements;
 const press=key=>dock.click({target:{closest:sel=>sel==='[data-dock]'?{dataset:{dock:key}}:null}});
 const action=key=>sheet.click({target:{closest:sel=>sel==='[data-sheet-action]'?{dataset:{sheetAction:key}}:null}});
 return {dock,sheet,press,action,clicks};
}
const keys=html=>[...html.matchAll(/data-dock="([^"]+)"/g)].map(m=>m[1]);
test('Torcuato: el atajo reemplaza Colaboradores por Conteo y abre el botón real',()=>{
 for(const creator of [false,true]){
  const h=mount({creator});
  assert.deepEqual(keys(h.dock.innerHTML),['home','pagos','conteo','more']);
  assert.match(h.dock.innerHTML,/data-dock="conteo" aria-label="Conteo"/);
  h.press('conteo');
  assert.deepEqual(h.clicks,['conteo-munro']);
  h.press('more');
  assert.match(h.sheet.innerHTML,/data-sheet-action="staff">Colaboradores/);
  assert.match(h.sheet.innerHTML,/data-sheet-action="conteo">Conteo/);
  h.action('conteo');
  assert.deepEqual(h.clicks,['conteo-munro','conteo-munro']);
  h.press('more');h.action('staff');
  assert.deepEqual(h.clicks,['conteo-munro','conteo-munro','staff']);
 }
});
test('Torcuato: Stock Local se conserva cuando está disponible',()=>{
 assert.deepEqual(keys(mount({stock:true}).dock.innerHTML),['home','pagos','stock','conteo','more']);
});
test('Sin permiso, o en otra empresa, no se habilita el nuevo atajo',()=>{
 for(const h of [mount({authorized:false}),mount({tenant:'otra-empresa'})]){
  assert.ok(keys(h.dock.innerHTML).includes('staff'));
  assert.ok(!keys(h.dock.innerHTML).includes('conteo'));
  h.press('more');assert.doesNotMatch(h.sheet.innerHTML,/data-sheet-action="conteo"/);
 }
});
test('Munro conserva sus accesos originales',()=>{
 const h=mount({local:'munro',stock:true});
 assert.deepEqual(keys(h.dock.innerHTML),['home','pagos','conteo','stock','staff','more']);
});
test('La actualización cambia la URL de caché del dock móvil',()=>{
 const runtime=readFileSync(new URL('../components/stock-runtime.tsx',import.meta.url),'utf8');
 assert.match(runtime,/gestlok-mobile-dock\.js\?rev=torcuato-conteo-atajos-20261130/);
});
