// Build preparation package from the explicit QA allowlist. No old code or config.
import {mkdirSync,existsSync,copyFileSync,writeFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
const source=resolve(import.meta.dirname,'..'),dest=resolve(process.argv[2]||'windows-v2-commercial-qa-payload');
if(process.platform!=='win32')throw Error('Compilar únicamente en Windows QA');
if(existsSync(dest))throw Error('Destino existente');
mkdirSync(dest);
const allow=['v2-central-ready.mjs','v2-central-registry.mjs','v2-comercial-transport.mjs','v2-relevo-supervisor.mjs','v2-lease-fence.mjs',
 'v2-device-lifecycle.mjs','v2-device-state.mjs','v2-http-client-qa.mjs','v2-wa-transport.mjs','v2-light-policy.mjs','v2-runtime-qa.mjs','v2-pairing-qa.mjs','v2-private-root.mjs','v2-auth-standalone.mjs','v2-windows-retire-adapter.mjs','v2-qr.cjs','v2-qr-LICENSE'];
for(const f of allow)copyFileSync(join(source,f),join(dest,f));
copyFileSync(join(source,'v2-qa-package.json'),join(dest,'package.json'));
copyFileSync(join(source,'v2-qa-package-lock.json'),join(dest,'package-lock.json'));
copyFileSync(process.execPath,join(dest,'node.exe'));
writeFileSync(join(dest,'LEEME.txt'),'GESTLOK WAI V2 QA preparado, NO ACTIVO.\r\nSin QR, credenciales, autoarranque ni motor anterior.\r\nNo ejecutar hasta que administración verifique el instalador y autorice el ensayo.\r\n');
