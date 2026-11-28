import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const window={};
vm.runInNewContext(read('public/chat/access.js'),{window});
const access=window.GestlokLocalAccess;
test('el usuario administrado inicia por alias; los accesos históricos por correo se conservan',()=>{
 assert.equal(access.emailFor(' Mi-Gusto-Munro '),'mi-gusto-munro@accesos.gestlok.invalid');
 assert.equal(access.emailFor(' anterior@example.invalid '),'anterior@example.invalid');
 assert.equal(access.portal('wai'),'/wai/');
 assert.equal(access.portal('chat'),'/chat/panel/');
 const markup=JSON.parse(read('lib/stock/markup.json'));
 assert.doesNotMatch(markup,/<a[^>]*data-au="up"/);
 assert.match(markup,/autocomplete="username"/);
 assert.match(markup,/\/wai\/\?qr=1/);
});
test('el QR guarda el secreto solamente en la computadora y exige aprobación desde una cuenta habilitada',()=>{
 const src=read('public/chat/access.js'),sql=read('entornos/sql/wai-accesos-locales.sql');
 assert.match(src,/aprobar_qr='\+encodeURIComponent\(q\.id\)/);
 assert.match(src,/action:'qr_claim',id:q\.id,secret:q\.secret/);
 assert.match(src,/if\(!account\?\.enabled\)/);
 assert.match(src,/local_qr_approve/);
 assert.match(src,/linkIdentity\(\{provider:'google'/);
 assert.match(sql,/identity_data->>'email_verified'/);
 assert.match(sql,/revoke all on function public\.gestlok_chat_local_qr_claim/);
});
