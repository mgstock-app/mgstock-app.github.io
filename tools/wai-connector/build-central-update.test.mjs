import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync,spawnSync} from 'node:child_process';
import {mkdtemp,rm,readFile,writeFile,cp} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {publishCentralUpdate} from './build-central-update.mjs';
const canTest=spawnSync('zip',['-v']).status===0&&spawnSync('unzip',['-v']).status===0;
test('publica la descarga del panel desde el motor probado sin configuración privada', {skip:!canTest}, async t=>{
 const temp=await mkdtemp(join(tmpdir(),'wai-update-test-'));
 t.after(()=>rm(temp,{recursive:true,force:true}));
 const root=join(temp,'source'),zip=join(temp,'actualizar-conector-4s.zip');
 await cp(import.meta.dirname,root,{recursive:true,filter:p=>!p.includes('node_modules')&&!p.includes('.wai-engine')});
 await writeFile(join(root,'config.private.json'),'NO PUBLICAR');
 await writeFile(zip,'descarga anterior');
 await publishCentralUpdate({root,target:zip,revision:123456});
 const items=execFileSync('unzip',['-Z1',zip],{encoding:'utf8'}).trim().split('\n');
 for(const name of ['connector.mjs','session.mjs','engine-service.mjs','engine-supervisor.mjs','auto-update.mjs','package-lock.json','INICIAR-WAI-PRODUCCION.cmd','INICIAR-WAI-TELEFONO.sh','engine-baseline.txt','LEEME-ACTUALIZACION.txt'])assert.ok(items.includes(name),name);
 assert.ok(!items.includes('config.private.json'));
 assert.ok(items.every(name=>!name.includes('/')&&!name.endsWith('.test.mjs')));
 assert.equal(execFileSync('unzip',['-p',zip,'connector.mjs'],{encoding:'utf8'}),await readFile(join(root,'connector.mjs'),'utf8'));
 assert.equal(execFileSync('unzip',['-p',zip,'engine-baseline.txt'],{encoding:'utf8'}),'123456\n');
 // Failed scan must preserve the last successful ZIP.
 await writeFile(join(root,'connector.mjs'),'-----BEGIN PRIVATE KEY-----');
 await assert.rejects(publishCentralUpdate({root,target:zip,revision:123457}),/privados/);
 assert.equal(execFileSync('unzip',['-p',zip,'engine-baseline.txt'],{encoding:'utf8'}),'123456\n');
});
