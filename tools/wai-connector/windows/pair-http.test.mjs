import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {startLocalStatus} from '../local-config.mjs';
import {pairingServer} from './pair-http.mjs';
test('pairing rejects foreign origins and cross-environment codes',async()=>{
 let calls=0;
 const port=17484;
 const server=pairingServer({port,pair:async()=>{calls++;return 'produccion';}});
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',resolve);});
 try{
  const send=(origin,codigo)=>fetch('http://127.0.0.1:'+port+'/pair',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({codigo})});
  const secret='a'.repeat(64);
  assert.equal((await send('https://example.com','P-'+secret)).status,403);
  assert.equal((await send('https://gestlok.com.ar','T-'+secret)).status,400);
  assert.equal((await send('https://gestlok.com.ar','P-short')).status,400);
  assert.equal(calls,0);
  const response=await send('https://gestlok.com.ar','P-'+secret);
  assert.equal(response.status,200);
  assert.equal(response.headers.get('access-control-allow-origin'),'https://gestlok.com.ar');
  assert.equal(calls,1);
 }finally{await new Promise(resolve=>server.close(resolve));}
});
test('status is scoped to origin and exposes only identity, never private credentials',async()=>{
 const port=17485,server=pairingServer({port,environment:'P',load:async()=>({deviceId:'pc',sucursal:'local',token:'private',privateKey:'secret'})});
 await new Promise(resolve=>server.listen(port,'127.0.0.1',resolve));
 try{
  const send=(origin,body='{}',path='/status')=>fetch('http://127.0.0.1:'+port+path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body});
  assert.equal((await send('https://gestlok-prueba.vercel.app')).status,403);
  assert.equal((await send('https://evil.example')).status,403);
  assert.deepEqual(await (await send('https://gestlok.com.ar')).json(),{ok:true,paired:true,deviceId:'pc',sucursal:'local'});
  assert.equal((await send('https://gestlok.com.ar','x'.repeat(1025))).status,413);
  const preflight=await fetch('http://127.0.0.1:'+port+'/status',{method:'OPTIONS',headers:{Origin:'https://gestlok.com.ar','Access-Control-Request-Private-Network':'true'}});
  assert.equal(preflight.status,204);assert.equal(preflight.headers.get('access-control-allow-private-network'),'true');
 }finally{await new Promise(resolve=>server.close(resolve));}
});

test('paired engine serves status on the production port without enabling pairing',async()=>{
 const server=startLocalStatus({entorno:'produccion',deviceId:'pc',sucursal:'local',token:'private',privateKey:'secret'});
 await once(server,'listening');
 try{
  const send=(origin,path='/status')=>fetch('http://127.0.0.1:17483'+path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:'{}'});
  assert.equal((await send('https://gestlok-prueba.vercel.app')).status,403);
  assert.equal((await send('https://gestlok.com.ar','/pair')).status,403);
  const response=await send('https://gestlok.com.ar');
  assert.equal(response.headers.get('access-control-allow-origin'),'https://gestlok.com.ar');
  assert.deepEqual(await response.json(),{ok:true,paired:true,deviceId:'pc',sucursal:'local'});
  const preflight=await fetch('http://127.0.0.1:17483/status',{method:'OPTIONS',headers:{Origin:'https://gestlok.com.ar','Access-Control-Request-Private-Network':'true'}});
  assert.equal(preflight.status,204);
  assert.equal(preflight.headers.get('access-control-allow-private-network'),'true');
 }finally{await new Promise(resolve=>server.close(resolve));}
});
