// Fixed new QA directory protection, no old WAI config import, no network.
import {mkdir,lstat,chmod,realpath} from 'node:fs/promises';
import {resolve} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
const exec=promisify(execFile);
export async function protectQaDirectory(path){
 const folder=resolve(path);await mkdir(folder,{recursive:true,mode:0o700});
 const st=await lstat(folder),actual=await realpath(folder);
 if(st.isSymbolicLink()||!st.isDirectory()||(process.platform==='win32'?actual.toLowerCase()!==folder.toLowerCase():actual!==folder))throw Error('Directorio QA no autorizado');
 if(process.platform==='win32'){
  // Apply ACL only to the exact newly provisioned directory, not parent or legacy WAI.
  const account=process.env.USERDOMAIN&&process.env.USERNAME?process.env.USERDOMAIN+'\\'+process.env.USERNAME:null;
  if(!account)throw Error('Usuario local no identificado');
  await exec('icacls',[folder,'/inheritance:r','/grant:r',account+':(OI)(CI)F','*S-1-5-18:(OI)(CI)F'],{windowsHide:true});
 }else await chmod(folder,0o700);
 return folder;
}
