// Only local connector code, public anon keys and complete bundled dependencies.
import {cpSync,readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve,join} from 'node:path';
import vm from 'node:vm';
const source=resolve(import.meta.dirname,'..'),repo=resolve(source,'../..'),dest=resolve(process.argv[2]);
mkdirSync(dest,{recursive:true});
for(const name of ['package.json','package-lock.json','connector.mjs','central.mjs','config.mjs','local-config.mjs','local-backup.mjs','pair-android.mjs','remote-auth.mjs','session.mjs','pilot.mjs','multi-pilot.mjs','menu-media.mjs','poll-store.mjs'])cpSync(join(source,name),join(dest,name));
cpSync(join(import.meta.dirname,'selftest.mjs'),join(dest,'selftest.mjs'));
const configs={};
// The trial edition (default) cannot pair to production. Only the commercial
// edition, signed with the permanent key, carries the Producción configuration.
const edicion=process.env.WAI_EDICION||'ensayo';
if(!['ensayo','comercial'].includes(edicion))throw Error('Edición inválida');
const environments=edicion==='comercial'?[['produccion','public/chat/config.js'],['prueba','public/chat/wai/prueba/config.js']]:[['prueba','public/chat/wai/prueba/config.js']];
for(const [entorno,path] of environments){
 const context={window:{}};vm.runInNewContext(readFileSync(join(repo,path),'utf8'),context);
 const c=context.window.GESTLOK_CHAT_CONFIG,claims=JSON.parse(Buffer.from(c.key.split('.')[1],'base64url').toString());
 if(claims.role!=='anon'||claims.ref!==new URL(c.url).hostname.split('.')[0])throw Error('El APK solo puede contener claves públicas anon.');
 configs[entorno]={url:c.url,anonKey:c.key};
}
writeFileSync(join(dest,'local-public-config.json'),JSON.stringify(configs));
