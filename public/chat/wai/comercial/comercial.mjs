import{availableAccesses,createManualAccess}from'./accesos.mjs?v=20270101-accesos';
import{contactStatus,activityLabel,messageStatus}from'./presentacion.mjs?v=20270101-paridad';
import{createInboxCues,inboxCueControls,inboxCueSummary,contactCue}from'./avisos.mjs?v=20261231-avisos';
import{createOrganizedPanel,organizationInboxControls,organizationContactControls,organizationAliasForm,organizationHistoryControls,contactPresentation}from'./organizacion.mjs?v=20261231-organizacion';
import{createLocalTools}from'./herramientas-local.mjs?v=20270101-excluidos';
import{createCommercialDrafts}from'./borradores.mjs';
import{pcHandoff,pcLocalOffer,pcLocalPair}from'./pc-enlace.mjs?v=20270101-pc-auto';
import{createCommercialPanel}from'./panel.mjs?v=20261231-clave-canonica';import{createQrViewer}from'./qr-crypto.mjs';
const WINDOWS_INSTALLER='https://github.com/mgstock-app/mgstock-app.github.io/releases/download/wai-v2-comercial-polls-204a6a1d3492/GESTLOK-WAI-V2-COMERCIAL.exe';
const root=document.getElementById('wai-commercial-root'),C=window.GESTLOK_CHAT_CONFIG,flag=C?.waiComercial===true,uid=()=>crypto.randomUUID(),event=()=>uid().replaceAll('-','')+uid().replaceAll('-','');
const el=(tag,attrs={},...children)=>{const x=document.createElement(tag);for(const[k,v]of Object.entries(attrs)){if(k==='class')x.className=v;else if(k==='click')x.addEventListener('click',v);else if(k==='text')x.textContent=v;else if(k==='disabled')x.disabled=!!v;else if(v!=null)x.setAttribute(k,v);}for(const c of children.flat())if(c!=null)x.append(c instanceof Node?c:document.createTextNode(String(c)));return x;};
const btn=(t,f,primary=false,disabled=false)=>el('button',{class:'wc-btn'+(primary?' primary':''),type:'button',click:f,disabled},t);
const input=(placeholder,tag='input')=>el(tag,{class:'wc-input',placeholder});const card=(...x)=>el('section',{class:'wc-card'},...x);const brand=()=>el('div',{class:'wc-brand'},el('img',{src:'/chat/gestlok-monograma.svg',alt:''}),'GESTLOK WAI');
const note=el('p',{role:'status',class:'wc-note'});const say=t=>note.textContent=t;let sb=null,controller=null,local=null,current=null,central=null,qrClose=null,signal=false,busy=false;let refreshDirectory=null,toolsDialog=null,directoryAllowed=true,closeCurrent=null,activeDraftView=null,draftUnload=null,cueView=null,isAdmin=false,selfService=false,syncDialog=null,accessView=null,newChatView=null;
function layout(...content){note.className='wc-note';root.replaceChildren(el('main',{class:'wc-page'},el('header',{class:'wc-head'},brand(),el('div',{class:'wc-row'},el('a',{href:'/'},'GESTLOK Local'),flag&&sb?btn('Salir',async()=>{cleanup();await sb.auth.signOut();location.reload()}):null)),note,...content));}
function cleanup(){newChatView?.close(true);newChatView=null;accessView?.close();accessView=null;syncDialog?.close();syncDialog?.remove();syncDialog=null;cueView?.close();cueView=null;if(draftUnload)window.removeEventListener('beforeunload',draftUnload);draftUnload=null;activeDraftView?.close();activeDraftView=null;closeCurrent=null;toolsDialog?.close();toolsDialog=null;controller?.stop();controller=null;qrClose?.();qrClose=null;current=null;}
async function rpc(name,args={}){const r=await sb.rpc(name,args);if(r.error)throw Error('No se pudo confirmar la operación');return r.data;}
async function act(f){if(busy)return;busy=true;try{await f();}catch{say('No se pudo confirmar. No se repetirán solicitudes automáticamente.');}finally{busy=false;}}
async function init(){if(!flag){layout(card(el('h2',{},'WAI'),el('p',{},'Servicio de WhatsApp pausado. GESTLOK Local y WAI Web siguen disponibles.')));return;}try{sb=window.supabase.createClient(C.url,C.key,{auth:{persistSession:true,autoRefreshToken:false,detectSessionInUrl:true}});const {data,error}=await sb.auth.getUser();if(error||!data?.user){layout(card(el('h2',{},'Ingresá a WAI'),window.GestlokLocalAccess.loginForm(sb,{plan:'wai',redirect:location.href,onSignedIn:init})));return;}await directory();}catch{layout(card(el('p',{},'No pudimos abrir WAI.'),btn('Reintentar',init)));}}
async function directory({forceList=false}={}){cleanup();const data=await rpc('gestlok_chat_wai_v2_locales',{});if(!data)throw Error();isAdmin=data.administradora===true;selfService=C.waiComercialAutoArranque===true&&data.autogestion===true;const stores=Array.isArray(data.locales)?data.locales:[];const ids=[...new Set(stores.map(s=>s.central).filter(Boolean))];if(!central&&ids.length===1)central=ids[0];refreshDirectory=directory;directoryAllowed=data.administradora===true||stores.length>1;const requested=new URL(location.href).searchParams.get('local');const chosen=stores.find(s=>s.slug===requested);
if(data.administradora!==true&&!forceList&&(stores.length===1||chosen)){await openLocal(chosen??stores[0]);return;}const localSelect=stores.map(s=>card(el('h2',{},s.nombre||s.slug),el('p',{class:'wc-note'},s.activo?'Habilitado':s.preparado?'Vinculado, apagado':'Sin vincular'),btn('Abrir local',()=>openLocal(s),true),data.administradora&&central&&!s.equipo?btn('Asignar a central',()=>act(async()=>{const r=await rpc('gestlok_chat_wai_v2_admin_asignar',{p_central:central,p_sucursal:s.id,p_equipo:uid(),p_instancia:uid(),p_hash:null,p_confirma:true});if(!r?.registrado)throw Error();say('Local asignado, todavía apagado.');await directory();})):null,data.administradora&&s.nivel==='configurar'&&!s.pc_equipo?btn('Registrar PC',async()=>{await openLocal(s);openSync(s);}):null,data.administradora&&s.pc_equipo?btn('Administrar PC',()=>managePc(s)):null,data.administradora&&central&&s.preparado&&C.waiComercialActivacion===true?btn(s.activo?'Apagar local':'Habilitar local',()=>act(async()=>{if(!confirm((s.activo?'Apagar ':'Habilitar ')+s.nombre+'?'))return;if(await rpc('gestlok_chat_wai_v2_admin_activar',{p_central:central,p_sucursal:s.id,p_activo:!s.activo,p_segundos:86400,p_confirma:true})!==true)throw Error();await directory();})):null));
 const admin=data.administradora?adminCard():null;const cut=data.administradora&&C.waiComercialAutoArranque===true?card(btn(selfService?'Apagar servicio WAI (todos los locales)':'Permitir activación desde cada local',()=>act(async()=>{if(!confirm(selfService?'¿Apagar WAI en todos los locales y cancelar los arranques pendientes?':'¿Permitir que cada local vincule y encienda su propio bot?'))return;if(await rpc('gestlok_chat_wai_v2_admin_autogestion',{p_activo:!selfService,p_confirma:true})!==true)throw Error();await directory();}))):null;layout(cut,admin,el('h2',{},'Mis locales'),data.administradora===true?card(el('a',{class:'wc-btn',href:WINDOWS_INSTALLER},'Descargar instalador Windows'),el('p',{class:'wc-note'},'Un único instalador para todos los locales. Instalalo solo si querés que WAI funcione desde la PC del local. La central permite vincular sin descargas.')):null,...localSelect);}
