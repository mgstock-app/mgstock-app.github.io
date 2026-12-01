// Generate only in the tested production Pages build. No configuration is bundled.
import {buildBundle} from './auto-update.mjs';
import {publishCentralUpdate} from './build-central-update.mjs';
import {writeFile,mkdir} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {execFileSync} from 'node:child_process';
const target=resolve(process.argv[2]||'out/chat/wai/engine-update.json');
const bundle=await buildBundle(import.meta.dirname,Number(process.env.GITHUB_RUN_ID),Number(execFileSync('git',['show','-s','--format=%ct','HEAD'],{encoding:'utf8'})));
const encoded=JSON.stringify(bundle);
if(Buffer.byteLength(encoded)>1024*1024)throw Error('Publicación demasiado grande');
await mkdir(dirname(target),{recursive:true});
await writeFile(target,encoded+'\n');
await publishCentralUpdate({root:import.meta.dirname,target:resolve(dirname(target),'actualizar-conector-4s.zip'),revision:bundle.revision});
console.log('Motor WAI publicado: '+bundle.digest+' · '+bundle.release);
