import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const src=readFileSync(new URL('../public/chat/wai/wai.js',import.meta.url),'utf8');
const ctx=vm.createContext({displayName:c=>c.alias||c.cliente});
vm.runInContext(src.slice(src.indexOf('function pendingOrderAlerts('),src.indexOf('function readyOrderAlerts('))+src.slice(src.indexOf('const BOARD_STATES='),src.indexOf('function resetOrderBoard(')),ctx);
const now=Date.now(),iso=n=>new Date(now+n).toISOString();
const pending=(i,extra={})=>({id:'chat'+i,cliente:'Cliente '+i,ciclo_activo:'aabbccdd-'+i,pedido_pendiente:true,pedido_solicitado_at:iso(i*1000-100000),ficha:{estado:'pendiente',modalidad:i%2?'retiro':'delivery',carrito:[{producto:'Empanada',cantidad:2}],total:8000},pedidos:[],...extra});
const entries=list=>ctx.orderBoardEntries(list,now);
const filter=(es,opts={})=>ctx.filterOrderBoard(es,{now,...opts});
test('30 pedidos simultáneos aparecen una sola vez, ordenados, sin perder el aislamiento de cada comanda',()=>{
 const es=entries(Array.from({length:30},(_,i)=>pending(i+1)).reverse());
 assert.equal(es.length,30);assert.equal(new Set(es.map(e=>e.key)).size,30);
 assert.equal(es[0].chat.id,'chat1');assert.equal(es[29].chat.id,'chat30');
 assert.equal(filter(es,{mode:'retiro'}).length,15);assert.equal(filter(es,{mode:'delivery'}).length,15);
 assert.equal(filter(es,{query:'Cliente 23'}).length,1);
});
test('excluye fichas incompletas, chats cerrados y pedidos desactivados; conserva los programados',()=>{
 const scheduled=pending(4);scheduled.ficha.programado_para=iso(3600000);
 const es=entries([pending(1,{ficha:{estado:'nombre',modalidad:'retiro'}}),pending(2,{cerrado_at:iso(0)}),pending(3,{pedidos_habilitados:false}),scheduled]);
 assert.equal(es.length,1);assert.equal(es[0].future,true);assert.equal(filter(es,{mode:'scheduled'}).length,1);
});
test('el pedido conserva su referencia al pasar de pendiente a preparación y luego a retiro o envío; muestra estado real del aviso',()=>{
 for(const i of [1,2]){
  const c=pending(i),before=entries([c])[0];
  const o={id:'order'+i,ciclo_id:c.ciclo_activo,estado:'preparacion',modalidad:c.ficha.modalidad,creado_at:iso(0),ficha:c.ficha};
  c.pedido_pendiente=false;c.pedidos=[o];
  let es=entries([c]);assert.equal(es.length,1);assert.equal(es[0].group,'preparation');assert.equal(es[0].code,before.code);
  o.estado=i===1?'listo':'en_camino';c.mensajes=[{direccion:'salida',evento:'pedido:'+o.id+':'+o.estado,estado:'pendiente'}];
  es=entries([c]);assert.equal(es.length,1);assert.equal(es[0].group,'ready');assert.equal(es[0].state,o.estado);assert.equal(es[0].notice.estado,'pendiente');
 }
});
test('historial, reclamos previos y estados terminales no son nuevas comandas activas',()=>{
 const c=pending(1);c.pedidos=[{id:'old',estado:'entregado',creado_at:iso(-5*3600000),modalidad:'retiro',ficha:{total:200},valoracion:'problema'}];
 const es=entries([c]);assert.equal(es.length,2);assert.equal(es[0].blocked,true);
 assert.equal(filter(es).length,1);assert.equal(filter(es,{period:'history'}).length,2);assert.equal(filter(es,{period:'history',state:'ready'}).length,1);
});
test('la acción utiliza el RPC del chat y el identificador de la comanda, y la bandeja no altera lecturas',()=>{
 const action=src.slice(src.indexOf('async function runBoardAction('),src.indexOf('function privateOrderSheet('));
 assert.match(action,/rpc\('wai_pedido',\{p_sucursal:local,p_hilo:chat,p_accion:action,p_pedido:entry\.order\?\.id\|\|null,p_evento:event\}\)/);
 assert.match(src,/drawerKind\|\|boardOpen\|\|!sessionLocal/);
 assert.match(action,/await refreshPromise/);
});
