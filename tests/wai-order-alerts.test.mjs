import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const s=readFileSync('public/chat/wai/wai.js','utf8');
const context=()=>{
 const el=(tag,a={},...children)=>({tag,...a,children,replaceChildren(...c){this.children=c;}});
 const ctx={node:el,button:el,orderAlertHost:el('section'),readyOrderAlertHost:el('section'),humanAlertHost:el('section'),lastHumanAlerts:new Set(),lastOrderAlerts:new Set(),lastReadyAlerts:new Set(),orderAlertInitialized:false,
  orderAlertScope:'local1',localStorage:{getItem:()=> '1'},chats:[],drawerKind:'',selection(){},ringOrderAlert(){},desktopOrderAlert(){}};
 vm.createContext(ctx);vm.runInContext(s.slice(s.indexOf('function pendingOrderAlerts('),s.indexOf('function displayName(')),ctx);
 let rings=0,pushes=[];ctx.ringOrderAlert=()=>rings++;ctx.desktopOrderAlert=n=>pushes.push(n);
 return {ctx,rings:()=>rings,pushes};
};
test('avisos: solo pedidos completos, por ciclo, persistentes hasta que dejan de estar pendientes',()=>{
 const {ctx,rings,pushes}=context(),ready={id:'a',ciclo_activo:'c1',pedido_pendiente:true,modalidad_detectada:'retiro',ficha:{estado:'pendiente'}};
 ctx.chats=[ready,{...ready,id:'b',ficha:{estado:'completando'}},{...ready,id:'c',cerrado_at:'2026-11-28'},{...ready,id:'d',pedidos_habilitados:false}];
 ctx.updateOrderAlerts();assert.equal(ctx.orderAlertHost.hidden,false);assert.deepEqual(pushes,[1]);assert.equal(rings(),1);
 ctx.updateOrderAlerts();assert.equal(rings(),1);
 ctx.chats=[{...ready,pedido_pendiente:false}];ctx.updateOrderAlerts();assert.equal(ctx.orderAlertHost.hidden,true);
 ctx.chats=[{...ready,ciclo_activo:'c2'}];ctx.updateOrderAlerts();assert.equal(rings(),2);
});
test('el cartel funciona aunque sonido y escritorio estén desactivados',()=>{
 const {ctx,rings}=context();ctx.localStorage.getItem=()=>null;
 ctx.chats=[{id:'a',pedido_pendiente:true,modalidad_detectada:'delivery'}];ctx.updateOrderAlerts();assert.equal(ctx.orderAlertHost.hidden,false);assert.equal(rings(),0);
 assert.match(s,/!document.hidden\|\|orderAlertsEnabled\(\)/);
});
test('timbre de PC: fuerte, repetido mientras haya pedidos sin confirmar y aviso que queda en pantalla',()=>{
 assert.match(s,/scheduleOrderRepeat\(pending\.length>0\|\|human\.length>0,fresh\.length>0\|\|freshHuman\.length>0\)/);
 assert.match(s,/orderRepeatUntil=Date\.now\(\)\+5\*60\*1000/);
 assert.match(s,/requireInteraction:keep/);
 const sw=readFileSync('public/wai/sw.js','utf8');assert.match(sw,/requireInteraction:true/);
 const {ctx,rings}=context();ctx.chats=[{id:'a',ciclo_activo:'c1',pedido_pendiente:true,modalidad_detectada:'retiro',ficha:{estado:'pendiente'}}];
 ctx.updateOrderAlerts();assert.equal(rings(),1); // sin temporizador en la prueba: no falla y suena una vez
});

test('cliente que pide atención humana: cartel, alarma y aviso de escritorio una sola vez por pedido de atención',()=>{
 const {ctx,rings,pushes}=context();
 ctx.chats=[{id:'h',ciclo_activo:'c9',atencion_pendiente:true}];ctx.updateOrderAlerts();
 assert.equal(ctx.humanAlertHost.hidden,false);assert.equal(rings(),1);assert.equal(pushes.length,1);
 ctx.updateOrderAlerts();assert.equal(rings(),1);
 ctx.chats=[{id:'h',ciclo_activo:'c9',atencion_pendiente:false}];ctx.updateOrderAlerts();assert.equal(ctx.humanAlertHost.hidden,true);
 assert.match(s,/o\.type='square'/);assert.match(s,/createDynamicsCompressor\(\)/);
});
