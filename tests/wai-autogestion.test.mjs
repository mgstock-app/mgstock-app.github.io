import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(p,'utf8'),js=read('public/chat/wai/wai.js'),sql=read('entornos/sql/wai-autogestion.sql'),access=read('public/chat/access.js');
test('WAI separates daily tools from platform administrator configuration',()=>{
 const drawer=js.slice(js.indexOf('function openDrawer('),js.indexOf('async function renderWaiAutogestion('));
 assert.match(drawer,/const admin=puedeEditarLocal\(\)/);
 assert.match(js,/const puedeEditarLocal=\(\)=>portal\?\.administradora===true\|\|sessionLocal\?\.edicion_local===true/);
 assert.match(drawer,/if\(admin\)tab\('Local',panel\('ajustes'\)\)/);
 assert.match(drawer,/const bot=admin\?tab\('Bot',group\(/);
 assert.match(drawer,/admin\?tab\('Carta',group\(\[\['Disponibilidad'[\s\S]*'Catálogo y promociones'[\s\S]*'Precios'[\s\S]*'Fotos de la carta'/);
 assert.match(drawer,/if\(admin\)tab\('Estadísticas'/);
 assert.match(drawer,/:tab\('Menú',puedeOperarChat\(\)\?group\(\[\['Disponibilidad',[\s\S]*?\['Fotos de este local',h=>void renderLocalPhotos\(h\)\]/);
 assert.match(drawer,/tab\('Números excluidos'/);
 assert.match(drawer,/const sync=tab\('Sincronización y descarga'/);
 assert.match(drawer,/soloVinculacion:true/);
 assert.match(access,/if\(soloVinculacion\)\{[\s\S]*?'WhatsApp del local'[\s\S]*?return;/);
 assert.match(js,/administradora:puedeEditarLocal\(\)&&result\.administradora===true/);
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
test('The one test-account exception is bound to a user and their own branch',()=>{
 const patch=read('entornos/sql/wai-edicion-local-excepcion.sql');
 const grant=read('entornos/sql/wai-edicion-mi-gusto-prueba-produccion.sql');
 assert.match(patch,/x.user_id=auth.uid\(\) and x.sucursal_id=s and a.enabled and a.plan='wai'/);
 assert.match(patch,/wai_portal_nivel\(s\) is not distinct from 'configurar'/);
 assert.match(patch,/not gestlok_chat_private.es_creadora_chat\(\) and p_datos->>'alcance' is distinct from 'local'/);
 assert.match(patch,/not exists\(select 1 from gestlok_chat_private.sucursales x where x.tenant_id=t and x.id<>p_sucursal\)/);
 assert.match(grant,/a.username='prueba1' and a.enabled and a.plan='wai'/);
 assert.match(grant,/l.slug='mi-gusto-mi-gusto-prueba'/);
 assert.match(js,/portal\?\.administradora===true\?node\('option',\{value:'empresa'\}/);
 assert.match(js,/result.administradora===true&&!trialEnvironment\(\)\)\{renderAdminDashboard/);
 assert.match(read('public/chat/panel/panel.js'),/r\?\.administradora!==true&&a.edicion_local!==true/);
});
