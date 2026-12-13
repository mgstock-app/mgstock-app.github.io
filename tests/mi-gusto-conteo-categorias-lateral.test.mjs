import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const js=fs.readFileSync(new URL('../public/stock/mi-gusto-conteo.js',import.meta.url),'utf8');
const css=fs.readFileSync(new URL('../app/mi-gusto-conteo.css',import.meta.url),'utf8');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const tenant='cb0dc04a-9a13-434f-a3d0-47f1d8f39670';

function mount(local){
 const events=new Map(), calls=[],window={};
 let navRoot=null;
 const doc={addEventListener:(name,fn)=>events.set(name,fn),querySelector:selector=>selector==='.gcm-count-screen'?navRoot:null};
 vm.runInNewContext(js,{window,document:doc,navigator:{onLine:true},Date,Intl,Promise,Set,Map,JSON,Object,Math,Number,Array,String,console});
 const products=[
  {id:'ac',name:'AC',section:'EMPANADAS',position:1,units_per_chapa:30,active:true},
  {id:'bb',name:'BB',section:'EMPANADAS',position:2,units_per_chapa:30,active:true},
  {id:'s1',name:'SALSA TEST',section:'SALSAS',position:3,units_per_chapa:0,active:true},
  {id:'g1',name:'AGUA TEST',section:'AGUAS',position:4,units_per_chapa:0,active:true},
  {id:'h1',name:'OCULTA',section:'HELADOS',position:5,units_per_chapa:0,active:true}
 ];
 const state={products,counts:[],history:[],settings:{locked:true,hidden_sections:['HELADOS']}};
 window.GestLokSupabase={rpc:async(name,args)=>{calls.push({name,args});return {error:null,data:state};}};
 const mod=window.GestLokMunroConteo;
 mod.attach({S:{me:{tenant_id:tenant,id:'test'+local},local,view:'conteo-munro',ro:false,offline:false},
 miRol:()=> 'gerente',misLocales:()=>[local],render:()=>{},toast:()=>{}});
 return {mod,events,calls,state,doc,window,setNavRoot:value=>{navRoot=value;}};
}

for(const loc of ['munro','torcuato']){
 test('Conteo '+loc+': vencimientos fijos y categorías laterales con los productos de su propia sucursal',async()=>{
  const a=mount(loc);
  a.mod.view();await tick();
  const html=a.mod.view();
  assert.match(html,/class="gcm-count-layout"/);
  assert.match(html,/class="gcm-category-nav"/);
  assert.match(html,/class="gcm-expiry-ruler"/);
  assert.match(html,/data-gcm-nav-section="EMPANADAS"/);
  assert.match(html,/data-gcm-nav-section="SALSAS"/);
  assert.match(html,/data-gcm-nav-section="AGUAS"/);
  assert.doesNotMatch(html,/data-gcm-nav-section="HELADOS"/,'categorías ocultas no deben aparecer en el lateral');
  assert.doesNotMatch(html,/data-gcm-nav-extras="consumption"/);
  assert.match(html,/data-gcm-nav-extras="waste"/);
  for(let n=1;n<=4;n++)assert.match(html,new RegExp('gcm-expiry-ruler-date[^>]*><b>Vto '+n+'<'));
  assert.ok(html.indexOf('data-gcm-nav-section="EMPANADAS"')<html.indexOf('data-gcm-nav-section="SALSAS"'));
  assert.ok(html.indexOf('data-gcm-nav-section="SALSAS"')<html.indexOf('data-gcm-nav-section="AGUAS"'));
  assert.equal(a.calls.length,1);
  assert.equal(a.calls[0].name,'gestlok_'+loc+'_conteo_state');
 });
}


