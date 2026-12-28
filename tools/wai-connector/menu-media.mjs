// Only public Gestlok catalog assets; never fetch a customer URL or follow redirects.
const MAX=2*1024*1024;
const ORIGINS=Object.freeze({
 prueba:{storage:'https://irqeitzbfyerxcrogkyh.supabase.co',site:'https://gestlok-prueba.vercel.app'},
 produccion:{storage:'https://vgsepaaewbctjsjcpeta.supabase.co',site:'https://gestlok.com.ar'}
});
const UUID='[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const storagePath=new RegExp('^/storage/v1/object/public/gestlok-chat-cartas/'+UUID+'/'+UUID+'\\.(?:jpg|jpeg|png|webp)$','i');
const staticPath=/^\/chat\/carta-wai\/[a-z0-9-]{1,70}\.jpg$/;
export function permittedMenuUrl(value,environment='prueba'){
 try{
  if(typeof value!=='string'||value.length>1500)return null;
  const u=new URL(value),origins=Object.hasOwn(ORIGINS,environment)?ORIGINS[environment]:null;
  if(!origins)return null;
  if(u.username||u.password||u.search||u.hash)return null;
  return (u.origin===origins.storage&&storagePath.test(u.pathname)||u.origin===origins.site&&staticPath.test(u.pathname))?u.href:null;
 }catch{return null;}
}
export async function loadMenuImage(value,{fetcher=fetch,convert=null,environment='prueba'}={}){
 const url=permittedMenuUrl(value,environment);if(!url)throw Error('Imagen de carta no permitida');
 const res=await fetcher(url,{redirect:'error',signal:AbortSignal.timeout(12000),credentials:'omit',headers:{Accept:'image/jpeg,image/png,image/webp'}});
 if(!res.ok||res.redirected)throw Error('Imagen de carta no disponible');
 const mime=(res.headers.get('content-type')||'').split(';')[0].trim().toLowerCase();
 if(!['image/jpeg','image/png','image/webp'].includes(mime)||Number(res.headers.get('content-length'))>MAX||!res.body)throw Error('Formato de carta inválido');
 const reader=res.body.getReader(),chunks=[];let bytes=0;
 try{
  while(true){const {value,done}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>MAX)throw Error('Carta demasiado grande');chunks.push(Buffer.from(value));}
 }finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
 const buf=Buffer.concat(chunks);
 const jpeg=buf.length>4&&buf[0]===255&&buf[1]===216&&buf[2]===255;
 const png=buf.length>24&&buf.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
 const webp=buf.length>16&&buf.toString('ascii',0,4)==='RIFF'&&buf.toString('ascii',8,12)==='WEBP';
 if(mime==='image/jpeg'&&jpeg)return {image:buf,mimetype:'image/jpeg'};
 if(mime==='image/png'&&png)return {image:buf,mimetype:'image/png'};
 if(mime==='image/webp'&&webp){
  const transcode=convert||(async b=>{const sharp=(await import('sharp')).default;return sharp(b,{limitInputPixels:16_000_000}).rotate().resize({width:1800,height:2400,fit:'inside',withoutEnlargement:true}).jpeg({quality:88}).toBuffer();});
  const out=await transcode(buf);if(!Buffer.isBuffer(out)||out.length>MAX||out[0]!==255||out[1]!==216)throw Error('No se pudo convertir la carta');
  return {image:out,mimetype:'image/jpeg'};
 }
 throw Error('Contenido de imagen inválido');
}


export function createMenuImageCache({environment='prueba',loader=loadMenuImage,now=Date.now,ttlMs=300000,maxBytes=16*1024*1024,maxEntries=24}={}){
 const cache=new Map(),pending=new Map();let bytes=0;
 function remove(url){const old=cache.get(url);if(old){bytes-=old.value.image.length;cache.delete(url);}}
 return async value=>{
  const url=permittedMenuUrl(value,environment);if(!url)throw Error('Imagen de carta no permitida');
  const at=now(),old=cache.get(url);
  if(old&&old.expires>at){cache.delete(url);cache.set(url,old);return {...old.value,image:Buffer.from(old.value.image)};}
  if(old)remove(url);
  if(pending.has(url)){const result=await pending.get(url);return {...result,image:Buffer.from(result.image)};}
  // Bound simultaneous loads separately from cache storage; leave uncached overflow to existing validation.
  if(pending.size>=8)return loader(url,{environment});
  const promise=(async()=>{
   try{
    const result=await loader(url,{environment});if(!Buffer.isBuffer(result?.image)||result.image.length>MAX)throw Error('Imagen de carta inválida');
    const stored={...result,image:Buffer.from(result.image)};
    if(stored.image.length<=maxBytes&&maxEntries>0){
     for(const [key,entry] of cache)if(entry.expires<=now())remove(key);
     while(cache.size>=maxEntries||bytes+stored.image.length>maxBytes)remove(cache.keys().next().value);
     cache.set(url,{value:stored,expires:now()+ttlMs});bytes+=stored.image.length;
    }
    return stored;
   }finally{pending.delete(url);}
  })();
  pending.set(url,promise);const result=await promise;return {...result,image:Buffer.from(result.image)};
 };
}

// Separate bounded pilot budget for storage egress, independent of Supabase RPC bodies.
// One explicit image load per window; failed requests also consume that attempt.
export function createPilotImageLoader({fetcher=fetch,maxBytes=512*1024,maxDownloads=1,allowed=()=>true}={}){
 if(!Number.isSafeInteger(maxBytes)||maxBytes<=0||maxBytes>MAX||!Number.isSafeInteger(maxDownloads)||maxDownloads<1||maxDownloads>4)throw Error('Presupuesto imagen inválido');
 let bytes=0,downloads=0;
 async function bounded(url,options){
  if(!allowed()||downloads>=maxDownloads||bytes>=maxBytes)throw Error('Límite de imágenes del ensayo');
  downloads++;
  const res=await fetcher(url,options);
  const length=Number(res.headers.get('content-length'));
  if(!res.ok||res.redirected||!res.body||length>maxBytes-bytes){
   await res.body?.cancel().catch(()=>{});
   throw Error('Imagen fuera del presupuesto de ensayo');
  }
  const reader=res.body.getReader();
  let closed=false;
  async function close(cancel){
   if(closed)return;closed=true;
   try{if(cancel)await reader.cancel();}catch{}finally{reader.releaseLock();}
  }
  const body=new ReadableStream({
   async pull(controller){
    try{
     if(!allowed()){await close(true);controller.error(Error('Ventana cerrada'));return;}
     const {value,done}=await reader.read();
     if(done){await close(false);controller.close();return;}
     bytes+=value.byteLength;
     if(!allowed()||bytes>maxBytes){await close(true);controller.error(Error('Límite de bytes de imágenes'));return;}
     controller.enqueue(value);
    }catch(e){await close(true);controller.error(e);}
   },
   cancel:()=>close(true)
  });
  return {ok:res.ok,redirected:res.redirected,headers:res.headers,body};
 }
 return {load:(url,options)=>loadMenuImage(url,{...options,fetcher:bounded}),stats:()=>({downloads,bytes})};
}
