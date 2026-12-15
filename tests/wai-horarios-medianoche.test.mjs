import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const panel=read('public/chat/panel/panel.js');
const helper=name=>runInNewContext(panel.match(new RegExp('const '+name+'=([^;]+);'))[1]);
test('medianoche se muestra y se guarda sin perder el segundo turno',()=>{
 const mostrar=helper('finTurnoVisible'),guardar=helper('finTurnoGuardado');
 assert.equal(mostrar('24:00'),'00:00');
 assert.equal(guardar(mostrar('24:00')),'24:00');
 assert.equal(mostrar('23:15'),'23:15');
 assert.equal(guardar('23:15'),'23:15');
 assert.equal(guardar(''),'');
 assert.match(panel,/fin\.value=finTurnoVisible\(a\.turnos_chat/);
 assert.match(panel,/fin:finTurnoGuardado\(t\.fin\.value\)/);
 assert.match(panel,/horas\.map\(t=>t\.inicio\+' a '\+finTurnoVisible\(t\.fin\)\)/);
 assert.match(panel,/horas\[i-1\]\.fin>t\.inicio/);
});
test('RPC acepta solo 24:00 como fin especial y conserva la validación existente',()=>{
 const sql=read('entornos/sql/wai-horarios-medianoche.sql');
 assert.match(sql,/jsonb_set\(t,'\{fin\}','"24:00"'::jsonb\)/);
 assert.match(sql,/24:00\)\$/);
 assert.match(sql,/t->>'inicio'>=t->>'fin'/);
 assert.match(sql,/execute replace\(d,a,b\)/);
 assert.doesNotMatch(sql,/grant execute|disable row level security|update gestlok_chat_private\.sucursales/i);
});
