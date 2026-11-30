import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const src=readFileSync(new URL('../public/chat/wai/wai.js',import.meta.url),'utf8');
const definitions=src.slice(src.indexOf('function pendingOrderAlerts('),src.indexOf('function displayName('));
function fixture(){
 const host=()=>({hidden:true,children:[],replaceChildren(...nodes){this.children=nodes;}});
 const selection=[],messages=[];
 const ctx={chats:[],orderAlertHost:host(),readyOrderAlertHost:host(),humanAlertHost:host(),
  lastOrderAlerts:new Set(),lastReadyAlerts:new Set(),lastHumanAlerts:new Set(),orderAlertInitialized:false,
  orderAlertScope:'fake-local',localStorage:{getItem(){return '1';}},
  orderAudio:null,drawerKind:null,slug:'fake',appRoute:false,
  node:(tag,attrs,...children)=>({tag,attrs,children}),
  button:(label,fn)=>({label,fn}),
  openOrderBoard:id=>selection.push(id),window:{focus(){}},
  Notification:class{static permission='granted';constructor(title,options){messages.push({title,options});}close(){}}
 };
 vm.createContext(ctx);vm.runInContext(definitions,ctx);
 return {ctx,messages,selection};
}
const order=(estado,extra={})=>({id:'order-1',modalidad:'retiro',estado,creado_at:new Date().toISOString(),...extra});
const chat=(o,extra={})=>({id:'chat-1',cliente:'PRIVATE-NAME',pedidos:[o],...extra});
test('el aviso visible aparece al quedar listo un retiro confirmado; no depende del chat seleccionado',()=>{
 const {ctx,messages,selection}=fixture();
 ctx.chats=[chat(order('preparacion'))];ctx.updateOrderAlerts();
 assert.equal(ctx.readyOrderAlertHost.hidden,true);
 ctx.chats=[chat(order('listo'))];ctx.updateOrderAlerts();
 assert.equal(ctx.readyOrderAlertHost.hidden,false);
 assert.match(JSON.stringify(ctx.readyOrderAlertHost.children),/1 pedido listo para retirar/);
 assert.equal(messages.length,1);assert.match(messages[0].title,/listo para retirar/);
 assert.doesNotMatch(JSON.stringify(messages),/PRIVATE-NAME/);
 ctx.readyOrderAlertHost.children[1].fn();assert.deepEqual(selection,['ready']);
 ctx.updateOrderAlerts();assert.equal(messages.length,1);
 ctx.readyOrderAlertHost.hidden=true; // Simula una consulta fallida: el snapshot se conserva.
 ctx.updateOrderAlerts();assert.equal(ctx.readyOrderAlertHost.hidden,false);assert.equal(messages.length,1);
 ctx.chats=[chat(order('entregado'))];ctx.updateOrderAlerts();
 assert.equal(ctx.readyOrderAlertHost.hidden,true);
});
test('el retiro existente sigue visible al ingresar, sin notificarlo como nuevo',()=>{
 const {ctx,messages}=fixture();ctx.chats=[chat(order('listo'))];ctx.updateOrderAlerts();
 assert.equal(ctx.readyOrderAlertHost.hidden,false);assert.equal(messages.length,0);
});
test('no alerta entregados, vencidos, finalizados ni delivery; pedidos nuevos conservan el aviso original',()=>{
 const {ctx,messages}=fixture();ctx.chats=[
 chat(order('listo',{modalidad:'delivery'})),
 chat(order('en_camino')),
 chat(order('listo',{creado_at:new Date(Date.now()-5*3600000).toISOString()})),
 chat(order('entregado',{atencion_finalizada_at:new Date().toISOString()})),
 chat(order('listo'),{cerrado_at:new Date().toISOString()}),
 {id:'pending',pedido_pendiente:true,modalidad_detectada:'retiro',ficha:{estado:'pendiente'},pedidos:[]}
 ];
 ctx.updateOrderAlerts();assert.equal(ctx.readyOrderAlertHost.hidden,true);assert.equal(ctx.orderAlertHost.hidden,false);
 assert.equal(messages.length,1);assert.match(messages[0].title,/para confirmar/);
});


test('un pedido listo con la atención del cliente cerrada sigue a la vista hasta finalizarlo',()=>{
 const {ctx}=fixture();ctx.chats=[chat(order('listo',{atencion_finalizada_at:new Date().toISOString()}))];
 ctx.updateOrderAlerts();assert.equal(ctx.readyOrderAlertHost.hidden,false);
});
