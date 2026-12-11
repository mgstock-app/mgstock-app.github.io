import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash,webcrypto} from 'node:crypto';
import {runInNewContext} from 'node:vm';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const source=read('public/g/invitacion.js');
const token='a'.repeat(21)+'A';
const hash=createHash('sha256').update('gestlok-ruleta-link-v1:'+token).digest('hex');
test('La URL corta redirige a la ruleta ya existente, sin API nueva para el cliente',async()=>{
 const calls=[];
 const status={textContent:''};
 await runInNewContext(source,{location:{hash:'#'+token,replace:url=>calls.push(url)},document:{getElementById:()=>status},crypto:webcrypto,TextEncoder,Uint8Array});
 assert.deepEqual(calls,['/ruleta/index.html#invite='+hash]);
 assert.equal(status.textContent,'');
 assert.equal(('https://gestlok.com.ar/g/#'+token).length,48);
 const html=read('public/g/index.html');
 assert.match(html,/name="referrer" content="no-referrer"/);
 assert.match(html,/name="robots" content="noindex,nofollow"/);
});
test('La ruta corta rechaza enlaces incompletos, no redirige a destinos externos',async()=>{
 for(const hash of ['','#hello','#'+token+'x','#'+token.slice(0,-1)+'b','#https://otro.example/']){
  const status={textContent:''};
  await runInNewContext(source,{location:{hash,replace:()=>assert.fail('unexpected redirect')},document:{getElementById:()=>status},crypto:webcrypto,TextEncoder,Uint8Array});
  assert.match(status.textContent,/Enlace incompleto/);
 }
});
