// Railway cloud central. No QR session is started without a valid secret configuration.
// Keep the deployment separate from existing Windows/Android sessions.
import {writeFile,mkdir,chmod} from 'node:fs/promises';
import {join} from 'node:path';
import {privateRoot,validateConfig} from './config.mjs';
const environment=process.env.WAI_ENVIRONMENT==='produccion'?'produccion':'prueba';
if(process.env.WAI_ENVIRONMENT!=='prueba'&&process.env.WAI_ENVIRONMENT!=='produccion')throw Error('WAI_ENVIRONMENT requerido');
const config=validateConfig({
 entorno:environment,
 url:environment==='produccion'?'https://vgsepaaewbctjsjcpeta.supabase.co':'https://irqeitzbfyerxcrogkyh.supabase.co',
 anonKey:process.env.WAI_SUPABASE_ANON_KEY,
 centralKey:process.env.WAI_CENTRAL_KEY,
 central:true,
 testOnly:environment==='prueba',
 // Never accept real test messages until explicitly enabled after deployment validation.
 enableTestMessages:process.env.WAI_ENABLE_TEST_MESSAGES==='true',
 sessions:[]
});
const dir=privateRoot(environment);
await mkdir(dir,{recursive:true,mode:0o700});
await chmod(dir,0o700);
const file=join(dir,'config.private.json');
await writeFile(file,JSON.stringify(config),{mode:0o600});
await import('./connector.mjs');
