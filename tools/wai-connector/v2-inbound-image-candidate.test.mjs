import test from'node:test';import assert from'node:assert/strict';import{createHash,randomUUID}from'node:crypto';import{createPrivateInboundImageCandidate,classifyInboundImageMarker}from'./v2-inbound-image-candidate.mjs';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const a={sucursal:id(1),linea:id(2),equipo:id(3),instancia:id(4),generacion:id(5)},b={...a,sucursal:id(7)},e='a'.repeat(64);
const data=Buffer.from([255,216,255,1,2,3,4,5,6,7,8,9]);
const message=()=>({key:{fromMe:false,id:'x',remoteJid:'synthetic'},message:{imageMessage:{mimetype:'image/jpeg',fileLength:data.length,fileSha256:createHash('sha256').update(data).digest(),fileEncSha256:Buffer.alloc(32,2),mediaKey:Buffer.alloc(32,1),directPath:'/media/file',caption:'Comprobante',jpegThumbnail:Buffer.alloc(900)}}});
function claim(scope=a,event=e,now=1){return{id:randomUUID(),scope,event,expires:now+60000}}
test('OFF / direct only / marker plus caption; no automatic download',async()=>{
 let downloads=0;const off=createPrivateInboundImageCandidate();assert(!off.remember({scope:a,event:e,message:message(),admitted:'humano'}));assert.equal(await off.read({scope:a,event:e,claim:claim()}),null);
 const cache=createPrivateInboundImageCandidate({enabled:true,now:()=>1,verifyClaim:async()=>true,download:async()=>{downloads++;return[data]}});
 assert.equal(classifyInboundImageMarker(message()).texto,'[Adjunto recibido en WhatsApp]\nComprobante');
 for(const raw of [{viewOnceMessage:{message:message().message}},{ephemeralMessage:{message:message().message}},{documentMessage:{}}])assert.equal(classifyInboundImageMarker({message:raw}),null);
 assert(!cache.remember({scope:a,event:e,message:message(),admitted:'excluido'}));
 for(const patch of [{fileLength:409601},{url:'https://wrong.example.invalid/image'},{directPath:'//evil.example'},{viewOnce:true},{contextInfo:{expiration:60}},{fileSha256:null}]){
  const m=message();Object.assign(m.message.imageMessage,patch);assert(!cache.remember({scope:a,event:e,message:m,admitted:'humano'}));
 }
 assert(cache.remember({scope:a,event:e,message:message(),admitted:'humano'}));assert(!cache.remember({scope:a,event:e,message:message(),admitted:'humano'}));assert.equal(downloads,0);cache.close();
});
test('verified explicit claim, scoped media metadata only, one download, no persistence',async()=>{
 let n=1,downloads=0,verified=0;const cache=createPrivateInboundImageCandidate({enabled:true,now:()=>n,verifyClaim:async c=>{verified++;return c.scope.sucursal===a.sucursal},download:async(meta,opts)=>{downloads++;assert(!('jpegThumbnail'in meta));assert(!('caption'in meta));assert(!('remoteJid'in meta));assert.equal(opts.redirect,'error');return[data]}});
 assert(cache.remember({scope:a,event:e,message:message(),admitted:'humano'}));assert.equal(await cache.read({scope:b,event:e,claim:claim(b)}),null);assert.equal(await cache.read({scope:a,event:e,claim:claim(b)}),null);assert.equal(downloads,0);
 const c=claim();const output=await cache.read({scope:a,event:e,claim:c});assert.deepEqual(output,{mime:'image/jpeg',bytes:data});assert.equal(verified,2);assert.equal(downloads,1);assert.equal(cache.stats().spent,data.length);assert.equal(cache.stats().entries,0);assert.equal(await cache.read({scope:a,event:e,claim:c}),null);assert.equal(await cache.read({scope:a,event:e,claim:claim()}),null);
 assert(cache.remember({scope:a,event:'b'.repeat(64),message:message(),admitted:'humano'}));n+=900001;assert.equal(cache.stats().entries,0);assert.equal(downloads,1);
});
test('digest mismatch / revoke during await / byte cap / no retry',async()=>{
 let allowed=true,downloads=0,mode='bad';const cache=createPrivateInboundImageCandidate({enabled:true,now:()=>1,maxBytes:24,maxPerLocalBytes:24,verifyClaim:async()=>allowed,download:async()=>{downloads++;if(mode==='revoke')allowed=false;return[mode==='bad'?Buffer.alloc(12):data]}});
 assert(cache.remember({scope:a,event:e,message:message(),admitted:'humano'}));assert.equal(await cache.read({scope:a,event:e,claim:claim()}),null);assert.equal(await cache.read({scope:a,event:e,claim:claim()}),null);assert.equal(downloads,1);
 mode='revoke';const e2='b'.repeat(64);assert(cache.remember({scope:a,event:e2,message:message(),admitted:'humano'}));assert.equal(await cache.read({scope:a,event:e2,claim:claim(a,e2)}),null);
 allowed=true;const e3='c'.repeat(64);assert(cache.remember({scope:a,event:e3,message:message(),admitted:'humano'}));assert.equal(await cache.read({scope:a,event:e3,claim:claim(a,e3)}),null);assert.equal(downloads,2);assert.equal(cache.stats().spent,24);cache.close();
});
