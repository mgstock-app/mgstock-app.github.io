// Windows payload: connector code, a private Node runtime, the graphical
// launcher and ONLY public anon keys. WAI_EDICION=ensayo (default) carries just
// the Prueba environment; WAI_EDICION=comercial adds Producción.
import {cpSync,readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {execFileSync} from 'node:child_process';
import vm from 'node:vm';
if(process.platform!=='win32')throw Error('El instalador se compila en Windows.');
const edicion=process.env.WAI_EDICION||'ensayo';
if(!['ensayo','comercial'].includes(edicion))throw Error('Edición inválida');
const repo=resolve(import.meta.dirname,'../../..'),source=resolve(import.meta.dirname,'..'),out=resolve(process.argv[2]||'windows-payload');
mkdirSync(out,{recursive:true});
for(const file of ['package.json','package-lock.json','connector.mjs','central.mjs','config.mjs','local-config.mjs','local-backup.mjs','local-setup.mjs','remote-auth.mjs','session.mjs','pilot.mjs','multi-pilot.mjs','menu-media.mjs','poll-store.mjs','auto-update.mjs','engine-supervisor.mjs'])cpSync(join(source,file),join(out,file));
for(const file of ['local-service.mjs','local-worker.mjs','process-lock.mjs','pair-http.mjs','pair-request.mjs'])cpSync(join(import.meta.dirname,file),join(out,file));
writeFileSync(join(out,'engine-baseline.txt'),execFileSync('git',['show','-s','--format=%ct','HEAD'],{encoding:'utf8'}).trim());
cpSync(process.execPath,join(out,'node.exe'));
// .NET Framework 4 ships with every supported Windows: no extra runtime to install.
const csc=join(process.env.WINDIR||'C:\\Windows','Microsoft.NET','Framework64','v4.0.30319','csc.exe');
if(!existsSync(csc))throw Error('Falta el compilador de .NET Framework');
execFileSync(csc,['/nologo','/target:winexe','/platform:x64','/optimize+','/r:System.Windows.Forms.dll','/r:System.Drawing.dll','/out:'+join(out,'GESTLOK-WAI-Respaldo.exe'),join(import.meta.dirname,'launcher','GestlokWaiRespaldo.cs')],{stdio:'inherit'});
const configs={};
const environments=edicion==='comercial'?[['produccion','public/chat/config.js'],['prueba','public/chat/wai/prueba/config.js']]:[['prueba','public/chat/wai/prueba/config.js']];
for(const [entorno,path] of environments){
 const context={window:{}};vm.runInNewContext(readFileSync(join(repo,path),'utf8'),context);
 const c=context.window.GESTLOK_CHAT_CONFIG,claims=JSON.parse(Buffer.from(c.key.split('.')[1],'base64url').toString());
 if(claims.role!=='anon'||claims.ref!==new URL(c.url).hostname.split('.')[0])throw Error('Clave pública incorrecta; se detiene el empaquetado.');
 configs[entorno]={url:c.url,anonKey:c.key};
}
writeFileSync(join(out,'local-public-config.json'),JSON.stringify(configs));
writeFileSync(join(out,'edicion.json'),JSON.stringify({edicion,entornos:Object.keys(configs)}));
