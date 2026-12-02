import test from 'node:test';
import assert from 'node:assert/strict';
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