for(const local of ['munro','torcuato']){
 test('Conteo '+local+': Categorías usa chevrons y permite plegar/desplegar sin escribir datos',async()=>{
  const a=mount(local);a.mod.view();await tick();
  const original=a.mod.view();
  assert.match(original,/<strong>Categorías<\/strong><button[^>]*data-gcm-category-close[^>]*><span aria-hidden="true">▾<\/span><\/button>/);
  assert.match(original,/data-gcm-category-toggle[^>]*>Categorías <span[^>]*>▸<\/span><\/button>/);
  const categoryControls=original.slice(original.indexOf('class="gcm-expiry-shift"'),original.indexOf('class="gcm-expiry-ruler-scroll"'));
  assert.doesNotMatch(categoryControls,/>\+ Categorías<|>−<\/button>/);
  const classes=new Set(),attrs={};
  const list={
   add:name=>classes.add(name),remove:name=>classes.delete(name),
   contains:name=>classes.has(name),
   toggle:(name,on)=>{if(on)classes.add(name);else classes.delete(name);}
  };
  const toggle={innerHTML:'',setAttribute:(key,value)=>{attrs[key]=value;}};
  const root={classList:list,querySelector:selector=>selector==='.gcm-category-toggle'?toggle:null};
  const clicks=a.events.get('click');
  const close={hasAttribute:name=>name==='data-gcm-category-close'};
  await clicks({target:{closest:selector=>selector==='.gcm-page'?root:selector==='button'?close:null}});
  assert.equal(classes.has('is-category-nav-collapsed'),true);
  assert.match(a.mod.view(),/is-category-nav-collapsed/);
  assert.match(toggle.innerHTML,/Categorías .*▸/);
  assert.equal(attrs['aria-expanded'],'false');
  const reopen={innerHTML:'',hasAttribute:name=>name==='data-gcm-category-toggle',
   setAttribute:(key,value)=>{attrs[key]=value;}};
  await clicks({target:{closest:selector=>selector==='.gcm-page'?root:selector==='button'?reopen:null}});
  assert.equal(classes.has('is-category-nav-collapsed'),false);
  assert.equal(classes.has('is-category-nav-open'),true);
  assert.match(reopen.innerHTML,/Categorías .*▾/);
  assert.equal(attrs['aria-expanded'],'true');
  assert.equal(a.calls.length,1,'No debe guardar ni consultar nuevamente al abrir y cerrar categorías');
 });
}
test('Navegar por categoría abre su cuadro y se desplaza sin guardar ni modificar cantidades',async()=>{
 const a=mount('munro');a.mod.view();await tick();
 let navigated=0;
 const section={dataset:{gcmSection:'SALSAS'},open:false,scrollIntoView:()=>{navigated++;}};
 const root={
  classList:{remove:()=>{}},
  querySelectorAll:(sel)=>sel.includes('.gcm-count-main .gcm-section')?[section]:[],
  querySelector:()=>null
 };
 const button={dataset:{gcmNavSection:'SALSAS'},hasAttribute:x=>x==='data-gcm-nav-section',closest:x=>x==='button'?button:null};
 const e={target:{closest:x=>x==='.gcm-page'?root:x==='button'?button:null}};
 const clicks=a.events.get('click');
 assert.equal(typeof clicks,'function');
 await clicks(e);
 assert.equal(section.open,true);
 assert.equal(navigated,1);
 assert.equal(a.calls.length,1,'el cambio de categoría no escribe ni recarga los datos');
 const html=a.mod.view();
 assert.match(html,/data-gcm-section="SALSAS" open/);
});

test('Desplazamiento horizontal de una categoría mantiene alineadas las fechas del encabezado y los demás cuadros',()=>{
 const a=mount('torcuato');
 let x=0;
 const ruler={scrollLeft:0};
 const other={scrollLeft:0};
 const source={scrollLeft:438,matches:s=>s.includes('.gcm-sheet-scroll'),closest:()=>({querySelectorAll:()=>[source,ruler,other]})};
 a.events.get('scroll')({target:source});
 assert.equal(ruler.scrollLeft,438);
 assert.equal(other.scrollLeft,438);
});

