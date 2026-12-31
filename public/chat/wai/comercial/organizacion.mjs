// Candidate organized inbox; use only after the matching SQL contract is installed.
// Existing timer budget: one combined inbox/signal request, no old bandeja fallback.
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const canonical=/^(?:AR:[0-9]{10}|[+][1-9][0-9]{7,14})$/;
const contactKey=/^(?:AR:[0-9]{10}|[+][1-9][0-9]{7,14}|[0-9]{8,18})$/;
const hash=/^[a-f0-9]{64}$/;
const validAlias=v=>v===null||(typeof v==='string'&&v.length<=80&&new TextEncoder().encode(v).length<=320&&!/[\u0000-\u001f\u007f]/.test(v));
export function createOrganizedPanel({sucursal,rpc,onUpdate=()=>{},onError=()=>{},visible=()=>true,setTimer=setTimeout,clearTimer=clearTimeout,interval=60000,enabled=false,mayRead=false,mayManage=false,confirm=async()=>false,eventId=()=>crypto.randomUUID().replaceAll('-','')+crypto.randomUUID().replaceAll('-','')}={}){
 if(!uuid.test(sucursal||'')||typeof rpc!=='function'||interval<60000)throw Error('Panel inválido');
 let active=false,stopped=false,paused=true,signal=false,archived=false,rows=[],marca=null,pages=0,more=false,selected=null,timer=null,listBusy=false,listEpoch=0,threadEpoch=0,opening=null,businessBusy=false,threadPage=null,olderBusy=false;
 const organizing=new Set();
 const current=clave=>rows.find(c=>c.clave===clave);
 const state=()=>({chats:rows.slice(),archivo:archived,pausado:paused,senal:signal,hasMore:more,hasOlder:!!threadPage?.hasOlder,selected,loading:listBusy});
 const emit=extra=>onUpdate({...state(),...extra});
 function clear(){if(timer!==null){clearTimer(timer);timer=null;}}
 function plan(){clear();if(active&&!stopped&&enabled&&!paused&&visible()&&!selected&&!archived&&pages===1)timer=setTimer(()=>{timer=null;void fetchPage();},interval);}
 async function fetchPage({append=false,manual=false}={}){
  if(!active||stopped||!visible()||listBusy||(!manual&&(selected||archived||pages>1||paused)))return false;
  if(append&&!more)return false;
  const tail=append?rows.at(-1):null;
  if(append&&(!tail||!canonical.test(tail.clave)||typeof tail.actualizado_at!=='string')){onError('No se pudo continuar la página.',{scope:'bandeja'});return false;}
  clear();listBusy=true;const epoch=listEpoch;
  try{
   const r=await rpc('gestlok_chat_wai_v2_bandeja_organizada',{p_sucursal:sucursal,p_antes:tail?.actualizado_at??null,p_clave:tail?.clave??null,p_marca:!append&&pages===1?marca:null,p_archivadas:archived});
   if(epoch!==listEpoch||!active||!visible())return false;
   if(typeof r?.pausado!=='boolean'||typeof r.senal!=='boolean'||r.archivo!==archived||!hash.test(r.marca||'')||(!r.sin_cambios&&!Array.isArray(r.chats))||r.chats?.length>25)throw Error();
   paused=r.pausado;signal=!paused&&r.senal;
   if(append&&r.sin_cambios)throw Error();
   if(!r.sin_cambios){
    const next=r.chats.filter(c=>contactKey.test(c?.clave||'')&&c.archivado===archived);
    if(next.length!==r.chats.length)throw Error();
    if(append){const known=new Set(rows.map(c=>c.clave));rows=[...rows,...next.filter(c=>!known.has(c.clave))];pages++;}
    else{rows=next;marca=r.marca;pages=1;}
    more=next.length===25;
   }
   listBusy=false;emit({sin_cambios:!!r.sin_cambios,cueFirstPage:!append&&pages===1&&!archived,cueFresh:!r.sin_cambios&&!append});return true;
  }catch{if(epoch===listEpoch&&active){paused=true;signal=false;onError('No se pudo actualizar la bandeja. Actualizá manualmente.',{scope:'bandeja'});}return false;}
  finally{listBusy=false;plan();}
 }
 async function start(){if(!mayRead||active||stopped||!visible())return false;active=true;return fetchPage({manual:true});}
 function stop(){active=false;stopped=true;listEpoch++;threadEpoch++;selected=null;threadPage=null;rows=[];clear();}
 function visibilityChanged(){if(!visible()){listEpoch++;threadEpoch++;clear();return;}if(active&&enabled&&!paused&&!selected&&!archived&&pages===1&&!listBusy)void fetchPage();}
 function showArchived(value){if(!active||!visible()||listBusy||typeof value!=='boolean'||value===archived)return Promise.resolve(false);
  selected=null;threadPage=null;threadEpoch++;listEpoch++;archived=value;rows=[];pages=0;marca=null;more=false;clear();emit({closedContact:true});return fetchPage({manual:true});
 }
 function loadMore(){return fetchPage({append:true,manual:true});}
 async function organize(clave,accion,alias=null){
  if(!active||!visible()||!mayManage||!canonical.test(clave||'')||!['alias','leer','atender','archivar','restaurar'].includes(accion))return false;
  const c=current(clave);if(!c)return false;
  if(accion==='alias'){if(!validAlias(alias))return false;alias=alias?.trim()||null;if((c.alias??null)===alias)return true;}
  else if(alias!==null)return false;
  if((accion==='leer'&&!c.no_leido)||(accion==='atender'&&!c.pendiente)||(accion==='archivar'&&c.archivado)||(accion==='restaurar'&&!c.archivado))return true;
  const k=clave;if(organizing.has(k))return false;organizing.add(k);
  try{
   const r=await rpc('gestlok_chat_wai_v2_contacto_organizar',{p_sucursal:sucursal,p_clave:clave,p_accion:accion,p_alias:alias});
   if(!active||stopped)return false;
   if(r?.ok!==true||r.clave!==clave||typeof r.archivado!=='boolean'||typeof r.no_leido!=='boolean'||typeof r.pendiente!=='boolean'||typeof r.manual!=='boolean'||!validAlias(r.alias??null))throw Error();
   const existing=current(clave);let closedContact=false;
   if(existing){
    if(r.archivado!==archived){rows=rows.filter(x=>x.clave!==clave);if(selected===clave){selected=null;threadPage=null;threadEpoch++;closedContact=true;}}
    else rows=rows.map(x=>x.clave===clave?{...x,alias:r.alias??null,no_leido:r.no_leido,pendiente:r.pendiente,manual:r.manual,archivado:r.archivado}:x);
    marca=null; // invalidate only the next normal first-page read, never reread now.
   }
   emit({organizacion:{accion,clave,ok:true},closedContact});return true;
  }catch{if(active)onError('No se pudo confirmar el cambio. No se repetirá automáticamente.',{scope:'organizacion',clave});return false;}
  finally{organizing.delete(k);plan();}
 }
 function openContact(clave){
  if(!active||stopped||!visible()||!contactKey.test(clave||'')||!current(clave))return Promise.resolve(false);
  if(opening?.clave===clave&&opening.epoch===threadEpoch)return opening.promise;
  selected=clave;threadPage=null;clear();const epoch=++threadEpoch;const request={clave,epoch,promise:null};opening=request;
  request.promise=(async()=>{let deadline;
   try{
    const timeout=new Promise((_,reject)=>{deadline=setTimer(()=>reject(Error('Tiempo agotado')),12000);});
    const r=await Promise.race([rpc('gestlok_chat_wai_v2_hilo_organizado',{p_sucursal:sucursal,p_clave:clave,p_antes:null,p_antes_id:null}),timeout]);
    if(epoch!==threadEpoch||selected!==clave||!active||!visible())return false;
    if(!Array.isArray(r?.mensajes)||r.mensajes.length>50)throw Error();
    if(typeof r.pausado==='boolean'&&typeof r.senal==='boolean'){paused=r.pausado;signal=!paused&&r.senal;}
    if(typeof r.no_leido==='boolean')rows=rows.map(x=>x.clave===clave?{...x,no_leido:r.no_leido}:x);
    threadPage={clave,hilo:r,hasOlder:r.mensajes.length===50,cursor:r.mensajes[0]?.creado_at??null,cursorId:r.mensajes[0]?.id??null};
    emit({hilo:r,clave});
    // Only a successful open of a currently unread row, never a list poll or hidden tab.
    if(mayManage&&canonical.test(clave)&&current(clave)?.no_leido&&selected===clave&&visible())await organize(clave,'leer');
    return true;
   }catch{if(epoch===threadEpoch&&selected===clave&&visible()&&active)onError('No se pudo abrir la conversación.',{scope:'hilo',clave});return false;}
   finally{if(deadline!==undefined)clearTimer(deadline);if(opening===request)opening=null;}
  })();return request.promise;
 }
 async function loadOlderMessages(){
  if(!active||!visible()||olderBusy||opening||!threadPage?.hasOlder||selected!==threadPage.clave||!threadPage.cursor)return false;
  olderBusy=true;const epoch=threadEpoch,page=threadPage,clave=selected;let deadline;
  try{
   const timeout=new Promise((_,reject)=>{deadline=setTimer(()=>reject(Error('Tiempo agotado')),12000);});
   const r=await Promise.race([rpc('gestlok_chat_wai_v2_hilo_organizado',{p_sucursal:sucursal,p_clave:clave,p_antes:page.cursor,p_antes_id:page.cursorId}),timeout]);
   if(!active||!visible()||epoch!==threadEpoch||selected!==clave)return false;
   if(!Array.isArray(r?.mensajes)||r.mensajes.length>50)throw Error();
   if(typeof r.pausado==='boolean'&&typeof r.senal==='boolean'){paused=r.pausado;signal=!paused&&r.senal;}
   const seen=new Set(page.hilo.mensajes.map(m=>m.id).filter(Boolean));
   const older=r.mensajes.filter(m=>!m.id||!seen.has(m.id));
   const hilo={...page.hilo,mensajes:[...older,...page.hilo.mensajes]};
   threadPage={clave,hilo,hasOlder:r.mensajes.length===50,cursor:r.mensajes[0]?.creado_at??null,cursorId:r.mensajes[0]?.id??null};
   emit({hilo,clave,older:true});return true;
  }catch{if(epoch===threadEpoch&&selected===clave&&visible()&&active)onError('No se pudo cargar el historial anterior. Reintentá manualmente.',{scope:'historial',clave});return false;}
  finally{if(deadline!==undefined)clearTimer(deadline);olderBusy=false;}
 }
 function closeContact({refresh=true}={}){selected=null;threadPage=null;threadEpoch++;if(!refresh){plan();return Promise.resolve(true);}return fetchPage({manual:true});}
 async function action(accion,{version=null,consent=false}={}){
  if(!active||!visible()||!enabled||paused||!signal||!mayManage||!selected||businessBusy||!['humano','finalizar','consentir_publicidad','revocar_publicidad','aviso_retira','publicidad'].includes(accion))return false;
  if(accion==='publicidad'&&!uuid.test(version||''))return false;
  const clave=selected,epoch=threadEpoch;businessBusy=true;
  try{
   if(['aviso_retira','publicidad','consentir_publicidad'].includes(accion)&&await confirm({sucursal,clave,accion,consent})!==true)return false;
   if(!active||paused||!signal||selected!==clave||epoch!==threadEpoch)return false;
   const evento=eventId();if(!hash.test(evento))throw Error();
   const result=await rpc('gestlok_chat_wai_v2_accion',{p_sucursal:sucursal,p_clave:clave,p_accion:accion,p_evento:evento,p_confirma:true,p_version:version});
   if(epoch!==threadEpoch||selected!==clave)return false;
   if(result?.ok!==true)throw Error();onUpdate({accion,clave,ok:true});return true;
  }catch{onError('No se confirmó la acción. No se reenviará automáticamente.',{scope:'accion',clave});return false;}finally{businessBusy=false;}
 }
 return {start,stop,visibilityChanged,refresh:()=>selected?openContact(selected):!active?start():fetchPage({manual:true}),openContact,closeContact,action,showArchived,loadMore,loadOlderMessages,organize,state};
}

