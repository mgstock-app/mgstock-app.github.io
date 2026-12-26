import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {loadMenuImage,permittedMenuUrl,createMenuImageCache} from './menu-media.mjs';
import {pilotTransport} from './pilot.mjs';
const url='https://gestlok-prueba.vercel.app/chat/carta-wai/empanadas-sabores.jpg';
const bytes=readFileSync(new URL('../../public/chat/carta-wai/empanadas-sabores.jpg',import.meta.url));
test('carta: imagen JPEG real, tamaño limitado y sin redirecciones ni URLs arbitrarias',async()=>{
 for(const u of ['http://127.0.0.1/menu.jpg','https://gestlok-prueba.vercel.app.evil.test/chat/carta-wai/a.jpg',url+'?token=secret','https://gestlok-prueba.vercel.app/chat/carta-wai/../a.jpg'])assert.equal(permittedMenuUrl(u),null);
 const m=await loadMenuImage(url,{fetcher:async(u,opt)=>{assert.equal(u,url);assert.equal(opt.redirect,'error');return new Response(bytes,{headers:{'content-type':'image/jpeg'}});}});
 assert.equal(m.mimetype,'image/jpeg');assert.ok(m.image.equals(bytes));
 await assert.rejects(loadMenuImage(url,{fetcher:async()=>new Response('html',{headers:{'content-type':'image/jpeg'}})}),/Contenido/);
 await assert.rejects(loadMenuImage(url,{fetcher:async()=>new Response(new Uint8Array(2*1024*1024+1),{headers:{'content-type':'image/jpeg'}})}),/grande/);
});
test('conector envía foto como contenido nativo, solo al contacto autorizado',async()=>{
 const target='5491100000003@s.whatsapp.net',other='5491100000004@s.whatsapp.net',now=Date.now();
 let job=null,attempts=0,states=[];
 const p=pilotTransport({active:()=>true,now:()=>now,pollStore:{},decryptVote:()=>{},menuImage:async u=>{assert.equal(u,url);return {image:bytes,mimetype:'image/jpeg'};},
 socket:{sendMessage:async(j,m)=>{attempts++;assert.equal(j,target);assert.ok(m.image.equals(bytes));assert.equal(m.caption,undefined);assert.equal(m.text,undefined);return {key:{id:'native-photo'}};}},
 rpc:async(name,a)=>{if(a.p_accion==='control'){assert.equal(a.p_estado,'opciones_imagen_v2');return {id:'pilot',tester:'+5491100000003',vence_at:new Date(now+60000).toISOString()};}if(a.p_accion==='tomar'){const r=job;job=null;return r;}if(a.p_accion==='resultado'){states.push(a.p_estado);return {ok:true};}}});
 job={id:'j',jid:target,texto:'Carta',imagen_url:url};await p.tick('rev');
 job={id:'wrong',jid:other,texto:'Carta',imagen_url:url};await p.tick('rev');
 assert.equal(attempts,1);assert.deepEqual(states,['aceptado']);
});
test('producción y Prueba admiten únicamente sus propias fotos públicas, incluso cuando cambia el comercio',async()=>{
 const prod='https://gestlok.com.ar/chat/carta-wai/empanadas-promos.jpg';
 const storage=(host)=>'https://'+host+'.supabase.co/storage/v1/object/public/gestlok-chat-cartas/11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222.jpg';
 const custom=storage('vgsepaaewbctjsjcpeta'),trial=storage('irqeitzbfyerxcrogkyh');
 for(const u of [prod,custom]){
  assert.equal(permittedMenuUrl(u,'produccion'),u);
  assert.equal(permittedMenuUrl(u,'prueba'),null);
  const image=await loadMenuImage(u,{environment:'produccion',fetcher:async(v,opt)=>{assert.equal(v,u);assert.equal(opt.redirect,'error');return new Response(bytes,{headers:{'content-type':'image/jpeg'}});}});
  assert.ok(image.image.equals(bytes));assert.equal(image.mimetype,'image/jpeg');
  assert.equal(permittedMenuUrl(u+'?secret=foo','produccion'),null);
 }
 for(const u of [url,trial]){
  assert.equal(permittedMenuUrl(u,'prueba'),u);assert.equal(permittedMenuUrl(u,'produccion'),null);
 }
 assert.equal(permittedMenuUrl('https://gestlok.com.ar.evil.test/chat/carta-wai/almuerzos.jpg','produccion'),null);
 assert.equal(permittedMenuUrl('https://gestlok.com.ar/admin/private.jpg','produccion'),null);
 assert.equal(permittedMenuUrl(prod,'desconocido'),null);
});
test('foto fallida no se repite y despierta inmediatamente el menú de continuación',async()=>{
 const target='5491100000003@s.whatsapp.net',now=Date.now(),calls=[],jobs=[{id:'photo',jid:target,texto:'',imagen_url:url}];let done;
 const complete=new Promise(r=>done=r);
 const p=pilotTransport({active:()=>true,now:()=>now,immediate:true,menuImage:async()=>{throw Error('bad photo');},
 socket:{sendMessage:async(j,m)=>{assert.equal(j,target);calls.push(m);return {key:{id:'second'}};}},
 rpc:async(_n,a)=>{
  if(a.p_accion==='control')return {id:'pilot',tester:'+5491100000003',vence_at:new Date(now+60000).toISOString(),siguiente_v2:true};
  if(a.p_accion==='tomar_accion')assert.fail('Separate RPC');
  if(a.p_accion==='tomar'){assert.equal(a.p_texto,'siguiente_v2');return jobs.shift()||null;}
  if(a.p_accion==='resultado'){if(a.p_mensaje==='photo'){assert.equal(a.p_estado,'incierto');assert.equal(a.p_texto,'foto_descarga_fallida');jobs.push({id:'next',jid:target,texto:'Continuar con el menú'});}else{assert.equal(a.p_estado,'aceptado');done();}return {ok:true};}
 }});
 await p.tick('rev');await Promise.race([complete,new Promise((_,reject)=>setTimeout(()=>reject(Error('No continuó tras la foto')),500))]);
 assert.deepEqual(calls,[{text:'Continuar con el menú'}]);
});


