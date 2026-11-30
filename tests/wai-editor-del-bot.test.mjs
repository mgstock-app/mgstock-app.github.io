import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(p,'utf8');
const js=read('public/chat/wai/wai.js'),sql=read('entornos/sql/wai-editor-del-bot.sql'),qa=read('qa/wai/flujo-editor-del-bot.sql');
test('El Editor del bot cubre todos los menús, con texto y foto por botón',()=>{
 const ed=js.slice(js.indexOf('async function renderWaiAutogestion('),js.indexOf('async function renderWaiStatistics('));
 for(const key of ['inicio','continuar','regreso','cerrado'])assert.match(ed,new RegExp("menuEditor\\('"+key+"'"));
 assert.match(ed,/waiPhotoField\(local,o\.imagen_url,alive\)/);
 assert.match(ed,/maxlength:1000/);
 assert.match(ed,/Títulos de los pasos del pedido/);
 assert.match(js,/\['Bienvenida y menús',h=>void renderWaiAutogestion\(h\)\]/);
 assert.doesNotMatch(ed,/catalogo_texto/);
});
test('La base valida cada menú, guarda la foto solo del local y no ofrece «Ver productos y precios»',()=>{
 assert.match(sql,/md5\(pg_get_functiondef\(x\.f::regprocedure\)\)<>x\.h/);
 assert.match(sql,/wai_imagen_permitida\(s,u\)/);
 assert.match(sql,/between 2 and 6/);
 assert.doesNotMatch(sql.slice(sql.indexOf('wai_autog_menu_default'),sql.indexOf('wai_autog_menu(s uuid')),/catalogo_texto/);
 assert.match(sql,/opciones=gestlok_chat_private\.wai_autog_menu\(p\.sucursal_id,'continuar'\)->'opciones'/);
 assert.match(sql,/wai_encolar_boton\(p,'agente:'\|\|m\.id/);
 assert.match(sql,/volver\( atras\| al inicio\)\?/);
 assert.match(sql,/revoke all on function gestlok_chat_private\.wai_autog_menu_default/);
 assert.match(qa,/raise exception using errcode='ZX001'/);
 assert.match(qa,/Solo ejecutar en Prueba\/Testing/);
});
