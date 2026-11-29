import test from 'node:test';
import assert from 'node:assert/strict';
import {parseAndroidCode,pairAndroid} from './pair-android.mjs';
import {TEST_URL,PROD_URL} from './config.mjs';
const secret='a'.repeat(64),token='b'.repeat(64),id='00000000-0000-4000-8000-000000000001',local='00000000-0000-4000-8000-000000000002';
const anonKey=url=>'header.'+Buffer.from(JSON.stringify({role:'anon',ref:new URL(url).hostname.split('.')[0]})).toString('base64url')+'.signature';
const configs={prueba:{url:TEST_URL,anonKey:anonKey(TEST_URL)},produccion:{url:PROD_URL,anonKey:anonKey(PROD_URL)}};
const identityFactory=()=>({token,publicKey:'public test',privateKey:'private test'});
test('Android code selects the exact environment, never a Windows code',()=>{
 assert.deepEqual(parseAndroidCode('AT-'+secret),{entorno:'prueba',secret});
 assert.equal(parseAndroidCode('AP-'+secret).entorno,'produccion');
 for(const value of ['T-'+secret,'P-'+secret,secret,'AT-'+secret+'x','AT-'+secret.toUpperCase()])assert.throws(()=>parseAndroidCode(value));
});
test('enrollment uses scoped credentials and is only persisted after Android grant',async()=>{
 let saved,posted;
 const deps={loadPublic:async()=>configs,identityFactory,exists:async()=>false,request:async(url,opt)=>{posted={url,...JSON.parse(opt.body)};return{ok:true,json:async()=>({id,sucursal:local,tipo:'android'})}},save:async c=>{saved=c;}};
 assert.equal(await pairAndroid('AT-'+secret,'Celular Munro',deps),'prueba');
 assert.equal(posted.url,TEST_URL+'/rest/v1/rpc/gestlok_chat_wai_respaldo_vincular');assert.equal(posted.p_codigo,secret);
 assert.equal(saved.sucursal,local);assert.equal(saved.token,token);assert.equal(saved.local,true);assert.equal(saved.centralKey,undefined);assert.equal(saved.sessions,undefined);
 saved=null;
 await assert.rejects(pairAndroid('AT-'+secret,'PC',{...deps,request:async()=>({ok:true,json:async()=>({id,sucursal:local,tipo:'windows'})})}),/no autorizado/);assert.equal(saved,null);
 await assert.rejects(pairAndroid('AT-'+secret,'otro',{...deps,exists:async()=>true}),/ya está vinculado/);
 await assert.rejects(pairAndroid('AT-'+secret,'otro',{...deps,loadPublic:async()=>({prueba:{url:PROD_URL,anonKey:anonKey(PROD_URL)}})}),/pública inválida/);
});
