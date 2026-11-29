// Kernel-owned, private-use named pipe: unlike a PID file it cannot become
// stale after power loss, a crash or PID reuse. No data travels over the pipe.
import net from 'node:net';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';

export function lockAddress(root,role){
 if(!['supervisor','worker'].includes(role))throw Error('Rol inválido');
 const identity=resolve(root);
 const hash=createHash('sha256').update(process.platform==='win32'?identity.toLowerCase():identity).digest('hex');
 const name='gestlok-wai-local-'+role+'-'+hash;
 if(process.platform==='win32')return '\\\\.\\pipe\\'+name;
 // Linux abstract socket, used by automated tests; no persistent file there either.
 if(process.platform==='linux')return '\0'+name;
 throw Error('Plataforma no compatible con el supervisor Windows');
}
export async function acquireProcessLock(root,role){
 const server=net.createServer(socket=>socket.destroy());
 return new Promise((resolve,reject)=>{
  server.once('error',e=>{if(e.code==='EADDRINUSE')resolve(null);else reject(e);});
  server.listen({path:lockAddress(root,role),exclusive:true},()=>{
   let closed=false;
   resolve(async()=>{if(closed)return;closed=true;await new Promise(r=>server.close(r));});
  });
 });
}
