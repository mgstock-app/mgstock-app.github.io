// Build preparation package from the explicit commercial allowlist. No old code or config.
import {mkdirSync,existsSync,copyFileSync,writeFileSync,readFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
const source=resolve(import.meta.dirname,'..'),dest=resolve(process.argv[2]||'windows-v2-commercial-payload');
if(process.platform!=='win32')throw Error('Compilar únicamente en Windows');
const polls=process.argv[3]==='--polls';
const native=process.argv[3]==='--native'||polls;
if(process.argv.length>4||(process.argv[3]&&!native))throw Error('Modo de paquete inválido');
if(existsSync(dest))throw Error('Destino existente');
mkdirSync(dest);
const allow=['v2-actual-central-registry.mjs','v2-commercial-supervisor.mjs','v2-lease-fence.mjs','v2-actual-commercial-runtime.mjs','v2-device-lifecycle.mjs','v2-device-state.mjs','v2-http-client-commercial.mjs','v2-wa-commercial.mjs','v2-native-menu-candidate.mjs','v2-commercial-poll-menu.mjs','v2-derived-device-token.mjs','v2-commercial-media.mjs','v2-runtime-commercial.mjs','v2-continuidad-client.mjs','v2-continuidad-state.mjs','v2-continuidad-budget.mjs','v2-pairing-commercial.mjs','v2-commercial-qr-crypto.mjs','v2-private-root.mjs','v2-auth-standalone.mjs','v2-commercial-cli.mjs','v2-pc-enlace.mjs','v2-pc-asistente.mjs','v2-commercial-release.json','v2-windows-commercial-retire.mjs'];
if(polls)allow.push('v2-commercial-poll-menu.test.mjs','v2-commercial-media-category.test.mjs');
for(const f of allow)copyFileSync(join(source,f),join(dest,f));
const prefix=native?'v2-native':'v2-qa';
copyFileSync(join(source,prefix+'-package.json'),join(dest,'package.json'));
copyFileSync(join(source,prefix+'-package-lock.json'),join(dest,'package-lock.json'));
if(native){
 const release=JSON.parse(readFileSync(join(dest,'v2-commercial-release.json'),'utf8'));
 writeFileSync(join(dest,'v2-commercial-release.json'),JSON.stringify({...release,nativeButtons:true,...(polls?{pollMenus:true}:{})}));
}
copyFileSync(process.execPath,join(dest,'node.exe'));
copyFileSync(join(source,'windows','v2-commercial-startup.ps1'),join(dest,'v2-commercial-startup.ps1'));
writeFileSync(join(dest,'LEEME.txt'),'GESTLOK WAI V2 comercial preparado, NO ACTIVO.\r\nSin QR, credenciales, autoarranque ni motor anterior.\r\nEl asistente local inicia sin consultar Supabase. Entrá a WAI, tocá Vincular y escaneá el QR. No se inicia la atención automáticamente.\r\n');
