import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const ui=readFileSync('public/chat/wai/wai.js','utf8');
const sql=readFileSync('entornos/sql/wai-atencion-promos-locales.sql','utf8');
test('WAI respeta la disponibilidad del listado emitida por el servidor, incluidas bandejas vacías',()=>{
 assert.match(ui,/orderBoardButton\.hidden=b\?\.listado_pedidos_habilitado===false/);
 assert.match(ui,/if\(orderBoardButton\.hidden&&boardOpen\)closeOrderBoard\(false\)/);
 assert.match(sql,/return resultado\|\|jsonb_build_object\('listado_pedidos_habilitado',gestlok_chat_private\.wai_pedidos_internos\(p_sucursal\)\)/);
 const opened=[];
 const ctx=vm.createContext({orderBoard:{},workspace:{},orderBoardButton:{hidden:true},chats:[],pendingOrderAlerts:()=>[{id:'programado'}],readyOrderAlerts:()=>[{id:'retiro'}],selection:id=>opened.push(id)});
 vm.runInContext(ui.slice(ui.indexOf('function openOrderBoard('),ui.indexOf('function closeOrderBoard(')),ctx);
 ctx.openOrderBoard();ctx.openOrderBoard('pending');ctx.openOrderBoard('ready');
 assert.deepEqual(opened,['programado','retiro']);
});
test('Consultas de promociones antes de derivar; retorno manual solo confirmado y sin reclamos',()=>{
 assert.match(sql,/wai_promociones_opciones\(paginas,m\.texto\)/);
 assert.match(sql,/promo\|promos\|promocion\|promociones/);
 assert.match(sql,/new\.direccion='salida' and new\.estado='aceptado'/);
 assert.match(sql,/m\.creado_por is not null and m\.evento ~ '\^\[a-f0-9-\]\{36\}\$'/);
 assert.match(sql,/o\.valoracion='problema' and o\.resuelto_at is null/);
 assert.match(sql,/wai_migusto_enlace\(s\) is not null and gestlok_chat_private\.wai_link_pedido_activo\(s\)/);
 for(const file of ['public/wai/index.html','public/chat/wai/index.html','public/chat/wai/prueba/index.html','public/gestlok-wai-mi-gusto-munro/index.html','public/gestlok-wai-mi-gusto-torcuato/index.html']) assert.match(readFileSync(file,'utf8'),/wai\.js\?v=20261216-publicidad-estado2-atencion-promos/);
});
