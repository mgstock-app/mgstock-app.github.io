import {cpSync,readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve,join} from 'node:path';
import vm from 'node:vm';
if(process.platform!=='win32')throw Error('El instalador se compila en Windows.');
const repo=resolve(import.meta.dirname,'../../..'),source=resolve(import.meta.dirname,'..'),out=resolve(process.argv[2]||'windows-payload');
mkdirSync(out,{recursive:true});
for(const file of ['package.json','package-lock.json','connector.mjs','central.mjs','config.mjs','local-config.mjs','local-backup.mjs','local-setup.mjs','remote-auth.mjs','session.mjs','pilot.mjs','multi-pilot.mjs','menu-media.mjs','poll-store.mjs'])cpSync(join(source,file),join(out,file));
for(const file of ['local-service.mjs','local-worker.mjs','process-lock.mjs','INICIAR-WAI-LOCAL.vbs','VINCULAR-WAI-LOCAL.cmd'])cpSync(join(import.meta.dirname,file),join(out,file));
cpSync(process.execPath,join(out,'node.exe'));
const configs={};
for(const [entorno,path] of [['produccion','public/chat/config.js'],['prueba','public/chat/wai/prueba/config.js']]){
 const context={window:{}};vm.runInNewContext(readFileSync(join(repo,path),'utf8'),context);
 const c=context.window.GESTLOK_CHAT_CONFIG,claims=JSON.parse(Buffer.from(c.key.split('.')[1],'base64url').toString());
 if(claims.role!=='anon'||claims.ref!==new URL(c.url).hostname.split('.')[0])throw Error('Clave pública incorrecta; se detiene el empaquetado.');
 configs[entorno]={url:c.url,anonKey:c.key};
}
writeFileSync(join(out,'local-public-config.json'),JSON.stringify(configs));
