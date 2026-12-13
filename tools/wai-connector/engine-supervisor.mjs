// Supervise the worker without touching its private pairing/session. Updates are
// downloaded while it runs, and only applied after it explicitly drains and exits.
import {spawn} from 'node:child_process';
import {createWaiMonitor} from './session.mjs';
import {createUpdater} from './auto-update.mjs';
export const UPDATE_EXIT=75;
export async function supervise({root,env,worker,args=[env],available=async()=>true,log=()=>{},foreground=false,interval=30000,restartDelay=10000,readyTimeout=60000,stableTime=30000,updaterFactory=createUpdater,spawnWorker=spawn}){
 const monitor=createWaiMonitor({environment:env,role:'supervisor'}).report;
 let updater;
 try{updater=await updaterFactory({root,env,log});}catch{monitor('worker_update_failed');log('Actualizaciones temporalmente no disponibles. El motor instalado sigue funcionando.');}
 let active=await updater?.current().catch(()=>null)??null,candidate=null,trialRunning=false,child=null,stopped=false,checking=false,wake,timer;
 const stop=()=>{stopped=true;child?.kill();clearTimeout(timer);wake?.();};
 process.on('SIGINT',stop);process.on('SIGTERM',stop);
 const pause=ms=>new Promise(r=>{wake=r;timer=setTimeout(r,ms);});
 const poll=async()=>{
  if(stopped||checking||candidate||trialRunning||!updater||!child?.connected)return;
  checking=true;
  try{
   const next=await updater.check();
   if(next&&!stopped){candidate=next;request();}
  }catch{/* Offline, corrupt or incompatible publication: never interrupt the current engine. */}
  finally{checking=false;}
 };
 function request(){if(candidate&&!trialRunning&&child?.connected)child.send({type:'wai-update'},()=>{});}
 const clock=setInterval(()=>{if(candidate)request();else void poll();},interval);
 try{
  while(!stopped&&await available()){
   const trial=trialRunning?candidate:null;
   if(trial)candidate=null;
   const version=trial??active;
   let ready=false,readyAt=0,bootTimer,commitWork=Promise.resolve(),committed=false,requested=false;
   const outcome=await new Promise(resolve=>{
    child=spawnWorker(process.execPath,[worker,...args,version?.digest??''],{windowsHide:true,stdio:foreground?['ignore','inherit','inherit','ipc']:['ignore','ignore','ignore','ipc']});
    child.on('error',()=>{});
    child.on('message',msg=>{
     if(msg?.type!=='wai-ready'||ready)return;
     ready=true;readyAt=Date.now();clearTimeout(bootTimer);
     if(trial)commitWork=updater.commit(trial).then(()=>{active=trial;committed=true;trialRunning=false;log('Motor WAI actualizado automáticamente.');}).catch(()=>{child?.kill();});
     else if(candidate)request();
     else void poll();
    });
    // Every startup needs a ready deadline, including the bundled and cached engines.
    // A stuck worker must not leave an otherwise authorised PC silent indefinitely.
    bootTimer=setTimeout(()=>child?.kill(),readyTimeout);
    child.once('close',(code)=>{requested=code===UPDATE_EXIT;clearTimeout(bootTimer);child=null;resolve(code);});
    // Baseline starts immediately; do not wait for the download.
    if(!trial)void poll();
   });
   await commitWork;
   trialRunning=false;
   if(stopped)break;
   if(trial&&!committed){monitor('worker_update_failed');await updater.reject(trial).catch(()=>{});candidate=null;continue;}
   if(!requested)monitor('worker_crash');
   if(version&&(!ready||Date.now()-readyAt<stableTime)&&!requested){
    active=await updater.rollback(version).catch(()=>null);candidate=null;continue;
   }
   if(candidate&&requested){trialRunning=true;continue;}
   if(candidate){ // An unexpected old worker exit also leaves no live reservations in this process.
    // Do not upgrade on a crash: restart known-good, then ask for an orderly handoff.
    await pause(restartDelay);
   }else if(outcome!==UPDATE_EXIT)await pause(restartDelay);
  }
 }finally{clearInterval(clock);stop();process.off('SIGINT',stop);process.off('SIGTERM',stop);}
}
