import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const js=readFileSync('public/stock/gestlok-creator-home.js','utf8');
const source=js.slice(js.indexOf('function hqIncomingView(){'),js.indexOf('function hqExecutiveInbox(){'));
test('HQ conserva entregas de sectores, evidencia y bloqueo sin lanzar IA',()=>{
 const tasks=[{id:'m',agent:'lider',status:'pendiente',auto_enabled:true},{id:'a',agent:'soporte',status:'pendiente',parent_task_id:'m'},{id:'b',agent:'testing',status:'pendiente',parent_task_id:'m'},{id:'c',agent:'marketing',status:'cancelada',parent_task_id:'m'}];
 const context={hqLoaded:true,hqRunsLoaded:true,hqOperationalTasks:()=>tasks,hqRuns:[{task_id:'a',state:'review',result:'<incidencia>'},{task_id:'c',state:'review',result:'cancelado'}],hqQuota:()=>({remaining:0}),hqSupport:null,HQ_PEOPLE:{soporte:{name:'Facundo'}},esc:s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')};
 vm.createContext(context);vm.runInContext(source,context);
 let html=context.hqIncomingView();assert.match(html,/cuota interna agotada/);assert.match(html,/Facundo · Informe recibido · sin validar/);assert.match(html,/&lt;incidencia&gt;/);assert.match(html,/No es una conclusión de Alex/);assert.doesNotMatch(html,/cancelado/);
 context.hqQuota=()=>({remaining:20});html=context.hqIncomingView();assert.match(html,/1 sectores sin finalizar/);
 context.hqRuns.push({task_id:'m',state:'review'});assert.doesNotMatch(context.hqIncomingView(),/Facundo · Informe recibido/);
 context.hqLoaded=false;assert.equal(context.hqIncomingView(),'');
});
