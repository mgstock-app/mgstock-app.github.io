// Fixed commercial installer adapter. The caller must have verified the signed retirement command
// and persisted retiro_pendiente. No command/path supplied by the network is used.
import {spawn,execFile} from 'node:child_process';
import {join,resolve} from 'node:path';
import {lstat,readFile,realpath} from 'node:fs/promises';
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
export function makeWindowsCommercialRetireAdapter({localAppData=process.env.LOCALAPPDATA,systemRoot=process.env.SystemRoot,execPath=process.execPath,platform=process.platform,spawnFn=spawn}={}){
 return async function localUninstall(assignment){
  if(platform!=='win32'||!localAppData||!systemRoot||!UUID.test(assignment?.sucursal||'')||!UUID.test(assignment?.equipo||''))return false;
  const app=join(localAppData,'GESTLOK-WAI-V2-COMERCIAL'),state=join(localAppData,'GESTLOK-WAI-V2-COMERCIAL-State');
  // Never remove or terminate another Node installation, old WAI or GESTLOK itself.
  if(resolve(execPath).toLowerCase()!==resolve(join(app,'node.exe')).toLowerCase())return false;
  const helper=join(state,'v2-commercial-retire.ps1'),file=join(state,'wai-v2-'+assignment.sucursal+'-'+assignment.equipo+'.json');
  try{
   for(const p of [app,state,helper,file]){const st=await lstat(p);if(st.isSymbolicLink()||resolve(await realpath(p)).toLowerCase()!==resolve(p).toLowerCase())return false;}
   const r=JSON.parse(await readFile(file,'utf8'));
   if(r.version!==1||r.sucursal!==assignment.sucursal||r.equipo!==assignment.equipo||r.estado!=='retiro_pendiente'||!UUID.test(r.orden||''))return false;
   const child=spawnFn(join(systemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe'),
    ['-NoProfile','-NonInteractive','-File',helper,'-Sucursal',assignment.sucursal,'-Equipo',assignment.equipo,'-ParentPid',String(process.pid)],
    {shell:false,windowsHide:true,detached:true,stdio:'ignore'});
   child.on('error',()=>{});child.unref();
  }catch{return false;}
  // The out-of-process helper, after this runtime exits and Inno confirms removal,
  // is the only component that may mark the installed package retired.
  return false;
 };
}

export function manageCommercialStartup(enabled,{platform=process.platform,localAppData=process.env.LOCALAPPDATA,systemRoot=process.env.SystemRoot,execPath=process.execPath}={}){
 if(platform!=='win32')return Promise.resolve(false);const app=join(localAppData||'','GESTLOK-WAI-V2-COMERCIAL');if(!localAppData||!systemRoot||resolve(execPath).toLowerCase()!==resolve(join(app,'node.exe')).toLowerCase())return Promise.resolve(false);
 return new Promise((resolveResult,reject)=>execFile(join(systemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe'),['-NoProfile','-NonInteractive','-File',join(app,'v2-commercial-startup.ps1'),'-Action',enabled?'Enable':'Disable'],{windowsHide:true},err=>err?reject(err):resolveResult(true)));
}
