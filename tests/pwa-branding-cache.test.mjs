import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import vm from 'node:vm';

const read = path => readFileSync(new URL('../' + path, import.meta.url));
const manifest = JSON.parse(read('public/manifest.webmanifest'));
const layout = read('app/layout.tsx').toString();
const workers = ['scripts/sw-template.js', 'public/sw.js'];

test('Cada icono instalado tiene una URL física distinta y una huella idéntica al recurso aprobado', () => {
  const paths = [...manifest.icons.map(i => i.src), ...[...layout.matchAll(/\/icons\/([^\x60" ]+-[a-f0-9]{8}\.(?:png|svg))/g)].map(m => 'icons/' + m[1])];
  for (const path of new Set(paths)) {
    const match = path.match(/^(.*)-([a-f0-9]{8})(\.(?:png|svg))$/);
    assert.ok(match, path);
    const bytes = read('public/' + path);
    const original = read('public/' + match[1] + match[3]);
    assert.deepEqual(bytes, original);
    const sha = createHash('sha1').update('blob ' + bytes.length + '\0').update(bytes).digest('hex');
    assert.equal(sha.slice(0, 8), match[2]);
    for (const worker of workers) assert.ok(read(worker).toString().includes('/' + path), worker + ': ' + path);
  }
});

for (const path of workers) {
  test(path + ': revalida solo manifest e iconos, conserva el respaldo offline y no borra sesiones', async () => {
    const handlers = {};
    const calls = [];
    const deleted = [];
    let offline = false;
    const cached = {offline: true};
    const context = {
      URL, Request, Response,
      self: {
        location: {href: 'https://gestlok.com.ar/sw.js', origin: 'https://gestlok.com.ar'},
        addEventListener: (name, fn) => { handlers[name] = fn; },
        clients: {claim: async () => {}}
      },
      caches: {
        keys: async () => ['mgstock:/:old', 'mgstock:/wai:old', 'other-app'],
        delete: async key => { deleted.push(key); },
        open: async () => ({put: async () => {}}),
        match: async () => cached
      },
      fetch: async (req, options) => {
        calls.push([req.url, options]); 
        if (offline) throw new Error('offline');
        return new Response('ok');
      }
    };
    vm.runInNewContext(read(path).toString(), context);
    async function request(url) {
      let result;
      handlers.fetch({request: new Request('https://gestlok.com.ar' + url), respondWith: value => { result = value; }, waitUntil: () => {}});
      return result;
    }
    await request('/manifest.webmanifest');
    await request('/' + manifest.icons[0].src);
    await request('/stock/app.js');
    assert.equal(calls[0][1].cache, 'no-cache');
    assert.equal(calls[1][1].cache, 'no-cache');
    assert.equal(calls[2][1], undefined);
    offline = true;
    assert.equal(await request('/manifest.webmanifest'), cached);
    assert.equal(await request('/' + manifest.icons[0].src), cached);
    let activation;
    handlers.activate({waitUntil: promise => { activation = promise; }});
    await activation;
    assert.deepEqual(deleted, ['mgstock:/:old']);
  });
}
