import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, symlinkSync, rmSync, chmodSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const script=fileURLToPath(new URL('./RESPALDAR-TERMUX-ANTES-DE-MIGRAR.sh',import.meta.url));
const supported=process.platform!=='win32'&&['bash','tar','openssl'].every(cmd=>spawnSync(cmd,['--version'],{stdio:'ignore'}).status===0||cmd==='openssl'&&spawnSync(cmd,['version'],{stdio:'ignore'}).status===0);
function fixture(t){
 const root=mkdtempSync(join(tmpdir(),'wai-backup-test-'));
 t.after(()=>rmSync(root,{recursive:true,force:true}));
 const home=join(root,'home'), downloads=join(root,'downloads');
 for(const p of [join(home,'.gestlok-wai-produccion'),join(home,'gestlok-wai','wai-connector'),join(home,'renata'),join(home,'storage'),downloads])mkdirSync(p,{recursive:true});
 symlinkSync(downloads,join(home,'storage','downloads'));
 writeFileSync(join(home,'.gestlok-wai-produccion','config.private.json'),'credencial ficticia de ensayo');
 writeFileSync(join(home,'gestlok-wai','wai-connector','connector.mjs'),'codigo ficticio');
 writeFileSync(join(home,'renata','estado'),'estado ficticio');
 writeFileSync(join(downloads,'no-incluir'),'documento ajeno');
 const run=(input,overrides={})=>spawnSync('bash',[script],{input,encoding:'utf8',env:{...process.env,HOME:home,...overrides},timeout:30000});
 return {root,home,downloads,run};
}
test('respalda configuración oculta y Renata cifradas sin incluir Descargas ni cambiar el original',{skip:!supported},t=>{
 const {home,downloads,run}=fixture(t);
 const pass='clave-ficticia-123456';
 const result=run(pass+'\n'+pass+'\n');
 assert.equal(result.status,0,result.stderr);
 assert.match(result.stdout,/RESPALDO CIFRADO Y VERIFICADO/);
 const names=readdirSync(downloads);
 const archive=join(downloads,names.find(n=>n.endsWith('.enc')));
 assert.equal(readFileSync(archive).includes(Buffer.from('credencial ficticia de ensayo')),false);
 const decoded=spawnSync('openssl',['enc','-d','-aes-256-cbc','-pbkdf2','-iter','200000','-md','sha256','-pass','pass:'+pass,'-in',archive]);
 assert.equal(decoded.status,0);
 const list=spawnSync('tar',['-tzf','-'],{input:decoded.stdout,encoding:'utf8'});
 assert.equal(list.status,0);
 assert.match(list.stdout,/\.\/\.gestlok-wai-produccion\/config\.private\.json/);
 assert.match(list.stdout,/\.\/renata\/estado/);
 assert.doesNotMatch(list.stdout,/storage|no-incluir/);
 assert.equal(readFileSync(join(home,'.gestlok-wai-produccion','config.private.json'),'utf8'),'credencial ficticia de ensayo');
});
test('contraseñas diferentes no generan archivo ni modifican la configuración',{skip:!supported},t=>{
 const {home,downloads,run}=fixture(t);
 const result=run('una-clave-larga-123\notra-clave-larga-123\n');
 assert.notEqual(result.status,0);
 assert.deepEqual(readdirSync(downloads),['no-incluir']);
 assert.equal(readFileSync(join(home,'.gestlok-wai-produccion','config.private.json'),'utf8'),'credencial ficticia de ensayo');
});

function missingOpenSSL(root, fail=false){
 const bin=join(root,'bin');
 mkdirSync(bin);
 const find=cmd=>spawnSync('bash',['-c','command -v "$1"','test',cmd],{encoding:'utf8'}).stdout.trim();
 for(const cmd of ['bash','tar','gzip','mktemp','date','grep','rm','mv','wc','ln']){
  symlinkSync(find(cmd),join(bin,cmd));
 }
 const pkg=join(bin,'pkg');
 const bash=find('bash');
 const openssl=find('openssl');
 writeFileSync(pkg,'#!'+bash+'\n'+
   'printf "%s\\n" "$*" > "$INSTALL_LOG"\n'+
   (fail?'exit 1\n':'ln -s "'+openssl+'" "$INSTALL_BIN/openssl"\n'));
 chmodSync(pkg,0o700);
 return {PATH:bin,INSTALL_BIN:bin,INSTALL_LOG:join(root,'install.log')};
}
test('si faltaba openssl instala exclusivamente openssl-tool y completa la copia',{skip:!supported},t=>{
 const {root,downloads,run}=fixture(t);
 const env=missingOpenSSL(root);
 const pass='clave-ficticia-123456';
 const result=run(pass+'\n'+pass+'\n',env);
 assert.equal(result.status,0,result.stderr);
 assert.match(result.stdout,/RESPALDO CIFRADO Y VERIFICADO/);
 assert.equal(readFileSync(env.INSTALL_LOG,'utf8').trim(),'install -y openssl-tool');
 assert.equal(readdirSync(downloads).filter(n=>n.endsWith('.enc')).length,1);
});
test('si no se puede instalar openssl-tool falla sin dejar una copia parcial',{skip:!supported},t=>{
 const {root,downloads,run}=fixture(t);
 const env=missingOpenSSL(root,true);
 const result=run('',env);
 assert.notEqual(result.status,0);
 assert.match(result.stderr,/No se pudo instalar/);
 assert.deepEqual(readdirSync(downloads),['no-incluir']);
});
