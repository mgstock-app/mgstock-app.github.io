import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(p,'utf8'),js=read('public/chat/wai/wai.js'),sql=read('entornos/sql/wai-pedido-finalizar.sql');
test('Finalizar pedido: tablero y chat, sin aviso al cliente',()=>{
 assert.match(js,/const active=o=>o\.estado!=='entregado'&&Date\.parse\(o\.creado_at\)>now-14400000;/);
 assert.match(js,/isPrep\?'listo':'entregar'/);
 assert.match(js,/void orderAction\(c,'entregar',last\)/);
 assert.match(js,/if\(!\['resolver','entregar'\]\.includes\(accion\)&&!orderReady\(/);
 assert.match(js,/Con el aviso de Listo para retirar \/ En camino/);
 assert.doesNotMatch(js,/Al marcarlo entregado/);
});
test('La reseña y el cierre de la atención salen con Listo / En camino; entregar no encola mensajes',()=>{
 assert.match(sql,/if p_accion='entregar' then/);
 const entregar=sql.slice(sql.indexOf("if p_accion='entregar' then"),sql.indexOf('$n$,1);',sql.indexOf("if p_accion='entregar' then")));
 assert.doesNotMatch(entregar,/wai_pedido_encolar/);
 assert.match(entregar,/o\.estado not in \('listo','en_camino'\)/);
 assert.match(sql,/m\.evento like 'pedido:%:listo' or m\.evento like 'pedido:%:en_camino' or m\.evento like 'pedido:%:resena'/);
 assert.match(sql,/md5\(pg_get_functiondef\(x\.f::regprocedure\)\)<>x\.h/);
});
