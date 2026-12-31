// Local, event-driven pairing assistant. No Supabase, WhatsApp, timers or
// connections while idle. Only the official portal may request a one-shot handoff.
import{createServer}from'node:http';
import{randomBytes,timingSafeEqual}from'node:crypto';
import{writeFile,readFile,lstat,unlink}from'node:fs/promises';
import{join}from'node:path';
import{preparePcLink,parsePcProtocol}from'./v2-pc-enlace.mjs';
export const PC_PORT=17485;
const ORIGIN='https://gestlok.com.ar',LOCK='asistente-pc.private.json';
const SLUG=/^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const same=(a,b)=>{if(typeof a!=='string'||typeof b!=='string'||a.length!==b.length)return false;const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&timingSafeEqual(x,y);};
const stopFile=root=>join(root,LOCK);
function json(res,status,body,cors=false){res.writeHead(status,{'content-type':'application/json','cache-control':'no-store','x-content-type-options':'nosniff',...(cors?{'access-control-allow-origin':ORIGIN,'vary':'Origin','access-control-allow-methods':'GET, POST, OPTIONS','access-control-allow-headers':'content-type','access-control-allow-private-network':'true'}:{})});res.end(JSON.stringify(body));}
async function limitedBody(req){const n=req.headers['content-length']===undefined?null:Number(req.headers['content-length']);if(n!==null&&(!Number.isFinite(n)||n<1||n>9000))throw Error('Solicitud inválida');let total=0,chunks=[];for await(const c of req){total+=c.length;if(total>9000)throw Error('Solicitud inválida');chunks.push(c);}return JSON.parse(Buffer.concat(chunks).toString('utf8'));}
export async function startPcAssistant({root,identity,launch,port=PC_PORT,now=Date.now,offerFor=preparePcLink}={}){
 if(typeof launch!=='function'||typeof identity!=='function')throw Error('Asistente inválido');
 let current=null,child=null,stopping=false,busy=false,ready=false,secret=randomBytes(32).toString('hex'),at=0;
 const server=createServer(async(req,res)=>{
  let u;try{const host=req.headers.host;if(host!=='127.0.0.1:'+server.address()?.port)return json(res,403,{error:'host'});u=new URL(req.url,'http://'+host);if(u.origin!=='http://'+host)return json(res,403,{error:'origen'});}catch{return json(res,400,{error:'inválida'});}
  if(!ready||stopping)return json(res,503,{error:'no disponible'});
  if(u.pathname==='/stop'&&req.method==='POST'&&!req.headers.origin&&!u.search&&same(req.headers.authorization,'Bearer '+secret)){res.once('finish',()=>void close());json(res,200,{ok:true});return;}
  if(req.headers.origin!==ORIGIN)return json(res,403,{error:'origen'});
  if(req.method==='OPTIONS'&&['/status','/pair'].includes(u.pathname)){json(res,204,{},true);return;}
  if(u.pathname==='/status'&&req.method==='GET'){
   const local=u.searchParams.get('local');if(!local||!SLUG.test(local)||local.length>60||[...u.searchParams].length!==1)return json(res,400,{error:'local'},true);
   if(child||busy||now()-at<700)return json(res,429,{error:'ocupado'},true);at=now();busy=true;
   try{const id=await identity(),url=await offerFor({root,identity:id,local,now:now()});if(stopping)return json(res,503,{error:'cerrado'},true);const offer=JSON.parse(Buffer.from(new URL(url).searchParams.get('pc_setup'),'base64url').toString('utf8'));current={...offer};return json(res,200,{version:1,setupUrl:url},true);}catch{return json(res,503,{error:'no preparado'},true);}finally{busy=false;}
  }
  if(u.pathname==='/pair'&&req.method==='POST'&&!u.search){
   if(child||busy)return json(res,429,{error:'ocupado'},true);busy=true;
   try{const body=await limitedBody(req);if(Object.keys(body).length!==1||typeof body.enlace!=='string')throw Error();const {tipo,payload}=parsePcProtocol(body.enlace);
    if(tipo!=='vincular'||!current||payload.nonce!==current.nonce||payload.equipo!==current.equipo||payload.instancia!==current.instancia||current.vence<=now()||payload.vence<=now()||payload.vence-now()>300000||stopping)throw Error();
    const p=launch(body.enlace);if(!p||typeof p.once!=='function'||typeof p.kill!=='function')throw Error();child=p;current=null;p.once('exit',()=>{if(child===p)child=null;});p.once('error',()=>{if(child===p)child=null;});if(p.exitCode!==null&&p.exitCode!==undefined)child=null;return json(res,202,{ok:true},true);
   }catch{return json(res,400,{error:'vinculación no confirmada'},true);}finally{busy=false;}
  }
  return json(res,404,{error:'ruta'},true);
 });
 server.requestTimeout=10000;server.headersTimeout=5000;server.maxConnections=8;
 async function close(){if(stopping)return;stopping=true;ready=false;current=null;try{child?.kill();}catch{};child=null;server.closeAllConnections?.();await new Promise(r=>server.close(()=>r()));try{const path=stopFile(root),s=await lstat(path);if(s.isFile()&&!s.isSymbolicLink()&&s.size<=256&&JSON.parse(await readFile(path,'utf8')).secret===secret)await unlink(path);}catch{}}
 await new Promise((ok,fail)=>{server.once('error',fail);server.listen(port,'127.0.0.1',()=>{server.off('error',fail);ok();});});
 try{const path=stopFile(root);try{const st=await lstat(path);if(st.isSymbolicLink()||!st.isFile())throw Error('Estado inválido');await unlink(path);}catch(e){if(e.code!=='ENOENT')throw e;}
 await writeFile(path,JSON.stringify({secret,port:server.address().port}),{flag:'wx',mode:0o600});ready=true;
 }catch(e){await close();throw e;}
 return {port:server.address().port,close};
}
export async function stopPcAssistant(root,fetchFn=fetch){try{const path=stopFile(root),s=await lstat(path);if(s.isSymbolicLink()||!s.isFile()||s.size>256)return false;const {secret,port}=JSON.parse(await readFile(path,'utf8'));if(!/^[a-f0-9]{64}$/.test(secret||'')||port!==PC_PORT)return false;const r=await fetchFn('http://127.0.0.1:'+port+'/stop',{method:'POST',headers:{authorization:'Bearer '+secret},redirect:'error',signal:AbortSignal.timeout(3000)});return r.ok;}catch{return false;}}
