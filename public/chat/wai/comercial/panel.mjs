// New panel adapter, separate from production legacy until all commercial gates pass.
// No eager requests, old RPCs, QR observers or hidden-tab polling. One combined inbox/signal read.
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const hash=/^[a-f0-9]{64}$/;
// Canonical DB keys must pass through unchanged (AR, E.164 or historical digits).
const key=/^(?:AR:[0-9]{10}|[+][1-9][0-9]{7,14}|[0-9]{8,18})$/;
export function createCommercialPanel({sucursal,rpc,onUpdate=()=>{},onError=()=>{},visible=()=>true,setTimer=setTimeout,clearTimer=clearTimeout,interval=60000,enabled=false,mayManage=false,confirm=async()=>false,eventId=()=>crypto.randomUUID().replaceAll('-','')+crypto.randomUUID().replaceAll('-','')}={}){
 if(!uuid.test(sucursal||'')||typeof rpc!=='function'||interval<60000)throw Error('Panel inválido');
 let active=false,timer=null,busy=false,stopped=false,marca=null,selected=null,generation=0,mutating=false,opening=null;
 function clear(){if(timer!==null){clearTimer(timer);timer=null;}}
 function plan(){clear();if(active&&!stopped&&visible()&&!selected)timer=setTimer(()=>{timer=null;void refresh();},interval);}
 async function refresh({manual=false}={}){
  if(!active||stopped||!visible()||busy||selected&&!manual)return false;
  clear();busy=true;const epoch=generation;
  try{
   const result=await rpc('gestlok_chat_wai_v2_bandeja',{p_sucursal:sucursal,p_marca:marca});
   if(epoch!==generation||!active||!visible())return false;
   if(result?.pausado===true){active=false;clear();onUpdate({pausado:true,chats:[]});return true;}
   if(!hash.test(result?.marca||'')||typeof result?.senal!=='boolean'||(!result.sin_cambios&&!Array.isArray(result.chats))||result.chats?.length>25)throw Error('Datos inválidos');
   marca=result.marca;onUpdate(result);return true;
  }catch(e){if(epoch===generation){active=false;clear();onError('No se pudo actualizar WAI. Actualizá manualmente.');}return false;}
  finally{busy=false;plan();}
 }
 async function start(){if(!enabled||stopped||active||!visible())return false;active=true;return refresh();}
 function stop(){active=false;stopped=true;generation++;clear();selected=null;marca=null;}
 function visibilityChanged(){if(!visible()){generation++;clear();return;}if(active&&!selected&&!busy)void refresh();}
 function openContact(clave){
  if(!active||stopped||!visible())return Promise.resolve(false);
  if(!key.test(clave||'')){selected=null;generation++;clear();onError('Clave de conversación inválida.',{scope:'hilo',clave});return Promise.resolve(false);}
  if(opening?.clave===clave&&opening.epoch===generation)return opening.promise;
  selected=clave;clear();const epoch=++generation;
  const request={clave,epoch,promise:null};opening=request;
  request.promise=(async()=>{let deadline;
   try{
    const timeout=new Promise((_,reject)=>{deadline=setTimer(()=>reject(Error('Tiempo de espera agotado')),12000);});
    const r=await Promise.race([rpc('gestlok_chat_wai_v2_hilo',{p_sucursal:sucursal,p_clave:clave}),timeout]);
    if(epoch!==generation||selected!==clave||!visible()||!active)return false;
    if(!Array.isArray(r?.mensajes)||r.mensajes.length>50)throw Error();
    onUpdate({hilo:r,clave});return true;
   }catch{if(epoch===generation&&selected===clave&&visible()&&active)onError('No se pudo abrir la conversación.',{scope:'hilo',clave});return false;}
   finally{if(deadline!==undefined)clearTimer(deadline);if(opening===request)opening=null;}
  })();return request.promise;
 }
 async function closeContact(){selected=null;generation++;return refresh({manual:true});}
 async function action(accion,{version=null,consent=false}={}){
  if(!active||!visible()||!mayManage||!selected||mutating||!['humano','finalizar','consentir_publicidad','revocar_publicidad','aviso_retira','publicidad'].includes(accion))return false;
  if(accion==='publicidad'&&!uuid.test(version||''))return false;
  const clave=selected,epoch=generation;mutating=true;
  try{
   if(['aviso_retira','publicidad','consentir_publicidad'].includes(accion)&&await confirm({sucursal,clave,accion,consent})!==true)return false;
   if(!active||selected!==clave||epoch!==generation)return false;
   const evento=eventId();if(!hash.test(evento))throw Error();
   const result=await rpc('gestlok_chat_wai_v2_accion',{p_sucursal:sucursal,p_clave:clave,p_accion:accion,p_evento:evento,p_confirma:true,p_version:version});
   if(epoch!==generation||selected!==clave)return false;
   if(result?.ok!==true)throw Error();onUpdate({accion,clave,ok:true});return true;
  }catch{onError('No se confirmó la acción. No se reenviará automáticamente.');return false;}finally{mutating=false;}
 }
 return{start,stop,visibilityChanged,refresh:()=>selected?openContact(selected):!active&&!stopped&&enabled?start():refresh({manual:true}),openContact,closeContact,action};
}
