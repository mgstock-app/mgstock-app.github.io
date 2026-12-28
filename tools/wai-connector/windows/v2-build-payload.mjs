// WAI v2: preparation-only payload, no credentials, old services or autostart.
import {cpSync,mkdirSync,readFileSync,writeFileSync,existsSync} from 'node:fs';
import {resolve,join} from 'node:path';
const source=resolve(import.meta.dirname,'..');
const dest=resolve(process.argv[2]||'windows-v2-payload');
if(process.platform!=='win32')throw Error('Compilar solamente en Windows');
if(existsSync(dest))throw Error('Destino existente; use carpeta nueva');
mkdirSync(dest);
const files=['package.json','package-lock.json','v2-auth.mjs','v2-engine.mjs','v2-munro-pilot.mjs','v2-qr.cjs','v2-qr-LICENSE','v2-run.mjs','config.mjs','session.mjs','multi-pilot.mjs','pilot.mjs','menu-media.mjs','poll-store.mjs'];
for(const name of files)cpSync(join(source,name),join(dest,name));
cpSync(process.execPath,join(dest,'node.exe'));
const pkg=JSON.parse(readFileSync(join(dest,'package.json'),'utf8'));
// Remove inherited npm start target to ensure accidental npm start cannot run the old service.
delete pkg.scripts;
writeFileSync(join(dest,'package.json'),JSON.stringify(pkg,null,2)+'\n');
cpSync(join(import.meta.dirname,'V2-LEEME.txt'),join(dest,'LEEME.txt'));
