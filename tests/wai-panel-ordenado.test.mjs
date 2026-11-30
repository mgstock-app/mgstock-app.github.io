import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(p,'utf8'),js=read('public/chat/wai/wai.js'),sql=read('entornos/sql/wai-bienvenida-sin-asistente.sql');
test('Configuración del local en 6 pestañas, sin ajustes repetidos',()=>{
 const drawer=js.slice(js.indexOf("// Panel ordenado (30/11)"),js.indexOf('drawerBody.append(tabs,slot);',js.indexOf("// Panel ordenado (30/11)")));
 for(const t of ["tab('Local'","tab('Bot'","tab('Carta'","tab('Números excluidos'","tab('Estadísticas'","tab('Sincronización y descarga'"])assert.ok(drawer.includes(t),t);
 for(const old of ["tab('Atención WAI'","tab('Bot y mensajes'","tab('Botones y respuestas'","tab('Editor del bot'","tab('Precios y carta'"])assert.ok(!drawer.includes(old),old);
 assert.doesNotMatch(js,/'Pregunta o bienvenida',title\)/);
 assert.doesNotMatch(js,/Opciones personalizadas de WhatsApp/);
});
test('Con el asistente apagado se usa la bienvenida del Editor del bot',()=>{
 assert.match(sql,/wai_encolar_menu\(p,'menu:auto:'\|\|p\.id,gestlok_chat_private\.wai_menu_sin_asistente\(p\.sucursal_id\)\)/);
 assert.match(sql,/wai_autog_inicio\(s\)/);
 assert.match(sql,/'humano',true/);
 assert.match(sql,/md5\(d\)<>'326413e863d434b164d426bec630ee69'/);
});

test('Mi cuenta: usuario, WhatsApp vinculado y cambio de contraseña, sin mostrar la contraseña',()=>{
 const access=read('public/chat/access.js');
 assert.match(js,/const account=!trialEnvironment\(\)\?tab\('Mi cuenta'/);
 assert.match(access,/WhatsApp vinculado a WAI: /);
 assert.match(access,/sb\.auth\.updateUser\(\{password:pass\.value\}\)/);
 assert.match(access,/por seguridad no se puede ver/);
 assert.doesNotMatch(access,/password_plain|contrasena_texto/);
});

test('Solo la administradora cambia contraseñas desde Mi cuenta; los usuarios del local no',()=>{
 const access=read('public/chat/access.js');
 assert.match(js,/puedeCambiarClave:portal\?\.administradora===true/);
 assert.match(access,/puedeCambiarClave=false/);
 assert.match(access,/El usuario y la contraseña los asigna la administradora/);
});
