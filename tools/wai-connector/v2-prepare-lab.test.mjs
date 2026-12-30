import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,chmod,rm,access} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
const dir=dirname(fileURLToPath(import.meta.url)),rev='a'.repeat(40);
test('Termux local laboratory preparation is pinned, non-destructive and does not start any module',async()=>{
 const temp=await mkdtemp(join(tmpdir(),'wai-termux-qa-'));
 try{
  const home=join(temp,'home'),bin=join(temp,'bin');await mkdir(home);await mkdir(bin);
  const old=join(home,'.gestlok-wai');await mkdir(old);await writeFile(join(old,'keep'),'original');
  const mock=join(bin,'curl');
  await writeFile(mock,`#!/bin/bash
set -euo pipefail
last=""
url=""
for a in "$@"; do
 if [[ "$a" == https://raw.githubusercontent.com/mgstock-app/mgstock-app.github.io/${rev}/tools/wai-connector/* ]]; then url="$a"; fi
 last="$a"
done
[[ -n "$url" ]]
cp -- "${dir}/${'\${url##*/}'}" "$last"
`);
  await chmod(mock,0o700);
  const npm=join(bin,'npm');await writeFile(npm,`#!/bin/bash
[[ "$*" == 'ci --omit=dev --ignore-scripts --no-audit --no-fund' ]]
[[ -f package.json && -f package-lock.json ]]
[[ ! -e config.private.json ]]
mkdir node_modules
`);await chmod(npm,0o700);
  const env={...process.env,HOME:home,PATH:bin+':'+process.env.PATH};
  const run=revision=>spawnSync('bash',[join(dir,'PREPARAR-WAI-V2-LAB.sh'),revision],{env,encoding:'utf8'});
  assert.equal(run('main').status,2);
  const result=run(rev);assert.equal(result.status,0,result.stderr);
  const dest=join(home,'.gestlok-wai-v2-lab-preparado',rev);assert.equal((await readFile(join(dest,'ESTADO'),'utf8')).trim(),'LABORATORIO_PREPARADO_NO_ACTIVO');
  assert.equal((await readFile(join(dest,'REVISION'),'utf8')).trim(),rev);
  assert.equal(await readFile(join(old,'keep'),'utf8'),'original');
  assert.equal(JSON.parse(await readFile(join(dest,'package.json'),'utf8')).scripts,undefined);
  await assert.rejects(()=>access(join(dest,'config.private.json')));
  assert.equal(run(rev).status,2);
 }finally{await rm(temp,{recursive:true,force:true});}
});