// Small mobile-friendly controls in the established WAI vocabulary. The host
// supplies its existing node factory and actionBtn (or a compatible one).
export function organizationInboxControls({el,actionBtn,panel,state=panel.state()}){
 return el('div',{class:'wai-organizacion-controles wc-row'},
  actionBtn(state.archivo?'Volver a conversaciones':'Archivadas',()=>void panel.showArchived(!state.archivo),state.loading),
  state.hasMore?actionBtn('Ver más conversaciones',()=>void panel.loadMore(),state.loading):null);
}
export function organizationContactControls({el,actionBtn,panel,contact,mayManage=false,editAlias=()=>{},confirm=()=>false}){
 if(!mayManage||!canonical.test(contact?.clave||''))return null;
 const k=contact.clave;
 return el('div',{class:'wai-context-actions wai-organizacion-contacto'},
  actionBtn(contact.alias?'Editar alias':'Asignar alias',()=>editAlias(contact)),
  contact.pendiente?actionBtn('Marcar atendido',()=>void panel.organize(k,'atender')):null,
  contact.no_leido?actionBtn('Marcar como leído',()=>void panel.organize(k,'leer')):null,
  actionBtn(contact.archivado?'Desarchivar conversación':'Archivar conversación',async()=>{if(contact.archivado||await confirm('¿Archivar esta conversación? El historial se conserva.'))void panel.organize(k,contact.archivado?'restaurar':'archivar');}));
}
export function contactPresentation(contact){
 return {title:contact.alias||'+'+contact.telefono,unread:contact.no_leido===true,unreadLabel:contact.no_leido?'Sin leer':'',attention:contact.pendiente?'Solicita atención humana':'',history:contact.archivado?'Archivada · vuelve con un mensaje nuevo':''};
}

