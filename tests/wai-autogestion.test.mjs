import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(p,'utf8'),js=read('public/chat/wai/wai.js'),sql=read('entornos/sql/wai-autogestion.sql'),access=read('public/chat/access.js');
test('WAI separates daily tools from platform administrator configuration',()=>{
 const drawer=js.slice(js.indexOf('function openDrawer('),js.indexOf('async function renderWaiAutogestion('));
 assert.match(drawer,/const admin=portal\?\.administradora===true/);
 assert.match(drawer,/if\(admin\)tab\('Datos del local'/);
 assert.match(drawer,/if\(admin\)\{\s*tab\('Catálogo y promociones'[\s\S]*tab\('Estadísticas'[\s\S]*?\}/);
 assert.match(drawer,/const menu=tab\('Menú'/);
 assert.match(drawer,/tab\('Números excluidos'/);
 assert.match(drawer,/const sync=tab\('Sincronización y descarga'/);
 assert.match(drawer,/soloVinculacion:true/);
 assert.match(access,/if\(soloVinculacion\)\{[\s\S]*?'WhatsApp del local'[\s\S]*?return;/);
 assert.match(js,/administradora:portal\?\.administradora===true&&result\.administradora===true/);
});
test('Database enforces platform administrator authority on sensitive WAI operations',()=>{
 assert.match(sql,/not gestlok_chat_private\.es_creadora_chat\(\) or gestlok_chat_private\.wai_portal_nivel\(p_sucursal\) is distinct from 'configurar'/);
 for(const fn of ['wai_atencion_config','wai_carta_editor','panel_config_guardar','panel_categoria_guardar','panel_producto_guardar','panel_push_promociones'])assert.ok(sql.includes('public.gestlok_chat_'+fn+'('));
 assert.match(sql,/revoke all on gestlok_chat_private\.wai_autogestion,gestlok_chat_private\.wai_autogestion_historial from public,anon,authenticated/);
});
test('Custom options preserve action IDs and history; default behavior is opt-in',()=>{
 assert.match(sql,/p_version is distinct from r\.version/);
 assert.match(sql,/where sucursal_id=p_sucursal and version=p_restaurar/);
 assert.match(sql,/z\.interaccion->>'personalizada'='true'/);
 assert.match(sql,/o\.ciclo_id=m\.ciclo_id/);
 assert.match(sql,/wai_autog_default\(s\)/);
 assert.match(sql,/wai_autog_total_vigente/);
 assert.match(js,/Vista previa · no envía mensajes/);
 assert.match(js,/idForText=\(\)=> 'resp_'/);
});
