import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp,rm,realpath,readFile,writeFile,access} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {acquireSessionLock,localEncryptedAuth} from './v2-auth-standalone.mjs';
const deps={initAuthCreds:()=>({registered:true,fixture:'original'}),BufferJSON:{replacer:(_,v)=>v,reviver:(_,v)=>v},proto:{Message:{AppStateSyncKeyData:{fromObject:x=>x}}}};
const kernelPlatform=['win32','linux','android'].includes(process.platform);
const options={skip:!kernelPlatform};
const fixture=()=>({context:'wai-v2-synthetic-test',deps});
async function temp(){return mkdtemp(join(await realpath(tmpdir()),'wai-auth-lock-'));}
async function withRoot(fn){const root=await temp();try{return await fn(root);}finally{await rm(root,{recursive:true,force:true});}}
test('kernel and marker refuse another process, preserve independent stores, then release',options,()=>withRoot(async root=>{
 const a=await localEncryptedAuth({directory:join(root,'a'),...fixture()});
 try{
  await assert.rejects(localEncryptedAuth({directory:join(root,'a'),...fixture()}),{code:'EADDRINUSE'});
  const b=await localEncryptedAuth({directory:join(root,'b'),...fixture()});await b.close();
 }finally{await a.close();}
 const again=await localEncryptedAuth({directory:join(root,'a'),...fixture()});await again.close();
 await assert.rejects(access(join(root,'a','engine.lock')),{code:'ENOENT'});
}));
test('legacy live PID refuses even if kernel is free; corrupt markers remain unchanged',options,()=>withRoot(async root=>{
 const path=join(root,'engine.lock');
 await writeFile(path,String(process.pid),{mode:0o600});
 await assert.rejects(acquireSessionLock(root),/bloqueo antiguo no verificable/);
 assert.equal(await readFile(path,'utf8'),String(process.pid));
 await writeFile(path,'invalid marker',{mode:0o600});
 await assert.rejects(acquireSessionLock(root),/bloqueo antiguo no verificable/);
 assert.equal(await readFile(path,'utf8'),'invalid marker');
}));
test('dead legacy PID can be migrated, no session or key lost',options,()=>withRoot(async root=>{
 const auth=await localEncryptedAuth({directory:root,...fixture()});await auth.close();
 const exitChild=spawn(process.execPath,['-e','process.exit(0)']);
 const pid=exitChild.pid;await once(exitChild,'exit');
 await writeFile(join(root,'engine.lock'),String(pid),{mode:0o600});
 const encrypted=await readFile(join(root,'session.enc'));
 const recovered=await localEncryptedAuth({directory:root,...fixture()});
 try{assert.equal(recovered.state.creds.fixture,'original');assert.deepEqual(await readFile(join(root,'session.enc')),encrypted);}finally{await recovered.close();}
}));
test('SIGKILL simulates phone shutdown: kernel released, stale marker replaced and encrypted auth restored',{...options,timeout:15000},()=>withRoot(async root=>{
 const u=new URL('./v2-auth-standalone.mjs',import.meta.url).href;
 const src='import {localEncryptedAuth} from '+JSON.stringify(u)+'; const deps={initAuthCreds:()=>({registered:true,fixture:"original"}),BufferJSON:{replacer:(_,v)=>v,reviver:(_,v)=>v},proto:{Message:{AppStateSyncKeyData:{fromObject:x=>x}}}};const a=await localEncryptedAuth({directory:'+JSON.stringify(root)+',context:"wai-v2-synthetic-test",deps});a.state.creds.fixture="persistido";await a.saveCreds();console.log("ready");setInterval(()=>{},1000);';
 const child=spawn(process.execPath,['--input-type=module','-e',src],{stdio:['ignore','pipe','inherit']});
 try{
  const ready=await Promise.race([once(child.stdout,'data').then(([x])=>String(x)),once(child,'exit').then(()=>{throw Error('Child exited early');})]);assert.match(ready,/ready/);
  await assert.rejects(localEncryptedAuth({directory:root,...fixture()}),{code:'EADDRINUSE'});
  const done=once(child,'exit');child.kill('SIGKILL');await done;
  assert.match(await readFile(join(root,'engine.lock'),'utf8'),/wai-v2-kernel-lock-v1/);
  const encrypted=await readFile(join(root,'session.enc'));
  const restored=await localEncryptedAuth({directory:root,...fixture()});
  try{assert.equal(restored.state.creds.fixture,'persistido');assert.deepEqual(await readFile(join(root,'session.enc')),encrypted);}finally{await restored.close();}
 }finally{if(child.exitCode===null&&child.signalCode===null){const done=once(child,'exit');child.kill('SIGKILL');await done;}}
}));
