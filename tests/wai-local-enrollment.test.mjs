import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const source=readFileSync('public/chat/wai/wai.js','utf8');
function harness(device,equipos=[]){
 const calls=[];
 const c={generation:1,destroyed:false,sessionLocal:{id:'store'},trialEnvironment:()=>false,
 localPCRequest:async(path,payload)=>{calls.push({path,payload});return path==='/status'?device:{ok:true};},
 rpc:async(name,args)=>{calls.push({name,args});return args.p_accion==='codigo'?{codigo:'a'.repeat(64)}:{habilitado:true,equipos};}};
 vm.createContext(c);vm.runInContext(source.slice(source.indexOf('async function enrollLocalPC('),source.indexOf('let localEnrollment=')),c);
 return {c,calls};
}
test('new PC enrolls with private one-use code, without a UI action',async()=>{
 const {c,calls}=harness({paired:false});assert.equal(await c.enrollLocalPC('store'),true);
 assert.deepEqual(calls.map(x=>x.path||x.args.p_accion),['listar','/status','codigo','/pair']);
 assert.equal(calls[3].payload.codigo,'P-'+'a'.repeat(64));
});
test('same approved PC is idempotent and never requests a new QR or code',async()=>{
 const {c,calls}=harness({paired:true,deviceId:'pc',sucursal:'store'},[{id:'pc',tipo:'windows',aprobado:true}]);
 assert.equal(await c.enrollLocalPC('store'),true);assert.equal(calls.length,2);
});
test('foreign, revoked or missing local configuration cannot replace an authorised PC',async()=>{
 for(const device of [{paired:false},{paired:true,deviceId:'other',sucursal:'store'},{paired:true,deviceId:'pc',sucursal:'other'}]){
  const {c,calls}=harness(device,[{id:'pc',tipo:'windows',aprobado:true}]);
  await assert.rejects(c.enrollLocalPC('store'));assert.equal(calls.length,2);
 }
});
test('logout during the probe cannot generate or redeem enrollment codes',async()=>{
 const {c,calls}=harness({paired:false});c.localPCRequest=async()=>{c.generation++;return {paired:false};};
 assert.equal(await c.enrollLocalPC('store'),false);assert.deepEqual(calls.map(x=>x.args.p_accion),['listar']);
});
test('an absent bridge cannot generate server enrollment codes',async()=>{
 const {c,calls}=harness({});c.localPCRequest=async()=>{throw Error('offline');};
 await assert.rejects(c.enrollLocalPC('store'),/offline/);assert.deepEqual(calls.map(x=>x.args.p_accion),['listar']);
});

test('automatic enrollment does not probe loopback if a Windows PC is already approved',async()=>{
 const {c,calls}=harness({},[{id:'pc',tipo:'windows',aprobado:true}]);
 assert.equal(await c.enrollLocalPC('store',{skipIfAuthorized:true}),'authorized');
 assert.deepEqual(calls.map(x=>x.args.p_accion),['listar']);
});
