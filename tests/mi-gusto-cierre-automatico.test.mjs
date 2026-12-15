import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const leer = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const sql = leer('supabase/migrations/20261123130000_mi_gusto_cierre_automatico_0050.sql');

test('la migración histórica original de cierre mantiene su alcance y seguridad', () => {
  assert.match(sql, /cron\.schedule\('mi-gusto-cierre-0050-ar', '50 3 \* \* \*'/);
  assert.match(sql, /cron\.schedule\('mi-gusto-cierre-respaldo', '\*\/15 \* \* \* \*'/);
  for (const local of ['munro', 'torcuato']) {
    assert.match(sql, new RegExp('update gestlok_' + local + '_conteo_private\\.shifts\\s+set status = \'finalizado\''));
  }
  assert.match(sql, /array\['munro', 'torcuato'\]/);
  assert.match(sql, /time '00:50'/);
  assert.match(sql, /v_ahora::time < time '06:00'/);
  assert.match(sql, /'cierre-' \|\| v_hoja_id \|\| '-' \|\| to_char\(v_dia, 'YYYY-MM-DD'\)/);
  assert.match(sql, /on conflict do nothing/);
  assert.match(sql, /revoke all on function gestlok_platform\.mi_gusto_cierre_automatico\(timestamp\) from anon, authenticated/);
  assert.doesNotMatch(sql, /delete from|drop table|truncate/i);
});

test('las pantallas avisan el cierre automático y conservan el cierre manual', () => {
  const app = leer('public/stock/app.js'), conteo = leer('public/stock/mi-gusto-conteo.js');
  assert.match(app, /new Date\(Date\.now\(\) - 120 \* 60000\)/);
  assert.match(app, /hasta las 02:00 de la madrugada del día siguiente/);
  assert.match(app, /Turno cerrado automáticamente/);
  assert.match(app, /data-act="stock-local-close"/);
  assert.match(conteo, /Podés cerrar hasta las 02:00 de la madrugada del día siguiente/);
  assert.match(conteo, /new Date\(new Date\(\)\.getTime\(\)-120\*60000\)/);
  assert.match(conteo, /data-gcm-finalize/);
  const runtime = leer('components/stock-runtime.tsx');
  assert.equal((runtime.match(/-cierre-0200-20261215/g) || []).length, 4);
  assert.equal((runtime.match(/app\.js\?rev=stock-local-cierre-0050-20261123/g) || []).length, 2);
  assert.equal((runtime.match(/mi-gusto-conteo\.js\?rev=torcuato-cuatro-turnos-20261130/g) || []).length, 2);
});

 test('el nuevo corte se cambia a las 02:00 AR, sin cambiar el corte histórico ni el respaldo', () => {
  const sql=leer('supabase/migrations/20261215224452_mi_gusto_cierre_automatico_0200.sql');
  assert.match(sql,/cron\.alter_job\(v_job, schedule => '0 5 \* \* \*'\)/);
  assert.match(sql,/v_ahora::date >= date '2026-12-16' then time '02:00' else time '00:50'/);
  assert.match(sql,/v_dia >= date '2026-12-15' then time '02:00' else time '00:50'/);
  assert.doesNotMatch(sql,/delete from|drop table|truncate/i);
});

test('Conteo y Stock Local conservan el día operativo antes de las 02:00', () => {
  const stock=leer('public/stock/app.js').match(/const stockLocalHoyAR = \(\) => \{[\s\S]*?\n\};/)[0];
  const conteo=leer('public/stock/mi-gusto-conteo.js').match(/const arDay=.*?;\};/)[0];
  for(const [instant,expected] of [['2026-12-16T03:00:00Z','2026-12-15'],['2026-12-16T04:59:59Z','2026-12-15'],['2026-12-16T05:00:00Z','2026-12-16']]){
    class Today extends Date {constructor(...args){super(...(args.length?args:[instant]));}static now(){return Date.parse(instant);}}
    const ctx=vm.createContext({Date:Today,Intl});
    assert.equal(vm.runInContext(stock+'stockLocalHoyAR()',ctx),expected);
    assert.equal(vm.runInContext(conteo+'arDay()',ctx),expected);
  }
});
