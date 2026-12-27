import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const stock=readFileSync(new URL('../public/stock/app.js',import.meta.url),'utf8');
const conteo=readFileSync(new URL('../public/stock/mi-gusto-conteo.js',import.meta.url),'utf8');
const classes=()=>{const s=new Set();return {toggle(k,v){v?s.add(k):s.delete(k);},contains:k=>s.has(k)};};
const visible=el=>!el.classList.contains('gl-product-search-hidden');
const badge=()=>({textContent:''});
const stockRow=(name,block,qty,category)=>({dataset:{glStockSearchName:name,glStockSearchBlock:String(block),glStockSearchCategory:category},classList:classes(),qty});
test('Stock Local: coincidencias de producto y categoría sin tilde, elementos plegados, sin coincidencias y limpiar en ambos locales',()=>{
 const i=stock.indexOf('function applyStockLocalSearch('),end=stock.indexOf('function stockLocalSearchBar()',i);
 const norm=stock.slice(stock.indexOf('const norm ='),stock.indexOf('\n',stock.indexOf('const norm =')));
 const context=vm.createContext({});vm.runInContext(norm+'\n'+stock.slice(i,end)+'\nthis.search=applyStockLocalSearch;',context);
 for(const local of ['munro','torcuato']){
  const rows=[stockRow('Pan',1,10,'Panadería'),stockRow('Puré',1,3,'Panadería'),stockRow('Jugo de pera',2,7,'Bebidas'),stockRow('Manteca de ajo',2,4,'Bebidas')];
  const headings=[1,2].map(n=>({dataset:{bloque:String(n)},classList:classes(),querySelector(){return this.badge;},badge:badge()}));
  const table={classList:classes(),querySelectorAll(sel){return sel.includes('name')?rows:headings;}};
  const status=badge(),root={querySelector:s=>s.includes('table')?table:status};
  context.search(root,'p');assert.deepEqual(rows.filter(visible).map(x=>x.dataset.glStockSearchName),['Pan','Puré','Jugo de pera'],local);
  assert.deepEqual(headings.map(visible),[true,true]);assert.equal(table.classList.contains('gl-stock-search-active'),true);
  context.search(root,'  PURE ');assert.deepEqual(rows.filter(visible).map(x=>x.dataset.glStockSearchName),['Puré']);
  context.search(root,'  AJO ');assert.deepEqual(rows.filter(visible).map(x=>x.dataset.glStockSearchName),['Manteca de ajo']);
  assert.deepEqual(headings.map(visible),[false,true]);
  context.search(root,'BIDAS');assert.deepEqual(rows.filter(visible).map(x=>x.dataset.glStockSearchName),['Jugo de pera','Manteca de ajo']);
  assert.deepEqual(headings.map(visible),[false,true]);
  context.search(root,'zzzz');assert.equal(rows.filter(visible).length,0);assert.match(status.textContent,/No encontramos/);
  context.search(root,'');assert.equal(rows.filter(visible).length,4);assert.deepEqual(rows.map(x=>x.qty),[10,3,7,4]);assert.equal(table.classList.contains('gl-stock-search-active'),false);
 }
});
const product=(name,qty)=>({classList:classes(),qty,querySelector(){return {textContent:name};},name});
const section=(name,rows,open=false)=>({dataset:{gcmSection:name},classList:classes(),open,rows,badge:badge(),querySelectorAll(){return rows;},querySelector(){return this.badge;}});
test('Conteo: categoría completa y nombre parcial, conserva filas, cantidades y plegado',()=>{
 const start=conteo.indexOf('const searchText='),end=conteo.indexOf('function categorySidebar(',start);
 for(const local of ['munro','torcuato']){
  const context=vm.createContext({productQuery:'',opened:new Set(['EMPANADAS']),queueActiveCategoryUpdate(){}});vm.runInContext(conteo.slice(start,end)+'\nthis.search=applySearch;',context);
  const sections=[section('EMPANADAS',[product('Manteca de ajo',11),product('Matambre a la pizza',6)],true),section('PIZZAS',[product('Muzzarella',3),product('Fugazzeta',4)]),section('BEBIDAS',[product('Agua',8)])];
  const buttons=sections.map(x=>({dataset:{gcmNavSection:x.dataset.gcmSection},classList:classes(),badge:badge(),querySelector(){return this.badge;}}));
  const field={value:''},status=badge();const root={classList:classes(),matches:()=>true,querySelector(s){return s==='#gcm-product-search'?field:status;},querySelectorAll(s){return s.includes('section]')?buttons:sections;}};
  field.value='PIZZA';context.search(root);
  assert.deepEqual(sections.map(visible),[true,true,false],local);
  assert.deepEqual(sections[0].rows.map(visible),[false,true]);assert.deepEqual(sections[1].rows.map(visible),[true,true]);
  assert.deepEqual(buttons.map(visible),[true,true,false]);assert.equal(sections[1].open,true);assert.match(status.textContent,/3 productos/);
  field.value='AJO';context.search(root);assert.deepEqual(sections[0].rows.map(visible),[true,false]);
  field.value='ZZAS';context.search(root);assert.deepEqual(sections.map(visible),[false,true,false]);
  field.value='zzzz';context.search(root);assert.equal(sections.filter(visible).length,0);assert.match(status.textContent,/No encontramos/);
  field.value='';context.search(root);assert.deepEqual(sections.map(visible),[true,true,true]);assert.deepEqual(sections.map(x=>x.open),[true,false,false]);
  assert.deepEqual(sections.flatMap(x=>x.rows.map(r=>r.qty)),[11,6,3,4,8]);
 }
});

test('Conteo ubica el buscador inmediatamente debajo de Mostrar Decomiso, antes de la planilla',()=>{
 const view=conteo.slice(conteo.indexOf('function view(){'),conteo.indexOf('function schedule('));
 assert.ok(view.indexOf('id="gcm-decomiso-toggle"')<view.indexOf('conteoSearchBar()'));
 assert.ok(view.indexOf('conteoSearchBar()')<view.indexOf('class="gcm-count-layout"'));
});
