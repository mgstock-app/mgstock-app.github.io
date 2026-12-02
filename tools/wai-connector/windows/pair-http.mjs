import {parsePairRequest} from './pair-request.mjs';
import {createServer} from 'node:http';
import {existsSync} from 'node:fs';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const setup=new URL('./local-setup.mjs',import.meta.url);
const {pairWindows}=await import(existsSync(setup)?setup:new URL('../local-setup.mjs',import.meta.url));
const configURL=new URL('./local-config.mjs',import.meta.url);
const {loadLocalConfig}=await import(existsSync(configURL)?configURL:new URL('../local-config.mjs',import.meta.url));
const origins=new Map([['https://gestlok.com.ar','P'],['https://gestlok-prueba.vercel.app','T']]);
export function pairingServer({pair=pairWindows,load=loadLocalConfig,port=17483,environment=null}={}){
 let busy=false;
 return createServer(async(req,res)=>{
  const origin=req.headers.origin;
  const finish=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(data));};
  if(req.headers.host!=='127.0.0.1:'+port||!origins.has(origin)||(environment&&origins.get(origin)!==environment)||!['/pair','/status'].includes(req.url))return finish(403,{ok:false});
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
   req.setTimeout(5000,()=>req.destroy());
   let body='';
   for await(const chunk of req){body+=chunk;if(body.length>1024)return finish(413,{ok:false});}
   const payload=JSON.parse(body);
   if(req.url==='/status'){
    const env=origins.get(origin)==='P'?'produccion':'prueba';
    try{const c=await load(env);return finish(200,{ok:true,paired:true,deviceId:c.deviceId,sucursal:c.sucursal});}
    catch(e){if(e.code==='ENOENT')return finish(200,{ok:true,paired:false});throw e;}
   }
   const {codigo}=payload;
   parsePairRequest(codigo,origins.get(origin));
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
 // Separate ports keep the trial installation from taking the production bridge.
 const {readFile}=await import('node:fs/promises');
 const config=JSON.parse(await readFile(new URL('./local-public-config.json',import.meta.url),'utf8'));
 for(const env of Object.keys(config)){
  const server=startPairingServer({port:env==='produccion'?17483:17484,environment:env==='produccion'?'P':'T',pair:async code=>{
   const paired=await pairWindows(code);
   const child=spawn(process.execPath,[fileURLToPath(new URL('./local-service.mjs',import.meta.url)),paired],{windowsHide:true,detached:true,stdio:'ignore'});
   child.unref();return paired;
  }});
  // Reopening WAI is idempotent: the running bridge retains the port.
  server.on('error',e=>{if(e.code!=='EADDRINUSE')process.exitCode=1;});
 }
}
