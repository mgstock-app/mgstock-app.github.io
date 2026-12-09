import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const src=readFileSync('public/stock/app.js','utf8');
function setup(local='torcuato',tenant='mg'){
 const S={me:{tenant_id:tenant},local,loaded:{h:true,c:true,f:true},histOpen:{'reg':true,'stock-local-open':true},histPer:'todo',histHoja:'h',allFab:[]};
 let today='2026-12-09';
 const context=vm.createContext({S,MI_GUSTO_TENANT:'mg',miGustoStockLocal:()=>({id:'h'}),stockLocalHoyAR:()=>today,stockLocalEnVista:()=>tenant==='mg'&&['torcuato','munro'].includes(local),
  num:x=>x==null||x===''?null:Number(x),fmt:x=>x==null?'—':String(x),esc:String,round:x=>x,whoName:()=>local,
  hojaLabel:c=>c.nombreHoja||'Conteo',horaCorta:()=> '23:15',plural:(n,s,p)=>n+' '+(n===1?s:p),norm:x=>String(x||'').toLowerCase(),
  stockLocalPuedeEditarCierre:()=>false,stockLocalCierreHoy:()=>null,localNombre:()=>local,enPeriodo:()=>true});
 for(const [a,b] of [['function stockLocalDiaNoProgramado(','const stockLocalCierreHoy'],['function histEnPeriodo(','function histList('],['function stockLocalTurnoActualHistorial(','/* Mi Gusto: corregir'],['function histCardF(','function histCard(']]) vm.runInContext(src.slice(src.indexOf(a),src.indexOf(b)),context);
 return {c:context,S,setToday:v=>{today=v}};
}
const record=(dia,filas)=>({id:'reg',tipo:'fabrica',hoja:'h',nombreHoja:'Stock Local',fechaOperativa:dia,fecha:Date.parse(dia+'T23:00:00Z'),turnoCerrado:true,filas});
const positive={nombre:'Jamón',local:2,fabrica:null,total:2,sin:false};
const zero={nombre:'Queso',local:0,fabrica:null,total:0,sin:true};
const blank={nombre:'Salsa',local:null,fabrica:null,total:0,sin:false};
for(const local of ['munro','torcuato'])test('Stock Local '+local+' distingue no programado, sin cargar y cero real',()=>{
 const {c,S,setToday}=setup(local);
 let html=c.histCardF(record('2026-12-08',[positive,zero,blank]),'');
 assert.match(html,/1 con stock local/);assert.match(html,/1 sin stock/);assert.match(html,/1 sin cargar/);assert.match(html,/Ingreso sin cargar/);
 assert.match(html,/<span>—<\/span><span>—<\/span><span><b>—<\/b>/);
 assert.doesNotMatch(html,/Sin conteo programado/);
 for(const date of ['2026-12-05','2026-12-07']){
  html=c.histCardF(record(date,[blank]),'');
  assert.match(html,/Sin conteo programado/);assert.doesNotMatch(html,/pill crit/);
  html=c.histCardF(record(date,[positive]),'');
  assert.match(html,/Registro guardado/);assert.match(html,/1 con stock local/);
  setToday(date);assert.match(c.stockLocalDiaAviso(),/Sin conteo programado/);
 }
 setToday('2026-12-09');assert.equal(c.stockLocalDiaAviso(),'');
 assert.match(c.histCardF(record('2026-12-08',[blank]),''),/Sin cargar/);
 assert.match(c.histCardF(record('2026-12-08',[zero]),''),/1 sin stock/);
 S.allFab=[{...blank,hoja:'h'}];html=c.stockLocalTurnoActualHistorial();
 assert.match(html,/09\/12 · Sin cargar/);assert.doesNotMatch(html,/<b>0<\/b>/);
 const r=record('2026-12-08',[positive]);r.fecha=Date.parse('2026-12-09T03:50:00Z');
 assert.equal(c.histEnPeriodo(r,'ayer'),true);assert.equal(c.histEnPeriodo(r,'hoy'),false);
});
test('no aplica a otras empresas ni hojas de fábrica',()=>{
 const {c}=setup('torcuato','otra');
 assert.doesNotMatch(c.histCardF(record('2026-12-07',[positive]),''),/Sin conteo programado|con stock local/);
 assert.equal(c.stockLocalDiaAviso(),'');
 const m=setup().c;
 assert.equal(m.stockLocalRegistro({tipo:'fabrica',nombreHoja:'Conteo Fábrica'}),false);
});
