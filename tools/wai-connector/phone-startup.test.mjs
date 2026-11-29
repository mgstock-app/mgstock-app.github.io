import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, chmodSync, statSync, copyFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const source = fileURLToPath(new URL('.', import.meta.url));
const bashPath = spawnSync('bash', ['-c', 'printf %s "$BASH"'], { encoding: 'utf8' }).stdout;
const canTest = process.platform !== 'win32' && !!bashPath && spawnSync('flock', ['--version']).status === 0;
function fixture(t) {
  const home = mkdtempSync(join(tmpdir(), 'wai-phone-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const install = join(home, 'instalacion con espacios');
  const bin = join(home, 'bin');
  mkdirSync(install);
  mkdirSync(bin);
  const env = { ...process.env, HOME: home, PATH: bin + ':' + process.env.PATH, LOG: join(home, 'events') };
  function stub(name, script) {
    const file = join(bin, name);
    writeFileSync(file, '#!' + bashPath + '\n' + script);
    chmodSync(file, 0o700);
  }
  for (const name of ['INICIAR-WAI-TELEFONO.sh', 'ACTIVAR-AUTOARRANQUE-WAI-TELEFONO.sh']) copyFileSync(join(source, name), join(install, name));
  stub('termux-wake-lock', 'echo wake >> "$LOG"');
  stub('node', 'echo "$PWD $*" >> "$LOG"\nif [ "$(grep -c "connector.mjs produccion" "$LOG")" -ge 2 ]; then kill -TERM "$PPID"; fi');
  stub('sleep', 'echo "sleep $*" >> "$LOG"');
  const run = (args) => spawnSync('bash', args, { env, encoding: 'utf8', timeout: 10000 });
  return { home, install, env, run };
}
test('configuración de inicio idempotente y privada; ejecuta el iniciador desde otra carpeta y reintenta producción', { skip: !canTest }, t => {
  const { home, install, env, run } = fixture(t);
  const secret = join(home, 'configuracion-existente.json');
  writeFileSync(secret, 'no cambiar');
  const configure = join(install, 'ACTIVAR-AUTOARRANQUE-WAI-TELEFONO.sh');
  const file = join(home, '.termux', 'boot', 'gestlok-wai');
  assert.equal(run([configure]).status, 0);
  const original = readFileSync(file, 'utf8');
  assert.equal(run([configure]).status, 0);
  assert.equal(readFileSync(file, 'utf8'), original);
  assert.equal(statSync(file).mode & 0o777, 0o700);
  const boot = run([file]);
  assert.equal(boot.status, 0, boot.stderr);
  assert.equal(readFileSync(secret, 'utf8'), 'no cambiar');
  const log = readFileSync(env.LOG, 'utf8');
  assert.equal(log, 'wake\n' + install + ' connector.mjs produccion\nsleep 10\n' + install + ' connector.mjs produccion\n');
});
test('un segundo inicio en el mismo teléfono no abre otro conector', { skip: !canTest }, t => {
  const { home, install, run } = fixture(t);
  const result = run(['-c', 'exec 9>"$HOME/.gestlok-wai-telefono.lock"; flock -n 9 || exit 1; bash "$1"; status=$?; exit "$status"', 'test', join(install, 'INICIAR-WAI-TELEFONO.sh')]);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /ya tiene un proceso iniciado/);
  assert.throws(() => readFileSync(join(home, 'events')));
});