export function organizationAliasForm({el,actionBtn,panel,contact,onClose=()=>{}}){
 const input=el('input',{type:'text',maxlength:'80',placeholder:'Ej.: Cliente frecuente','aria-label':'Alias del contacto',autocomplete:'off'});input.value=contact.alias||'';
 const status=el('p',{class:'hint',role:'status'});let busy=false;
 const save=async(value)=>{if(busy)return;busy=true;saveButton.disabled=true;try{if(await panel.organize(contact.clave,'alias',value)){onClose();return;}status.textContent='No se pudo confirmar el alias.';}finally{busy=false;saveButton.disabled=false;}};
 const saveButton=actionBtn('Guardar alias',()=>void save(input.value.trim()||null));
 const form=el('form',{class:'message-action-form alias-form'},el('strong',{},'Alias del contacto'),el('p',{class:'hint'},'Número: +'+contact.telefono),el('label',{},'Alias dentro de GESTLOK WAI',input),status,el('div',{class:'message-action-buttons'},saveButton,contact.alias?actionBtn('Quitar alias',()=>void save(null)):null,actionBtn('Cancelar',onClose)));
 form.addEventListener('submit',e=>{e.preventDefault();void save(input.value.trim()||null);});return form;
}

// Place above the message list; clicking is the only way to request another page.
export function organizationHistoryControls({el,actionBtn,panel,state=panel.state()}){
 return state.hasOlder?el('div',{class:'wc-row wai-organizacion-historial'},actionBtn('Ver mensajes anteriores',()=>void panel.loadOlderMessages())):null;
}
