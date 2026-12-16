import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const sql=readFileSync('entornos/sql/wai-franquicia-atencion-compartida.sql','utf8');
const ui=readFileSync('public/chat/wai/wai.js','utf8');
test('La configuración efectiva del asistente prioriza el local modelo',()=>{
 assert.match(sql,/c\.sucursal_id in \(p_sucursal,gestlok_chat_private\.wai_franquicia_fuente\(p_sucursal\)\)/);
 assert.match(sql,/order by \(c\.sucursal_id=coalesce\(gestlok_chat_private\.wai_franquicia_fuente\(p_sucursal\),p_sucursal\)\) desc/);
 assert.match(sql,/perform gestlok_chat_private\.wai_franquicia_editar\(p_sucursal\)/);
 assert.match(ui,/Asistente compartido/);
 assert.match(ui,/void renderOrderLinkSettings\(linkHost\);return/);
});
test('Plantilla compartida con enlace propio y edición exclusiva del modelo',()=>{
 assert.match(sql,/c\.sucursal_id=coalesce\(gestlok_chat_private\.wai_franquicia_fuente\(p_sucursal\),p_sucursal\)/);
 assert.match(sql,/perform gestlok_chat_private\.wai_franquicia_editar\(s\)/);
 assert.match(sql,/wai_mensaje_pedido_render\(p\.sucursal_id,gestlok_chat_private\.wai_migusto_enlace\(p\.sucursal_id\)\)/);
 assert.match(ui,/Mensaje compartido desde/);
 assert.match(ui,/Configuración guardada para toda la franquicia/);
 assert.doesNotMatch(sql,/\b(?:update|delete from|insert into) gestlok_chat_private\.(?:sucursales|wai_enlaces_pedidos|wai_canal_config|wai_publicidad_config|wai_pilotos)\b/i);
});
