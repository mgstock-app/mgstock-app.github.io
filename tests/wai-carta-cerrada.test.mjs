import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const sql=readFileSync('entornos/sql/wai-local-cerrado-carta.sql','utf8');
test('carta cerrada: salida explícita desde la categoría sin obligar a continuar el pedido',()=>{
 const branch=sql.slice(sql.indexOf("if pagina.clave is not null then"),sql.indexOf("else si=false;"));
 const menu=branch.match(/'\[\{"id":"programar_si"[^']+\]'::jsonb/);
 assert.ok(menu);
 assert.deepEqual(JSON.parse(menu[0].split("'")[1]).map(x=>x.id),['programar_si','programar_carta','programar_no']);
 assert.match(sql,/voto='programar_no'/);
 assert.match(sql,/set estado='rechazado'/);
 assert.match(sql,/actual is distinct from z.pregunta_evento then return true/);
});
