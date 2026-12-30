import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,writeFile,symlink,readFile,realpath} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createDeviceStateStore} from './v2-device-state.mjs';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
test('new enrollment explicit, stop survives new process, no reactivation or downgrade',async()=>{
 const directory=await mkdtemp(join(await realpath(tmpdir()),'wai-state-test-'));
 const build=()=>createDeviceStateStore({directory,sucursal:id(1),equipo:id(2)});
 try{
  let s=build();assert.equal(await s.load(),null);await s.provision();assert.equal((await s.load()).estado,'activo');
  await s.save({estado:'retiro_pendiente',secuencia:1,orden:id(3)});
  s=build();assert.equal((await s.load()).estado,'retiro_pendiente');
  await assert.rejects(()=>s.provision(),/EEXIST/);
  await assert.rejects(()=>s.save({estado:'activo',secuencia:2,orden:id(4)}),/reactivar/);
  await assert.rejects(()=>s.save({estado:'apagado',secuencia:2,orden:id(4)}),/Transición/);
  await s.save({estado:'retirado',secuencia:1,orden:id(3)});assert.equal((await build().load()).estado,'retirado');
 }finally{await rm(directory,{recursive:true,force:true});}
});
test('corrupt state and local symbolic link are rejected without modifying unrelated file',async()=>{
 const directory=await mkdtemp(join(await realpath(tmpdir()),'wai-state-test-')); const p=join(directory,'wai-v2-'+id(1)+'-'+id(2)+'.json');
 const s=createDeviceStateStore({directory,sucursal:id(1),equipo:id(2)});
 try{
  await writeFile(p,'broken');await assert.rejects(()=>s.load());await assert.rejects(()=>s.provision(),/EEXIST/);
  await rm(p);const other=join(directory,'unrelated.txt');await writeFile(other,'preserve');await symlink(other,p);
  await assert.rejects(()=>s.load(),/inválido/);
  assert.equal(await readFile(other,'utf8'),'preserve');
 }finally{await rm(directory,{recursive:true,force:true});}
});

test('explicit recovery is limited to unsigned transient OFF; signed stop/retirement never rearmed',async()=>{
 const directory=await mkdtemp(join(await realpath(tmpdir()),'wai-state-recovery-'));
 try{
  const s=createDeviceStateStore({directory,sucursal:id(1),equipo:id(2)});await s.provision();
  await s.save({estado:'apagado',secuencia:0,orden:null});
  await assert.rejects(s.recoverUnsignedStop());await s.recoverUnsignedStop({confirmed:true});assert.equal((await s.load()).estado,'activo');
  await s.save({estado:'apagado',secuencia:1,orden:id(3)});await assert.rejects(s.recoverUnsignedStop({confirmed:true}));assert.equal((await s.load()).estado,'apagado');
 }finally{await rm(directory,{recursive:true,force:true});}
});
