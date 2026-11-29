import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {acquireProcessLock,lockAddress} from './process-lock.mjs';

test('identidad estable y distinta para cada usuario, entorno y rol',()=>{
 const root=join(tmpdir(),'wai-profile');
 assert.equal(lockAddress(root,'worker'),lockAddress(root,'worker'));
 assert.notEqual(lockAddress(root,'worker'),lockAddress(root,'supervisor'));
 assert.notEqual(lockAddress(root,'worker'),lockAddress(root+'-otro','worker'));
 if(process.platform==='win32')assert.ok(lockAddress(root,'worker').startsWith('\\\\.\\pipe\\'));
});
const kernelSocketsAvailable=async()=>{
 try{const release=await acquireProcessLock(join(tmpdir(),'wai-probe-'+process.pid),'worker');await release?.();return true;}
 catch(e){if(process.platform==='linux'&&e.code==='EPERM')return false;throw e;}
};
const supported=await kernelSocketsAvailable();
const testOptions={skip:supported?false:'El sandbox local no permite sockets Unix; se ejecuta en Windows CI',timeout:15000};
test('bloqueos nativos independientes por usuario, entorno y rol',testOptions,async()=>{
 const root=await mkdtemp(join(tmpdir(),'gestlok-wai-'));
 try{
  const prod=join(root,'produccion'),demo=join(root,'prueba');
  const a=await acquireProcessLock(prod,'supervisor');
  const b=await acquireProcessLock(prod,'worker');
  const c=await acquireProcessLock(demo,'supervisor');
  assert.ok(a&&b&&c);
  assert.equal(await acquireProcessLock(prod,'supervisor'),null);
  assert.equal(await acquireProcessLock(prod,'worker'),null);
  assert.notEqual(lockAddress(prod,'worker'),lockAddress(demo,'worker'));
  await Promise.all([a(),b(),c()]);
  const again=await acquireProcessLock(prod,'supervisor');assert.ok(again);await again();
 }finally{await rm(root,{recursive:true,force:true});}
});
test('corte abrupto libera el bloqueo del kernel aunque quede un PID obsoleto',testOptions,async()=>{
 const root=await mkdtemp(join(tmpdir(),'gestlok-wai-power-'));
 let child;
 try{
  await writeFile(join(root,'worker.lock'),''); // old empty PID file after abrupt shutdown
  const lockModule=new URL('./process-lock.mjs',import.meta.url).href;
  child=spawn(process.execPath,['--input-type=module','-e',`import {acquireProcessLock} from ${JSON.stringify(lockModule)}; const lock=await acquireProcessLock(${JSON.stringify(root)},'worker'); if(!lock)process.exit(2); console.log('ready');`],{stdio:['ignore','pipe','inherit']});
  const ready=await Promise.race([once(child.stdout,'data').then(([data])=>String(data)),once(child,'exit').then(([code])=>{throw Error('Proceso de prueba terminó: '+code);})]);assert.match(ready,/ready/);
  assert.equal(await acquireProcessLock(root,'worker'),null);
  const exited=once(child,'exit');child.kill('SIGKILL');await exited;
  const recovered=await acquireProcessLock(root,'worker');assert.ok(recovered);await recovered();
 }finally{if(child?.exitCode===null&&child?.signalCode===null)child.kill('SIGKILL');await rm(root,{recursive:true,force:true});}
});
