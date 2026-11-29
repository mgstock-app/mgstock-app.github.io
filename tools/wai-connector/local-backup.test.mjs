import test from 'node:test';
import assert from 'node:assert/strict';
import {newLocalIdentity,wrapLineKey,unwrapLineKey,decodeLocalInventory,provisionLocalBackups} from './local-backup.mjs';
import {lineKey,createRemoteStore} from './remote-auth.mjs';
import {validateLocalConfig,localRoot} from './local-config.mjs';
import {PROD_URL,TEST_URL,privateRoot} from './config.mjs';
const a='aaaaaaaa-0000-4000-8000-000000000001',b='bbbbbbbb-0000-4000-8000-000000000002',key='f'.repeat(64),one=newLocalIdentity(),other=newLocalIdentity();
test('la PC local solo descifra la clave de su línea y no recibe la clave central',()=>{
 const envelope=wrapLineKey(key,a,one.publicKey),raw=unwrapLineKey(one.privateKey,a,envelope);
 assert.deepEqual(raw,lineKey(key,a));assert.notDeepEqual(raw,lineKey(key,b));assert.notEqual(raw.toString('hex'),key);
 assert.throws(()=>unwrapLineKey(other.privateKey,a,envelope));assert.throws(()=>unwrapLineKey(one.privateKey,b,envelope));
 assert.equal(decodeLocalInventory({ok:true,sessions:[{id:b,envelope}]},one.privateKey),null);
 assert.deepEqual(decodeLocalInventory({ok:true,sessions:[{id:a,envelope}]},one.privateKey).sessions[0].encryptionKey,raw);
});
test('central entrega un sobre cifrado exclusivamente al dispositivo aprobado',async()=>{
 const calls=[];await provisionLocalBackups(async(n,params)=>{calls.push(params);return calls.length===1?[{id:a,dispositivo:b,publica:one.publicKey}]:{ok:true};},key,b);
 assert.equal(calls.length,2);assert.equal(calls[1].p_id,a);assert.equal(calls[1].p_dispositivo,b);assert.deepEqual(unwrapLineKey(one.privateKey,a,calls[1].p_sobre),lineKey(key,a));
});
test('el conector local puede leer la sesión cifrada ya existente sin clave global',async()=>{
 const rows={};const call=async(a,p)=>{if(a==='guardar'){for(const c of p.p_cambios)rows[c.k]=c.v;return {ok:true};}return {ok:true,valores:rows};};
 const central=createRemoteStore({call,lineId:a,centralKey:key});
 const local=createRemoteStore({call,lineId:a,encryptionKey:unwrapLineKey(one.privateKey,a,wrapLineKey(key,a,one.publicKey))});
 await central.set([{tipo:'creds',clave:'creds',texto:'sesion ficticia'}]);
 assert.equal((await local.get('creds',['creds'])).creds,'sesion ficticia');
});
test('config de comercio no acepta credenciales globales ni cruza entornos',()=>{
 const pub='x.'+Buffer.from(JSON.stringify({role:'anon',ref:new URL(PROD_URL).hostname.split('.')[0]})).toString('base64url')+'.x';
 const c={entorno:'produccion',url:PROD_URL,anonKey:pub,local:true,deviceId:a,sucursal:b,token:one.token,privateKey:one.privateKey};
 assert.equal(validateLocalConfig(c).sucursal,b);
 assert.throws(()=>validateLocalConfig({...c,centralKey:key}));
 assert.throws(()=>validateLocalConfig({...c,url:TEST_URL}));
 assert.notEqual(localRoot('produccion'),privateRoot('produccion'));assert.notEqual(localRoot('produccion'),localRoot('prueba'));
});
test('cuando vuelve el central, la PC local cierra el socket antes de liberar el turno',async()=>{
 const {createCentral}=await import('./central.mjs');
 const log=[];let centralBack=false;
 const backup=createCentral({inventory:async action=>{
  if(action==='liberar'){log.push('lease');return {ok:true};}
  return centralBack?{ok:true,sessions:[],cede_central:true}:{ok:true,sessions:[{id:a,number:'+5491100000001',key}]};
 },create:()=>({tick:async()=>{},close:async()=>{log.push('socket');}})});
 await backup.tick();assert.equal(backup.size(),1);centralBack=true;await backup.tick();
 assert.equal(backup.size(),0);assert.deepEqual(log,['socket','lease']);
});
