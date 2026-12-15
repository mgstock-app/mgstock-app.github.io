import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(p,'utf8');
const sql=read('entornos/sql/wai-franquicia-modelo-compartido.sql');
const links=read('entornos/sql/wai-enlaces-opcionales-por-sucursal.sql');
const js=read('public/chat/wai/wai.js');
test('La franquicia usa una fuente por raíz, sin mezclar locales ni empresas',()=>{
 assert.match(sql,/m\.raiz=gestlok_chat_private\.wai_raiz_empresa\(l\.tenant_id\)/);
 assert.match(sql,/f\.tenant_id=m\.raiz/);
 assert.match(sql,/config-'cierres'/);
 assert.match(sql,/wai_franquicia_fuente\(x\.id\)=f\.id/);
 assert.match(sql,/precio=p\.precio,activo=p\.activo,orden=p\.orden/);
 assert.doesNotMatch(sql,/set\s+disponible\s*=/);
 assert.match(sql,/Los precios de la franquicia solo se cambian para toda la empresa/);
 const sync=sql.slice(sql.indexOf('create or replace function gestlok_chat_private.wai_franquicia_sync('),sql.indexOf('-- Las nuevas imágenes'));
 assert.doesNotMatch(sync,/update gestlok_chat_private\.(wai_enlaces_pedidos|wai_canal_config|wai_sesiones|whatsapp_premium_habilitaciones)/);
 assert.match(js,/Local modelo · respuestas compartidas/);
 assert.match(js,/data\.franquicia\?\.modelo\)scope\.value='empresa'/);
});
test('Los menús verifican la disponibilidad de enlaces del local y bloquean un voto anterior',()=>{
 assert.match(links,/e\.sucursal_id=s and e\.url/);
 assert.match(links,/c\.sucursal_id=s and c\.url<>''/);
 assert.match(links,/wai_link_resena_activo\(s\) is not null/);
 assert.match(links,/not in \('pedido','programar_si'\)/);
 assert.match(links,/wai_filtrar_enlaces\(p\.sucursal_id,opciones\)/);
 assert.match(links,/p_opcion in \('pedido','programar_si'\) and not gestlok_chat_private\.wai_link_pedido_activo/);
 assert.match(links,/wai_link_resena_activo\(p\.sucursal_id\) is distinct from o\.resena_enlace/);
});
