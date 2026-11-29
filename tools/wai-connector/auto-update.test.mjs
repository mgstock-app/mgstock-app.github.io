import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rm,cp} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {EventEmitter} from 'node:events';
import {buildBundle,createUpdater,engineEntry,ENGINE_FILES,UPDATE_URL} from './auto-update.mjs';
import {supervise} from './engine-supervisor.mjs';
async function fixture(t){
 const root=await mkdtemp(join(tmpdir(),'wai-update-')),next=await mkdtemp(join(tmpdir(),'wai-next-'));
 t.after(async()=>{await rm(root,{recursive:true,force:true});await rm(next,{recursive:true,force:true});});
 for(const n of [...ENGINE_FILES,'package-lock.json']){await cp(join(import.meta.dirname,n),join(root,n));await cp(join(import.meta.dirname,n),join(next,n));}
 await writeFile(join(next,'connector.mjs'),'// new engine\nexport const version=2;');
 await writeFile(join(root,'engine-baseline.txt'),'100');
 const bundle=await buildBundle(next,101,101);
 let response=bundle;
 const options={root,env:'produccion',fetcher:async(url,opts)=>{assert.equal(url,UPDATE_URL);assert.equal(opts.redirect,'error');if(response===null)throw Error('offline');return new Response(JSON.stringify(response));}};
 return {root,next,bundle,options,set:v=>{response=v;}};
}
test('actualiza código compatible de forma atómica, conserva configuración y vuelve a la versión anterior',async t=>{
 const f=await fixture(t);const secret=join(f.root,'config.private.json');await writeFile(secret,'private pairing unchanged');
 const u=await createUpdater(f.options);assert.equal(await u.current(),null);
 const candidate=await u.check();assert.equal(candidate.digest,f.bundle.digest);
 assert.equal(await u.current(),null); // staged, not active before worker ready
 assert.equal(await readFile(engineEntry(f.root,'produccion',candidate.digest),'utf8'),'// new engine\nexport const version=2;');
 await u.commit(candidate);
 const restarted=await createUpdater(f.options);assert.deepEqual(await restarted.current(),candidate);
 assert.equal(await restarted.check(),null);
 assert.equal(await readFile(secret,'utf8'),'private pairing unchanged');
 assert.equal(await restarted.rollback(candidate),null);
 assert.equal(await restarted.check(),null); // failed publication never loops
 assert.equal(await (await createUpdater({...f.options,env:'prueba'})).current(),null);
});
test('red caída, archivo alterado, paquete viejo o dependencias distintas no cambian el motor',async t=>{
 const f=await fixture(t),u=await createUpdater(f.options);
 f.set(null);await assert.rejects(u.check());assert.equal(await u.current(),null);
 f.set({...f.bundle,files:{...f.bundle.files,'connector.mjs':'tampered'}});assert.equal(await u.check(),null);
 f.set({...f.bundle,revision:99});assert.equal(await u.check(),null);
 f.set({...f.bundle,lock:'a'.repeat(64)});assert.equal(await u.check(),null);
 f.set({...f.bundle,files:{...f.bundle.files,'../config.private.json':'evil'}});assert.equal(await u.check(),null);
 await writeFile(join(f.next,'connector.mjs'),'export const = syntax error');
 f.set(await buildBundle(f.next,102,102));await assert.rejects(u.check());assert.equal(await u.current(),null);
 assert.throws(()=>engineEntry(f.root,'produccion','../other'));
});
test('si la publicación es el mismo motor no reinicia ni descarga una segunda copia',async t=>{
 const f=await fixture(t),u=await createUpdater(f.options);
 f.set(await buildBundle(f.root,102,102));assert.equal(await u.check(),null);assert.equal(await u.current(),null);
 f.set(f.bundle);assert.equal(await u.check(),null); // no downgrade
});
test('el supervisor espera el cierre voluntario; si la nueva versión no arranca vuelve a la anterior',async ()=>{
 const calls=[],candidate={digest:'a'.repeat(64),release:10};let running=true,checked=false,workers=0;
 const updater={current:async()=>null,check:async()=>{if(checked)return null;checked=true;return candidate;},commit:async()=>calls.push('commit'),reject:async()=>calls.push('reject'),rollback:async()=>null};
 await supervise({root:'fake',env:'produccion',worker:'fake',available:async()=>running,interval:5,restartDelay:1,readyTimeout:50,updaterFactory:async()=>updater,spawnWorker:(_exe,args)=>{
  const w=new EventEmitter();w.connected=true;const version=args.at(-1);workers++;calls.push(version||'base');
  const close=code=>{w.connected=false;w.emit('close',code);};
  w.kill=()=>close(1);
  w.send=()=>{if(!calls.includes('drain')){calls.push('drain');setTimeout(()=>{calls.push('finished');close(75);},12);}};
  if(workers===1)setTimeout(()=>w.emit('message',{type:'wai-ready'}),1);
  if(version)setTimeout(()=>close(1),1);
  if(workers===3)setTimeout(()=>{running=false;close(0);},1);
  return w;
 }});
 assert.deepEqual(calls,['base','drain','finished',candidate.digest,'reject','base']);
});

test('mismo código y lockfile en Windows CRLF y Linux LF tienen igual versión',async t=>{
 const f=await fixture(t),before=await buildBundle(f.root,100);
 for(const n of [...ENGINE_FILES,'package-lock.json']){
  const v=await readFile(join(f.root,n),'utf8');await writeFile(join(f.root,n),v.replace(/\r?\n/g,'\r\n'));
 }
 assert.equal((await buildBundle(f.root,100)).digest,before.digest);
});
