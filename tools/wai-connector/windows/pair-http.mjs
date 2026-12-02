import {createServer} from 'node:http';
import {existsSync} from 'node:fs';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const setup=new URL('./local-setup.mjs',import.meta.url);
const {pairWindows}=await import(existsSync(setup)?setup:new URL('../local-setup.mjs',import.meta.url));
const origins=new Map([['https://gestlok.com.ar','P'],['https://gestlok-prueba.vercel.app','T']]);
export function pairingServer({pair=pairWindows,port=17483}={}){
 let busy=false;
 return createServer(async(req,res)=>{
  const origin=req.headers.origin;
  const finish=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(data));};
  if(req.headers.host!=='127.0.0.1:'+port||!origins.has(origin)||req.url!=='/pair')return finish(403,{ok:false});
  res.setHeader('Access-Control-Allow-Origin',origin);
  res.setHeader('Vary','Origin');
  if(req.method==='OPTIONS'){
   res.setHeader('Access-Control-Allow-Methods','POST');
   res.setHeader('Access-Control-Allow-Headers','Content-Type');
   if(req.headers['access-control-request-private-network']==='true')res.setHeader('Access-Control-Allow-Private-Network','true');
   res.writeHead(204);return res.end();
  }
  if(req.method!=='POST'||req.headers['content-type']!=='application/json')return finish(415,{ok:false});
  if(busy)return finish(409,{ok:false});
  busy=true;
  try{
   let body='';
   for await(const chunk of req){body+=chunk;if(body.length>1024)return finish(413,{ok:false});}
   const {codigo}=JSON.parse(body);
   if(typeof codigo!=='string'||codigo.length!==66||!new RegExp('^'+origins.get(origin)+'-[a-f0-9]{64}$').test(codigo))return finish(400,{ok:false});
   const entorno=await pair(codigo);
   return finish(200,{ok:true,entorno});
  }catch{return finish(400,{ok:false});}
  finally{busy=false;}
 });
}
export function startPairingServer(options={}){
 const server=pairingServer(options);
 server.requestTimeout=15000;
 server.headersTimeout=5000;
 return server.listen(options.port??17483,'127.0.0.1');
}

if(process.argv[1]&&fileURLToPath(import.meta.url)===process.argv[1]){
 const server=startPairingServer({pair:async code=>{
  const env=await pairWindows(code);
  const child=spawn(process.execPath,[fileURLToPath(new URL('./local-service.mjs',import.meta.url)),env],{windowsHide:true,detached:true,stdio:'ignore'});
  child.unref();
  return env;
 }});
 server.on('error',()=>{process.exitCode=1;});
}
