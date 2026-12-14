import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { releaseAudience,TENANTS } from '../scripts/pwa-release-scope.mjs';

const read=p=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');
const sql=read('supabase/migrations/20261116174600_mi_gusto_conteo_conciliar_manana_noche.sql');
const morning=read('public/stock/mi-gusto-conteo-morning.js');
const main=read('public/stock/mi-gusto-conteo.js');
const css=read('app/mi-gusto-conteo.css');
const runtime=read('components/stock-runtime.tsx');

for(const local of ['munro','torcuato']){
 test(local+': compara noche de D-1 y mañana de D con validaciones en el servidor',()=>{
  const prefix='gestlok_'+local+'_conteo',priv=prefix+'_private';
  assert.ok(sql.includes('create or replace function public.'+prefix+'_compare_morning(p_day date)'));
  assert.ok(sql.includes('create or replace function public.'+prefix+'_ack_morning('));
  assert.ok(sql.includes('create or replace function public.'+prefix+'_finalize(p_day date,p_shift text)'));
  assert.ok(sql.includes('perform '+priv+'.require_access(true,false)'));
  assert.ok(sql.includes('left join '+priv+'.shifts b'));
  assert.ok(sql.includes('on b.day=p_day-1'));
  assert.ok(sql.includes("and m.shift='manana_entrada'"));
  assert.ok(sql.includes("where x.night_total<>x.morning_total and not x.acknowledged"));
  assert.ok(sql.includes('create table if not exists '+priv+'.morning_reconciliations'));
  assert.ok(sql.includes('alter table '+priv+'.morning_reconciliations enable row level security'));
  assert.ok(sql.includes('revoke all on '+priv+'.morning_reconciliations from public,anon,authenticated'));
  assert.ok(sql.includes('night_updated_at'));
  assert.ok(sql.includes('acknowledged_by uuid not null'));
  assert.ok(sql.includes('create or replace function '+priv+'.reject_morning_consumption()'));
  assert.ok(sql.includes('before insert or update on '+priv+'.shifts'));
  assert.ok(sql.includes('revoke all on function public.'+prefix+'_ack_morning'));
  assert.ok(sql.includes('grant execute on function public.'+prefix+'_ack_morning'));
  assert.ok(sql.includes("coalesce((v.x->>'qty')::bigint,0)"));
 });
}
test('Excepción 14/11 Munro: no altera el turno real, pero sirve como noche anterior del 15/11',()=>{
 assert.match(sql,/local/i); // aislamiento por esquemas
 assert.match(sql,/p_day=date '2026-11-15'/);
 assert.match(sql,/then 'manana_entrada' else 'noche_salida'/);
 assert.match(sql,/p_day-1/);
 assert.doesNotMatch(sql,/update .*shifts set shift=/);
});
test('Los turnos de entrada no tienen Consumos pero las salidas siguen intactas',()=>{
 assert.match(main,/isEntry\(shift\)\?'':extraTable\('consumption'/);
 assert.match(main,/isEntry\(shift\)\?'':'<button type="button" data-gcm-nav-extras="consumption"/);
 assert.match(main,/if\(kind==='consumption'&&isEntry\(shift\)\)return/);
 assert.match(main,/isEntry\(rec.shift\)\?'':/);
 assert.match(main,/if\(hasConsumption\)write\(consumption\.length\+' ESPACIOS DE CONSUMO'/);
});
test('Se resaltan productos en rojo y se priorizan empanadas y pizzas',()=>{
 assert.match(main,/data-gcm-morning-row/);
 assert.match(main,/gcm-morning-difference/);
 assert.match(css,/\.gcm-count-data-table tbody tr\.gcm-morning-difference/);
 assert.match(css,/\.gcm-morning-item\.is-confirmed/);
 assert.match(main,/\/EMPANADA\/i\.test\(a\)/);
 assert.match(main,/\/PIZZA\/i\.test\(a\)/);
 assert.match(main,/if\(currentShift==='manana_entrada'\)/);
 assert.match(main,/await verifyTurnSaved\(true\)/);
 assert.match(main,/await morning\(\)\?\.load\(morningCtx\(\),false\)/);
 assert.match(runtime,/mi-gusto-conteo-morning\.js\?rev=recuperar-noche-20261117/);
 assert.ok(runtime.indexOf('mi-gusto-conteo-morning.js?rev')<runtime.indexOf('mi-gusto-conteo.js?rev'),'orden de carga');
 assert.doesNotThrow(()=>new vm.Script(main));
 assert.doesNotThrow(()=>new vm.Script(morning));
});
function makeHarness(){
 const events=new Map(),calls=[];
 const win={confirm:()=>true},doc={addEventListener:(name,fn)=>events.set(name,fn),querySelector:()=>null};
 vm.runInNewContext(morning,{window:win,document:doc,Date,setTimeout,clearTimeout,console});
 let ack=false;
 const row=()=>({id:'pizza',section:'PIZZAS',name:'Pizza GR',
  night_total:20,morning_total:18,difference:-2,acknowledged:ack,night_updated_at:'2026-11-15T23:00:00Z'});
 const ctx={local:'munro',day:'2026-11-16',editable:true,toast:()=>{},render:()=>{},
 rpc:async(name,args)=>{
  calls.push({name,args});
  if(name==='gestlok_munro_conteo_compare_morning')return {baseline_ready:true,previous_day:'2026-11-15',rows:[row()]};
  if(name==='gestlok_munro_conteo_ack_morning'){ack=args.p_confirm;return {ok:true};}
  throw Error('Unexpected RPC '+name);
 }};
 return {mod:win.GestLokConteoMorning,ctx,events,calls,ack:()=>ack};
}
test('Diferencia visible + checkbox OK; al confirmar se guarda y libera el pendiente',async()=>{
 const h=makeHarness();
 const data=await h.mod.load(h.ctx,false);
 assert.equal(data.rows.length,1);
 assert.equal(h.mod.ready(),false);
 assert.equal(h.mod.pending().length,1);
 assert.match(h.mod.panel(),/Pizza GR/);
 assert.match(h.mod.panel(),/Diferencia/);
 assert.match(h.mod.panel(),/data-gcm-morning-ok="pizza"/);
 assert.match(h.mod.panel(),/20/);
 assert.match(h.mod.panel(),/18/);
 const input={dataset:{gcmMorningOk:'pizza'},checked:true,closest:s=>s==='[data-gcm-morning-ok]'?input:s==='.gcm-count-screen'?{}:null};
 h.events.get('change')({target:input,preventDefault(){},stopImmediatePropagation(){}});
 for(let i=0;i<4;i++)await new Promise(resolve=>setImmediate(resolve));
 assert.equal(h.ack(),true);
 assert.equal(h.mod.ready(),true);
 assert.equal(h.mod.pending().length,0);
 assert.ok(h.calls.some(c=>c.name==='gestlok_munro_conteo_ack_morning'&&c.args.p_product==='pizza'&&c.args.p_confirm===true));
});
test('Primer día sin historial de Noche: inicializa; cuando ya existían noches el cierre exige D-1',async()=>{
 const h=makeHarness();
 const first={...h.ctx,rpc:async()=>({baseline_ready:false,first_day:true,previous_day:'2026-11-15',rows:[]})};
 await h.mod.load(first,false);
 assert.equal(h.mod.ready(),true,'primer día nuevo no debe quedar bloqueado');
 assert.match(h.mod.panel(),/Primer día de Conteo/);
 const missing={...h.ctx,local:'torcuato',rpc:async()=>({baseline_ready:false,first_day:false,rows:[]})};
 await h.mod.load(missing,false);
 assert.equal(h.mod.ready(),false);
 assert.match(h.mod.panel(),/Falta cerrar Noche salida/);
 assert.match(sql,/first_day boolean/);
 assert.match(sql,/if p_shift='manana_entrada' and baseline_ready then/);
});
test('Al cambiar de local no reutiliza las diferencias de Munro en Torcuato',async()=>{
 const h=makeHarness();await h.mod.load(h.ctx,false);
 assert.equal(h.mod.pending().length,1);
 const other={...h.ctx,local:'torcuato'};
 h.mod.connect(other);
 assert.equal(h.mod.pending().length,0);
 assert.match(h.mod.panel(),/Verificá los totales/);
});

test('PWA: cachear el controlador nocturno solo avisa a Mi Gusto, no a otras empresas',()=>{
 const older="const SHELL = ['/', '/stock/mi-gusto-conteo.js'].map(path => BASE + path);";
 const updated="const SHELL = ['/', '/stock/mi-gusto-conteo-morning.js', '/stock/mi-gusto-conteo.js'].map(path => BASE + path);";
 const patch='@@ -1 +1 @@\n-'+older+'\n+'+updated+'\n';
 assert.deepEqual(releaseAudience(['scripts/sw-template.js'],{'scripts/sw-template.js':patch}),[TENANTS.miGusto]);
 assert.deepEqual(releaseAudience(['scripts/sw-template.js'],{'scripts/sw-template.js':'@@\n-console.log(1)\n+console.log(2)'}),['*']);
});

test('Noche pendiente: botón accesible arriba y en comparación, solo cuando el servidor la requiere',async()=>{
 const h=makeHarness();
 const missing={...h.ctx,day:'2026-11-17',rpc:async()=>({
  baseline_ready:false,first_day:false,previous_day:'2026-11-16',rows:[]
 })};
 await h.mod.load(missing,false);
 assert.equal(h.mod.previousNightPending(),true);
 assert.match(h.mod.recoveryPanel(),/Noche · salida del 16\/11\/2026/);
 assert.match(h.mod.recoveryPanel(),/data-gcm-open-pending-night/);
 assert.match(h.mod.panel(),/data-gcm-open-pending-night/);
 assert.match(main,/data-gcm-recovery-holder/);
 assert.match(main,/await verifyTurnSaved\(\)/);
 assert.match(main,/comparison\.baseline_ready\|\|comparison\.first_day/);
 assert.match(main,/previous\.counts\.find\(r=>r\.shift==='noche_salida'\)\?\.status==='finalizado'/);
 assert.match(main,/shift='noche_salida'/);
 assert.match(main,/autoResumeTurn=false;recoveringFromDay=originalDay;day=previousDay/);
 assert.match(css,/\.gcm-recover-night button/);
 await h.mod.load({...h.ctx,rpc:async()=>({
  baseline_ready:true,first_day:false,previous_day:'2026-11-15',rows:[]
 })},false);
 assert.equal(h.mod.previousNightPending(),false);
 assert.equal(h.mod.recoveryPanel(),'');
});

for(const local of ['munro','torcuato']){
 test(local+': cada OK guardado baja al grupo verificado, los pendientes mantienen la prioridad',async()=>{
  const events=new Map(),win={confirm:()=>true};
  const document={addEventListener:(name,fn)=>events.set(name,fn),querySelector:()=>null};
  vm.runInNewContext(morning,{window:win,document,Date,setTimeout,clearTimeout,console});
  const products=[
   {id:'emp',section:'EMPANADAS',acknowledged:false},
   {id:'pizza',section:'PIZZAS',acknowledged:true},
   {id:'ajo',section:'SALSAS',acknowledged:false},
   {id:'pink',section:'HELADOS',acknowledged:true},
   {id:'franui',section:'HELADOS',acknowledged:false},
   {id:'match',section:'HELADOS',acknowledged:false,difference:0}
  ].map(p=>({difference:1,night_total:10,morning_total:11,night_updated_at:'2026-12-13T23:00:00Z',name:p.id,...p}));
  const original=products.map(p=>p.id);
  let reject=false;
  const rpc=async(name,args)=>{
   if(name.endsWith('_compare_morning'))return {baseline_ready:true,previous_day:'2026-12-13',rows:products.map(p=>({...p}))};
   assert.ok(name.endsWith('_ack_morning'));
   if(reject)throw Error('No se pudo guardar');
   products.find(p=>p.id===args.p_product).acknowledged=args.p_confirm;
   return {ok:true,acknowledged:args.p_confirm};
  };
  const mod=win.GestLokConteoMorning;
  await mod.load({local,day:'2026-12-14',editable:true,rpc},false);
  const rendered=()=>Array.from(mod.panel().matchAll(/data-gcm-morning-ok="([^"]+)"/g),m=>m[1]);
  const toggle=async(id,checked)=>{
   const input={dataset:{gcmMorningOk:id},checked,closest:s=>s==='[data-gcm-morning-ok]'?input:s==='.gcm-count-screen'?{}:null};
   events.get('change')({target:input,preventDefault(){},stopImmediatePropagation(){}});
   for(let i=0;i<4;i++)await new Promise(resolve=>setImmediate(resolve));
   return input;
  };
  assert.deepEqual(rendered(),['emp','ajo','franui','pizza','pink']);
  assert.equal(mod.pending().length,3);
  win.confirm=()=>false;
  assert.equal((await toggle('ajo',true)).checked,false,'cancelar no verifica ni mueve');
  assert.deepEqual(rendered(),['emp','ajo','franui','pizza','pink']);
  win.confirm=()=>true;reject=true;
  assert.equal((await toggle('emp',true)).checked,false,'error de guardado no verifica');
  assert.equal(mod.pending().length,3);
  reject=false;
  await toggle('emp',true);
  assert.deepEqual(rendered(),['ajo','franui','emp','pizza','pink']);
  assert.equal(mod.pending().length,2);
  await toggle('franui',true);
  assert.deepEqual(rendered(),['ajo','emp','pizza','pink','franui']);
  await toggle('ajo',true);
  assert.equal(mod.ready(),true);
  assert.deepEqual(rendered(),['emp','pizza','ajo','pink','franui']);
  await toggle('pink',false);
  assert.equal(mod.ready(),false);
  assert.deepEqual(rendered(),['pink','emp','pizza','ajo','franui']);
  assert.deepEqual(products.map(p=>p.id),original,'no reordena los datos fuente');
 });
}

test('La lista conserva su scroll y enfoca un pendiente sin desplazar la pantalla',()=>{
 const win={},doc={addEventListener(){},activeElement:null};
 vm.runInNewContext(morning,{window:win,document:doc,Date,setTimeout,clearTimeout,console});
 const {updatePanel}=win.GestLokConteoMorning._test;
 const input=(id,checked=false)=>({dataset:{gcmMorningOk:id},checked,focus(options){this.focused=options;}});
 // Simula la lista desplazable de la tablet: 5 tarjetas de 100px, ventana de 200px.
 const makeList=(items,scrollTop=0)=>{
  const list={scrollTop,getBoundingClientRect:()=>({top:50}),contains:el=>items.includes(el)};
  const cards=items.map((el,index)=>({getBoundingClientRect:()=>({top:50+index*100-list.scrollTop,bottom:150+index*100-list.scrollTop}),
   querySelector:()=>el}));
  list.querySelectorAll=selector=>selector==='[data-gcm-morning-ok]'?items:cards.filter((_,i)=>!items[i].checked);
  return list;
 };
 let list=makeList([input('a'),input('b'),input('c'),input('d'),input('e',true)],150);
 doc.activeElement=list.querySelectorAll('[data-gcm-morning-ok]')[2];
 const next=[input('a'),input('b'),input('d'),input('c',true),input('e',true)];
 const holder={html:'old',get innerHTML(){return this.html;},set innerHTML(v){this.html=v;list=makeList(next);},
  querySelector:()=>list};
 updatePanel(holder,'new');
 assert.equal(list.scrollTop,150,'no vuelve a cero');
 assert.equal(next[1].focused?.preventScroll,true,'foco en un pendiente visible');
 assert.equal(next[3].focused,undefined,'no sigue al OK hacia abajo');
 list.scrollTop=290;
 next[1].checked=true;next[2].checked=true;doc.activeElement=null;
 // Solo queda el primer pendiente: acercarlo y no dejar únicamente verificados.
 updatePanel(holder,'newer');
 assert.equal(list.scrollTop,0);
 assert.match(css,/\.gcm-morning-items\{[^}]*overflow-anchor:none/);
});
