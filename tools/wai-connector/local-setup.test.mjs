import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {parseWindowsCode,pairWindows} from './local-setup.mjs';
import {TEST_URL,PROD_URL} from './config.mjs';
const secret='c'.repeat(64),token='d'.repeat(64),id='00000000-0000-4000-8000-000000000011',local='00000000-0000-4000-8000-000000000012';
const anonKey=url=>'header.'+Buffer.from(JSON.stringify({role:'anon',ref:new URL(url).hostname.split('.')[0]})).toString('base64url')+'.signature';
const both={prueba:{url:TEST_URL,anonKey:anonKey(TEST_URL)},produccion:{url:PROD_URL,anonKey:anonKey(PROD_URL)}};
const identityFactory=()=>({token,publicKey:'public test',privateKey:'private test'});
const ok=tipo=>async()=>({ok:true,json:async()=>({id,sucursal:local,tipo,aprobado:true})});

test('Windows code selects its environment and rejects Android or malformed codes',()=>{
 assert.deepEqual(parseWindowsCode(' T-'+secret+' '),{entorno:'prueba',secret});
 assert.equal(parseWindowsCode('P-'+secret).entorno,'produccion');
 for(const v of ['AT-'+secret,'AP-'+secret,secret,'T-'+secret.slice(1),'T-'+secret.toUpperCase(),'',null])assert.throws(()=>parseWindowsCode(v),e=>e.motivo==='codigo');
});

test('trial edition cannot pair to production; commercial edition pairs only its branch',async()=>{
 let saved=null,posted;
 const base={identityFactory,exists:async()=>false,machine:()=>'PC-CAJA',save:async c=>{saved=c;}};
 await assert.rejects(pairWindows('P-'+secret,'',{...base,loadPublic:async()=>({prueba:both.prueba}),request:ok('windows')}),e=>e.motivo==='entorno');
 assert.equal(saved,null);
 const e=await pairWindows('P-'+secret,'',{...base,loadPublic:async()=>both,request:async(url,opt)=>{posted={url,...JSON.parse(opt.body)};return ok('windows')();}});
 assert.equal(e,'produccion');
 assert.equal(posted.url,PROD_URL+'/rest/v1/rpc/gestlok_chat_wai_respaldo_vincular');
 assert.equal(posted.p_codigo,secret);assert.equal(posted.p_nombre,'PC-CAJA');
 assert.equal(saved.sucursal,local);assert.equal(saved.local,true);assert.equal(saved.centralKey,undefined);assert.equal(saved.sessions,undefined);
});

test('expired, Android-type, offline or already-linked enrollments never save anything',async()=>{
 let saved=null;
 const base={loadPublic:async()=>both,identityFactory,exists:async()=>false,save:async c=>{saved=c;}};
 await assert.rejects(pairWindows('T-'+secret,'PC',{...base,request:async()=>({ok:true,json:async()=>null})}),e=>e.motivo==='vencido');
 await assert.rejects(pairWindows('T-'+secret,'PC',{...base,request:ok('android')}),e=>e.motivo==='vencido');
 await assert.rejects(pairWindows('T-'+secret,'PC',{...base,request:async()=>{throw Error('offline');}}),e=>e.motivo==='red');
 await assert.rejects(pairWindows('T-'+secret,'PC',{...base,exists:async()=>true,request:ok('windows')}),e=>e.motivo==='vinculado');
 await assert.rejects(pairWindows('T-'+secret,'PC',{...base,loadPublic:async()=>({prueba:{url:PROD_URL,anonKey:anonKey(PROD_URL)}}),request:ok('windows')}),e=>e.motivo==='config');
 for(const result of [{error:'equipo_existente'},{id,sucursal:local,tipo:'windows',aprobado:false},{id,sucursal:local,tipo:'windows'}]){
  await assert.rejects(pairWindows('T-'+secret,'PC',{...base,request:async()=>({ok:true,json:async()=>result})}),e=>e.motivo===(result.error?'ocupado':'noautorizado'));
 }
 assert.equal(saved,null);
});

test('launcher protocol: stdin JSON in, fixed marker out, no secret echoed',()=>{
 const run=input=>spawnSync(process.execPath,[fileURLToPath(new URL('./local-setup.mjs',import.meta.url)),'--stdin'],{input,encoding:'utf8',timeout:15000});
 for(const input of ['{"codigo":"X-123"}','no json','x'.repeat(2000)]){
  const r=run(input);
  assert.equal(r.status,1);assert.equal(r.stdout,'GESTLOK_PAIR_FAILED:codigo\n');assert.equal(r.stderr,'');
 }
});
