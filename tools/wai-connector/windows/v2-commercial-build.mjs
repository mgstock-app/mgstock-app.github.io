// Build preparation package from the explicit commercial allowlist. No old code or config.
import {mkdirSync,existsSync,copyFileSync,writeFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
const source=resolve(import.meta.dirname,'..'),dest=resolve(process.argv[2]||'windows-v2-commercial-payload');
if(process.platform!=='win32')throw Error('Compilar únicamente en Windows');
if(existsSync(dest))throw Error('Destino existente');
mkdirSync(dest);
const allow=['v2-actual-central-registry.mjs','v2-commercial-supervisor.mjs','v2-lease-fence.mjs','v2-actual-commercial-runtime.mjs','v2-device-lifecycle.mjs','v2-device-state.mjs','v2-http-client-commercial.mjs','v2-wa-commercial.mjs','v2-native-menu-candidate.mjs','v2-derived-device-token.mjs','v2-commercial-media.mjs','v2-runtime-commercial.mjs','v2-pairing-commercial.mjs','v2-commercial-qr-crypto.mjs','v2-private-root.mjs','v2-auth-standalone.mjs','v2-commercial-cli.mjs','v2-commercial-release.json','v2-windows-commercial-retire.mjs'];
for(const f of allow)copyFileSync(join(source,f),join(dest,f));
copyFileSync(join(source,'v2-qa-package.json'),join(dest,'package.json'));
copyFileSync(join(source,'v2-qa-package-lock.json'),join(dest,'package-lock.json'));
copyFileSync(process.execPath,join(dest,'node.exe'));
copyFileSync(join(source,'windows','v2-commercial-startup.ps1'),join(dest,'v2-commercial-startup.ps1'));
writeFileSync(join(dest,'LEEME.txt'),'GESTLOK WAI V2 comercial preparado, NO ACTIVO.\r\nSin QR, credenciales, autoarranque ni motor anterior.\r\nNo iniciar hasta que administración autorice y vincule la PC desde su local.\r\n');
