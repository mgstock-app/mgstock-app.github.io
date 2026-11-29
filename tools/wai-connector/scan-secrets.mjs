// Fails if a packaged directory carries anything but public anon keys:
// JWTs with another role, Supabase secret keys or PEM private keys.
import {readdirSync,readFileSync,statSync} from 'node:fs';
import {join,relative} from 'node:path';
export function findSecrets(text){
 const found=[];
 for(const jwt of text.match(/eyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g)||[]){
  let role;try{role=JSON.parse(Buffer.from(jwt.split('.')[1],'base64url').toString()).role;}catch{role='desconocido';}
  if(role!=='anon')found.push('JWT con rol '+role);
 }
 if(/sb_secret_[A-Za-z0-9_-]{16,}/.test(text))found.push('clave secreta de Supabase');
 if(/-----BEGIN (?:RSA |EC |ENCRYPTED )?PRIVATE KEY-----/.test(text))found.push('llave privada');
 return found;
}
export function scanDirectory(root,{skip=/(^|[\\/])node_modules([\\/]|$)/}={}){
 const problems=[];
 const walk=dir=>{for(const name of readdirSync(dir)){const path=join(dir,name),rel=relative(root,path);
  if(skip.test(rel))continue;const s=statSync(path);
  if(s.isDirectory())walk(path);else if(s.size<5e6&&/\.(m?js|json|txt|cmd|sh)$/i.test(name))for(const p of findSecrets(readFileSync(path,'utf8')))problems.push(rel+': '+p);}};
 walk(root);return problems;
}
if(process.argv[1]&&/scan-secrets\.mjs$/.test(process.argv[1])){
 const problems=scanDirectory(process.argv[2]||'.');
 if(problems.length){console.error(problems.join('\n'));process.exit(1);}
 console.log('Sin credenciales privadas.');
}