test('si WhatsApp no confirma una foto preparada, no se repite y se distingue del fallo de descarga',async()=>{
 const target='5491100000003@s.whatsapp.net',now=Date.now(),jobs=[{id:'photo',jid:target,texto:'',imagen_url:url}],results=[];let sends=0;
 const p=pilotTransport({active:()=>true,now:()=>now,menuImage:async()=>({image:bytes,mimetype:'image/jpeg'}),
 socket:{sendMessage:async(j,m)=>{assert.equal(j,target);assert.ok(Buffer.isBuffer(m.image));sends++;throw Error('upload timeout');}},
 rpc:async(_n,a)=>{if(a.p_accion==='control')return {id:'pilot',tester:'+5491100000003',vence_at:new Date(now+60000).toISOString(),siguiente_v2:true};if(a.p_accion==='tomar')return jobs.shift()||null;if(a.p_accion==='resultado'){results.push(a);return {ok:true};}}});
 await p.tick('rev');await p.tick('rev');assert.equal(sends,1);assert.equal(results.length,1);assert.equal(results[0].p_estado,'incierto');assert.equal(results[0].p_texto,'foto_transporte_incierto');assert.equal(results[0].p_evento,undefined);
});

test('caché de carta deduplica descargas concurrentes y respeta vencimiento, entorno y aislamiento de buffers',async()=>{
 let now=0,calls=0;
 const cached=createMenuImageCache({environment:'prueba',now:()=>now,ttlMs:10,loader:async(u,options)=>{
  assert.equal(u,url);assert.equal(options.environment,'prueba');calls++;
  await new Promise(r=>setImmediate(r));return {image:Buffer.from(bytes),mimetype:'image/jpeg'};
 }});
 const [a,b]=await Promise.all([cached(url),cached(url)]);assert.equal(calls,1);
 a.image[0]=0;assert.ok(b.image.equals(bytes));assert.ok((await cached(url)).image.equals(bytes));assert.equal(calls,1);
 now=10;await cached(url);assert.equal(calls,2);
 await assert.rejects(cached('https://gestlok.com.ar/chat/carta-wai/empanadas-promos.jpg'),/no permitida/);assert.equal(calls,2);
});
test('caché acotada no guarda fallos y desaloja fotos antiguas',async()=>{
 const other=url.replace('empanadas-sabores','empanadas-promos');let calls=0,fail=true;
 const cached=createMenuImageCache({maxEntries:1,loader:async()=>{calls++;if(fail){fail=false;throw Error('temporal');}return {image:Buffer.from(bytes),mimetype:'image/jpeg'};}});
 await assert.rejects(cached(url),/temporal/);await cached(url);await cached(url);assert.equal(calls,2);
 await cached(other);await cached(url);assert.equal(calls,4);
});