function adminCard(){const code=input('Código público de la central (JSON)','textarea'),out=input('Autorización de la central','textarea');out.readOnly=true;return card(el('h2',{},'Central WAI'),el('p',{},'Respaldo opcional. Cada PC puede vincular su local por separado.'),el('p',{class:'wc-note'},central?'Central seleccionada: '+central:'Inscribí la central con el código público que muestra Termux. No pegues claves privadas.'),code,el('div',{class:'wc-row'},btn('Registrar central',()=>act(async()=>{const x=JSON.parse(code.value);const r=await rpc('gestlok_chat_wai_v2_admin_central',{p_central:x.central,p_hash:x.hash,p_confirma:true});if(!r?.registrado)throw Error();central=r.central;await directory()}),true),btn('Preparar central',()=>act(async()=>{if(!central||!confirm('Preparar central sin habilitar atención a clientes?'))return;if(await rpc('gestlok_chat_wai_v2_admin_preparar_central',{p_central:central,p_activo:true,p_confirma:true})!==true)throw Error();say('Central en espera de vinculación.');}),false,!central),btn('Obtener autorización',()=>act(async()=>{if(!central)return;const {data}=await sb.auth.getSession();const res=await fetch(C.url+'/functions/v1/gestlok-wai-v2-admin',{method:'POST',headers:{'content-type':'application/json',apikey:C.key,authorization:'Bearer '+data.session.access_token},body:JSON.stringify({central})});if(!res.ok)throw Error();out.value=JSON.stringify(await res.json());say('Copiá la autorización únicamente a Termux.');}),false,!central),btn('Copiar autorización',()=>{if(out.value)navigator.clipboard.writeText(out.value)})),out,C.waiComercialActivacion===true?el('div',{class:'wc-row'},btn('Habilitar servicio',()=>act(async()=>{if(!central||!confirm('Habilitar el servicio durante 24 horas? Los locales quedan independientes.'))return;if(await rpc('gestlok_chat_wai_v2_admin_activar',{p_central:central,p_sucursal:null,p_activo:true,p_segundos:86400,p_confirma:true})!==true)throw Error();say('Servicio habilitado.');}),true,!central),btn('Apagar servicio',()=>act(async()=>{if(!central||!confirm('Apagar el servicio WhatsApp?'))return;if(await rpc('gestlok_chat_wai_v2_admin_activar',{p_central:central,p_sucursal:null,p_activo:false,p_segundos:0,p_confirma:true})!==true)throw Error();say('Servicio apagado.');}),false,!central)):null);}
function managePc(s){const status=el('p',{role:'status'},'Consultando el equipo…'),d=el('dialog',{class:'wc-dialog'},el('h2',{},'PC de '+s.nombre),status),controls=el('div',{class:'wc-row'});let device=null;const msg={autorizado:'Equipo autorizado',revocado:'Acceso revocado; espera confirmación',solicitado:'Acceso revocado; espera confirmación del equipo',apagado_confirmado:'Apagado informado por el equipo',retirado_confirmado:'Desinstalación informada por el equipo'};async function refresh(){const r=await rpc('gestlok_chat_wai_v2_admin_pc_estado',{p_sucursal:s.id,p_equipo:s.pc_equipo});if(!r||r.sucursal!==s.id||r.equipo!==s.pc_equipo)throw Error();device=r;status.textContent=msg[r.estado]||'Estado no confirmado';controls.replaceChildren(btn('Actualizar estado',()=>act(refresh)),r.autorizado?btn('Apagar PC WAI',()=>retire('apagar')):null,r.accion!=='desinstalar'?btn('Desinstalar WAI de esta PC',()=>retire('desinstalar')):null);}function retire(accion){void act(async()=>{if(!device||!confirm(accion==='desinstalar'?'¿Revocar y desinstalar solamente WAI de esta PC? Los datos de GESTLOK se conservan.':'¿Revocar y apagar solamente el motor WAI de esta PC?'))return;const r=await rpc('gestlok_chat_wai_v2_admin_pc_retirar',{p_sucursal:s.id,p_equipo:s.pc_equipo,p_orden:uid(),p_accion:accion,p_confirma:true});if(!r||r.sucursal!==s.id||r.equipo!==s.pc_equipo)throw Error();await refresh()});}d.append(controls,btn('Cerrar',()=>{d.close();d.remove();void directory()}));document.body.append(d);d.showModal();void act(refresh);}
async function openLocal(s){
 cleanup();local=s;current=null;signal=false;let loaded=[],selectedPhone='',threadRequest=0,hiloReady=false,sendingContact=null,activeHilo=null;
 const canManage=['gestionar','configurar'].includes(s.nivel),organized=C.waiComercialOrganizacion===true,mayRead=['ver','gestionar','configurar'].includes(s.nivel);
 const accessContext=()=>({sucursal:s.id,clave:current,signal:signal&&local===s,ready:hiloReady,mayManage:canManage,hilo:activeHilo});const access=organized&&canManage?createManualAccess({sucursal:s.id,rpc,context:accessContext,confirm:x=>confirm(x),eventId:event}):null;accessView=access;
 const orgInbox=el('div'),orgContact=el('div',{class:'wai-org-contact-slot'}),orgAlias=el('div',{class:'wai-org-alias-slot'}),orgHistory=el('div',{class:'wai-org-history-slot'}),cueControls=el('div'),cueNotice=el('p',{class:'hint',role:'status','aria-live':'polite'});let cueFirstPage=false,cue=null,compactOpen=false,suppressCompactPop=false;
 const contactInfo=el('small',{},'Conversación');
 const toolbar=(t,f,disabled=false)=>el('button',{class:'toolbar-btn',type:'button',click:f,disabled},t),actionBtn=(t,f,disabled=false,primary=false)=>el('button',{class:'btn'+(primary?' primary':''),type:'button',click:f,disabled},t);
 function renderCueControls(){if(!organized)return;const rows=cueFirstPage?loaded:[];if(cue)cueControls.replaceChildren(inboxCueControls({el,actionBtn,cues:cue,rows}));else{const x=inboxCueSummary(rows);cueControls.replaceChildren(el('div',{class:'wai-cue-summary','aria-live':'polite'},x.unreadLabel?el('span',{class:'unread-summary'},x.unreadLabel):null,x.attentionLabel?el('span',{class:'human-label'},x.attentionLabel):null));}}
 if(organized&&canManage){cue=createInboxCues({visible:()=>!document.hidden,onCue:({text})=>{cueNotice.textContent=text;},onState:renderCueControls});cueView=cue;}
 const sign=el('strong',{},s.activo?'Verificando conexión…':s.preparado?'Vinculado, apagado':'Sin vincular'),dot=el('span',{class:'status-dot'}),list=el('div',{class:'chat-list'}),thread=el('div',{class:'thread'}),head=el('div',{class:'chat-head'}),actions=el('div',{class:'wai-visual-actions'}),search=el('input',{class:'search',type:'search',placeholder:'Buscar conversación','aria-label':'Buscar conversaciones cargadas'}),text=el('textarea',{rows:'1',placeholder:'Escribí un mensaje','aria-label':'Escribí un mensaje'}),compose=el('div',{class:'compose'});
 const operatorPanel=el('div',{class:'wai-operator-panel',id:'wai-operator-panel'},organized?orgContact:null,organized?orgAlias:null,actions);
 function setCompactActions(open){compactOpen=open===true;shell.classList.toggle('compact-actions-open',compactOpen);compactActions.setAttribute('aria-expanded',String(compactOpen));}
 function closeCompactActions(){if(!compactOpen)return false;setCompactActions(false);if(history.state?.waiActions===true&&typeof history.back==='function'){suppressCompactPop=true;history.back();}return true;}
 function toggleCompactActions(){if(closeCompactActions())return;history.pushState({waiChat:true,waiActions:true},'');setCompactActions(true);}
 const compactActions=el('button',{class:'btn wai-compact-actions',type:'button','aria-label':'Acciones del chat','aria-controls':'wai-operator-panel','aria-expanded':'false',click:toggleCompactActions},'⋯ Acciones');
 const empty=()=>el('div',{class:'empty'},el('div',{class:'mark'},'💬'),el('h2',{},'Seleccioná una conversación'),el('p',{},'Elegí un chat de la bandeja para ver los mensajes y responder.'));
 const draftStatus=el('p',{class:'hint wai-draft-status',role:'status','aria-live':'polite',hidden:''});
 const ledger=createCommercialDrafts({sucursal:s.id,makeEvent:event,canSend:({sucursal,clave})=>activeDraftView===ledger&&local===s&&sucursal===s.id&&current===clave&&signal&&hiloReady&&canManage,confirm:({reintento})=>confirm(reintento?'No se confirmó el registro anterior. ¿Reintentar exactamente el mismo mensaje sin crear otro envío?':'¿Enviar este mensaje a la conversación seleccionada?'),enqueue:args=>rpc('gestlok_chat_wai_v2_enviar_texto',args)});activeDraftView=ledger;
 const canLeave=()=>!ledger.hasUncertain()||confirm('Hay un mensaje sin confirmar. Al salir se pierde el registro de reintento de esta vista; revisá el historial antes de volver a enviarlo. ¿Salir igualmente?');
 draftUnload=e=>{if(ledger.hasUncertain()||newChatView?.uncertain()){e.preventDefault();e.returnValue='';}};window.addEventListener('beforeunload',draftUnload);
 function paintComposer(){
  if(activeDraftView!==ledger)return;
  const d=ledger.view(current),sending=sendingContact===current&&!!current;
  if(text.value!==d.texto)text.value=d.texto;
  text.readOnly=d.bloqueado||sending;text.disabled=!current||!canManage;
  send.textContent=d.estado==='incierto'?'Reintentar mismo mensaje':'Enviar';
  send.disabled=!current||!signal||!hiloReady||!canManage||!!sendingContact||!d.texto.trim();
  draftStatus.hidden=!(d.estado==='incierto'||sending);
  draftStatus.textContent=d.estado==='incierto'?'No se confirmó el registro. Revisá el historial o reintentá el mismo mensaje; no se creará otro envío.':sending?'Confirmando registro…':'';
 }
 const send=actionBtn('Enviar',()=>act(async()=>{
  const clave=current;if(!clave||activeDraftView!==ledger)return;
  sendingContact=clave;paintComposer();
  const result=await ledger.send(clave);
  if(activeDraftView!==ledger||local!==s)return;
  sendingContact=null;paintComposer();
  if(current!==clave)return;
  if(result.estado==='confirmado'){say(result.duplicado?'Mensaje ya registrado, revisá el estado de entrega.':'Mensaje encolado, pendiente de entrega.');await loadContact(clave);}
  else if(result.estado==='incierto')say('No se pudo confirmar el registro. No se repetirán solicitudes automáticamente.');
 }),true,true);
 text.maxLength=1000;text.addEventListener('focus',closeCompactActions);operatorPanel.addEventListener('keydown',e=>{if(e.key==='Escape'&&compactOpen){e.preventDefault();closeCompactActions();}});text.addEventListener('input',()=>{if(!current||!ledger.edit(current,text.value)){paintComposer();say('No se pudo editar este borrador. Revisá los envíos sin confirmar.');return;}paintComposer();});
 compose.append(text,send);compose.hidden=true;head.hidden=true;actions.hidden=true;thread.append(empty());
 const goBack=({refresh=true}={})=>{closeCompactActions();cue?.reset();cueNotice.textContent='';threadRequest++;current=null;selectedPhone='';hiloReady=false;activeHilo=null;paintComposer();shell.classList.toggle('selected',false);head.hidden=true;actions.hidden=true;compose.hidden=true;thread.replaceChildren(empty());renderList();if(organized){orgContact.replaceChildren();orgAlias.replaceChildren();orgHistory.replaceChildren();}if(refresh||!organized)void controller.closeContact();};closeCurrent=()=>{if(suppressCompactPop){suppressCompactPop=false;return;}if(compactOpen){setCompactActions(false);return;}if(current)goBack();};
 const back=el('button',{class:'icon-btn back-mobile',type:'button',click:()=>{if(!closeCompactActions())goBack();},'aria-label':'Volver a chats'},'‹');
 const localBrand=el('div',{class:'brand'},el('img',{src:'/chat/gestlok-monograma.svg',alt:''}),el('div',{},el('strong',{},'GESTLOK ',el('span',{},'WAI')),el('small',{},s.nombre||s.slug)));
 const notice=el('div',{class:'notice',role:'status'},dot,sign,note,toolbar('Actualizar',()=>current?loadContact(current):(s.activo||organized)?controller.refresh():directory()));
 note.className='hint';say('');
 const openTools=(section=null)=>{if(!toolsDialog)toolsDialog=createLocalTools({sucursal:s.id,nivel:s.nivel,rpc,el,btn,input,body:document.body,storage:sb.storage,storageOrigin:new URL(C.url).origin,menuWhatsapp:C.waiComercialMenuWhatsapp===true,nativeButtons:C.waiComercialBotonesNativos===true,canAdmin:isAdmin,confirm:x=>confirm(x),onClose:()=>{toolsDialog=null}});if(section&&toolsDialog)void toolsDialog.open(section);};
 const shell=el('main',{class:'shell wai-commercial-shell'},
  el('header',{class:'topbar'},localBrand,el('div',{class:'top-actions'},directoryAllowed?toolbar('Mis locales',()=>{if(canLeave())void directory({forceList:true});}):null,s.nivel==='configurar'&&C.waiComercialAutoArranque===true&&(s.pc_preparado||s.central_preparado||s.activo)?toolbar(s.activo?'⏸ Pausar bot':'▶ Encender bot',()=>s.activo?pausePc(s):resumeLocal(s)):null,s.nivel==='configurar'&&!s.pc_preparado&&!s.activo?el('a',{class:'toolbar-btn',href:WINDOWS_INSTALLER,title:'Opcional: motor individual de la PC'},'⬇ Instalar WAI en PC'):null,canManage?toolbar('📱 Vincular',()=>C.waiComercialVinculoSimple===true&&s.nivel==='configurar'?startLink(s):openSync(s)):null,canManage?toolbar('⚙ Ajustes',()=>openTools()):null,canManage?toolbar('Sincronización',()=>openSync(s)):null,toolbar('Salir',async()=>{if(!confirm('¿Cerrar sesión de WAI?')||!canLeave())return;cleanup();await sb.auth.signOut();location.reload()}))),
  notice,el('div',{class:'workspace'},el('aside',{class:'inbox'},el('div',{class:'inbox-head'},el('p',{class:'eyebrow'},'Bandeja del local'),el('h2',{class:'inbox-title'},'Conversaciones'),canManage?el('div',{class:'wai-inbox-actions'},actionBtn('+ Nuevo chat',()=>newChat(s),!s.activo,true),actionBtn('Números excluidos',()=>openTools('excluidos'))):null,search,organized?orgInbox:null,organized?cueControls:null,organized?cueNotice:null),list),el('section',{class:'chat','aria-label':'Conversación seleccionada'},head,organized?orgHistory:null,thread,operatorPanel,draftStatus,compose)));
 root.replaceChildren(shell);
 function threadFailed(clave,message='No se pudo abrir la conversación.'){
  if(clave!==current)return;
  actions.hidden=true;hiloReady=false;activeHilo=null;paintComposer();
  thread.replaceChildren(el('p',{class:'hint',role:'status'},message),actionBtn('Reintentar',()=>void loadContact(clave),false,true));
 }
 async function loadContact(clave){
  if(current!==clave)return;
  const request=++threadRequest;hiloReady=false;activeHilo=null;paintComposer();actions.hidden=true;if(organized){orgAlias.replaceChildren();orgHistory.replaceChildren();}
  thread.replaceChildren(el('p',{class:'hint',role:'status'},'Cargando conversación…'));
  const ok=await controller.openContact(clave);
  if(!ok&&request===threadRequest&&clave===current)threadFailed(clave);
 }
 function renderList(){
  const q=(search.value||'').trim().toLowerCase();const visible=loaded.filter(c=>!q||String(c.telefono||'').includes(q)||String(c.alias||'').toLowerCase().includes(q));
  list.replaceChildren(...visible.map(c=>el('button',{class:contactCue(c).className+(c.manual?' manual':''),type:'button','aria-current':current===c.clave?'true':null,click:()=>{closeCompactActions();cue?.reset();cueNotice.textContent='';current=c.clave;selectedPhone='+'+c.telefono;hiloReady=false;paintComposer();shell.classList.toggle('selected',true);head.hidden=false;contactInfo.textContent=contactStatus(c);head.replaceChildren(back,el('span',{class:'avatar'},String(c.telefono||'').slice(-2)),el('div',{},el('strong',{},organized?contactPresentation(c).title:c.alias||selectedPhone),contactInfo),canManage?compactActions:null);compose.hidden=!canManage;actions.hidden=true;renderList();history.pushState({waiChat:true},'');void loadContact(c.clave);}},el('span',{class:'avatar'},String(c.telefono||'').slice(-2)),el('span',{class:'preview'},el('strong',{},organized?contactPresentation(c).title:c.alias||'+'+c.telefono),el('small',{},activityLabel(c.actualizado_at)||'Conversación'),c.pendiente?el('span',{class:'human-label'},'Solicita atención humana'):c.manual?el('span',{class:'wai-contact-manual'},'Atención humana activa'):null,organized&&c.no_leido?el('span',{class:'unread-badge','aria-label':'Conversación sin leer'},'Sin leer'):null,organized&&c.archivado?el('span',{class:'history-label'},'Archivada · vuelve con un mensaje nuevo'):null))));
  if(!visible.length)list.append(el('p',{class:'hint wai-v2-empty-list'},q?'No hay coincidencias entre los chats cargados.':(s.activo||organized)?'No hay conversaciones para mostrar.':'El servicio se encuentra apagado.'));
 }
 search.addEventListener('input',renderList);renderList();
 controller=(organized?createOrganizedPanel:createCommercialPanel)({sucursal:s.id,rpc,enabled:s.activo===true,mayRead,mayManage:canManage,visible:()=>!document.hidden,confirm:async x=>confirm(x.accion==='publicidad'?'¿Enviar la publicidad configurada a este contacto autorizado?':x.accion==='consentir_publicidad'?'¿Confirmás que este contacto autorizó publicidad?':'¿Enviar aviso de retiro?'),onError:(t,detail)=>{say(t);if(detail?.scope==='hilo'){threadFailed(detail.clave,t);return;}if(organized&&['historial','organizacion','accion'].includes(detail?.scope))return;cue?.reset();cueNotice.textContent='';signal=false;sign.textContent='Estado sin verificar';notice.className='notice bad';paintComposer();},onUpdate:r=>{
  if('senal'in r){say('');signal=s.activo===true&&r.senal===true;sign.textContent=signal?'WhatsApp · señal comprobada':'Sin señal';notice.className='notice'+(signal?' good':'');paintComposer();}
  if(r.pausado){signal=false;sign.textContent='Vinculado, apagado';notice.className='notice';paintComposer();}
  if(Array.isArray(r.chats)){loaded=r.chats;renderList();}
  if(organized&&Array.isArray(r.chats)){const p=controller,st=p.state();if(Object.hasOwn(r,'cueFirstPage')){cueFirstPage=r.cueFirstPage===true;cue?.observe(r.chats,{fresh:r.cueFresh===true,firstPage:cueFirstPage,archived:r.archivo,paused:r.pausado,selected:!!r.selected});}if(r.archivo||r.selected||r.pausado){cue?.reset();if(r.archivo)cueFirstPage=false;}renderCueControls();orgInbox.replaceChildren(organizationInboxControls({el,actionBtn,panel:p,state:st}));if(r.closedContact){goBack({refresh:false});}const c=loaded.find(x=>x.clave===current);orgContact.replaceChildren(...(c?[organizationContactControls({el,actionBtn,panel:p,contact:c,mayManage:canManage,confirm:x=>confirm(x),editAlias:contact=>orgAlias.replaceChildren(organizationAliasForm({el,actionBtn,panel:p,contact,onClose:()=>orgAlias.replaceChildren()}))})].filter(Boolean):[]));if(c&&head.querySelector('strong'))head.querySelector('strong').textContent=contactPresentation(c).title;}
  if(r.hilo&&r.clave===current){if(r.hilo.pausado===true&&!organized){signal=false;hiloReady=false;sign.textContent='Vinculado, apagado';notice.className='notice';paintComposer();actions.hidden=true;thread.replaceChildren(el('p',{class:'hint'},'Servicio apagado. El historial se conserva.'));return;}activeHilo=r.hilo;contactInfo.textContent=contactStatus(r.hilo);const row=loaded.find(c=>c.clave===current);if(row){if(typeof r.hilo.manual==='boolean')row.manual=r.hilo.manual;if(typeof r.hilo.pendiente==='boolean')row.pendiente=r.hilo.pendiente;renderList();}const oldHeight=thread.scrollHeight,oldTop=thread.scrollTop;if(organized)orgHistory.replaceChildren(...[organizationHistoryControls({el,actionBtn,panel:controller})].filter(Boolean));thread.replaceChildren(...r.hilo.mensajes.map(m=>el('div',{class:'bubble'+(m.direccion==='salida'?' out':'')},m.texto,el('small',{},(m.creado_at?new Date(m.creado_at).toLocaleTimeString('es-AR',{hour:'2-digit',minute:'2-digit'})+' · ':'')+messageStatus(m)))));if(!r.hilo.mensajes.length)thread.append(el('p',{class:'hint'},'Todavía no hay mensajes en esta conversación.'));thread.scrollTop=organized&&r.older?oldTop+thread.scrollHeight-oldHeight:thread.scrollHeight;hiloReady=true;paintComposer();actions.hidden=!canManage;actions.replaceChildren(...(C.waiComercialBotonesNativos===true?[actionBtn('Enviar menú',()=>act(async()=>{const clave=current;if(!clave||!signal||!canManage||!confirm('¿Enviar el menú y volver a habilitar la atención automática para este chat?'))return;if(clave!==current||!signal)return;const r=await rpc('gestlok_chat_wai_v2_enviar_menu',{p_sucursal:s.id,p_clave:clave,p_evento:event(),p_confirma:true});if(!r?.ok)throw Error();say('Menú encolado, pendiente de entrega.');if(clave===current)await controller.openContact(clave);}),!signal)]:[]),...availableAccesses(accessContext()).map(x=>actionBtn(x.label,()=>act(async()=>{if(!access)return;const result=await access.send(x.action);if(local!==s||result.clave!==current)return;if(result.estado==='confirmado'){say(result.duplicado?'Envío ya registrado; verificá la entrega.':'Mensaje encolado, pendiente de entrega.');await loadContact(current);}else if(result.estado==='incierto')say('No se confirmó el registro. Podés reintentar el mismo envío manualmente.');}),!signal)),actionBtn('Aviso Retira',()=>controller.action('aviso_retira'),!signal),actionBtn('Publicidad',()=>controller.action('publicidad',{version:r.hilo.publicidad_version}),!signal||!r.hilo.publicidad_consentida||!r.hilo.publicidad_version),actionBtn(r.hilo.publicidad_consentida?'Revocar publicidad':'Confirmar consentimiento',()=>controller.action(r.hilo.publicidad_consentida?'revocar_publicidad':'consentir_publicidad'),!signal),actionBtn(r.hilo.manual&&!r.hilo.pendiente?'Atención humana activa':'Atención humana',()=>controller.action('humano'),!signal||r.hilo.manual&&!r.hilo.pendiente),actionBtn('Finalizar chat',()=>{const clave=current;if(!clave||!signal||!confirm('¿Finalizar esta atención? El historial se conserva y el bot podrá volver a responder al cliente. No se envía ningún mensaje.'))return;if(clave===current&&signal)void controller.action('finalizar');},!signal));}
  if(r.accion){say('Acción registrada.');void controller.openContact(r.clave);}
 }});if(s.activo||organized&&mayRead)await controller.start();else say(s.preparado?'El servicio está apagado. La vinculación se conserva.':'El servicio está apagado. Vinculá WhatsApp antes de habilitarlo.');
}
function openSync(s,{refreshNow=false}={}){
 if(!['gestionar','configurar'].includes(s.nivel)||local!==s||syncDialog)return;
 const status=el('p',{role:'status',class:'wc-note'}),controls=el('div',{class:'wc-row'});let checking=false;
 const close=()=>{if(syncDialog!==d)return;syncDialog=null;d.close();d.remove();};
 const render=x=>{
  status.textContent='PC del local: '+(!x.pc_equipo?'Sin registrar':x.pc_preparado?'Vinculada':'Registrada, pendiente de vincular')+' · Atención: '+(x.activo?'Habilitada':'Apagada')+' · Central de respaldo: '+(x.preparado?'Vinculación conservada':x.equipo?'Asignada, sin vincular':'No asignada');
  controls.replaceChildren(...[
   C.waiComercialVinculoSimple===true&&x.nivel==='configurar'&&!x.activo?btn(x.central_preparado||x.pc_preparado?'Encender bot':'Vincular WhatsApp',()=>{close();const v={...s,...x};if(v.central_preparado||v.pc_preparado)void resumeLocal(v);else void startLink(v);},true):null,
   C.waiComercialVinculoSimple===true&&x.nivel==='configurar'&&x.central_disponible&&!x.pc_preparado&&!x.activo?btn('Usar PC del local (opcional)',()=>{close();void directPcSetup({...s,...x});}):null,
   // Old support flow is available ONLY if the rollback flag is explicitly off.
   C.waiComercialVinculoSimple!==true?el('details',{class:'wc-tool-section',open:''},el('summary',{},'Opciones avanzadas'),el('div',{class:'wc-row'},x.nivel==='configurar'&&!x.activo?btn(x.pc_equipo?'Autorizar nuevamente PC':'Registrar y autorizar PC',()=>{close();localPcSetup(s);}):null,
   x.pc_equipo&&!x.pc_preparado&&!x.activo?btn('Vincular WhatsApp desde esta PC',()=>{close();void qrDialog({...s,pc:true,equipo:x.pc_equipo,instancia:x.pc_instancia,preparado:x.pc_preparado});},true):null,
   x.equipo&&!x.preparado&&!x.activo?btn('Vincular respaldo central (opcional)',()=>{close();void qrDialog({...s,pc:false,equipo:x.equipo,instancia:x.instancia,preparado:x.preparado});}):null)):null
  ].filter(Boolean));
 };
 const refresh=async()=>{if(checking||syncDialog!==d||local!==s)return;checking=true;try{const data=await rpc('gestlok_chat_wai_v2_locales',{p_slug:s.slug});if(syncDialog!==d||local!==s)return;const x=data?.locales?.find(v=>v.id===s.id&&v.slug===s.slug&&['gestionar','configurar'].includes(v.nivel));if(!x)throw Error();render(x);}catch{if(syncDialog===d){status.textContent='No se pudo verificar el estado. Reintentá manualmente.';controls.replaceChildren();}}finally{checking=false;}};
 const d=el('dialog',{class:'wc-dialog wc-tools-dialog'},el('h2',{},'Sincronización · '+(s.nombre||s.slug)),status,
 el('p',{},C.waiComercialVinculoSimple===true?'Tocá Vincular y escaneá el QR. Si la central está disponible no necesitás instalar nada. La PC es un respaldo opcional.':'La PC de este local puede vincularse sin depender de la central. Instalá WAI y elegí Registrar y autorizar PC.'),
 el('a',{class:'wc-btn',href:WINDOWS_INSTALLER},'Descargar instalador Windows'),el('div',{class:'wc-row'},btn('Actualizar estado',refresh)),controls,btn('Cerrar',close));
 syncDialog=d;d.addEventListener('cancel',e=>{e.preventDefault();close();});document.body.append(d);d.showModal();render(s);if(refreshNow)void refresh();
}
async function issuePcAuthorization(s,a){
 const r=await rpc('gestlok_chat_wai_v2_pc_registrar_local',{p_sucursal:s.id,p_equipo:a.equipo,p_instancia:a.instancia,p_hash:a.hash,p_confirma:true});
 if(!r?.registrado||r.sucursal!==s.id||r.equipo!==a.equipo||r.instancia!==a.instancia)throw Error('Registro no confirmado');
 const{data}=await sb.auth.getSession();if(!data?.session?.access_token)throw Error();
 const res=await fetch(C.url+'/functions/v1/gestlok-wai-v2-admin',{method:'POST',headers:{'content-type':'application/json',apikey:C.key,authorization:'Bearer '+data.session.access_token},body:JSON.stringify({modo:'pc-local',sucursal:s.id,equipo:a.equipo,instancia:a.instancia,hash:a.hash})});
 if(!res.ok)throw Error('Autorización no confirmada');
 const auth=await res.json();if(auth.sucursal!==s.id||auth.equipo!==a.equipo||auth.instancia!==a.instancia||typeof auth.ticket!=='string')throw Error();
 return {...auth,...r};
}
async function pausePc(s){await act(async()=>{if(local?.id!==s.id||s.nivel!=='configurar'||!confirm('¿Pausar el bot de '+s.nombre+'? La vinculación se conserva.'))return;if(await rpc('gestlok_chat_wai_v2_pc_pausar',{p_sucursal:s.id,p_confirma:true})!==true)throw Error();say('Bot pausado.');await directory();});}
async function resumePc(s){await act(async()=>{
 if(local?.id!==s.id||s.nivel!=='configurar'||!s.pc_preparado||s.activo)return;
 if(!selfService)return say('La administradora debe habilitar la atención WAI.');
 say('Preparando el bot de este local…');
 let offer;try{offer=await pcLocalOffer(s.slug);}catch{if(s.central_preparado&&s.central_disponible)return enableCentral(s);return say('La PC vinculada no está disponible.');}if(offer.equipo!==s.pc_equipo){if(s.central_preparado&&s.central_disponible)return enableCentral(s);return say('Encendé WAI desde la PC vinculada a este local.');}
 const auth=await issuePcAuthorization(s,offer);
 const r=await rpc('gestlok_chat_wai_v2_pc_arranque_pedir',{p_sucursal:s.id,p_equipo:offer.equipo,p_instancia:offer.instancia,p_clave:null,p_confirma:true});if(!r?.orden)throw Error();
 try{await pcLocalPair(await pcHandoff({offer,sucursal:s.id,slug:s.slug,authorization:auth,orden:r.orden,vence:r.vence_ms,modo:'manual'}));}catch{say('El equipo no confirmó el arranque. No se reintentará automáticamente.');return;}
 for(let i=0;i<3;i++){await new Promise(r=>setTimeout(r,5000));if(local?.id!==s.id||document.hidden)return;const x=await rpc('gestlok_chat_wai_v2_pc_arranque_estado',{p_sucursal:s.id,p_orden:r.orden});if(x?.estado==='activado'){say('Bot habilitado. Verificando señal…');return directory();}if(x?.estado==='cerrado')break;}
 say('No se confirmó el arranque. Actualizá el estado antes de reintentar.');
});}
async function startLink(s){
 if(s.pc_preparado||s.central_preparado)return say('WhatsApp ya está vinculado. Usá Encender bot para habilitarlo.');
 if(selfService&&s.central_disponible===true)return act(()=>openQr(s,{central:true}));
 return directPcSetup(s);
}
async function enableCentral(s){if(local?.id!==s.id||s.nivel!=='configurar'||s.activo||!selfService)return;if(await rpc('gestlok_chat_wai_v2_central_encender',{p_sucursal:s.id,p_confirma:true})!==true)throw Error();say('Bot habilitado. Verificando señal de la central…');await directory();}
async function resumeLocal(s){
 if(s.pc_preparado)return resumePc(s);
 if(s.central_preparado===true&&s.central_disponible===true&&selfService)return act(()=>enableCentral(s));
 return say('La central no está disponible. Podés esperar a que vuelva o instalar WAI de forma opcional en esta PC.');
}
async function directPcSetup(s){await act(async()=>{
 if(local?.id!==s.id||s.nivel!=='configurar'||syncDialog)return;
 if(s.pc_preparado===true){say('La PC de este local ya está vinculada. Usá Encender bot si está pausado.');return;}
 if(s.activo){say('El local tiene atención activa. No se puede iniciar otra vinculación.');return;}
 const ct=new AbortController(),status=el('p',{role:'status',class:'wc-note'},'Preparando el QR de WhatsApp…'),download=el('a',{class:'wc-btn',href:WINDOWS_INSTALLER,hidden:'hidden'},'Descargar instalador Windows'),close=()=>{if(syncDialog!==d)return;syncDialog=null;d.close();d.remove();};
 const d=el('dialog',{class:'wc-dialog'},el('h2',{},'Vincular WhatsApp · '+s.nombre),status,download,btn('Cancelar',()=>{ct.abort();close();}));
 syncDialog=d;d.addEventListener('cancel',e=>{e.preventDefault();ct.abort();close();});document.body.append(d);d.showModal();
 let stage='pc';try{
  const offer=await pcLocalOffer(s.slug,fetch,ct.signal);if(ct.signal.aborted||syncDialog!==d||local?.id!==s.id)return;
  if(s.pc_equipo&&s.pc_equipo!==offer.equipo){status.textContent='Este local está registrado en otra PC. No se reemplazará.';return;}
  stage='autorizar';status.textContent='Autorizando esta computadora…';
  const auth=await issuePcAuthorization(s,offer);if(ct.signal.aborted||syncDialog!==d||local?.id!==s.id)return;
  close();await openQr({...s,pc:true,equipo:offer.equipo,instancia:offer.instancia,preparado:false},{offer,authorization:auth,signal:ct.signal});
 }catch{
  if(syncDialog===d&&!ct.signal.aborted){if(stage==='pc'){status.textContent='No pudimos conectar WAI en esta PC. Si la central no está disponible, podés usar el instalador opcional. Si el navegador pide acceso a esta computadora, permitilo.';download.removeAttribute('hidden');}else status.textContent='No pudimos autorizar esta PC para el local. Volvé a Vincular y reintentá una vez.';}
  else if(!ct.signal.aborted)say('No se pudo preparar el QR. Volvé a Vincular.');
 }
});}
function localPcSetup(s){
 if(local!==s||s.nivel!=='configurar'||syncDialog)return;
 const seed=input('Código público de la PC (JSON)','textarea'),out=input('Autorización de la PC','textarea'),status=el('p',{role:'status'});out.readOnly=true;
 const close=()=>{if(syncDialog!==d)return;syncDialog=null;d.close();d.remove();seed.value='';out.value='';};
 const action=btn('Registrar y obtener autorización',()=>act(async()=>{
  if(syncDialog!==d||local!==s)return;status.textContent='';out.value='';
  let a;try{a=JSON.parse(seed.value);}catch{status.textContent='Pegá el código público del instalador.';return;}
  const valid=x=>typeof x==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);
  if(!a||!valid(a.equipo)||!valid(a.instancia)||typeof a.hash!=='string'||!/^[a-f0-9]{64}$/.test(a.hash)||Object.keys(a).length!==3){status.textContent='Código de PC inválido.';return;}
  if(!confirm('¿Registrar esta PC exclusivamente para '+s.nombre+'? WhatsApp seguirá apagado.'))return;
  const r=await rpc('gestlok_chat_wai_v2_pc_registrar_local',{p_sucursal:s.id,p_equipo:a.equipo,p_instancia:a.instancia,p_hash:a.hash,p_confirma:true});
  if(syncDialog!==d||local!==s)return;
  if(!r?.registrado||r.sucursal!==s.id||r.equipo!==a.equipo||r.instancia!==a.instancia){status.textContent='No se pudo registrar. Revisá la autorización de este local o el equipo registrado.';return;}
  const{data}=await sb.auth.getSession();if(!data?.session?.access_token)throw Error();
  const res=await fetch(C.url+'/functions/v1/gestlok-wai-v2-admin',{method:'POST',headers:{'content-type':'application/json',apikey:C.key,authorization:'Bearer '+data.session.access_token},body:JSON.stringify({modo:'pc-local',sucursal:s.id,equipo:a.equipo,instancia:a.instancia,hash:a.hash})});
  if(!res.ok){status.textContent='PC registrada; no se pudo emitir la autorización. Reintentá con el mismo código.';return;}
  const auth=await res.json();if(syncDialog!==d||local!==s)return;
  if(auth.sucursal!==s.id||auth.equipo!==a.equipo||auth.instancia!==a.instancia||typeof auth.ticket!=='string')throw Error();
  out.value=JSON.stringify({...auth,...r});status.textContent='Abrí «GESTLOK WAI V2 - Autorizar PC» y pegá la autorización. Después, volvé a Sincronización y elegí vincular desde esta PC.';
 }),true);
 const d=el('dialog',{class:'wc-dialog wc-tools-dialog'},el('h2',{},'PC de '+s.nombre),el('p',{},'Usá el código que muestra «Preparar PC» de este equipo. No requiere el teléfono de la administradora.'),seed,action,status,out,btn('Copiar autorización',()=>{if(out.value)void navigator.clipboard.writeText(out.value)}),btn('Volver a Sincronización',()=>{close();openSync(s,{refreshNow:true});}));
 syncDialog=d;d.addEventListener('cancel',e=>{e.preventDefault();close();});document.body.append(d);d.showModal();
}
function newChat(s){
 if(local!==s||!['gestionar','configurar'].includes(s.nivel)||!signal)return say('Esperá una señal verificada.');
 if(newChatView)return;
 const n=input('Número internacional +54…'),t=input('Mensaje','textarea'),cons=el('input',{type:'checkbox'}),status=el('p',{class:'wc-note',role:'status'}),dialog=el('dialog',{class:'wc-dialog'});
 n.type='tel';n.maxLength=40;t.maxLength=1000;
 let pending=null,sending=false;const valid=()=>newChatView===view&&local===s&&signal&&!document.hidden;
 const close=(force=false)=>{if(!force&&(sending||pending&&!confirm('El envío no se confirmó. Revisá la conversación antes de volver a enviarlo. ¿Salir igualmente?')))return;if(newChatView===view)newChatView=null;dialog.close();dialog.remove();};
 const view={close,uncertain:()=>!!pending};newChatView=view;
 const send=btn('Enviar',async()=>{if(sending||!valid())return;const numero=(n.value||'').trim().replace(/[\s()-]/g,''),texto=(t.value||'').trim();
  if(!pending){if(!cons.checked){status.textContent='Confirmá la autorización del contacto.';return;}if(!/^\+?[1-9][0-9]{7,14}$/.test(numero)||n.value.length>40||!texto||texto.length>1000){status.textContent='Ingresá un número internacional válido y un mensaje de hasta 1000 caracteres.';return;}}
  if(!confirm(pending?'¿Reintentar exactamente el mismo mensaje sin crear otro envío?':'¿Enviar este mensaje al número indicado?')||!valid())return;
  pending??={p_sucursal:s.id,p_clave:null,p_numero:numero,p_texto:texto,p_evento:event(),p_confirma:true,p_consentimiento:true};
  sending=true;n.disabled=t.disabled=cons.disabled=send.disabled=true;status.textContent='Confirmando registro…';let r;
  try{r=await rpc('gestlok_chat_wai_v2_enviar_texto',pending);}catch{}finally{sending=false;}
  if(newChatView!==view||local!==s)return;
  if(r?.ok===true&&typeof r.clave==='string'){pending=null;close(true);say(r.duplicado?'Mensaje ya registrado; verificá la entrega.':'Mensaje encolado, pendiente de entrega.');await controller?.refresh();return;}
  send.disabled=false;send.textContent='Reintentar mismo mensaje';status.textContent='No se confirmó el registro. No se repetirá automáticamente. Podés reintentar sin crear otro envío.';
 },true);
 dialog.append(el('h2',{},'Nuevo chat'),el('label',{},'Número internacional',n),el('label',{},'Mensaje',t),el('label',{},cons,' Tengo autorización del contacto'),status,el('div',{class:'wc-row'},send,btn('Cancelar',()=>close())));
 dialog.addEventListener('cancel',e=>{e.preventDefault();close();});document.body.append(dialog);dialog.showModal();
}
async function qrDialog(s){await act(()=>openQr(s));}
async function openQr(s,auto=null){
 const autoCentral=auto?.central===true,autoPc=!!auto&&!autoCentral;
 if((!autoCentral&&(!s.equipo||s.preparado))||(!auto&&!confirm('Solicitar un QR por cinco minutos para este local?')))return;
 const autoStart=!!auto&&selfService===true;const viewer=await createQrViewer(),result=await rpc(autoCentral?'gestlok_chat_wai_v2_central_qr_pedir':autoStart?'gestlok_chat_wai_v2_pc_arranque_pedir':'gestlok_chat_wai_v2_qr_pedir',autoCentral?{p_sucursal:s.id,p_clave:viewer.publicKey,p_confirma:true}:{p_sucursal:s.id,p_equipo:s.equipo,p_instancia:s.instancia,p_clave:viewer.publicKey,p_confirma:true});if(!result?.orden)throw Error();if(autoCentral){if(result.sucursal!==s.id||!result.equipo||!result.instancia)throw Error();s={...s,pc:false,equipo:result.equipo,instancia:result.instancia,preparado:false};}
 const target=el('div',{class:'wc-qr'},autoCentral?'Esperando a la central para generar el QR de WhatsApp…':auto?'Generando el QR de WhatsApp…':s.pc?'Abrí «GESTLOK WAI V2 - Vincular PC» y pegá el identificador de abajo. No necesita la central.':'Esperando el respaldo central (opcional). No vuelvas a solicitar el QR.');
 let timer=null,ended=false,tries=0,inFlight=false,confirmedAt=0,started=!autoPc;const ct=new AbortController();
 const dialog=el('dialog',{class:'wc-dialog'},el('h2',{},'Vincular WhatsApp'),target,auto?null:s.pc?el('div',{class:'wc-card'},el('p',{},'Pegá este identificador en el programa WAI de la PC:'),el('code',{},result.orden),btn('Copiar',()=>navigator.clipboard.writeText(result.orden))):null,btn('Cancelar',()=>finish(true)));document.body.append(dialog);dialog.showModal();
 async function finish(cancel=false){if(ended)return;ended=true;ct.abort();clearTimeout(timer);qrClose=null;dialog.close();dialog.remove();if(cancel)try{await rpc('gestlok_chat_wai_v2_qr_estado',{p_sucursal:s.id,p_orden:result.orden,p_cancelar:true});}catch{}else await directory();}
 qrClose=()=>void finish(true);
 async function check(){if(ended||inFlight||!started)return;if(Date.now()>=result.vence_ms||tries>=30){say('El QR venció.');return finish(false);}if(document.hidden){timer=setTimeout(check,10000);return;}inFlight=true;tries++;try{const r=await rpc('gestlok_chat_wai_v2_qr_estado',{p_sucursal:s.id,p_orden:result.orden});if(ended)return;if(r?.estado==='confirmado'){if(!autoStart){say('WhatsApp vinculado; bot todavía apagado.');return finish(false);}if(r.arranque==='activado'){say('WhatsApp vinculado. Verificando señal del bot…');return finish(false);}confirmedAt||=Date.now();target.textContent='WhatsApp vinculado. Encendiendo el bot…';if(r.arranque==='cerrado'||Date.now()-confirmedAt>30000){say('WhatsApp vinculado; no se confirmó el encendido. Podés usar Encender bot.');return finish(false);}}if(['cancelado','vencido'].includes(r?.estado)||!r){say(r?.estado==='cancelado'?(s.pc?'No se pudo vincular WhatsApp. Revisá WAI en la PC antes de reintentar.':'No se pudo vincular el respaldo central.'):'El QR venció.');return finish(false);}if(r.estado==='autorizado')target.textContent=s.pc?'PC conectada. WhatsApp está preparando el QR…':'Respaldo central conectado. WhatsApp está preparando el QR…';if(r.estado==='qr'&&r.sobre){const value=await viewer.open(r.sobre,{sucursal:s.id,equipo:s.equipo,orden:result.orden});if(ended)return;const q=window.qrcode(0,'M');q.addData(value);q.make();target.replaceChildren(el('img',{src:q.createDataURL(5,2),alt:'QR temporal de WhatsApp'}));}}catch{say('No se pudo comprobar el QR.');return finish(true);}finally{inFlight=false;}timer=setTimeout(check,auto&&tries<=3?2500:10000);}
 dialog.addEventListener('cancel',e=>{e.preventDefault();void finish(true);});
 if(autoPc){try{const link=await pcHandoff({offer:auto.offer,sucursal:s.id,slug:s.slug,authorization:auto.authorization,orden:result.orden,vence:result.vence_ms,modo:autoStart?'qr-auto':null});if(ended)return;await pcLocalPair(link,fetch,ct.signal);if(ended)return;started=true;}catch{if(!ended){target.textContent='No se pudo iniciar WAI en esta PC.';say('No pudimos preparar el QR. Volvé a Vincular cuando el asistente esté disponible.');await finish(true);}return;}}
 void check();
}

document.addEventListener('visibilitychange',()=>{cueView?.visibilityChanged();controller?.visibilityChanged();});window.addEventListener('popstate',()=>{if(closeCurrent)closeCurrent();});window.addEventListener('pagehide',cleanup);void init();