test('Estilos conservan columna lateral izquierda, fecha fija y controles grandes en tablet y PC',()=>{
 assert.match(css,/\.gcm-count-screen \.gcm-count-layout\{[\s\S]*?display:grid/);
 assert.match(css,/\.gcm-count-screen \.gcm-category-nav\{[\s\S]*?position:sticky/);
 assert.match(css,/\.gcm-count-screen \.gcm-expiry-ruler\{[\s\S]*?position:sticky/);
 assert.match(css,/\.gcm-count-screen \.gcm-expiry-ruler-grid\{[\s\S]*?repeat\(4,216px\)/);
 assert.match(css,/min-width:1110px/);
 assert.match(css,/@media\(max-width:640px\)/);
 assert.match(css,/is-category-nav-open \.gcm-category-nav/);
});

test('Corrección 16/11: fechas aparecen una sola vez; el encabezado repetido queda oculto',async()=>{
 const a=mount('munro');
 a.mod.view();await tick();
 const html=a.mod.view();
 assert.match(html,/gcm-expiry-ruler-grid/);
 assert.match(html,/<thead class="gcm-repeat-head">/);
 assert.match(css,/\.gcm-count-screen \.gcm-count-main \.gcm-section \.gcm-sheet-scroll thead\.gcm-repeat-head\{\s*display:none!important/);
 assert.match(html,/class="gcm-count-data-table"/);
 assert.match(html,/<colgroup><col class="gcm-col-product">/);
 assert.match(css,/table\.gcm-count-data-table\{\s*table-layout:fixed!important/);
});
test('Categorías quedan apiladas en lateral izquierdo también en tablet vertical',()=>{
 assert.match(css,/@media \(min-width:350px\) and \(max-width:640px\)\{/);
 assert.match(css,/\.gcm-count-screen \.gcm-count-layout\{\s*display:grid!important/);
 assert.match(css,/grid-template-columns:clamp\(104px,24vw,140px\) minmax\(0,1fr\)!important/);
 assert.match(css,/\.gcm-count-screen \.gcm-category-toggle\{display:none!important\}/);
 assert.match(css,/\.gcm-count-screen \.gcm-category-nav\{\s*display:block!important;\s*position:sticky!important/);
 assert.match(css,/\.gcm-count-screen \.gcm-category-nav-items\{\s*flex-direction:column!important/);
});
for(const local of ['munro','torcuato']){
 test('Decomiso '+local+': checkbox guarda y muestra columna amarilla accesible al comienzo de cada fila',async()=>{
  const a=mount(local);
  a.mod.view();await tick();
  assert.doesNotMatch(a.mod.view(),/gcm-expiry-ruler-decomiso/);
  const input={id:'gcm-decomiso-toggle',checked:true,closest:sel=>sel==='.gcm-page'?{}:null};
  await a.events.get('change')({target:input});
  const html=a.mod.view();
  assert.match(html,/id="gcm-decomiso-toggle" checked/);
  assert.match(html,/class="gcm-count-data-table has-decomiso"/);
  assert.ok(html.indexOf('gcm-expiry-ruler-decomiso')<html.indexOf('gcm-expiry-ruler-product'));
   assert.ok(html.indexOf('gcm-expiry-ruler-product')<html.indexOf('gcm-expiry-ruler-date'));
  const head=html.slice(html.indexOf('<thead class="gcm-repeat-head">'),html.indexOf('</thead>')+8);
  assert.ok(head.indexOf('>Decomiso</th>')<head.indexOf('>Producto</th>'));
   assert.ok(head.indexOf('>Producto</th>')<head.indexOf('Vto 1'));
   assert.match(html,/<colgroup><col class="gcm-col-decomiso"><col class="gcm-col-product">/);
  const save=a.calls.find(c=>c.name==='gestlok_'+local+'_conteo_decomiso_visible');
  assert.ok(save,'no guardó el cambio de Decomiso en el RPC local');
  assert.equal(save.args.p_visible,true);
  assert.match(css,/\.gcm-count-screen \.gcm-decomp-cell\{/);
  input.checked=false;
  await a.events.get('change')({target:input});
  assert.doesNotMatch(a.mod.view(),/gcm-expiry-ruler-decomiso/);
  assert.ok(a.calls.some(c=>c.name==='gestlok_'+local+'_conteo_decomiso_visible'&&c.args.p_visible===false));
 });
}

for(const local of ['munro','torcuato']){
 test('Conteo '+local+': resalta la categoría visible debajo de la barra fija, no la anterior',async()=>{
  const a=mount(local);a.mod.view();await tick();
  const positions={'HELADOS':75,'GASEOSAS 2,25 L':225,'GASEOSAS 1,75 L':540,'GASEOSAS 354 CC':960,'AGUAS':1380};
  const categories=Object.keys(positions);
  const sections=categories.map(name=>({
   dataset:{gcmSection:name},
   getBoundingClientRect:()=>({top:positions[name],bottom:positions[categories[categories.indexOf(name)+1]]-11||positions[name]+409})
  }));
  const buttons=categories.map(name=>{
   const attrs=new Map(),classes=new Set();
   return {
    dataset:{gcmNavSection:name},attrs,classes,
    classList:{toggle:(key,on)=>{if(on)classes.add(key);else classes.delete(key);}},
    setAttribute:(key,value)=>attrs.set(key,value),
    removeAttribute:key=>attrs.delete(key)
   };
  });
  a.setNavRoot({
   querySelectorAll:selector=>selector.startsWith('.gcm-count-main')?sections:buttons,
   querySelector:selector=>selector==='.gcm-expiry-ruler'?{
    getBoundingClientRect:()=>({bottom:220})
   }:null
  });
  const scroll=()=>a.events.get('scroll')({target:a.doc});
  scroll();
  assert.equal(buttons.find(b=>b.attrs.get('aria-current')==='true')?.dataset.gcmNavSection,'GASEOSAS 2,25 L');
  assert.equal(buttons.filter(b=>b.classes.has('is-active')).length,1);
  positions['HELADOS']=-420;
  positions['GASEOSAS 2,25 L']=60;
  positions['GASEOSAS 1,75 L']=225;
  positions['GASEOSAS 354 CC']=645;positions['AGUAS']=1065;
  scroll();
  assert.equal(buttons.find(b=>b.attrs.get('aria-current')==='true')?.dataset.gcmNavSection,'GASEOSAS 1,75 L');
  assert.equal(buttons.filter(b=>b.classes.has('is-active')).length,1);
  // Regresión de la foto: la sección 1,75 L quedó atrás; la de latas
  // empieza 40 px debajo de la regla, fuera de la antigua tolerancia de 12.
  positions['HELADOS']=-500;
  positions['GASEOSAS 2,25 L']=-250;
  positions['GASEOSAS 1,75 L']=40;
  positions['GASEOSAS 354 CC']=260;
  positions['AGUAS']=680;
  scroll();
  assert.equal(buttons.find(b=>b.attrs.get('aria-current')==='true')?.dataset.gcmNavSection,'GASEOSAS 354 CC');
  assert.equal(buttons.filter(b=>b.classes.has('is-active')).length,1);
  // Una separación mayor tampoco puede dejar activa una categoría oculta.
  positions['GASEOSAS 354 CC']=306;
  sections[2].getBoundingClientRect=()=>({top:40,bottom:219});
  scroll();
  assert.equal(buttons.find(b=>b.attrs.get('aria-current')==='true')?.dataset.gcmNavSection,'GASEOSAS 354 CC');
  // Volver hacia arriba, con el menú siguiendo al usuario.
  positions['HELADOS']=225;
  positions['GASEOSAS 2,25 L']=610;
  positions['GASEOSAS 1,75 L']=1020;
  positions['GASEOSAS 354 CC']=1440;positions['AGUAS']=1860;
  sections[2].getBoundingClientRect=()=>({top:1020,bottom:1429});
  scroll();
  assert.equal(buttons.find(b=>b.attrs.get('aria-current')==='true')?.dataset.gcmNavSection,'HELADOS');
  assert.equal(a.calls.length,1,'el indicador visual no debe guardar ni alterar el conteo');
 });
}

test('El acceso plegado está en las pestañas sticky generales, no depende del encabezado de vencimientos',async()=>{
 for(const local of ['munro','torcuato']){
  const a=mount(local);a.mod.view();await tick();
  const html=a.mod.view();
  const nav=html.indexOf('class="gcm-mode-nav"');
  const toggle=html.indexOf('class="gcm-category-toggle"');
  const navEnd=html.indexOf('</nav>',nav);
  const ruler=html.indexOf('class="gcm-expiry-ruler"');
  assert.ok(nav<toggle&&toggle<navEnd&&navEnd<ruler);
  assert.equal(html.match(/data-gcm-category-toggle/g).length,1);
  assert.match(html.slice(ruler),/Planilla activa/);
  assert.equal(a.calls.length,1);
 }
 assert.match(css,/\.gcm-page \.gcm-mode-nav\{[\s\S]*?position:sticky/);
 assert.match(css,/\.gcm-count-screen\.is-category-nav-collapsed \.gcm-mode-nav\{\s*grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/);
});

test('El salto a una categoría usa el margen del encabezado de vencimientos también en teléfonos',()=>{
 assert.doesNotMatch(css,/scroll-margin-top:calc\(217px/);
 assert.match(css,/--gcm-ruler-anchor:calc\(var\(--gcm-ruler-top\) \+ 116px\)/);
 assert.match(css,/scroll-margin-top:var\(--gcm-ruler-anchor\)/);
});


for(const local of ['munro','torcuato']){
 test('Conteo '+local+': ancla lateral y acceso plegado al desplazarse dentro de un contenedor y al reabrir',async()=>{
  const a=mount(local);a.mod.view();await tick();
  a.window.innerWidth=420;
  let modeTop=220,categoryTop=520,jumps=0;
  const classes=new Set(),props=new Map();
  const toggle={innerHTML:'',setAttribute:()=>{},focus:()=>{}};
  const sidebar={scrollIntoView:()=>jumps++,querySelector:()=>null};
  const modeSlot={getBoundingClientRect:()=>({top:modeTop,left:14,width:392})};
  const nav={getBoundingClientRect:()=>({height:61})};
  const categorySlot={getBoundingClientRect:()=>({top:categoryTop,left:14,width:104})};
  const root={
   classList:{add:n=>classes.add(n),remove:n=>classes.delete(n),contains:n=>classes.has(n),
    toggle:(n,on)=>on?classes.add(n):classes.delete(n)},
   style:{setProperty:(n,v)=>props.set(n,v)},
   querySelectorAll:()=>[],
   querySelector:s=>({'.gcm-mode-slot':modeSlot,'.gcm-mode-nav':nav,'.gcm-category-slot':categorySlot,
    '.gcm-category-toggle':toggle,'.gcm-category-nav':sidebar}[s]||null)
  };
  a.setNavRoot(root);
  const inner={contains:n=>n===root};
  const scroll=()=>a.events.get('scroll')({target:inner});
  scroll();
  assert.equal(classes.has('is-category-mode-pinned'),false);
  assert.equal(classes.has('is-category-nav-pinned'),false);
  modeTop=-750;categoryTop=-450;scroll();
  assert.equal(classes.has('is-category-mode-pinned'),true);
  assert.equal(classes.has('is-category-nav-pinned'),true);
  assert.equal(props.get('--gcm-mode-left'),'14px');
  assert.equal(props.get('--gcm-category-width'),'104px');
  assert.equal(props.get('--gcm-ruler-top'),'134px');
  const click=async attr=>a.events.get('click')({target:{closest:s=>s==='.gcm-page'?root:s==='button'?{
   hasAttribute:n=>n===attr,setAttribute:()=>{}
  }:null}});
  await click('data-gcm-category-close');
  assert.equal(classes.has('is-category-nav-pinned'),false);
  assert.equal(classes.has('is-category-mode-pinned'),true);
  assert.match(a.mod.view(),/is-category-nav-collapsed/);
  await click('data-gcm-category-toggle');
  assert.equal(classes.has('is-category-nav-pinned'),true);
  assert.equal(jumps,0);
  assert.match(a.mod.view(),/is-category-nav-open/);
  assert.equal(a.calls.length,1);
  modeTop=220;categoryTop=520;scroll();
  assert.equal(classes.has('is-category-mode-pinned'),false);
  assert.equal(classes.has('is-category-nav-pinned'),false);
 });
}

test('Conteo: el contenedor de pestañas ya es sticky antes del frame que recalcula el anclaje',()=>{
 assert.match(css,/\.gcm-count-screen \.gcm-mode-slot\{\s*position:sticky;\s*top:var\(--gcm-mode-top/);
 assert.match(css,/\.gcm-count-screen \.gcm-mode-slot \.gcm-mode-nav\{position:relative;top:auto;/);
 assert.match(css,/\.gcm-count-screen\.is-category-mode-pinned \.gcm-mode-nav\{\s*position:fixed!important/);
});
