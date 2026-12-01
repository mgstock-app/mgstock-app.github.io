// Generate the administrator's maintenance download from the tested checkout.
// Explicit allowlist; never include existing private configuration or sessions.
import {copyFile,mkdir,mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {dirname,join,resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
import {ENGINE_FILES} from './auto-update.mjs';
import {scanDirectory} from './scan-secrets.mjs';

const files=[...ENGINE_FILES,'auto-update.mjs','engine-service.mjs','engine-supervisor.mjs','engine-worker.mjs',
 'package.json','package-lock.json','setup.mjs','CONFIGURAR-WAI.cmd','INICIAR-WAI.cmd','INICIAR-WAI-PRODUCCION.cmd',
 'INICIAR-WAI-TELEFONO.sh','ACTIVAR-AUTOARRANQUE-WAI-TELEFONO.sh'];
const instructions=`GESTLOK WAI - ACTUALIZACIÓN DEL MOTOR CENTRAL (solo administración)
El ZIP no trae claves, sesiones ni configuración privada. No es el instalador de una sucursal.
1. Cerrá el conector central anterior (Ctrl+C).
2. Extraé los archivos sobre la carpeta de WAI existente, reemplazando solo archivos del programa.
   Conservá node_modules y .gestlok-wai-produccion; no borres ni vuelvas a importar el JSON.
3. Windows: ejecutá INICIAR-WAI-PRODUCCION.cmd.
   Android (Termux): desde la carpeta existente, bash INICIAR-WAI-TELEFONO.sh.
4. Abrí el panel y generá un QR solo en la línea que necesite vinculación.
Si aparece un error de dependencias o Node, conservá la ventana de diagnóstico.
El supervisor descarga las siguientes mejoras compatibles automáticamente.
`;

export async function publishCentralUpdate({root,target,revision}){
 if(!Number.isSafeInteger(revision)||revision<=0)throw Error('Revisión inválida');
 target=resolve(target);
 const temp=await mkdtemp(join(tmpdir(),'wai-central-update-'));
 try{
  for(const file of files)await copyFile(join(root,file),join(temp,file));
  await writeFile(join(temp,'engine-baseline.txt'),revision+'\n');
  await writeFile(join(temp,'LEEME-ACTUALIZACION.txt'),instructions);
  const problems=scanDirectory(temp);
  if(problems.length)throw Error('Archivos privados detectados en la actualización');
  const archive=join(temp,'actualizacion.zip');
  execFileSync('zip',['-X','-q',archive,...files,'engine-baseline.txt','LEEME-ACTUALIZACION.txt'],{cwd:temp});
  await mkdir(dirname(target),{recursive:true});
  await copyFile(archive,target);
 }finally{await rm(temp,{recursive:true,force:true});}
}
