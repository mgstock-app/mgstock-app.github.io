/* GESTLOK WAI: private operator workspace; the URL is never an access token. */
(() => {
'use strict';
const root=document.getElementById('wai-root');
const valid=s=>typeof s==='string'&&s.length>=3&&s.length<=60&&/^[a-z0-9]+(-[a-z0-9]+)*$/.test(s);
const direct=/^\/gestlok-wai-([a-z0-9-]+)\/?$/.exec(location.pathname)?.[1];
const params=new URLSearchParams(location.search);
const trialPanel=/^\/chat\/wai\/prueba\/?$/.test(location.pathname);
const displayLocalName=(empresa,local)=>trialPanel&&/^mi gusto(?: \(prueba\))?$/i.test(String(empresa).trim())?'Mi Gusto (Prueba)':empresa+' · '+local;
// gestlok.com.ar/wai es la app única de GESTLOK WAI (instalable). /chat/wai/ sigue funcionando igual.
const appRoute=/^\/wai\/?$/.test(location.pathname);
const portalBase=trialPanel?'/chat/wai/prueba/':appRoute?'/wai/':'/chat/wai/';
const query=params.get('local');
const openConnection=params.get('vincular')==='1';
const hostSlug=/^wai-([a-z0-9-]+)\.gestlok\.com\.ar$/.exec(location.hostname)?.[1];
const slug=hostSlug||direct||query||null;
// Comercial se publica apagado; las rutas de diagnóstico y ensayo conservan su contrato.
if(window.GESTLOK_CHAT_CONFIG?.waiComercial===true&&!trialPanel&&!params.has('diagnostico')&&!params.has('vista_visual')&&!params.has('aprobar_qr')&&!['localhost','127.0.0.1','[::1]'].includes(location.hostname)){
 location.replace('/chat/wai/comercial/'+(valid(slug)?'?local='+encodeURIComponent(slug):''));return;
}

const node=(tag,attrs={},...children)=>{
 const e=document.createElement(tag);
 for(const [k,v] of Object.entries(attrs)){if(v==null||v===false)continue;if(k==='class')e.className=v;else if(k==='text')e.textContent=v;else if(k.startsWith('on'))e.addEventListener(k.slice(2),v);else e.setAttribute(k,v===true?'':String(v));}
 for(const c of children.flat())if(c!=null&&c!==false)e.append(c instanceof Node?c:document.createTextNode(String(c)));
 return e;
};
const button=(text,fn,cls='btn',attrs={})=>node('button',{type:'button',class:cls,onclick:fn,...attrs},text);
const brand=subtitle=>node('div',{class:'brand'},node('img',{src:'/chat/gestlok-monograma.svg',alt:''}),node('div',{},node('strong',{},'GESTLOK ',node('span',{},'WAI')),node('small',{},subtitle||'Espacio de atención')));
const time=t=>new Date(t).toLocaleTimeString('es-AR',{hour:'2-digit',minute:'2-digit'});
const labels={pendiente_aceptacion:'Pendiente de aceptación del titular',sin_conector:'Conector pendiente',sin_senal:'Sin señal',conectado:'WhatsApp · señal comprobada',verificando:'Vinculación sin verificar',reconectando:'Reconectando',qr:'Esperando escaneo del QR',qr_vencido:'QR vencido',desconectado:'Desconectado',pausado:'Pausado'};
const access=(title,msg,...extra)=>root.replaceChildren(node('section',{class:'access'},brand(),node('h1',{},title),node('p',{},msg),...extra));
const globalPause=!(typeof location!=='undefined' && ['localhost','127.0.0.1','[::1]'].includes(location.hostname)) && window.GESTLOK_CHAT_CONFIG?.serviciosPausados===true;
const pilot=window.GESTLOK_CHAT_CONFIG?.waiPiloto;
let pilotClosed=false;
// Diagnóstico voluntario, exclusivo Munro. No cambia la pausa ni habilita WAI.
const requestedDiagnostic=params.get('diagnostico')==='1';
let diagnosticEnd=0,diagnosticStateAttempted=false;
function diagnosticWindowActive(now=Date.now()){return Number.isFinite(diagnosticEnd)&&diagnosticEnd>now&&diagnosticEnd-now<=900000;}
const panelDiagnostic=(globalPause||['localhost','127.0.0.1','[::1]'].includes(location.hostname))&&!trialPanel&&!hostSlug&&!direct&&!params.has('aprobar_qr')&&window.GESTLOK_CHAT_CONFIG?.waiPanelLecturaMunro===true&&!pilot&&slug==='mi-gusto-munro'&&requestedDiagnostic;
const summaryMode=!panelDiagnostic&&window.GESTLOK_CHAT_CONFIG?.waiBandejaResumen===true;
const settingsDiagnostic=panelDiagnostic&&params.get('caja')==='3';
if(panelDiagnostic)document.documentElement.dataset.waiReadOnly='true';
if(requestedDiagnostic&&!panelDiagnostic){access('Diagnóstico WAI cerrado','No hay una ventana autorizada y vigente para este local.',node('a',{href:'/'},'Volver a GESTLOK'));return;}
const pilotSlugs=Array.isArray(pilot?.locales)?pilot.locales.filter(s=>['mi-gusto-munro','mi-gusto-torcuato'].includes(s)):['mi-gusto-munro','mi-gusto-torcuato'];
const pilotStart=Date.parse(pilot?.desde),pilotEnd=Date.parse(pilot?.hasta);
const validPilotWindow=Number.isFinite(pilotStart)&&Number.isFinite(pilotEnd)&&pilotEnd>pilotStart&&pilotEnd-pilotStart<=86400000;
const pilotActive=()=>globalPause&&!pilotClosed&&!trialPanel&&validPilotWindow&&Date.now()>=pilotStart&&Date.now()<pilotEnd;
// Caja 1: interfaz visual sin datos ni cliente Supabase. La pausa del motor sigue intacta.
const visualQa=['localhost','127.0.0.1','[::1]'].includes(location.hostname)&&params.get('vista_visual')==='1'&&window.GESTLOK_CHAT_CONFIG?.serviciosPausados===true;
const visualPanel=(globalPause||visualQa)&&!panelDiagnostic&&!requestedDiagnostic&&!pilotActive()&&!trialPanel&&!hostSlug&&!direct&&(!slug||slug==='mi-gusto-munro')&&!params.has('aprobar_qr');
if(visualPanel){
 document.documentElement.dataset.waiVisualPreview='true';
 document.title='Mi Gusto · Munro · GESTLOK WAI';
 const disabled=(text,cls='toolbar-btn',label)=>node('button',{type:'button',disabled:true,class:cls,'aria-label':label},text);
 const example=(initial,name,summary,active=false)=>node('button',{type:'button',class:'chat-row',disabled:true,'aria-current':active?'true':null},node('span',{class:'avatar'},initial),node('span',{class:'preview'},node('strong',{},name),node('small',{},summary)));
 root.replaceChildren(node('main',{class:'shell wai-visual-shell','data-caja':'1'},
  node('header',{class:'topbar'},brand('Mi Gusto · Munro'),node('div',{class:'top-actions'},
   disabled('Conexiones'),disabled('🔔 Activar avisos'),disabled('📱 Vincular','toolbar-btn','Vincular WhatsApp'),disabled('Listado de pedidos'),disabled('⚙ Ajustes','toolbar-btn','Configuración del local'),disabled('Salir'))),
  node('div',{class:'notice',role:'status'},node('strong',{},'Caja 1 · Vista visual'),node('span',{},'WhatsApp desconectado · Sin datos reales · Funciones desactivadas')),
  node('div',{class:'workspace'},
   node('aside',{class:'inbox'},node('div',{class:'inbox-head'},node('p',{class:'eyebrow'},'Bandeja del local'),node('h2',{class:'inbox-title'},'Conversaciones'),disabled('+ Nuevo chat','btn primary','Nuevo chat'),node('input',{class:'search',type:'search',disabled:true,placeholder:'Buscar conversación','aria-label':'Buscar conversación'}),disabled('Archivadas','btn wai-archived-toggle')),
    node('div',{class:'chat-list','aria-label':'Conversaciones de ejemplo'},example('E1','Ejemplo 1','Vista de conversación',true),example('E2','Ejemplo 2','Vista de conversación'))),
   node('section',{class:'chat','aria-label':'Conversación de ejemplo'},
    node('div',{class:'chat-head'},node('span',{class:'avatar'},'E1'),node('div',{},node('strong',{},'Ejemplo 1'),node('small',{},'Demostración visual · Sin mensajes reales'))),
    node('div',{class:'thread'},node('div',{class:'bubble'},'Ejemplo de mensaje entrante'),node('div',{class:'bubble out'},'Ejemplo de respuesta')),
    node('div',{class:'wai-visual-actions'},disabled('Aviso Retira','btn'),disabled('Publicidad','btn'),disabled('Enviar canal','btn'),disabled('Atención humana','btn')),
    node('div',{class:'compose'},node('textarea',{rows:'1',disabled:true,placeholder:'Escribí un mensaje','aria-label':'Escribí un mensaje'}),disabled('Enviar','btn primary'))))));
 return;
}
if(globalPause&&!panelDiagnostic&&(!pilotActive()||(slug&&!pilotSlugs.includes(slug)))){
 if(!trialPanel&&validPilotWindow&&(!slug||pilotSlugs.includes(slug))&&pilotStart>Date.now()&&pilotStart-Date.now()<=86400000){
  setTimeout(()=>location.reload(),Math.max(0,pilotStart-Date.now()));
 }
 access('GESTLOK WAI en pausa','Servicio suspendido temporalmente. Tus datos y vinculaciones se conservan.',node('a',{href:'/'},'Volver a GESTLOK'));return;
}
if((hostSlug&&((query&&query!==hostSlug)||(direct&&direct!==hostSlug)))||(slug&&!valid(slug))){access('Enlace inválido','Revisá el enlace del local.');return;}
if(pilotActive()&&!slug){access('Elegí tu local','Piloto WAI de consumo controlado.',...pilotSlugs.map(s=>node('p',{},node('a',{class:'btn',href:portalBase+'?local='+s},s==='mi-gusto-torcuato'?'Mi Gusto Don Torcuato':'Mi Gusto Munro'))));return;}
if(pilotActive()&&!panelDiagnostic){setTimeout(()=>location.reload(),Math.max(0,pilotEnd-Date.now()));}
const monitorWai=code=>{try{window.GestlokWaiMonitor?.(code);}catch{}};
let sb;
try{const C=window.GESTLOK_CHAT_CONFIG;if(trialPanel&&(C.entorno!=='prueba'||C.url!=='https://irqeitzbfyerxcrogkyh.supabase.co'||hostSlug))throw Error('Entorno de prueba inválido');sb=window.supabase.createClient(C.url,C.key,{auth:{persistSession:true,autoRefreshToken:!panelDiagnostic,detectSessionInUrl:!panelDiagnostic}});}
catch{monitorWai('web_start_failed');access('Sin conexión','No se pudo iniciar el servicio. Recargá la página.');return;}
async function rpc(name,args={},signal=null){
 if(panelDiagnostic){
   const readState=name===(settingsDiagnostic?'wai_panel_ajustes_estado':'wai_panel_lectura_estado')&&!diagnosticStateAttempted&&!diagnosticEnd&&Object.keys(args).length===0;
   const readHistory=!settingsDiagnostic&&name==='wai_historial_munro_lectura'&&!!sessionLocal&&args.p_sucursal===sessionLocal.id;
   const readSettings=settingsDiagnostic&&!!sessionLocal&&args.p_sucursal===sessionLocal.id&&['wai_canal_config','wai_publicidad_config','wai_panel_ajustes_links'].includes(name)&&['obtener','guardar'].includes(args.p_accion||'obtener')&&(name!=='wai_panel_ajustes_links'||!args.p_accion);
   if(readState)diagnosticStateAttempted=true;
   else if(!readHistory&&!readSettings)throw Error('Diagnóstico sin sincronización: función no autorizada');
   else if(!diagnosticWindowActive()){endPanelDiagnostic();throw Error('Ventana de diagnóstico vencida');}
   if(readSettings){
    const seccion=name==='wai_canal_config'?'canal':name==='wai_publicidad_config'?'publicidad':'enlaces';
    args={p_seccion:seccion,p_accion:args.p_accion||'obtener',...(args.p_accion==='guardar'?{p_texto:seccion==='canal'?args.p_plantilla:args.p_texto,p_url:seccion==='canal'?args.p_url:null,p_modo:seccion==='publicidad'?args.p_modo:null}:{})};
    name='wai_panel_ajustes_munro';
   }
  }else if(globalPause&&!pilotActive())throw Error('Piloto WAI finalizado');
 const started=Date.now();let r;
 try{const request=sb.rpc('gestlok_chat_'+name,args);r=await (signal&&typeof request.abortSignal==='function'?request.abortSignal(signal):request);}catch(e){if(!signal?.aborted)monitorWai('web_control_unavailable');throw e;}
 if(Date.now()-started>4000)monitorWai('web_control_slow');
 if(r.error){if(!signal?.aborted&&(r.status===0||r.status>=500||r.status===429))monitorWai('web_control_unavailable');const error=Error(r.error.message||'No se pudo completar la consulta');error.waiRejected=[400,401,403,404,409,422].includes(r.status);throw error;}return r.data;
}
let sessionLocal=null,portal=null,rows=[],chats=[],selected=null,claimed=false,running=false,destroyed=false,navigatorTimer=0,settingsPanel=null,drawerKind='',lastSignature='',lastThreadSignature='',drafts=new Map(),pendingUnknown=new Map(),generation=0;
let summaryRows=[],summaryData=null,summaryView='activas',summaryHistory=false,summaryCursor=null,summaryPrevious=[],summaryEtag=null,summaryEpoch=0,summaryTimer=null,summaryStatus=null,summaryNext=null,summaryPrev=null,summaryControls=null,summaryStale=false,summaryReadError=false,summaryDetailReady=false,summaryDetailError=false,summaryMarker=null,summaryMarkerOwner=null,boardChats=[],summarySignalDeadline=new Map(),summarySignalPromise=null,summarySignalEpoch=0;
const puedeEditarLocal=()=>portal?.administradora===true||sessionLocal?.edicion_local===true;
let canalConfig=null,canalFetchedAt=0,canalFetch=null;
const canalPending=new Map();
const canalReady=()=>canalConfig?.sucursal_id===sessionLocal?.id&&canalConfig?.configurado===true&&publicidadMode()!=='publicidad';
let publicidadConfig=null,publicidadFetchedAt=0,publicidadFetch=null;
const publicidadPending=new Map();
const publicidadReady=()=>publicidadConfig?.sucursal_id===sessionLocal?.id&&publicidadConfig?.configurado===true&&publicidadConfig.modo!=='canal';
const publicidadMode=()=>publicidadConfig?.sucursal_id===sessionLocal?.id?publicidadConfig.modo:'ambos';
const readBusy=new Set();
const photoUrls=new Map(),photoRequests=new Map();
let messageActionHost,actionDraft=null,actionBusy=false,orderHost,orderStatus,orderBusy=false,orderSignature="",orderMenuOpen=false;
let orderAlertHost,readyOrderAlertHost,humanAlertHost=null,lastHumanAlerts=new Set(),orderAlertButton,orderAlertScope,lastOrderAlerts=new Set(),lastReadyAlerts=new Set(),orderAlertInitialized=false,orderAudio=null;
let drawerOpener=null,cancelPanelConfirmation=null;
let lastInboxChange=0,lastInboxRequest=0;
let shell,notice,list,search,unreadSummary,thread,head,historyNotice,compose,textarea,send,overlay,drawerBody,drawerTitle,drawerStatus;
let workspace,orderBoard,orderBoardButton,orderBoardBadge,orderBoardGrid,orderBoardStatus,orderBoardPeriod,orderBoardMode,orderBoardState,orderBoardSearch,orderBoardSummary;
let boardOpen=false,boardLoaded=false,boardError=false,boardSignature='',boardBusyKey=null,refreshPromise=null;
const scopedRefreshes=new Map();
const boardEvents=new Map();
let connectionPoll=null,connectionEpoch=0,connectionKnown=false,connectionReadError=false,connectionManualBusy=false,connectionFeedback='';
let connectionRefreshHost=null;
let connectionList=null,authorizationHost=null,authorizationDraft=null,riskHost=null,riesgo=null,riesgoBusy=false;
const trialEnvironment=()=>window.GESTLOK_CHAT_CONFIG?.entorno==='prueba'||window.GESTLOK_CHAT_CONFIG?.entorno==='testing';
const portalHref=s=>portalBase+'?local='+encodeURIComponent(s);
function login(){
 if(panelDiagnostic){access('Diagnóstico WAI','Ingresá desde GESTLOK y volvé a abrir el diagnóstico.',node('a',{href:'/login/'},'Ingresar'));return;}
 const title=trialPanel?'Ingresá al panel WAI de prueba':slug?'Ingresá al espacio del local':'Ingresá a GESTLOK WAI';
 const form=window.GestlokLocalAccess.loginForm(sb,{plan:'wai',trial:trialEnvironment(),redirect:location.origin+portalBase+(slug?'?local='+encodeURIComponent(slug):params.get('accesos')==='1'?'?accesos=1':''),onSignedIn:()=>void init()});
 access(title,'Ingresá con el usuario y contraseña que te asignó la administración. Solo vas a acceder a tus locales autorizados.',form,node('a',{href:hostSlug?'https://gestlok.com.ar/':'/'},'Volver a GESTLOK'));
}
async function init(){
 const mine=++generation;canalConfig=null;canalFetchedAt=0;canalFetch=null;canalPending.clear();publicidadConfig=null;publicidadFetchedAt=0;publicidadFetch=null;publicidadPending.clear();destroyed=false;connectionPoll?.controller.abort();connectionPoll=null;connectionKnown=false;connectionReadError=false;connectionManualBusy=false;connectionFeedback='';rows=[];clearInterval(navigatorTimer);
 try{
  if(!panelDiagnostic&&params.has('aprobar_qr')&&!trialEnvironment()){
   if(await window.GestlokLocalAccess.approveRequested(sb,root))return;
  }
  const {data,error}=await sb.auth.getUser();
  if(mine!==generation)return;
  if(error||!data?.user)return login();
  if(panelDiagnostic){
   // Una consulta de autorización, exclusivamente al abrir esta ruta. El servidor impone identidad, local, pausa y vencimiento.
   const started=Date.now();
   const state=await rpc(settingsDiagnostic?'wai_panel_ajustes_estado':'wai_panel_lectura_estado');
   if(mine!==generation||destroyed)return;
   const remaining=Number(state?.restante_ms);
   if(!Number.isSafeInteger(remaining)||remaining<=0||remaining>900000||!(/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i).test(state?.sucursal_id||'')){endPanelDiagnostic();return;}
   diagnosticEnd=started+remaining;
   if(!diagnosticWindowActive()){endPanelDiagnostic();return;}
   sessionLocal={id:state.sucursal_id,slug:'mi-gusto-munro',nombre:'Munro',empresa:'Mi Gusto',nivel:'ver',edicion_local:false};
   portal={administradora:false,locales:[sessionLocal],piloto_disponible:false};
   lastInboxChange=Date.now();
   if(settingsDiagnostic)renderDiagnosticSettings();else renderShell();
   diagnosticExpiryTimer=setTimeout(endPanelDiagnostic,Math.max(0,diagnosticEnd-Date.now()));
   if(!settingsDiagnostic)void refreshDiagnosticHistory();return;
  }
  // QA U2: si entró con Google y esa identidad no está vinculada, se lo explica en lugar de dejarlo trabado.
  const viaGoogle=data.user.app_metadata?.provider==='google'&&!(data.user.identities||[]).some(i=>i.provider==='email');
  if(!panelDiagnostic&&!trialEnvironment()&&await window.GestlokLocalAccess.redirectManaged(sb,'wai'))return;
  const result=await rpc('wai_portal_inicio',{p_slug:slug});
  if(mine!==generation)return;
  portal=result;if(trialPanel&&result?.administradora!==true){access('Acceso exclusivo de administración','Este laboratorio está reservado a la administradora de GESTLOK.',button('Cerrar sesión',()=>void logout()),node('a',{href:'/login/'},'Volver al panel'));return;}const locals=Array.isArray(result?.locales)?result.locales:[];
  if(!slug){
   if(result.administradora===true&&!trialEnvironment()){renderAdminDashboard(mine);return;}
   // Un solo local autorizado: entra directo. Con varios locales, elige de la lista.
   const propios=locals.filter(s=>['gestionar','configurar'].includes(s.nivel));
   if(result.administradora!==true&&propios.length===1&&valid(propios[0].slug)){location.replace(portalHref(propios[0].slug));return;}
   const links=locals.map(s=>node('p',{},node('a',{class:'btn',href:portalHref(s.slug)},displayLocalName(s.empresa,s.nombre))));
   const setupBox=trialEnvironment()&&result.administradora===true?node('section',{class:'connection-card'},node('h2',{},'Comercios WAI'),node('p',{class:'hint'},'Habilitación exclusiva de la administración. El rubro de cada local se define en Comercios → WAI. En Prueba, usá únicamente líneas de ensayo autorizadas.'),button('Administrar rubro y habilitación',()=>void configureCommerce(setupBox),'btn primary'),button('Registrar número de ensayo',()=>void registerTrial(setupBox),'btn')):null;
   const central=result.administradora===true?node('section',{class:'connection-card'}):null;
   const health=result.administradora===true?node('section',{class:'wai-admin-health connection-card'}):null;
   const backups=trialEnvironment()&&result.administradora===true?node('section',{class:'connection-card'}):null;
   access(trialPanel?'GESTLOK WAI · Prueba':'Elegí tu local',trialPanel?'Laboratorio privado · Gastronomía · Mi Gusto (Prueba). Los números, chats y pedidos no pertenecen a producción. Activá o pausá líneas de ensayo desde aquí.':links.length?'Tus espacios WAI autorizados.':viaGoogle?'Esta cuenta de Google no está vinculada a un usuario de GESTLOK WAI. Cerrá sesión e ingresá con tu usuario y contraseña; después podés vincular Google desde Configuración → Mi cuenta.':'No tenés un espacio WAI habilitado en la empresa activa.',trialPanel?node('a',{class:'btn',href:'/wai/'},'Volver al panel WAI de producción'):null,...links,central,health,backups,setupBox,button('Cerrar sesión',()=>void logout()),node('a',{href:hostSlug?'https://gestlok.com.ar/':'/'},'Volver a GESTLOK'));
   if(health){startAdminHealth(health,mine,central);}
   if(backups)void renderBackupSettings(backups,null);
   return;
  }
  const allowedLocals=locals.filter(s=>s.slug===slug&&['gestionar','configurar'].includes(s.nivel));
  sessionLocal=allowedLocals[0];
  if(!sessionLocal){access('Sin acceso a este local',viaGoogle&&!locals.length?'Esta cuenta de Google no está vinculada a un usuario de GESTLOK WAI. Cerrá sesión e ingresá con tu usuario y contraseña; después podés vincular Google desde Configuración → Mi cuenta.':'Tu cuenta no tiene un espacio WAI autorizado aquí. Pedile acceso a la administración.',button('Cerrar sesión',()=>void logout()),node('a',{href:hostSlug?'https://gestlok.com.ar/wai/':portalBase},'Mis locales'));return;}
  // Keep the local route scoped to the current host. Authentication remains server-side.
  lastInboxChange=Date.now();renderShell();
  if(panelHardPaused()){showPausedPanel();return;}
  void refresh();if(openConnection&&mine===generation)openDrawer('conexion');
  // Keep the lightweight connection check separate from live chat refreshes.
  // The single-flight guards prevent overlapping requests on slower networks.
  clearInterval(navigatorTimer);let lastConn=Date.now();
  navigatorTimer=setInterval(()=>{
   const enabled=!document.hidden||orderAlertsEnabled();if(!enabled)return;
   const t=Date.now(),plan=operatorPollPlan(t,!document.hidden,orderAlertsEnabled(),drawerKind,rows,connectionKnown,panelHardPaused(),inboxPollDelay(t,!document.hidden),pendingUnknown.size>0);
   if((typeof summaryMode!=='undefined'&&summaryMode)){
    expireSummarySignal();
    if(drawerKind==='conexion'&&!document.hidden&&t-lastConn>=10000&&!connectionPoll){lastConn=t;void refreshConnection();}
    else if(!document.hidden&&!drawerKind&&!boardOpen&&!summaryCursor&&!summaryHistory&&!search?.value.trim()&&!summaryStale&&!running&&!scopedRefreshes.size&&t-lastInboxRequest>=summaryPollDelay(t,!!selected,lastInboxChange))void refresh(false);
   }else{
    if(plan.connection!==null&&t-lastConn>=plan.connection&&!connectionPoll){lastConn=t;void refreshConnection();}
    if(plan.inbox!==null&&!running&&!scopedRefreshes.size&&t-lastInboxRequest>=plan.inbox)void refresh(false);
   }
  },500);
 }catch{if(mine===generation&&panelDiagnostic){endPanelDiagnostic();return;}if(mine===generation)access('No pudimos abrir WAI','Revisá la conexión o volvé a ingresar. Este espacio puede estar pendiente de publicación.',button('Reintentar',()=>void init()));}
}
// El archivo queda disponible en la tarjeta: si el navegador no lo descarga solo
// (por ejemplo, el navegador integrado de Claude), se toca el enlace o se copia.
let centralFile=null;
function downloadCentralConfig(key){
 if(!/^[a-f0-9]{64}$/.test(key||''))throw Error('Configuración central inválida.');
 // Producción y Prueba usan archivos distintos: el conector los guarda en carpetas privadas separadas.
 const C=window.GESTLOK_CHAT_CONFIG,prod=!trialEnvironment();
 const config=prod?{entorno:'produccion',url:C.url,anonKey:C.key,central:true,centralKey:key,sessions:[]}:{entorno:'prueba',url:C.url,anonKey:C.key,testOnly:true,enableTestMessages:true,central:true,centralKey:key,sessions:[]};
 const text=JSON.stringify(config,null,2),name=prod?'gestlok-wai-produccion.json':'gestlok-wai-servidor-central.json';
 if(centralFile)URL.revokeObjectURL(centralFile.url);
 centralFile={name,text,url:URL.createObjectURL(new Blob([text],{type:'application/json'}))};
 try{const a=node('a',{href:centralFile.url,download:name});document.body.append(a);a.click();a.remove();}catch{/* queda el enlace visible */}
 return centralFile;
}
// Inicio exclusivo de la administradora en producción. Todas las acciones usan
// RPC privadas y el identificador de empresa/local, nunca el nombre visible.
function renderAdminDashboard(mine){
 const RUBROS={gastronomia:'Gastronomía',cafeteria:'Cafetería o panadería',almacen:'Almacén o kiosco',perfumeria:'Perfumería o cosmética',ferreteria:'Ferretería',mascotas:'Pet shop',servicios:'Servicios',otro:'Otro rubro'};
 const visible=()=>mine===generation&&!destroyed&&dashboard.isConnected;
 let tab=params.get('accesos')==='1'?'accesos':'locales',company=null,owner=null,filter='',commercial=[],organization=[],enlaces=[],companyDirectory=[],directoryError='',loading=false,ready=false,error='',noticeText='',noticed=0,healthKnown=false,accounts=[],accountsError='',accessFilter='',accessTarget=null;
 const state=(text,kind='neutral')=>node('span',{class:'wa-admin-badge '+kind},node('i',{'aria-hidden':'true'}),text);
 const orgFor=r=>organization.find(o=>o.tenant===r.tenant&&o.local_id===r.local_id)||{};
 const responsable=r=>{const o=orgFor(r),ds=Array.isArray(o.duenos)?o.duenos:[];return o.responsable_id?{id:o.responsable_id,nombre:o.responsable||'Dueño'}:ds.length===1?ds[0]:{id:'',nombre:'Sin responsable asignado'};};
 const registered=r=>Array.isArray(r.numeros)?r.numeros.filter(n=>n.registrado):[];
 // Root brand is a display grouping only. Every authorization remains scoped
 // to the original tenant and local.
 const localKey=r=>r.tenant+':'+r.local_id;
 function groups(){
  const map=new Map(),directory=new Map(companyDirectory.map(x=>[x.tenant,x]));
  for(const d of companyDirectory){
   if(!map.has(d.root))map.set(d.root,{id:d.root,nombre:d.nombre,rubro:d.rubro||'',owners:new Map(),locals:[]});
  }
  for(const r of commercial){
   const d=directory.get(r.tenant),id=d?.root||r.tenant;
   if(!map.has(id))map.set(id,{id,nombre:r.empresa||'Empresa',rubro:'',owners:new Map(),locals:[]});
   const g=map.get(id),o=orgFor(r),own=responsable(r);
   g.rubro=g.rubro||o.rubro||r.rubro||'';
   g.locals.push(r);
   for(const d of (Array.isArray(o.duenos)?o.duenos:[])){
    const key=r.tenant+':'+d.id;
    if(!g.owners.has(key))g.owners.set(key,{...d,key,tenant:r.tenant,locals:[],authorized:[]});
    g.owners.get(key).authorized.push(r);
   }
   const key=r.tenant+':'+own.id;
   if(!g.owners.has(key))g.owners.set(key,{...own,key,tenant:r.tenant,locals:[],authorized:[]});
   g.owners.get(key).locals.push(r);
  }
  // Co-owners with identical authorized stores are one commercial card.
  // Use the primary responsible party as the title and keep the other names.
  for(const g of map.values()){
   const sets=new Map();
   for(const d of g.owners.values()){
    const signature=d.id&&d.authorized.length?d.authorized.map(localKey).sort().join('|'):d.key;
    if(!sets.has(signature))sets.set(signature,[]);
    sets.get(signature).push(d);
   }
   g.owners=new Map();
   for(const list of sets.values()){
    list.sort((a,b)=>b.locals.length-a.locals.length||a.nombre.localeCompare(b.nombre,'es'));
    const lead=list[0],assigned=[...new Map(list.flatMap(d=>d.locals).map(r=>[localKey(r),r])).values()];
    g.owners.set(lead.key,{...lead,locals:assigned,members:list,coowners:list.slice(1).map(d=>d.nombre)});
   }
  }
  return [...map.values()].sort((a,b)=>a.nombre.localeCompare(b.nombre,'es'));
 }
 async function reload(action){
  if(loading||!visible())return;
  loading=true;error='';noticeText=action?'Guardando cambios…':'Actualizando información…';paint();
  try{
   if(action)await action();
   const [cr,or,en,ac,cd]=await Promise.all([rpc('wai_admin_comercial'),rpc('wai_admin_organizacion'),rpc('wai_admin_enlace_pedidos'),rpc('local_account_admin',{p_accion:'listar'}).then(data=>({data})).catch(e=>({error:e.message})),rpc('wai_admin_empresas').then(data=>({data})).catch(e=>({error:e.message}))]);
   if(!visible())return;
   if(![cr,or,en].every(Array.isArray))throw Error('Respuesta de administración incompleta.');
   commercial=cr;organization=or;enlaces=en;companyDirectory=Array.isArray(cd.data)?cd.data:[];directoryError=cd.error||(!Array.isArray(cd.data)?'No se pudo consultar el alta de empresas.':'');accounts=Array.isArray(ac.data)?ac.data:[];accountsError=ac.error||(!Array.isArray(ac.data)?'No se pudo confirmar el listado de accesos.':'');ready=true;noticeText=action?'Cambios guardados.':'';
  }catch(e){if(visible()){error=e.message||'No se pudo consultar el panel.';noticeText='';ready=false;}}
  finally{loading=false;if(visible())paint();}
 }
 const mutate=(action)=>void reload(action);
 const confirmation=node('dialog',{class:'wa-admin-confirm','aria-labelledby':'wa-admin-confirm-title'});
 const closeConfirmation=()=>{if(typeof confirmation.close==='function')confirmation.close();else confirmation.removeAttribute('open');};
 const confirmAction=(message,action)=>{
  if(loading||!ready)return;
  confirmation.replaceChildren(node('h2',{id:'wa-admin-confirm-title'},'Confirmar cambio'),node('p',{},message),node('div',{class:'actions'},button('Cancelar',closeConfirmation,'btn'),button('Confirmar',()=>{closeConfirmation();mutate(action);},'btn primary')));
  if(typeof confirmation.showModal==='function'){if(!confirmation.open)confirmation.showModal();}else confirmation.setAttribute('open','');
 };
 const disabled=()=>loading||!ready;
 const accountFor=r=>accounts.find(a=>a.tenant_id===r.tenant&&a.local_id===r.local_id);
 const openAccess=r=>{accessTarget=r?[r.tenant,r.local_id]:null;accessFilter='';setTab('accesos');};
 const localHref=r=>valid(r.slug)?portalHref(r.slug):null;
 const orgAction=(r,action,extra={})=>rpc('wai_admin_organizacion',{p_accion:action,p_tenant:r.tenant,p_local:r.local_id,...extra});
 const commercialAction=(r,action,extra={})=>rpc('wai_admin_comercial',{p_accion:action,p_tenant:r.tenant,p_local:r.local_id,...extra});
 function localCard(r){
  const account=accountFor(r),o=orgFor(r),rub=o.rubro||r.rubro||'',numbers=registered(r);
  const rubro=node('select',{required:true,disabled:disabled()||r.activo,'aria-label':'Rubro de '+r.nombre},node('option',{value:''},'Elegí el rubro'),...Object.entries(RUBROS).map(([k,v])=>node('option',{value:k,selected:k===rub},v)));
  const ownerSelect=node('select',{'aria-label':'Responsable de '+r.nombre,disabled:disabled()},node('option',{value:''},'Sin asignar'),...(o.duenos||[]).map(d=>node('option',{value:d.id,selected:d.id===o.responsable_id},d.nombre)));
  const ownerForm=node('form',{class:'wa-admin-inline',onsubmit:e=>{e.preventDefault();mutate(()=>orgAction(r,'responsable',{p_owner:ownerSelect.value}));}},node('label',{},'Responsable',ownerSelect),node('button',{type:'submit',class:'btn',disabled:disabled()},'Guardar'));
  const rubroForm=node('form',{class:'wa-admin-inline',onsubmit:e=>{e.preventDefault();if(!Object.hasOwn(RUBROS,rubro.value))return;mutate(()=>rpc('wai_admin_rubro',{p_tenant:r.tenant,p_local:r.local_id,p_rubro:rubro.value}));}},node('label',{},'Rubro',rubro),node('button',{type:'submit',class:'btn',disabled:disabled()||r.activo},'Guardar'));
  const phone=node('input',{type:'tel',name:'numero',placeholder:'+54911…',autocomplete:'off',required:true,disabled:disabled()});
  const register=node('form',{class:'wa-admin-inline wa-admin-phone-form',onsubmit:e=>{
   e.preventDefault();const n=phone.value.trim().replace(/[ ()-]/g,'');
   if(!/^\+[1-9]\d{7,14}$/.test(n)){topNotice.textContent='Ingresá el número completo con código de país.';phone.focus();return;}
   confirmAction('¿Usar este número como único WhatsApp de '+r.nombre+'? Si hay otro activo, quedará desvinculado. El titular vinculará el nuevo por QR.',()=>commercialAction(r,'registrar',{p_numero:n,p_activo:true}));
  }},node('label',{},'Número internacional privado',phone),node('button',{type:'submit',class:'btn primary',disabled:disabled()},'Asignar número'));
  const href=localHref(r);
  const rows=numbers.map(n=>node('div',{class:'wa-admin-phone'},node('div',{},node('strong',{},n.numero),state(labels[n.estado]||'Sin señal comprobada',n.estado==='conectado'?'ok':n.activo?'bad':'neutral')),node('div',{class:'actions'},button(n.activo?'Pausar':'Habilitar',()=>confirmAction((n.activo?'¿Desvincular '+n.numero+'? El local seguirá habilitado.':'¿Usar '+n.numero+' como único WhatsApp de este local? Se desvinculará el anterior.'),()=>commercialAction(r,'numero',{p_id:n.id,p_activo:!n.activo})), 'btn',{disabled:disabled()||(!n.activo&&(!r.activo))}),href&&r.activo?node('a',{class:'btn',href:href+'&vincular=1'},'Conexión / QR'):null)));
  return node('article',{class:'wa-admin-local'},node('div',{class:'wa-admin-card-head'},node('div',{},node('small',{class:'hint'},RUBROS[rub]||'Rubro sin asignar'),node('h3',{},r.nombre)),state(r.activo?'WAI habilitado':'WAI inactivo',r.activo?'ok':'bad')),
   node('p',{class:'hint'},numbers.length+' número(s) registrado(s) · '+(o.plantilla?'Configuración base de la empresa':'Configuración independiente')),
   accountsError?null:node('div',{class:'wa-admin-access-overview'},node('span',{},'Usuario WAI'),node('strong',{},account?.username||'Sin usuario asignado')),
   node('div',{class:'actions'},!account?button(r.activo?'Pausar local':'Habilitar local',()=>confirmAction(r.activo?'¿Pausar WAI en '+r.nombre+'? Se conserva toda la configuración.':'¿Habilitar WAI en '+r.nombre+'?',()=>commercialAction(r,'local',{p_activo:!r.activo,p_rubro:rub})),r.activo?'btn':'btn primary',{disabled:disabled()||(!r.activo&&(!Object.hasOwn(RUBROS,rub)))}):null,href&&r.activo?node('a',{class:'btn',href},'Abrir espacio de atención'):null,button(account?'Ver usuario / cambiar contraseña':'Crear usuario y contraseña',()=>openAccess(r),'btn primary',{disabled:disabled()})),
   node('details',{class:'wa-admin-config'},node('summary',{},'Configuración del local y responsable'),rubroForm,ownerForm,r.id&&rub?button('Usar configuración como base de la empresa',()=>confirmAction('¿Usar los ajustes de este local como base para futuros locales?',()=>orgAction(r,'plantilla')),'btn',{disabled:disabled()}):null),
   orderLinkForm(r,enlaces,{disabled,onSaved:result=>{enlaces=result;}}),node('h4',{},'WhatsApp del local'),...rows,rows.length?null:node('p',{class:'hint'},'Todavía no hay un número asignado.'),r.activo&&!account?register:null);
 }
 const dashboard=node('main',{class:'wa-admin-dashboard'}),summary=node('div',{class:'wa-admin-metrics'}),tabs=node('nav',{class:'wa-admin-tabs','aria-label':'Administración WAI'}),topNotice=node('p',{class:'wa-admin-status',role:'status','aria-live':'polite'}),localHost=node('section',{class:'wa-admin-content'}),accessHost=node('section',{class:'wa-admin-content',hidden:true}),syncHost=node('section',{class:'wa-admin-content',hidden:true}),connectionHost=node('section',{class:'wa-admin-content',hidden:true}),trialHost=node('section',{class:'wa-admin-content',hidden:true}),central=node('section',{class:'connection-card wa-admin-central'}),health=node('section',{class:'wai-admin-health connection-card wa-admin-health-card'}),alertBadge=node('span',{class:'wa-admin-counter','aria-live':'polite'},'…');
 const heading=node('div',{class:'wa-admin-title'},node('div',{},node('div',{class:'wa-admin-kicker'},'ADMINISTRACIÓN · PRODUCCIÓN'),node('h1',{},'Panel de GESTLOK WAI'),node('p',{},'Gestioná empresas, accesos y números desde un solo lugar.')));
 function setTab(t){tab=t;paint();if(t==='sincronizacion')void renderBackupSettings(syncHost,null);}
 const tabButtons={locales:button('Empresas y locales',()=>{company=null;owner=null;setTab('locales');},'wa-admin-tab'),accesos:button('Usuarios y contraseñas',()=>openAccess(null),'wa-admin-tab'),sincronizacion:button('Sincronización',()=>setTab('sincronizacion'),'wa-admin-tab'),prueba:button('Prueba',()=>setTab('prueba'),'wa-admin-tab'),avisos:button('Conexiones y avisos',()=>setTab('avisos'),'wa-admin-tab')};
 tabButtons.avisos.append(alertBadge);tabs.append(...Object.values(tabButtons));
 connectionHost.append(node('div',{class:'wa-admin-section-heading'},node('h2',{},'Conexiones y avisos'),node('p',{},'Los avisos se actualizan dentro de este panel cada 10 segundos. Las sesiones guardadas se recuperan sin QR cuando WhatsApp todavía las acepta.')),health,central);
 trialHost.append(node('div',{class:'wa-admin-section-heading'},node('h2',{},'Tu laboratorio privado'),node('p',{},'Probá la misma experiencia de gastronomía de Mi Gusto con tu celular, sin afectar números, chats ni pedidos comerciales.')),node('article',{class:'wa-admin-trial'},node('div',{class:'wa-admin-trial-icon','aria-hidden':'true'},'↗'),node('h3',{},'GESTLOK WAI · Prueba'),state('Base independiente','ok'),node('p',{},'Controlá tu línea de ensayo, la vinculación por QR, el menú, las conversaciones y los pedidos. La sesión se valida contra la base de Prueba, nunca contra producción.'),node('div',{class:'actions'},node('a',{class:'btn primary',href:'/chat/wai/prueba/'},'Abrir laboratorio privado'),node('a',{class:'btn',href:'/chat/wai/prueba/?local=mi-gusto-munro'},'Probar Munro'),node('a',{class:'btn',href:'/chat/wai/prueba/?local=mi-gusto-torcuato'},'Probar Don Torcuato'))));
 const createDialog=node('dialog',{class:'wa-admin-confirm wa-admin-create','aria-labelledby':'wa-admin-create-title'});
 const closeCreate=()=>{if(createDialog.open)createDialog.close();createDialog.replaceChildren();};
 createDialog.addEventListener('close',()=>createDialog.replaceChildren());
 function openCreate(g=null){
  if(disabled()||directoryError)return;
  const name=node('input',{required:true,minlength:2,maxlength:80,autocomplete:'off'});
  const rubro=node('select',{required:true},...Object.entries(RUBROS).map(([k,v])=>node('option',{value:k,selected:k===(g?.rubro||'gastronomia')},v)));
  const ownerName=node('input',{required:true,minlength:2,maxlength:100,autocomplete:'off'});
  const phone=node('input',{type:'tel',placeholder:'+54911…',autocomplete:'off'});
  const user=node('input',{required:true,minlength:3,maxlength:40,autocapitalize:'none',spellcheck:'false',autocomplete:'off'});
  const pw=node('input',{type:'password',required:true,minlength:10,maxlength:72,autocomplete:'new-password'});
  const eye=document.createElementNS('http://www.w3.org/2000/svg','svg');
  for(const [k,v] of Object.entries({viewBox:'0 0 24 24',width:'22',height:'22',fill:'none',stroke:'currentColor','stroke-width':'2','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))eye.setAttribute(k,v);
  const eyeShape=document.createElementNS(eye.namespaceURI,'path');eyeShape.setAttribute('d','M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z');eye.append(eyeShape);
  const eyePupil=document.createElementNS(eye.namespaceURI,'circle');eyePupil.setAttribute('cx','12');eyePupil.setAttribute('cy','12');eyePupil.setAttribute('r','3');eye.append(eyePupil);
  const eyeSlash=document.createElementNS(eye.namespaceURI,'path');eyeSlash.setAttribute('d','M3 3l18 18');eyeSlash.setAttribute('visibility','hidden');eye.append(eyeSlash);
  const togglePw=button(eye,()=>{
   const visible=pw.type==='password';pw.type=visible?'text':'password';
   togglePw.setAttribute('aria-label',visible?'Ocultar contraseña':'Mostrar contraseña');togglePw.setAttribute('aria-pressed',String(visible));eyeSlash.setAttribute('visibility',visible?'visible':'hidden');
  },'wa-admin-password-toggle',{'aria-label':'Mostrar contraseña','aria-pressed':'false'});
  const plan=node('select',{},node('option',{value:'wai'},'GESTLOK WAI'),node('option',{value:'chat'},'GESTLOK Chat'));
  const feedback=node('p',{role:'status',class:'hint'}),save=node('button',{type:'submit',class:'btn primary'},g?'Crear local y acceso':'Crear empresa');
  const cancel=button('Cancelar',closeCreate,'btn');
  let saving=false;
  const form=node('form',{class:'wa-admin-access-form',onsubmit:async e=>{
   e.preventDefault();if(saving)return;
   const number=phone.value.trim().replace(/[ ()-]/g,''),username=user.value.trim().toLowerCase();
   if(g&&!/^[a-z0-9][a-z0-9._-]{2,39}$/.test(username)){feedback.textContent='El usuario debe tener entre 3 y 40 letras, números, puntos o guiones.';return;}
   if(g&&phone.value.trim()&&!/^\+[1-9]\d{7,14}$/.test(number)){feedback.textContent='Ingresá el WhatsApp con código de país, por ejemplo +54911…';return;}
   saving=true;save.disabled=cancel.disabled=true;feedback.textContent='Guardando…';
   try{
    const result=g?await window.GestlokLocalAccess.invoke(sb,{action:'create_company_local',company_id:g.id,owner_name:ownerName.value.trim(),local_name:name.value.trim(),phone:number||null,username,password:pw.value,plan:plan.value,rubro:rubro.value}):
      await rpc('wai_admin_empresas',{p_accion:'crear',p_nombre:name.value.trim(),p_rubro:rubro.value});
    if(!result?.ok||!result.company_id)throw Error('No se confirmó el alta. Actualizá antes de reintentar.');
    pw.value='';closeCreate();company=result.company_id;owner=null;filter='';await reload();
    if(ready){noticeText=g?'Local y acceso creados. Vinculá su WhatsApp desde el local.':'Empresa creada. Ya podés agregar locales.';paint();}
   }catch(err){feedback.textContent=err.message||'No se pudo guardar. Revisá los datos.';}
   finally{saving=false;save.disabled=cancel.disabled=false;}
  }},g?node('label',{},'Nombre del dueño o responsable',ownerName):null,
   node('label',{},g?'Nombre del local':'Nombre de la empresa',name),
   g?node('label',{},'WhatsApp del local (opcional)',phone):null,
   g?node('label',{},'Usuario',user):null,
   g?node('div',{class:'wa-admin-password'},node('label',{},'Contraseña (mínimo 10 caracteres)',pw),togglePw):null,
   g?node('label',{},'Servicio',plan):null,
   !g||!g.rubro?node('label',{},'Rubro',rubro):node('p',{class:'hint'},'Rubro: '+(RUBROS[g.rubro]||g.rubro)),
   g?node('p',{class:'hint'},'Se usa la carta y configuración base de '+g.nombre+' si está disponible. No se copian sesiones de WhatsApp ni datos privados de otro local.'):null,
   feedback,node('div',{class:'actions'},cancel,save));
  createDialog.oncancel=e=>{if(saving)e.preventDefault();};
  createDialog.replaceChildren(node('h2',{id:'wa-admin-create-title'},g?'Agregar local · '+g.nombre:'Agregar empresa'),form);
  createDialog.showModal();
 }
 function paintLocales(){
  if(!ready){localHost.replaceChildren(node('div',{class:'wa-admin-empty'},node('h2',{},loading?'Cargando empresas…':'No se pudo abrir el listado'),node('p',{},loading?'Consultando información privada.':'Actualizá para volver a intentar.'),button('Actualizar',()=>void reload(),'btn',{disabled:loading})));return;}
  const gs=groups(),g=gs.find(x=>x.id===company),o=g?.owners.get(owner);
  if(!g){company=null;owner=null;
   const input=node('input',{type:'search',class:'wa-admin-search',placeholder:'Buscar empresa…','aria-label':'Buscar empresa',value:filter});
   const grid=node('div',{class:'wa-admin-company-grid'});
   const paintGrid=()=>{const f=filter.trim().toLocaleLowerCase('es');const matches=gs.filter(x=>x.nombre.toLocaleLowerCase('es').includes(f));grid.replaceChildren(...(matches.length?matches.map(x=>{
    return button('',()=>{company=x.id;owner=null;paint();},'wa-admin-company',{ 'aria-label':'Abrir empresa '+x.nombre});
   }).map((card,i)=>{const x=matches[i];card.append(node('span',{class:'wa-admin-initials'},x.nombre.split(/\s+/).slice(0,2).map(v=>v[0]).join('').toUpperCase()),node('div',{class:'wa-admin-company-info'},node('h3',{},x.nombre),node('p',{},x.locals.length+' local(es) · '+[...x.owners.values()].flatMap(o=>o.members).filter(o=>o.id).length+' dueño(s)'),state(x.locals.filter(r=>r.activo).length+' habilitado(s)',x.locals.some(r=>r.activo)?'ok':'neutral')),node('span',{class:'wa-admin-arrow','aria-hidden':'true'},'›'));return card;}):[node('p',{class:'hint'},'No se encontraron empresas.')]));};
   input.addEventListener('input',()=>{filter=input.value;paintGrid();});paintGrid();
   localHost.replaceChildren(node('div',{class:'wa-admin-section-heading'},node('h2',{},'Empresas y locales'),node('p',{},'Elegí una empresa para administrar sus sucursales.'),button('+ Agregar empresa',()=>openCreate(),'btn primary',{disabled:disabled()||!!directoryError})),directoryError?node('p',{class:'hint'},directoryError):null,input,grid);return;
  }
  const back=button(o?'‹ Volver a dueños':'‹ Volver a empresas',()=>{if(o)owner=null;else{company=null;owner=null;}paint();},'btn wa-admin-back');
  if(!o){
   const ownerRows=[...g.owners.values()].sort((a,b)=>a.nombre.localeCompare(b.nombre,'es')).map(d=>button('',()=>{owner=d.key;paint();},'wa-admin-owner',{'aria-label':'Abrir dueño '+d.nombre}));
   const ds=[...g.owners.values()].sort((a,b)=>a.nombre.localeCompare(b.nombre,'es'));
   ownerRows.forEach((b,i)=>{const d=ds[i];b.append(node('span',{class:'wa-admin-initials small'},d.nombre.slice(0,1).toUpperCase()),node('div',{class:'wa-admin-company-info'},node('strong',{},d.nombre),node('p',{},d.locals.length+' local(es) a cargo'),d.coowners.length?node('p',{},'También: '+d.coowners.join(', ')):null),state(d.locals.some(r=>r.activo)?'WAI habilitado':'WAI inactivo',d.locals.some(r=>r.activo)?'ok':'neutral'),node('span',{class:'wa-admin-arrow','aria-hidden':'true'},'›'));});
   localHost.replaceChildren(back,node('div',{class:'wa-admin-section-heading'},node('h2',{},g.nombre),node('p',{},'Dueños y responsables de esta empresa'),button('+ Agregar local',()=>openCreate(g),'btn primary',{disabled:disabled()||!!directoryError})),directoryError?node('p',{class:'hint'},directoryError):null,node('div',{class:'wa-admin-owner-list'},...(ownerRows.length?ownerRows:[node('p',{class:'hint'},'Todavía no hay locales. Agregá el primero.')])));return;
  }
  const shared=o.authorized.filter(r=>!o.locals.includes(r));
  localHost.replaceChildren(back,node('div',{class:'wa-admin-section-heading'},node('h2',{},o.nombre),node('p',{},g.nombre+' · '+o.locals.length+' local(es) a cargo'),o.coowners.length?node('p',{},'También: '+o.coowners.join(', ')):null,button('+ Agregar local',()=>openCreate(g),'btn primary',{disabled:disabled()||!!directoryError})),node('h3',{class:'wa-admin-subheading'},'Locales a cargo'),node('div',{class:'wa-admin-local-grid'},...(o.locals.length?o.locals.map(r=>localCard(r,responsable(r))):[node('p',{class:'hint'},'No hay locales asignados como responsable principal.')])),shared.length?node('section',{class:'wa-admin-payment'},node('h3',{},'Otros locales con acceso autorizado'),node('p',{class:'hint'},'La gestión comercial queda a cargo del responsable asignado.'),...shared.map(r=>node('p',{},r.nombre))):null);
 }
 function paintAccess(){
  if(!ready||accountsError){accessHost.replaceChildren(node('h2',{},'Accesos por local'),node('p',{role:'status'},loading?'Cargando accesos…':accountsError||'No pudimos consultar los locales.'),button('Reintentar',()=>void reload(),'btn',{disabled:loading}));return;}
  const search=node('input',{type:'search',class:'wa-admin-search',placeholder:'Buscar empresa, local o usuario…','aria-label':'Buscar acceso',value:accessFilter});
  const grid=node('div',{class:'wa-admin-access-list'});
  const renderList=()=>{
   const list=commercial.filter(r=>(!accessTarget||(r.tenant===accessTarget[0]&&r.local_id===accessTarget[1]))&&((r.empresa+' '+r.nombre+' '+(accountFor(r)?.username||'')).toLocaleLowerCase('es').includes(accessFilter.toLocaleLowerCase('es').trim())));
   grid.replaceChildren(...(list.length?list.map(r=>{
    const account=accountFor(r),detail=node('details',{class:'wa-admin-local wa-admin-access-card',open:!!accessTarget});
    const form=node('div');detail.append(node('summary',{},node('span',{},node('strong',{},r.nombre),node('small',{class:'hint'},r.empresa),node('span',{class:'wa-admin-access-overview'},node('span',{},'Usuario'),node('strong',{},account?.username||'Sin asignar'))),state(account?(account.enabled?'Acceso habilitado':'Acceso pausado'):'Sin usuario',account?.enabled?'ok':'neutral'),node('span',{class:'btn'},account?'Ver acceso / cambiar contraseña':'Crear usuario y contraseña')),form);
    window.GestlokLocalAccess.renderAdminAccount(form,sb,{...r,rubro:orgFor(r).rubro||r.rubro},account,{askConfirmation:confirmInPanel,onSaved:async()=>{accessTarget=[r.tenant,r.local_id];await reload();if(ready){noticeText='Acceso guardado para '+r.nombre+'.';paint();}}});
    return detail;
   }):[node('p',{class:'hint'},'No se encontraron locales.')]));
  };
  search.addEventListener('input',()=>{accessFilter=search.value;renderList();});
  accessHost.replaceChildren(node('div',{class:'wa-admin-section-heading'},node('h2',{},'Usuarios y contraseñas'),node('p',{},'Consultá los usuarios de cada local. Las contraseñas existentes están protegidas y no se pueden recuperar; podés definir una nueva sin duplicar el acceso.')),accessTarget?button('‹ Ver todos los locales',()=>openAccess(null),'btn'):search,grid);renderList();
 }
 function paint(){
  if(!visible())return;
  for(const [t,b] of Object.entries(tabButtons)){b.classList.toggle('active',tab===t);b.setAttribute('aria-pressed',String(tab===t));}
  localHost.hidden=tab!=='locales';accessHost.hidden=tab!=='accesos';syncHost.hidden=tab!=='sincronizacion';trialHost.hidden=tab!=='prueba';connectionHost.hidden=tab!=='avisos';
  const gs=groups();
  const metric=(label,value,detail)=>node('div',{class:'wa-admin-metric'},node('small',{},label),node('strong',{},value),node('span',{},detail));
  summary.replaceChildren(metric('Empresas',ready?gs.length:'—','Registradas'),metric('Locales WAI',ready?commercial.filter(r=>r.activo).length:'—','Habilitados'),metric('Líneas activas',ready?commercial.filter(r=>r.activo).reduce((n,r)=>n+registered(r).filter(x=>x.activo).length,0):'—','En producción'),metric('Avisos de conexión',healthKnown?noticed:'—','Requieren revisión'));
  topNotice.className='wa-admin-status'+(error?' error':'');topNotice.textContent=error||noticeText||'';
  alertBadge.textContent=healthKnown?String(noticed):'…';alertBadge.classList.toggle('warn',healthKnown&&noticed>0);
  if(tab==='locales')paintLocales();else if(tab==='accesos')paintAccess();
 }
 dashboard.append(node('header',{class:'wa-admin-header'},brand('Panel de administración'),node('div',{class:'actions'},button('Actualizar',()=>void reload(),'btn'),node('a',{class:'btn',href:'/'},'GESTLOK'),button('Cerrar sesión',()=>void logout(),'btn'))),heading,summary,tabs,topNotice,localHost,accessHost,syncHost,trialHost,connectionHost,confirmation,createDialog);
 root.replaceChildren(dashboard);
 startAdminHealth(health,mine,central,(data,ok,latency=[])=>{
  if(!visible())return;healthKnown=ok;noticed=ok?new Set([...data.filter(r=>r.habilitada&&r.estado!=='conectado').map(r=>r.id),...latency.filter(r=>r.demora>0||r.inciertos>0).map(r=>r.id)]).size:0;
  // No rerenderizar formularios durante el sondeo de conexiones.
  alertBadge.textContent=ok?String(noticed):'…';alertBadge.classList.toggle('warn',ok&&noticed>0);
  const m=summary.lastElementChild?.querySelector('strong');if(m)m.textContent=ok?String(noticed):'—';
 });
 paint();void reload();
}

function startAdminHealth(host,mine,central,onSnapshot=()=>{}){
 let centralBusy=false,centralSignature='',centralAsk='',centralMsg='';
 const paintCentral=d=>{
  if(!central||centralBusy)return;
  const signature=JSON.stringify(d)+'|'+centralAsk+'|'+centralMsg+'|'+(centralFile?.url||'');
  if(signature===centralSignature)return;centralSignature=signature;
  const status=node('p',{role:'status',class:'hint'},centralMsg),prod=!trialEnvironment();
  // Confirmación dentro de la tarjeta: los cuadros del navegador (confirm) no aparecen en todos los navegadores.
  const ask=action=>{centralAsk=action;paintCentral(d);};
  const take=async(action)=>{
   if(centralBusy)return;
   centralBusy=true;centralAsk='';status.textContent='Preparando configuración privada…';
   let next=d;
   try{const r=await rpc('wai_central_admin',{p_accion:action});downloadCentralConfig(r.clave);centralMsg='';next={...(d||{}),preparado:true,activo:false};}
   catch(e){centralMsg=e.message;}finally{centralBusy=false;}
   paintCentral(next);
  };
  const question=centralAsk==='rotar'?'¿Reemplazar la configuración privada del servidor central'+(prod?' de PRODUCCIÓN':'')+'? Solo si perdiste la anterior y el servicio está detenido.':prod?'¿Preparar el servidor central de PRODUCCIÓN? Va a atender los locales WAI activos de gestlok.com.ar cuyos dueños aceptaron el riesgo. Se hace una sola vez.':'¿Preparar el servidor central una única vez? Detené el conector anterior antes de importarlo.';
  const confirmBox=centralAsk?node('div',{class:'wai-central-confirm'},node('p',{},question),button(centralAsk==='rotar'?'Sí, reemplazar':'Sí, preparar',()=>void take(centralAsk),'btn primary'),button('Cancelar',()=>{centralAsk='';paintCentral(d);},'btn')):null;
  const fileBox=centralFile?node('div',{class:'wai-central-file'},
   node('p',{},node('strong',{},'Archivo listo: '+centralFile.name)),
   node('p',{class:'hint'},'Si no se descargó solo, tocá «Descargar archivo». Después abrí CONFIGURAR-WAI, arrastrá el archivo y presioná Enter; por último abrí '+(prod?'INICIAR-WAI-PRODUCCION':'INICIAR-WAI')+'. No compartas este archivo.'),
   node('a',{class:'btn primary',href:centralFile.url,download:centralFile.name},'Descargar archivo'),
   button('Copiar contenido',async()=>{try{await navigator.clipboard.writeText(centralFile.text);centralMsg='Contenido copiado. Pegalo en un archivo llamado '+centralFile.name+'.';}catch{centralMsg='No se pudo copiar. Usá «Descargar archivo».';}paintCentral(d);},'btn')):null;
  const action=!d?.preparado?button('Preparar servidor central (una sola vez)',()=>ask('preparar'),'btn primary'):!d?.activo&&!centralFile?button('Recuperar configuración central',()=>ask('rotar'),'btn'):null;
  central.replaceChildren(...[node('h2',{},prod?'Servidor central WAI · producción':'Servidor central WAI'),node('strong',{class:d?.activo?'wai-health-ok':'wai-health-warn'},d?.activo?'● Servicio central en línea':d?.preparado?'⚠ Servidor preparado · sin señal':'Pendiente de instalación única'),node('p',{class:'hint'},'Una sola instancia de Node.js administra todas las líneas habilitadas. Nuevas altas, pausas y QR desde GESTLOK, sin otra consola.'),node('p',{class:'hint'},(d?.lineas||0)+' líneas habilitadas · '+(d?.senal_at?'Última señal: '+scheduledLabel(d.senal_at):'Sin señal todavía')),confirmBox||action,fileBox,node('a',{class:'btn',href:'/chat/wai/actualizar-conector-4s.zip',download:'GESTLOK-WAI-actualizacion-4s.zip'},'Descargar actualización del conector (4 s)'),node('p',{class:'hint'},'Solo administración: actualizá el código en el servidor y el respaldo, sin reemplazar configuraciones ni sesiones privadas.'),status].filter(Boolean));
 };
 let busy=false,actionBusy=false,last='',fail=false;
 const visible=()=>mine===generation&&host.isConnected&&!destroyed;
 const title=node('h2',{},trialPanel?'Números de prueba · activar o pausar':'Centro de conexiones'),label=node('p',{class:'hint',role:'status'},'Comprobando los locales…'),list=node('div',{class:'wai-health-list'}),actionStatus=node('p',{class:'hint',role:'status'});
 const latencyBox=node('section',{class:'connection-card','aria-live':'polite'});
 const paintLatency=(data,rows)=>{
  const heading=node('h3',{},'Tiempo de respuesta · últimos 15 minutos');
  const info=node('p',{class:'hint'},'Las respuestas automáticas esperan 4 s antes de poder enviarse. Confirmación hasta 10 s: objetivo; 10 a 20 s: demora; más de 20 s: alerta. Se mide hasta la confirmación registrada de WhatsApp, no garantiza entrega instantánea.');
  if(!Array.isArray(rows)){latencyBox.replaceChildren(heading,info,node('p',{class:'hint'},'Medición no disponible. No se asume una entrega correcta.'));return;}
  const byId=new Map(rows.map(r=>[r.id,r]));
  const items=data.filter(r=>r.habilitada).map(r=>{
   const a=byId.get(r.id);const warn=a&&(a.demora>0||a.inciertos>0);
   return node('div',{class:'wai-health-row'+(warn?' wai-health-alert':'')},node('strong',{},displayLocalName(r.empresa,r.local)),a?node('span',{class:warn?'wai-health-warn':'hint'},(warn?'⚠ ':'')+a.demora+' con demora mayor a 20 s · '+a.sin_confirmar+' sin confirmar · '+a.inciertos+' envíos inciertos'):node('small',{class:'hint'},'Todavía sin muestras recientes'),a?node('small',{class:'hint'},a.total+' respuestas · '+a.hasta5+' hasta 5 s · '+a.hasta10+' de 5 a 10 s · '+a.hasta20+' de 10 a 20 s · '+(a.max_entrega===null?'sin entregas comprobadas':'máxima confirmada: '+a.max_entrega+' s')):null);
  });
  latencyBox.replaceChildren(heading,info,...items);
 };
 const refreshNow=async()=>{
  if(!visible()||busy||actionBusy)return;busy=true;
  try{
   const [data,centralState,latency]=await Promise.all([rpc('wai_estado_global'),central?rpc('wai_central_admin').catch(()=>null):Promise.resolve(null),rpc('wai_latencia_admin').catch(()=>null)]);if(!visible())return;if(centralState)paintCentral(centralState);
   if(!Array.isArray(data))throw Error('Estado no disponible');paintLatency(data,latency);onSnapshot(data,true,Array.isArray(latency)?latency:[]);
   const enabled=data.filter(r=>r.habilitada),alerts=enabled.filter(r=>r.estado!=='conectado');
   // Only established enabled connections, not new pairing / intentional pauses.
   if(enabled.some(r=>['sin_senal','desconectado','reconectando'].includes(r.estado)&&r.wa_verificada_at&&Date.now()-Date.parse(r.wa_verificada_at)>90000))monitorWai('enabled_line_offline');
   if(centralState?.preparado&&!centralState.activo&&centralState.senal_at&&Date.now()-Date.parse(centralState.senal_at)>120000)monitorWai('central_signal_missing');
   if(Array.isArray(latency)&&latency.some(a=>Number(a.demora)>0))monitorWai('delivery_delayed');
   if(Array.isArray(latency)&&latency.some(a=>Number(a.inciertos)>0))monitorWai('delivery_uncertain');
   label.className=alerts.length?'wai-health-warn':'hint';
   label.textContent=enabled.length?enabled.filter(r=>r.estado==='conectado').length+' con señal comprobada · '+alerts.length+' requieren revisión':'Sin líneas habilitadas';
   const signature=JSON.stringify(data);
   if(signature===last&&!fail)return;last=signature;fail=false;
   const sorted=[...data].sort((a,b)=>(a.estado==='conectado')-(b.estado==='conectado'));
   list.replaceChildren(...sorted.map(r=>{
    const healthy=r.estado==='conectado',warn=r.habilitada&&!healthy;
    const canRetry=r.habilitada&&['desconectado','qr_vencido','qr'].includes(r.estado)&&Date.now()-Date.parse(r.senal_at)<90000;
    const href=r.slug&&valid(r.slug)?(portalHref(r.slug)+(portalHref(r.slug).includes('?')?'&':'?')+'vincular=1'):null;
    return node('article',{class:'wai-health-row'+(warn?' wai-health-alert':'')},node('strong',{},displayLocalName(r.empresa,r.local)),node('small',{},r.numero),node('span',{class:healthy?'wai-health-ok':warn?'wai-health-warn':'hint'},(healthy?'● ':warn?'⚠ ':'')+(labels[r.estado]||'Sin estado comprobado')),node('small',{class:'hint'},'Última comprobación: '+(r.wa_verificada_at?scheduledLabel(r.wa_verificada_at):'sin señal comprobada')),
     node('div',{class:'actions'},canRetry?button('Intentar reconectar sin QR',async()=>{if(actionBusy)return;actionBusy=true;actionStatus.textContent='Solicitando reconexión…';try{await rpc('wai_conexiones',{p_accion:'reconectar',p_id:r.id});actionStatus.textContent='Solicitud enviada. Esperando una comprobación real.';}catch(e){actionStatus.textContent=e.message;}finally{actionBusy=false;last='';void refreshNow();}},'btn'):null,
     trialEnvironment()&&portal?.administradora===true?button(r.habilitada?'Desactivar número':'Activar número',async()=>{
       if(actionBusy||!visible())return;
       if(!await confirmInPanel((r.habilitada?'¿Pausar ':'¿Activar ')+r.numero+' exclusivamente en el entorno de ensayo? No modifica ningún número comercial.')||actionBusy||!visible())return;
       actionBusy=true;actionStatus.textContent='Guardando…';
       try{await rpc('admin_whatsapp_premium',{p_accion:'estado',p_id:r.id,p_habilitada:!r.habilitada});actionStatus.textContent='Estado guardado. Comprobando la señal…';}
       catch(e){actionStatus.textContent=e.message;}finally{actionBusy=false;last='';void refreshNow();}
     },'btn'):null,
     href?node('a',{class:'btn',href},healthy?'Ver vinculación':r.estado==='pendiente_aceptacion'?'Revisar requisitos de vinculación':'Vincular / revisar QR'):null));
   }));
  }catch{if(visible()){monitorWai('health_unavailable');onSnapshot([],false);fail=true;last='';label.className='wai-health-warn';label.textContent='No pudimos comprobar la señal. No se asume que los locales están conectados.';list.replaceChildren();paintLatency([],null);}}
  finally{busy=false;}
 };
 host.replaceChildren(title,label,list,actionStatus,button('Actualizar estados',()=>{last='';void refreshNow();},'btn'),latencyBox);
 void refreshNow();navigatorTimer=setInterval(()=>{if(!document.hidden)void refreshNow();},10000);
}
async function configureCommerce(box){
 if(!trialEnvironment()||portal?.administradora!==true)return;
 const mine=generation;
 box.replaceChildren(node('p',{class:'hint'},'Consultando comercios…'));
 try{
  const data=await rpc('wai_comercios');if(mine!==generation||!box.isConnected)return;
  const locals=Array.isArray(data)?data:[];
  const select=node('select',{'aria-label':'Empresa y local'},...locals.map((l,i)=>node('option',{value:i},displayLocalName(l.empresa,l.nombre))));
  const apply=node('button',{type:'submit',class:'btn primary',disabled:!locals.length},'Guardar rubro y habilitación'),enabled=node('input',{type:'checkbox'}),status=node('p',{class:'hint',role:'status'});
  const sync=()=>{const l=locals[Number(select.value)];enabled.checked=!!l?.activo;status.textContent=l?(l.lineas+' línea(s) habilitadas · '+(l.activo?'WAI activo':'WAI no activo')):'No hay sucursales de prueba.';};
  select.onchange=sync;sync();
  box.replaceChildren(node('h2',{},'Habilitación de comercios gastronómicos'),node('form',{onsubmit:async e=>{
   e.preventDefault();const l=locals[Number(select.value)];if(!l)return;
   if(!enabled.checked&&!await confirmInPanel('¿Pausar WAI en este local? Se cancelará su ensayo activo, pero se conservarán el historial y la configuración.'))return;
   if(mine!==generation||!box.isConnected||apply.disabled)return;
   apply.disabled=true;try{await rpc('wai_comercios',{p_accion:'configurar',p_sucursal:l.id,p_rubro:'gastronomia',p_activo:enabled.checked});await init();}catch(e){status.textContent=e.message;apply.disabled=false;}
  }},node('label',{},'Empresa y local',select),node('label',{},'Rubro',node('select',{disabled:true},node('option',{},'Gastronomía'))),node('label',{class:'consent-line'},enabled,node('span',{},'Habilitar GESTLOK WAI para este local')),status,apply,button('Volver',()=>void init(),'btn')));
 }catch(e){box.replaceChildren(node('p',{class:'error'},e.message),button('Volver',()=>void init(),'btn'));}
}
async function registerTrial(box){
 if(!trialEnvironment()||portal?.administradora!==true)return;
 const generationAtStart=generation;
 box.replaceChildren(node('p',{class:'hint'},'Consultando tus sucursales de prueba…'));
 try{
  const info=await rpc('wai_comercios');
  if(generationAtStart!==generation||!box.isConnected)return;
  const locals=Array.isArray(info)?info:[];
  const select=node('select',{'aria-label':'Local de ensayo',required:true},...locals.map((l,i)=>node('option',{value:i},displayLocalName(l.empresa,l.nombre))));
  const tel=node('input',{type:'tel',placeholder:'+54911…',required:true,autocomplete:'off'});
  const status=node('p',{role:'status',class:'hint'});
  const submit=node('button',{type:'submit',class:'btn primary',disabled:!locals.length},'Registrar y abrir local');
  const form=node('form',{onsubmit:async e=>{
   e.preventDefault();const local=locals[Number(select.value)],number=tel.value.trim();
   if(!local||!/^\+[1-9]\d{7,14}$/.test(number)){status.textContent='Ingresá el número de ensayo en formato internacional.';return;}
   if(!await confirmInPanel('¿Registrar una línea de ensayo autorizada? No uses el número comercial de ningún local.')||generationAtStart!==generation||!box.isConnected||submit.disabled)return;
   submit.disabled=true;
   try{await rpc('wai_comercios',{p_accion:'registrar',p_sucursal:local.id,p_rubro:'gastronomia',p_activo:true,p_numero:number});await init();}
   catch(e){status.textContent=e.message;submit.disabled=false;}
  }},node('label',{},'Empresa y sucursal de prueba',select),node('label',{},'Rubro',node('select',{disabled:true},node('option',{},'Gastronomía'))),node('label',{},'Número personal de ensayo',tel),submit,status);
  box.replaceChildren(node('h2',{},'Registrar línea de ensayo'),form);
 }catch(e){box.replaceChildren(node('p',{class:'error'},e.message),button('Reintentar',()=>void registerTrial(box)));}
}
function clearPrivate(){
 cancelPanelConfirmation?.();drawerOpener=null;drawerKind='';
 generation++;clearTimeout(summaryTimer);summaryRows=[];summaryData=null;summaryView='activas';summaryHistory=false;summaryCursor=null;summaryPrevious=[];summaryEtag=null;summaryEpoch++;summaryStale=false;summaryReadError=false;summaryDetailReady=false;summaryDetailError=false;summaryMarker=null;summaryMarkerOwner=null;boardChats=[];summarySignalDeadline.clear();summarySignalPromise=null;summarySignalEpoch++;canalConfig=null;canalFetchedAt=0;canalFetch=null;canalPending.clear();publicidadConfig=null;publicidadFetchedAt=0;publicidadFetch=null;publicidadPending.clear();connectionPoll?.controller.abort();connectionPoll=null;connectionEpoch++;connectionKnown=false;connectionReadError=false;connectionManualBusy=false;connectionFeedback='';connectionRefreshHost=null;closeConversationMenu();closePhotoViewer();showArchived=false;resetOrderAlerts();resetOrderBoard();running=false;refreshPromise=null;scopedRefreshes.clear();for(const u of photoUrls.values())URL.revokeObjectURL(u);photoUrls.clear();photoRequests.clear();destroyed=true;clearInterval(navigatorTimer);settingsPanel?.destruir();settingsPanel=null;sessionLocal=null;rows=[];chats=[];drafts.clear();pendingUnknown.clear();readBusy.clear();actionDraft=null;actionBusy=false;orderBusy=false;orderSignature='';lastSignature='';lastThreadSignature='';selected=null;root.replaceChildren();
}
async function logout(){clearPrivate();await sb.auth.signOut({scope:'local'});login();}
function confirmInPanel(message,{title='Confirmar acción',accept='Confirmar',danger=false}={}){
 if(cancelPanelConfirmation)return Promise.resolve(false);
 const opener=document.activeElement,mine=generation,wasInert=root.inert;
 const drawer=opener?.closest('.drawer'),orderMenu=opener?.closest('.wai-order-menu');
 const dialog=node('dialog',{class:'wai-context-menu wai-confirm-dialog','aria-modal':'true','aria-labelledby':'wai-confirm-title','aria-describedby':'wai-confirm-message'});
 const fallback=typeof dialog.showModal!=='function';
 return new Promise(resolve=>{
  const finish=(confirmed,restore=true)=>{
   cancelPanelConfirmation=null;dialog.remove();
   if(fallback)root.inert=wasInert;
   if(restore)(opener?.isConnected?opener:drawer?.querySelector('.icon-btn')||(orderMenu&&orderHost?.querySelector('.wai-order-menu > .wai-manage')))?.focus();
   resolve(confirmed&&mine===generation&&!destroyed);
  };
  cancelPanelConfirmation=()=>finish(false,false);
  const cancel=button('Cancelar',()=>finish(false));
  const confirmButton=button(accept,()=>finish(true),danger?'btn danger':'btn primary');
  dialog.append(node('h2',{id:'wai-confirm-title'},title),node('p',{id:'wai-confirm-message',class:'hint'},message),node('div',{class:'wai-context-actions'},cancel,confirmButton));
  dialog.addEventListener('cancel',e=>{e.preventDefault();finish(false);});
  if(fallback)dialog.addEventListener('keydown',e=>{
   if(e.key==='Escape'){e.preventDefault();e.stopPropagation();finish(false);}
   if(e.key==='Tab'){e.preventDefault();(document.activeElement===cancel?confirmButton:cancel).focus();}
  });
  document.body.append(dialog);
  if(fallback){root.inert=true;dialog.setAttribute('open','');dialog.classList.add('wai-confirm-fallback');}
  else dialog.showModal();
  cancel.focus();
 });
}
async function confirmLogout(){
 if(await confirmInPanel('Dejarás de recibir los avisos de este panel.',{title:'¿Querés cerrar sesión?',accept:'Cerrar sesión',danger:true}))await logout();
}
function renderDiagnosticSettings(){
 document.title='Mi Gusto · Munro · WAI Ajustes';
 drawerKind='config';
 const body=node('div',{class:'wai-settings'}),nav=node('div',{class:'actions'}),title=node('h1',{},'Caja 3 · Ajustes manuales');
 const showLinks=async host=>{
  host.replaceChildren(node('p',{class:'hint'},'Consultando enlaces…'));
  try{
   const data=await rpc('wai_panel_ajustes_links',{p_sucursal:sessionLocal.id});
   if(!host.isConnected||destroyed)return;
   const field=(name,value)=>node('label',{},name,node('input',{type:'text',readonly:true,value:value||'No configurado'}));
   host.replaceChildren(node('h2',{},'Enlaces del local'),field('Tienda online',data.pedido),field('WAI Web',data.web),node('p',{class:'hint'},'Lectura del enlace actual. No se abre ninguna página externa.'));
  }catch(e){if(host.isConnected&&!destroyed)host.replaceChildren(node('p',{class:'error'},'No se pudo consultar.')); }
 };
 const select=(label,render)=>button(label,()=>{if(!diagnosticWindowActive()){endPanelDiagnostic();return;}const host=node('div',{class:'wai-tab-pad'});body.replaceChildren(host);render(host);},'btn');
 nav.append(select('Publicidad',renderPublicidadSettings),select('Canal',renderCanalSettings),select('Enlaces',showLinks));
 body.append(node('p',{class:'hint'},'Elegí una sección para consultar su configuración. No se carga nada de forma automática.'));
 root.replaceChildren(node('section',{class:'access',style:'max-width:780px'},brand('Mi Gusto · Munro'),title,node('p',{role:'status'},'WhatsApp suspendido · Sin sincronización · Las imágenes se conservan sin descargarse'),nav,body,node('a',{href:'/wai/?local=mi-gusto-munro'},'Volver al panel visual')));
}
function renderShell(){
 resetOrderAlerts();
 resetOrderBoard();
 orderAlertScope='gestlok-wai-order-alerts:'+slug;
 const label=displayLocalName(sessionLocal.empresa,sessionLocal.nombre);
 document.title=label+' · GESTLOK WAI';
 notice=node('div',{class:'notice',role:'status'},'Verificando WhatsApp…',connectionRefreshTools());
 orderAlertHost=node('section',{class:'wai-order-notice',role:'status','aria-live':'polite',hidden:true});
 readyOrderAlertHost=node('section',{class:'wai-order-notice wai-ready-notice',role:'status','aria-live':'polite',hidden:true});
 humanAlertHost=node('section',{class:'wai-order-notice wai-human-notice',role:'alert','aria-live':'assertive',hidden:true});
 orderAlertButton=button(orderAlertsEnabled()?'🔔 Avisos ON':'🔔 Activar avisos',()=>void toggleOrderAlerts(),'toolbar-btn',{'aria-pressed':String(orderAlertsEnabled()),title:'Avisos de pedidos en esta computadora'});
 search=node('input',{class:'search',type:'search',placeholder:'Buscar conversación', 'aria-label':'Buscar conversación',oninput:()=>{if(!(typeof summaryMode!=='undefined'&&summaryMode)){renderList();return;}clearTimeout(summaryTimer);summaryHistory=false;summaryEpoch++;summaryStale=true;renderSummaryControls();summaryTimer=setTimeout(()=>void resetSummary(),400);}});
 list=node('div',{class:'chat-list','aria-label':'Conversaciones'});
 unreadSummary=node('span',{class:'unread-summary','aria-live':'polite',hidden:true});
 head=node('div',{class:'chat-head'});historyNotice=node('div',{class:'history-notice',role:'status',hidden:true});thread=node('div',{class:'thread',role:'log','aria-label':'Mensajes',onscroll:()=>void markVisibleRead()});
 textarea=node('textarea',{placeholder:'Escribí un mensaje',rows:'1',maxlength:'1000','aria-label':'Escribí un mensaje',oninput:()=>{if(selected)drafts.set(selected,textarea.value);updateComposer();},onkeydown:composerKey});
 send=node('button',{type:'submit',class:'btn primary',disabled:true},'Enviar');
 messageActionHost=node('div',{class:'message-action-host'});
 orderHost=node('div',{class:'order-host',hidden:true});orderStatus=node('p',{class:'hint order-status',role:'status',hidden:true});
 compose=node('form',{class:'compose',hidden:true,onsubmit:async e=>{e.preventDefault();await respond();}},textarea,send);
 drawerBody=node('div',{class:'drawer-body'});drawerTitle=node('h2',{id:'wai-drawer-title'});drawerStatus=node('p',{role:'status',class:'hint'});
 overlay=node('div',{class:'overlay',hidden:true},node('section',{class:'drawer',role:'dialog','aria-modal':'true','aria-labelledby':'wai-drawer-title'},node('header',{class:'drawer-head'},drawerTitle,button('×',closeDrawer,'icon-btn',{'aria-label':'Cerrar'})),drawerBody));
 orderBoardBadge=node('span',{class:'wai-board-badge',hidden:true,'aria-live':'polite'});
 orderBoardButton=button('Listado de pedidos',()=>boardOpen?closeOrderBoard():openOrderBoard(),'toolbar-btn wai-board-tab',{'aria-pressed':'false',hidden:true});
 orderBoardButton.append(orderBoardBadge);
 orderBoard=buildOrderBoard();
 workspace=node('div',{class:'workspace'},node('aside',{class:'inbox'},node('div',{class:'inbox-head'},node('p',{class:'eyebrow'},'Bandeja del local'),node('h2',{class:'inbox-title'},'Conversaciones',unreadSummary),puedeOperarChat()?button('+ Nuevo chat',()=>openDrawer('nuevo_chat'),'btn primary',{'aria-label':'Nuevo chat'}):null,search,archivedToggle=button('Archivadas',()=>{if((typeof summaryMode!=='undefined'&&summaryMode)){void changeSummaryView(summaryView==='archivadas'?'activas':'archivadas');return;}showArchived=!showArchived;renderList();},'btn wai-archived-toggle',{hidden:true,'aria-pressed':'false'}),(typeof summaryMode!=='undefined'&&summaryMode)?buildSummaryControls():null),list),
  node('section',{class:'chat','aria-label':'Conversación seleccionada'},head,historyNotice,thread,messageActionHost,orderHost,orderStatus,compose));
 shell=node('main',{class:'shell'+((typeof summaryMode!=='undefined'&&summaryMode)?' wai-summary':'')},node('header',{class:'topbar'},brand(label),node('div',{class:'top-actions'},
  portal?.administradora?node('a',{class:'toolbar-btn',href:hostSlug?'https://gestlok.com.ar/wai/':portalBase,title:'Ver el estado de todos los locales'},'Conexiones'):(portal?.locales||[]).filter(l=>['gestionar','configurar'].includes(l.nivel)).length>1?node('a',{class:'toolbar-btn',href:hostSlug?'https://gestlok.com.ar/wai/':portalBase,title:'Cambiar de local'},'Mis locales'):null,
  orderAlertButton,
  button('📱 Vincular',()=>openDrawer('conexion'),'toolbar-btn',{'aria-label':'Vincular WhatsApp'}),
  orderBoardButton,
  button(puedeEditarLocal()?'⚙ Ajustes':'☰ Herramientas',()=>openDrawer('config'),'toolbar-btn',{'aria-label':puedeEditarLocal()?'Configuración del local':'Herramientas del local',title:puedeEditarLocal()?'Configuración':'Menú, exclusiones y sincronización'}),
  button('Salir',confirmLogout,'toolbar-btn',{'aria-label':'Cerrar sesión'}))),node('div',{class:'wai-notices'},notice,humanAlertHost,orderAlertHost,readyOrderAlertHost),
  workspace,orderBoard,overlay);
 shell.addEventListener('pointerdown',()=>{if(orderAlertsEnabled()&&!orderAudio){try{const Audio=window.AudioContext||window.webkitAudioContext;if(Audio){orderAudio=new Audio();void orderAudio.resume().catch(()=>{});}}catch{}}});
 root.replaceChildren(shell);
 if(panelDiagnostic){
  // Mismo shell y buscador del operador; controles no disponibles sin motor.
  for(const control of shell.querySelectorAll('.top-actions > *, [aria-label="Nuevo chat"]'))control.hidden=true;
  shell.querySelector('.top-actions').append(button('Actualizar historial',()=>void refreshDiagnosticHistory(),'toolbar-btn'),button('Más mensajes',()=>void refreshDiagnosticHistory(true),'toolbar-btn'),node('a',{class:'toolbar-btn',href:'/'},'Salir del diagnóstico'));
  notice.replaceChildren(node('strong',{},'Diagnóstico: WhatsApp suspendido · historial de texto · actualización manual'));
 }else if((typeof summaryMode!=='undefined'&&summaryMode)){orderAlertButton.hidden=true;}else updateOrderAlertButton();
 renderList();renderThread(true);
}
function selection(id){
 if(boardOpen)closeOrderBoard(false);
 cancelMessageAction();
 if(selected&&textarea)drafts.set(selected,textarea.value);
 if((typeof summaryMode!=='undefined'&&summaryMode)){summaryDetailReady=false;summaryDetailError=false;summaryMarker=null;summaryMarkerOwner=null;chats=chats.filter(x=>x.id===id);}
 selected=id;orderSignature='';orderMenuOpen=false;if(orderStatus){orderStatus.hidden=true;orderStatus.textContent='';}shell.classList.toggle('selected',!!id);textarea.value=drafts.get(id)||'';lastThreadSignature='';renderList();renderThread(true);if((typeof summaryMode!=='undefined'&&summaryMode)&&id)void loadSummaryDetail(id);else void markVisibleRead();
 // Configuración manual: sólo al elegir un chat, nunca en el sondeo de bandeja.
 if(id&&!panelDiagnostic&&!panelHardPaused()){loadCanal();loadPublicidad();}
}
// Solo IDs y transiciones del local abierto; nunca nombres ni teléfonos en avisos del sistema.
function pendingOrderAlerts(list){
 return list.filter(c=>c.pedidos_habilitados!==false&&c.pedido_pendiente===true&&!c.cerrado_at
  &&['retiro','delivery'].includes(c.ficha?.modalidad||c.modalidad_detectada)
  &&(!c.ficha||c.ficha.estado==='pendiente'))
  .map(c=>({id:c.id,key:c.id+':'+(c.ciclo_activo||'')+':'+(c.ficha?.id||''),scheduled:!!c.ficha?.programado_para&&Date.parse(c.ficha.programado_para)>Date.now()}));
}
// Clientes que pidieron atención humana (el bot los derivó o hay un reclamo): avisan igual que un pedido nuevo.
function humanAlerts(list){
 return list.filter(c=>(c.atencion_pendiente||c.reclamo_pendiente)&&!c.pedido_pendiente&&!c.cerrado_at&&c.visibilidad!=='eliminada'&&c.visibilidad!=='archivada')
  .map(c=>({id:c.id,key:c.id+':'+(c.ciclo_activo||'')}));
}
// Las notificaciones de retiro toman el estado guardado del pedido, no el texto del chat.
function readyOrderAlerts(list,now=Date.now()){
 return list.filter(c=>!c.cerrado_at).flatMap(c=>(c.pedidos||[])
  .filter(o=>o.id&&o.modalidad==='retiro'&&o.estado==='listo'&&Date.parse(o.creado_at)>now-14400000)
  .map(o=>({id:c.id,key:c.id+':'+o.id})));
}
function orderAlertsEnabled(){if((typeof summaryMode!=='undefined'&&summaryMode)||(typeof panelDiagnostic!=='undefined'&&panelDiagnostic))return false;try{return !!orderAlertScope&&localStorage.getItem(orderAlertScope)==='1';}catch{return false;}}
function resetOrderAlerts(){
 lastOrderAlerts=new Set();lastReadyAlerts=new Set();lastHumanAlerts=new Set();humanAlertHost=null;orderAlertInitialized=false;orderAlertScope=null;orderAlertHost=null;readyOrderAlertHost=null;orderAlertButton=null;
 if(orderAudio){void orderAudio.close().catch(()=>{});orderAudio=null;}
}
function updateOrderAlertButton(){
 if(!orderAlertButton)return;
 const enabled=orderAlertsEnabled(),permission=typeof Notification==='undefined'?'unsupported':Notification.permission;
 const text=!enabled?'🔔 Activar avisos':permission==='granted'?'🔔 Avisos ON':permission==='denied'?'🔔 Avisos bloqueados (solo WAI)':'🔔 Avisos solo en WAI';
 if(orderAlertButton.textContent!==text)orderAlertButton.textContent=text;
 orderAlertButton.setAttribute('aria-pressed',String(enabled&&permission==='granted'));
 orderAlertButton.title=enabled&&permission!=='granted'?'Los avisos de escritorio no están habilitados. Permití las notificaciones en la configuración del navegador. El sonido y los carteles de WAI siguen disponibles.':'Avisos de pedidos en esta computadora';
}
async function toggleOrderAlerts(){
 if(!sessionLocal||!orderAlertScope)return;
 const scope=orderAlertScope,mine=generation,enable=!orderAlertsEnabled();
 try{localStorage.setItem(orderAlertScope,enable?'1':'0');}catch{return;}
 if(enable){
  try{const Audio=window.AudioContext||window.webkitAudioContext;if(Audio){orderAudio=orderAudio||new Audio();await orderAudio.resume();}}catch{}
  if(typeof Notification!=='undefined'&&Notification.permission==='default'){try{await Notification.requestPermission();}catch{}}
 }
 if(mine===generation&&scope===orderAlertScope){void syncWaiPush(enable&&typeof Notification!=='undefined'&&Notification.permission==='granted');updateOrderAlertButton();}
}
/* Avisos con WAI cerrado: registra este equipo en el servidor de avisos de GESTLOK (gestlok-push).
 * Solo producción e instalación /wai/; el aviso no muestra datos del cliente. */
function waiPushKey(b64){const s=(b64+'='.repeat((4-b64.length%4)%4)).replace(/-/g,'+').replace(/_/g,'/');return Uint8Array.from(atob(s),c=>c.charCodeAt(0));}
async function syncWaiPush(enable){
 try{
  const C=window.GESTLOK_CHAT_CONFIG,base=String(C?.url||'');
  if(trialEnvironment()||!appRoute||!('serviceWorker' in navigator)||!('PushManager' in window)||!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(base))return false;
  const reg=await navigator.serviceWorker.getRegistration('/wai/');if(!reg?.pushManager)return false;
  const token=(await sb.auth.getSession())?.data?.session?.access_token;if(!token)return false;
  const fn=base+'/functions/v1/gestlok-push',head={'content-type':'application/json',apikey:C.key,authorization:'Bearer '+token};
  let sub=await reg.pushManager.getSubscription();
  if(!enable){if(sub)await fetch(fn,{method:'POST',headers:head,body:JSON.stringify({op:'unsubscribe',subscription:sub.toJSON()})});return true;}
  if(typeof Notification==='undefined'||Notification.permission!=='granted')return false;
  if(!sub){const cfg=await (await fetch(fn+'?op=config',{headers:{apikey:C.key}})).json();if(!cfg?.publicKey)return false;sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:waiPushKey(cfg.publicKey)});}
  return (await fetch(fn,{method:'POST',headers:head,body:JSON.stringify({op:'subscribe',subscription:sub.toJSON()})})).ok;
 }catch{return false;}
}
function ringOrderAlert(){
 if(orderAudio?.state!=='running')return;
 // Alarma fuerte para locales con ruido: tonos agudos (los que más se oyen) en onda cuadrada,
 // 3 pares en ≈2,4 s, con compresor para llegar al máximo volumen sin distorsión.
 try{const t0=orderAudio.currentTime,comp=orderAudio.createDynamicsCompressor(),master=orderAudio.createGain();
  comp.threshold.value=-12;comp.knee.value=0;comp.ratio.value=12;comp.attack.value=.002;comp.release.value=.08;master.gain.value=1;comp.connect(master);master.connect(orderAudio.destination);
  for(let k=0;k<3;k++)for(const [d,hz] of [[0,1760],[.2,2349]]){const o=orderAudio.createOscillator(),g=orderAudio.createGain(),st=t0+k*.8+d;o.type='square';o.frequency.value=hz;g.gain.setValueAtTime(.0001,st);g.gain.exponentialRampToValueAtTime(1,st+.01);g.gain.setValueAtTime(1,st+.16);g.gain.exponentialRampToValueAtTime(.001,st+.19);o.connect(g);g.connect(comp);o.start(st);o.stop(st+.2);}
 }catch{}
}
/* Mientras haya pedidos sin confirmar o clientes esperando atención, la alarma se repite cada 20 s durante 5 min desde el último aviso nuevo. */
let orderRepeatTimer=null,orderRepeatUntil=0;
function scheduleOrderRepeat(active,fresh){
 if(typeof setInterval!=='function')return;
 if(fresh)orderRepeatUntil=Date.now()+5*60*1000;
 if(!active||!orderAlertsEnabled()){if(orderRepeatTimer){clearInterval(orderRepeatTimer);orderRepeatTimer=null;}return;}
 if(orderRepeatTimer)return;
 orderRepeatTimer=setInterval(()=>{if(Date.now()>orderRepeatUntil||!orderAlertsEnabled()||!lastOrderAlerts.size&&!lastHumanAlerts.size){clearInterval(orderRepeatTimer);orderRepeatTimer=null;return;}ringOrderAlert();},20000);
}
function desktopOrderAlert(count,kind='pending'){
 if(typeof Notification==='undefined'||Notification.permission!=='granted')return;
 const ready=kind==='ready',human=kind==='human',title=human?'GESTLOK WAI · Cliente pide atención':ready?'GESTLOK WAI · Pedido listo para retirar':'GESTLOK WAI · Pedido para confirmar',body=human?(count===1?'Un cliente necesita que lo atienda una persona. Abrí WAI para responder.':'Hay '+count+' clientes esperando atención. Abrí WAI para responder.'):ready?(count===1?'Hay un pedido listo para retirar. Abrí WAI para verlo.':'Hay '+count+' pedidos listos para retirar. Abrí WAI para verlos.'):(count===1?'Hay un pedido nuevo. Abrí WAI para revisarlo.':'Hay '+count+' pedidos nuevos. Abrí WAI para revisarlos.'),tag='gestlok-wai-order:'+slug+(human?':human':ready?':ready':'');
 // En la PC el aviso queda en pantalla hasta que alguien lo toca.
 const keep=typeof matchMedia==='function'&&matchMedia('(pointer:fine)').matches;
 try{const n=new Notification(title,{body,tag,icon:'/chat/gestlok-monograma.svg',requireInteraction:keep,renotify:true});n.onclick=()=>{window.focus();n.close();};}catch{
  if(appRoute&&navigator.serviceWorker?.controller)void navigator.serviceWorker.ready.then(r=>r.showNotification(title,{body,tag,icon:'/chat/gestlok-monograma.svg',requireInteraction:keep,renotify:true,data:{local:slug}})).catch(()=>{});
 }
}
function updateOrderAlerts(){
 if(!orderAlertHost||!readyOrderAlertHost)return;
 const pending=pendingOrderAlerts(chats),now=new Set(pending.map(p=>p.key));
 const ready=readyOrderAlerts(chats),nowReady=new Set(ready.map(p=>p.key));
 const freshlyReady=orderAlertInitialized?ready.filter(p=>!lastReadyAlerts.has(p.key)):[];
 const human=humanAlerts(chats),nowHuman=new Set(human.map(p=>p.key)),freshHuman=orderAlertInitialized?human.filter(p=>!lastHumanAlerts.has(p.key)):human;
 const fresh=orderAlertInitialized?pending.filter(p=>!lastOrderAlerts.has(p.key)):pending;
 // Un error de red no se considera una transición; se conserva el último snapshot exitoso.
 lastOrderAlerts=now;lastReadyAlerts=nowReady;lastHumanAlerts=nowHuman;orderAlertInitialized=true;
 if(humanAlertHost){humanAlertHost.hidden=human.length===0;humanAlertHost.replaceChildren(...(human.length?[node('div',{},node('strong',{},'🙋 '+human.length+(human.length===1?' cliente pide atención':' clientes piden atención')),node('small',{},'El bot lo derivó a una persona. Respondé desde el chat.')),button(human.length===1?'Abrir chat':'Ver chats',()=>{if(typeof selection==='function')selection(human[0].id);},'btn primary')]:[]));}
 orderAlertHost.hidden=pending.length===0;
 orderAlertHost.replaceChildren(...(pending.length?[node('div',{},node('strong',{},'🔔 '+pending.length+(pending.length===1?' pedido para confirmar':' pedidos para confirmar')),node('small',{},'Revisá el pedido y confirmalo cuando corresponda.')),button('Ver pedido'+(pending.length===1?'':'s'),()=>openOrderBoard('pending'),'btn primary')]:[]));
 readyOrderAlertHost.hidden=ready.length===0;
 readyOrderAlertHost.replaceChildren(...(ready.length?[node('div',{},node('strong',{},'✓ '+ready.length+(ready.length===1?' pedido listo para retirar':' pedidos listos para retirar')),node('small',{},'El cliente ya fue avisado. Tocá «Finalizar pedido» cuando lo retire.')),button('Ver retiro'+(ready.length===1?'':'s'),()=>openOrderBoard('ready'),'btn primary')]:[]));
 scheduleOrderRepeat(pending.length>0||human.length>0,fresh.length>0||freshHuman.length>0);
 if((fresh.length||freshlyReady.length||freshHuman.length)&&orderAlertsEnabled()){ringOrderAlert();if(fresh.length)desktopOrderAlert(fresh.length);if(freshlyReady.length)desktopOrderAlert(freshlyReady.length,'ready');if(freshHuman.length)desktopOrderAlert(freshHuman.length,'human');}
}
function displayName(c){return c?.alias||c?.nombre_agenda||c?.cliente||'';}
const canalLabel=c=>({enviada:'✓ Invitación enviada',pendiente:'Invitación en cola',incierta:'Invitación sin confirmar'}[c?.canal_invitacion_estado]||'');
const publicidadEstado=c=>c?.publicidad?.version&&(!publicidadConfig||c.publicidad.version===publicidadConfig.version)?c.publicidad.estado:'';
const publicidadLabel=c=>({enviada:'✓ Publicidad enviada',pendiente:'Publicidad en cola',incierta:'Publicidad sin confirmar'}[publicidadEstado(c)]||'');
function unreadIds(c){return (c?.mensajes||[]).filter(m=>m.direccion==='entrada'&&m.leido===false).map(m=>m.id);}
// Conversaciones ocultas solo en la bandeja del local: el WhatsApp del cliente, los pedidos y el historial no cambian.
let showArchived=false,conversationMenu=null,archivedToggle=null;
const conversationHidden=c=>c.visibilidad==='eliminada'||c.visibilidad==='archivada';
const conversationBusy=c=>!!(c.ocupada||c.pedido_pendiente||c.reclamo_pendiente||c.pedidos?.some(o=>o.estado!=='entregado'||(o.valoracion==='problema'&&!o.resuelto)));
function renderList(){
 if(!list)return;
 const source=(typeof summaryMode!=='undefined'&&summaryMode)?summaryRows:chats;
 const visible=source.filter(c=>!conversationHidden(c)),archived=source.filter(c=>c.visibilidad==='archivada');
 const total=(typeof summaryMode!=='undefined'&&summaryMode)?(summaryData?.sin_leer_pagina||0):visible.reduce((n,c)=>n+unreadIds(c).length,0);
 if(unreadSummary){unreadSummary.hidden=!total;unreadSummary.textContent=total?total+((typeof summaryMode!=='undefined'&&summaryMode)&&summaryData?.sin_leer_pagina_mas?'+':'')+' sin leer'+((typeof summaryMode!=='undefined'&&summaryMode)?' en esta página':''):'';}
 if(archivedToggle){const archiveCount=(typeof summaryMode!=='undefined'&&summaryMode)?(summaryData?.archivadas||0):archived.length;archivedToggle.hidden=!(typeof summaryMode!=='undefined'&&summaryMode)&&!showArchived&&!archiveCount;archivedToggle.textContent=showArchived?'Volver a conversaciones':'Archivadas ('+archiveCount+')';archivedToggle.setAttribute('aria-pressed',String(showArchived));}
 const fold=x=>String(x||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 // QA B4: «+54 9 11 6526» o «11-6526» encuentran el chat: se comparan solo los dígitos.
 const value=fold(search.value.trim()),digits=/^[\d\s()+.\-]+$/.test(value)?value.replace(/\D/g,''):'';
 const matching=(typeof summaryMode!=='undefined'&&summaryMode)?summaryRows:(showArchived?archived:visible).filter(c=>(digits.length>=3&&[c.cliente,c.numero,c.jid].some(n=>{const d=String(n||'').replace(/\D/g,'');return d.includes(digits)||(digits.startsWith('549')&&d.includes('54'+digits.slice(3)))||(d.startsWith('549')&&('54'+d.slice(3)).includes(digits));}))||[c.cliente,c.alias,c.nombre_agenda].some(n=>fold(n).includes(value))||c.mensajes?.some(m=>fold(m.texto).includes(value)));
 list.replaceChildren(...(matching.length?((typeof summaryMode!=='undefined'&&summaryMode)?matching:matching.slice().sort((a,b)=>Number(!!b.reclamo_pendiente)-Number(!!a.reclamo_pendiente)||Number(!!b.pedido_pendiente)-Number(!!a.pedido_pendiente)||Number(!!b.atencion_pendiente)-Number(!!a.atencion_pendiente))).map(c=>{
  const count=(typeof summaryMode!=='undefined'&&summaryMode)?Number(c.sin_leer||0):unreadIds(c).length,countLabel=String(count)+((typeof summaryMode!=='undefined'&&summaryMode)&&c.sin_leer_mas?'+':'');
  let suppressClick=false,hold=null,startX=0,startY=0;
  const chatRow=node('button',{class:'chat-row'+(count?' unread':'')+(c.reclamo_pendiente?' complaint':c.pedido_pendiente?' order-pending':c.atencion_pendiente?' needs-human':''),type:'button','aria-current':String(c.id===selected),'aria-haspopup':'dialog',title:'Mantené presionado o hacé clic derecho para ver opciones','aria-label':displayName(c)+(displayName(c)!==c.cliente?' · '+c.cliente:'')+(count?' · '+countLabel+' mensaje(s) sin leer':'')+(c.reclamo_pendiente?' · Reclamo pendiente':''),onclick:e=>{if(suppressClick){suppressClick=false;e.preventDefault();return;}selection(c.id);}},node('span',{class:'avatar'},'WA'),node('div',{class:'preview'},node('strong',{},displayName(c)),displayName(c)!==c.cliente?node('span',{class:'contact-number'},c.cliente):null,node('small',{},((typeof summaryMode!=='undefined'&&summaryMode)?c.ultimo?.texto:c.mensajes?.at(-1)?.texto)||'Esperando primer mensaje de prueba'),c.reclamo_pendiente?node('span',{class:'complaint-label'},'⚠ Reclamo pendiente'):c.pedido_pendiente?node('span',{class:'pending-order-label'},'Pedido para confirmar'):c.atencion_pendiente?node('span',{class:'human-label'},'Solicita atención humana'):null,canalLabel(c)?node('span',{class:'wai-canal-label '+c.canal_invitacion_estado},canalLabel(c)):null,publicidadLabel(c)?node('span',{class:'wai-canal-label '+publicidadEstado(c)},publicidadLabel(c)):null,c.visibilidad==='archivada'?node('span',{class:'history-label'},'Archivada · vuelve con un mensaje nuevo'):c.cerrado_at?node('span',{class:'history-label'},'Finalizado · historial guardado'):c.archivado?node('span',{class:'history-label'},'Historial guardado'):c.conexion_activa===false?node('span',{class:'history-label'},'Sin conexión · historial guardado'):null),count?node('span',{class:'unread-badge',title:countLabel+' mensaje(s) sin leer','aria-hidden':'true'},countLabel):null);
  const cancelHold=()=>{clearTimeout(hold);hold=null;};
  const open=()=>{cancelHold();suppressClick=true;openConversationMenu(c,chatRow);};
  chatRow.addEventListener('contextmenu',e=>{e.preventDefault();open();});
  chatRow.addEventListener('keydown',e=>{if(e.key==='ContextMenu'||(e.shiftKey&&e.key==='F10')){e.preventDefault();open();}});
  // Pulsación prolongada en Android/iOS: un desplazamiento cancela el gesto.
  chatRow.addEventListener('pointerdown',e=>{suppressClick=false;if(e.pointerType==='mouse')return;startX=e.clientX;startY=e.clientY;cancelHold();hold=setTimeout(open,550);});
  chatRow.addEventListener('pointermove',e=>{if(hold&&Math.hypot(e.clientX-startX,e.clientY-startY)>10)cancelHold();});
  for(const event of ['pointerup','pointercancel','pointerleave'])chatRow.addEventListener(event,cancelHold);
  return chatRow;
 }):[node('p',{class:'hint',style:'padding:12px'},value?'No hay coincidencias.':showArchived?'No hay conversaciones archivadas.':'Todavía no hay conversaciones autorizadas.')]));
}
function closeConversationMenu(){
 const m=conversationMenu;if(!m)return;conversationMenu=null;
 try{if(m.dialog.open)m.dialog.close();}catch{}
 m.dialog.remove();if(m.row?.isConnected)m.row.focus({preventScroll:true});
}
function openConversationMenu(c,row){
 // Un solo menú: Android dispara el gesto y también «contextmenu».
 if((typeof summaryMode!=='undefined'&&summaryMode)&&summaryStale||(typeof panelDiagnostic!=='undefined'&&panelDiagnostic)||conversationMenu||destroyed||!sessionLocal||!row.isConnected)return;
 const mine=generation,local=sessionLocal.id,busy=conversationBusy(c),archived=c.visibilidad==='archivada';
 const dialog=node('dialog',{class:'wai-context-menu','aria-label':'Opciones de la conversación con '+displayName(c)});
 const status=node('p',{class:'hint',role:'status'});
 conversationMenu={dialog,row};
 const run=async(action,actionButton)=>{
  if(mine!==generation||dialog.dataset.busy)return;
  dialog.dataset.busy='1';for(const b of dialog.querySelectorAll('button'))b.disabled=true;status.textContent='Guardando…';
  try{
   const ok=await rpc('wai_conversacion',{p_sucursal:local,p_hilo:c.id,p_accion:action});
   if(ok!==true)throw Error('No se confirmó el cambio.');
   if(mine!==generation)return;
   closeConversationMenu();
   if(action!=='restaurar'&&selected===c.id)selection(null);
   if(refreshPromise)await refreshPromise;
   if(mine===generation){if((typeof summaryMode!=='undefined'&&summaryMode))await resetSummary();else await refreshScopedChat('hilo',c.id);}
  }catch(e){
   if(mine!==generation||!dialog.isConnected)return;
   delete dialog.dataset.busy;for(const b of dialog.querySelectorAll('button'))b.disabled=b.dataset.locked==='1';
   status.textContent=e.message||'No se pudo guardar el cambio.';actionButton?.focus();
  }
 };
 const lock=b=>{if(busy&&b){b.disabled=true;b.dataset.locked='1';}return b;};
 const archiveButton=archived?button('Desarchivar conversación',e=>void run('restaurar',e.currentTarget),'btn'):lock(button('Archivar conversación',e=>void run('archivar',e.currentTarget),'btn'));
 const deleteButton=lock(button('Eliminar conversación…',()=>confirmDelete(),'btn danger'));
 const options=node('div',{class:'wai-context-actions'},
  button('Editar alias',async()=>{closeConversationMenu();if(selected!==c.id)selection(c.id);if((typeof summaryMode!=='undefined'&&summaryMode)&&!summaryDetailReady)await loadSummaryDetail(c.id);const current=chats.find(x=>x.id===c.id);if((typeof summaryMode!=='undefined'&&summaryMode)){if(current&&summaryDetailReady&&selected===c.id)openAlias(current);}else openAlias(current||c);},'btn'),
  archiveButton,deleteButton,button('Cancelar',closeConversationMenu,'btn'));
 function confirmDelete(){
  if(busy||mine!==generation)return;
  const yes=button('Sí, eliminar de la bandeja',e=>void run('eliminar',e.currentTarget),'btn danger');
  dialog.replaceChildren(node('h3',{},'¿Eliminar la conversación?'),
   node('p',{class:'hint'},'Se quita solo de la bandeja de este local. Los pedidos, reclamos e historial comercial se conservan. No se borra nada del WhatsApp del cliente y un mensaje nuevo vuelve a abrir la conversación.'),
   status,node('div',{class:'wai-context-actions'},yes,button('Cancelar',closeConversationMenu,'btn')));
  yes.focus();
 }
 dialog.append(...[node('h3',{},displayName(c)),displayName(c)!==c.cliente?node('p',{class:'hint'},c.cliente):null,
  busy?node('p',{class:'hint'},'Tiene un pedido o reclamo en curso: finalizalo antes de archivar o eliminar.'):null,status,options].filter(Boolean));
 dialog.addEventListener('cancel',e=>{e.preventDefault();if(!dialog.dataset.busy)closeConversationMenu();});
 dialog.addEventListener('click',e=>{if(e.target===dialog&&!dialog.dataset.busy)closeConversationMenu();});
 document.body.append(dialog);
 if(typeof dialog.showModal==='function')dialog.showModal();else dialog.setAttribute('open','');
 options.querySelector('button')?.focus();
}
async function markVisibleRead(){
 // Merely polling or opening the connection/configuration drawer is not reading.
 if((typeof panelHardPaused==='function'&&panelHardPaused())||(typeof panelDiagnostic!=='undefined'&&panelDiagnostic)||!selected||document.hidden||drawerKind||boardOpen||!sessionLocal||destroyed||!thread||!thread.isConnected||thread.scrollHeight-thread.scrollTop-thread.clientHeight>100||readBusy.has(selected))return;
 if((typeof summaryMode!=='undefined'&&summaryMode)&&!summaryDetailReady)return;
 const c=chats.find(x=>x.id===selected),ids=unreadIds(c).slice(0,100);
 if(!ids.length)return;
 const id=c.id,mine=generation,local=sessionLocal.id;
 readBusy.add(id);
 try{
  const n=await rpc('wai_marcar_leidos',{p_sucursal:local,p_piloto:id,p_mensajes:ids});
  if(mine!==generation||destroyed||n!==ids.length)return;
  const latest=chats.find(x=>x.id===id),seen=new Set(ids);
  if(latest)for(const m of latest.mensajes||[])if(seen.has(m.id))m.leido=true;
  if((typeof summaryMode!=='undefined'&&summaryMode)){const row=summaryRows.find(x=>x.id===id);if(row&&!row.sin_leer_mas){const diff=Math.min(n,Number(row.sin_leer||0));row.sin_leer-=diff;if(summaryData)summaryData.sin_leer_pagina=Math.max(0,summaryData.sin_leer_pagina-diff);if(summaryView==='sin_leer'&&!row.sin_leer){summaryRows=summaryRows.filter(x=>x.id!==id);summaryStale=true;renderSummaryControls();}}summaryEtag=null;}
  renderList();
 }catch{/* Keep the unread indicator if the server could not confirm it. */}
 finally{if(mine===generation)readBusy.delete(id);}
}
function empty(title,txt){return node('div',{class:'empty'},node('div',{class:'mark','aria-hidden':'true'},'✉'),node('h2',{},title),node('p',{},txt));}
function composerKey(e){
 if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&e.keyCode!==229){e.preventDefault();if(!send.disabled)void respond();}
}
function messageStatus(m){
 if(m.direccion==='entrada')return 'Recibido';
 if(m.estado==='aceptado')return m.entregado?'✓✓ Entregado':'✓ Enviado';
 return {pendiente:'En cola',cancelado:'Cancelado',reservado:'Enviando',incierto:'Envío incierto · no repetir'}[m.estado]||'Sin confirmar';
}
function actionStatus(m){
 if(m.accion_estado==='pendiente'||m.accion_estado==='reservado')return m.accion_tipo==='editar'?'Editando…':'Eliminando…';
 if(m.accion_estado==='incierto')return 'Cambio no confirmado · no repetir';
 if(m.accion_estado==='enviado'&&!m.accion_entregada)return m.accion_tipo==='editar'?'Edición enviada':'Eliminación enviada';
 if(m.eliminado)return 'Eliminado';
 if(m.editado)return 'Editado';
 return '';
}
function messageTime(t){
 const d=new Date(t),now=new Date();
 return d.toLocaleDateString('es-AR')===now.toLocaleDateString('es-AR')?time(t):d.toLocaleDateString('es-AR',{day:'2-digit',month:'2-digit',year:'2-digit'})+' · '+time(t);
}
function historyLabel(c){
 if(c.archivado||c.cerrado_at)return canReopenConversation(c)?'Historial guardado · tocá Reabrir chat para volver a escribirle.':'Historial guardado · esperá una conexión activa o un nuevo mensaje del cliente.';
 if(c.conexion_activa===false)return 'Historial guardado · WhatsApp sin conexión verificada. Podés leer los mensajes.';
 if(Date.parse(c.postventa_hasta||'')>Date.now())return 'Postventa abierta hasta '+scheduledLabel(c.postventa_hasta)+' · reclamos y nuevos pedidos habilitados.';
 return '';
}
// WAI options are read-only: only the customer's first valid WhatsApp selection can resolve them.
function renderVote(m,c){
 const v=m.interaccion,options=v.opciones||[],ids=new Set(String(v.seleccion||'').split(',').filter(Boolean));
 const chosen=options.filter(o=>ids.has(o.id)),other=options.filter(o=>!ids.has(o.id));
 const state=ids.size?'seleccionada':v.estado_votacion||((c?.archivado||c?.cerrado_at||['incierto','cancelado'].includes(m.estado))?'finalizada':m.estado==='aceptado'?'abierta':'pendiente');
 const open=state==='abierta'||state==='pendiente';
 const labels={seleccionada:'Votación finalizada',respondida:'Cerrada · respuesta por escrito',reemplazada:'Cerrada · paso anterior',finalizada:'Votación cerrada',cancelada:'Votación cancelada',vencida:'Votación vencida',sin_confirmar:'Envío no confirmado',pendiente:'Esperando envío',abierta:'Esperando selección'};
 const previous=list=>list.length?node('details',{class:'wai-vote-history'},node('summary',{},'Ver opciones anteriores ('+list.length+')'),node('ul',{},...list.map(o=>node('li',{},o.label)))):null;
 if(!open)return node('div',{class:'wai-option-list wai-vote-closed',role:'group','aria-label':labels[state]||'Votación cerrada'},
  node('span',{class:'wai-vote-status'+(ids.size?' resolved':'')},(ids.size?'✓ ':'')+(labels[state]||'Votación cerrada')),
  ...chosen.map(o=>node('span',{class:'wai-option chosen'},'✓ '+o.label)),
  previous(other));
 return node('div',{class:'wai-option-list wai-vote-open',role:'group','aria-label':'Opciones de WhatsApp, solo lectura'},
  node('span',{class:'wai-vote-status'},labels[state],v.multiple&&Number(v.cantidad)>0?' · '+v.cantidad+' en total':''),
  ...options.map(o=>node('span',{class:'wai-option'},'○ '+o.label)));
}
let photoViewer=null;
function closePhotoViewer(){
 if(!photoViewer)return;
 const dialog=photoViewer;photoViewer=null;
 if(dialog.open)dialog.close();
 dialog.remove();
}
function showPhotoViewer(url,label){
 closePhotoViewer();
 const dialog=node('dialog',{class:'wai-photo-viewer','aria-label':label});
 photoViewer=dialog;
 dialog.append(node('header',{},node('strong',{},label),button('Cerrar ×',closePhotoViewer,'btn',{'aria-label':'Cerrar imagen'})),
  node('img',{src:url,alt:label,referrerpolicy:'no-referrer'}));
 dialog.addEventListener('cancel',e=>{e.preventDefault();closePhotoViewer();});
 dialog.addEventListener('click',e=>{if(e.target===dialog)closePhotoViewer();});
 document.body.append(dialog);dialog.showModal();
}
function photoThumbnail(url,label,alt){
 return node('button',{type:'button',class:'wai-photo-thumb','aria-label':label,onclick:()=>showPhotoViewer(url,alt)},
  node('img',{class:'wai-menu-photo',src:url,alt,loading:'lazy',referrerpolicy:'no-referrer'}));
}
function privatePhoto(m){
 const box=node('div',{class:'wai-private-photo'});
 function display(url){box.replaceChildren(photoThumbnail(url,'Ampliar imagen recibida','Imagen recibida por WhatsApp'),node('small',{class:'hint'},'Imagen recibida · disponible para revisión manual'));}
 function load(){
  const mine=generation,local=sessionLocal?.id;if(!local)return;
  if(photoUrls.has(m.id)){display(photoUrls.get(m.id));showPhotoViewer(photoUrls.get(m.id),'Imagen recibida por WhatsApp');return;}
  box.replaceChildren(node('small',{class:'hint'},'Cargando imagen…'));
  if(!photoRequests.has(m.id)){
   const promise=rpc('wai_adjunto_imagen',{p_sucursal:local,p_mensaje:m.id}).then(d=>{
    if(mine!==generation||sessionLocal?.id!==local)throw Error('Sesión finalizada');
    if(!d||!['image/jpeg','image/png','image/webp'].includes(d.mime)||typeof d.base64!=='string'||d.base64.length>2796204)throw Error('Imagen no disponible');
    const raw=atob(d.base64),bytes=Uint8Array.from(raw,ch=>ch.charCodeAt(0)),url=URL.createObjectURL(new Blob([bytes],{type:d.mime}));
    photoUrls.set(m.id,url);return url;
   }).finally(()=>{if(mine===generation)photoRequests.delete(m.id);});
   photoRequests.set(m.id,promise);
  }
  photoRequests.get(m.id).then(url=>{if(mine===generation&&box.isConnected){display(url);showPhotoViewer(url,'Imagen recibida por WhatsApp');}}).catch(()=>{if(mine===generation&&box.isConnected)box.replaceChildren(node('small',{class:'hint'},'No se pudo abrir la imagen.'),button('Reintentar',load,'btn'));});
 }
 if(photoUrls.has(m.id))display(photoUrls.get(m.id));else box.append(button('Ver imagen recibida',load,'btn',{'aria-label':'Ampliar imagen recibida'}));return box;
}
function visionStatus(m){
 const v=m.vision;if(!v)return null;
 const label=v.estado!=='terminado'?'Imagen pendiente de análisis':v.categoria==='comprobante'?(v.revisado?'Comprobante revisado':'Pago pendiente de verificación'):v.categoria==='reclamo'?(v.revisado?'Reclamo revisado':'Reclamo pendiente'):'Imagen no identificada';
 const review=v.estado==='terminado'&&!v.revisado&&['comprobante','reclamo'].includes(v.categoria);
 const status=node('small',{class:'hint',role:'status'},label);
 const box=node('div',{class:'wai-vision-status'},node('strong',{class:v.categoria==='reclamo'&&!v.revisado?'complaint-label':'human-label'},label));
 if(review)box.append(button(v.categoria==='comprobante'?'Marcar comprobante revisado':'Marcar reclamo resuelto',async()=>{
  const local=sessionLocal?.id,mine=generation;if(!local)return;
  if(!await confirmInPanel(v.categoria==='comprobante'?'¿Revisaste manualmente este comprobante? Esto no registra ni acredita dinero.':'¿El equipo ya resolvió este reclamo?',{accept:'Marcar revisado'}))return;
  if(mine!==generation||sessionLocal?.id!==local)return;
  try{
   const ok=await rpc('wai_vision_revisar',{p_sucursal:local,p_mensaje:m.id});
   if(ok!==true)throw Error('No se pudo confirmar la revisión.');
   if(mine===generation)refresh(false);
  }catch(e){if(mine===generation){status.textContent=e.message||'No se pudo guardar.';box.append(status);}}
 },'btn order-btn'));
 return box;
}
function renderMessage(c,m){
 const outgoing=m.direccion==='salida',status=messageStatus(m),change=actionStatus(m);
 const actions=[];
 if(!m.interaccion&&m.puede_editar)actions.push(button('Editar',()=>openMessageAction(c.id,m,'editar'),'msg-action',{'aria-label':'Editar mensaje',title:'Editar mensaje'}));
 if(!m.interaccion&&m.puede_eliminar)actions.push(button('Eliminar',()=>openMessageAction(c.id,m,'eliminar'),'msg-action danger',{'aria-label':'Eliminar mensaje',title:'Eliminar mensaje'}));
 return node('div',{class:'bubble'+(outgoing?' out':'')+(m.eliminado?' deleted':'' )},
   !m.eliminado&&m.adjunto_estado==='imagen'?privatePhoto(m):null,
   !m.eliminado?visionStatus(m):null,
   !m.eliminado&&m.imagen_url?photoThumbnail(m.imagen_url,'Ampliar foto de la carta','Foto de la carta'):null,
   (m.imagen_url||m.adjunto_estado==='imagen'&&m.texto==='Imagen recibida')&&!m.eliminado?null:node('span',{class:'message-text'},m.eliminado?'Mensaje eliminado':m.interaccion?.pregunta||m.texto),
   !m.eliminado&&m.interaccion?renderVote(m,c):null,
   node('small',{class:'message-meta'},messageTime(m.fecha),' · ',node('span',{class:m.entregado?'delivery-confirmed':'','aria-label':status},status),m.origen==='telefono'?' · Teléfono':m.origen==='valoracion'?' · Encuesta':m.origen==='opcion'?' · Opción de WhatsApp':null,change?' · '+change:null),
   actions.length?node('div',{class:'message-actions'},...actions):null);
}
function cancelMessageAction(){
 actionDraft=null;messageActionHost?.replaceChildren();
}
function openMessageAction(chat,m,kind){
 if(actionBusy||selected!==chat||kind==='editar'&&!m.puede_editar||kind==='eliminar'&&!m.puede_eliminar)return;
 const status=node('p',{class:'hint',role:'status'});
 const input=kind==='editar'?node('textarea',{rows:2,maxlength:1000,'aria-label':'Mensaje corregido'}):null;
 if(input)input.value=m.texto;
 const submit=node('button',{type:'submit',class:'btn '+(kind==='editar'?'primary':'danger')},kind==='editar'?'Guardar edición':'Eliminar para todos');
 const form=node('form',{class:'message-action-form',onsubmit:async e=>{
  e.preventDefault();if(actionBusy||actionDraft?.id!==m.id||selected!==chat)return;
  const text=input?.value.trim()||null;if(kind==='editar'&&(!text||text.length>1000)){status.textContent='Escribí el mensaje corregido.';return;}
  const mine=generation;actionBusy=true;submit.disabled=true;
  try{
   const ok=await rpc('wai_mensaje_accion',{p_sucursal:sessionLocal.id,p_piloto:m.piloto||chat,p_mensaje:m.id,p_accion:kind,p_texto:text});
   if(ok!==true)throw Error('No se confirmó la solicitud.');
   if(mine===generation){cancelMessageAction();await refreshScopedChat('hilo',chat);}
  }catch(e){if(mine===generation&&form.isConnected)status.textContent=e.message;}
  finally{if(mine===generation){actionBusy=false;submit.disabled=false;}}
 }},node('strong',{},kind==='editar'?'Editar mensaje':'Eliminar mensaje'),input||node('p',{class:'hint'},'Se solicitará la eliminación para todos en WhatsApp. La otra persona puede haber leído el mensaje.'),status,node('div',{class:'message-action-buttons'},submit,button('Cancelar',()=>cancelMessageAction(),'btn')));
 actionDraft={id:m.id,chat,kind};messageActionHost.replaceChildren(form);if(input)input.focus();else submit.focus();
}
function openAlias(c){
 if(actionBusy||selected!==c.id||!messageActionHost)return;
 const input=node('input',{type:'text',maxlength:40,placeholder:'Ej.: Cliente frecuente','aria-label':'Alias del contacto (hasta 40 caracteres)',autocomplete:'off'});
 input.value=c.alias||'';
 const status=node('p',{class:'hint',role:'status'});
 const submit=node('button',{type:'submit',class:'btn primary'},'Guardar alias');
 const save=async value=>{
  if(actionBusy||selected!==c.id||actionDraft?.id!=='alias:'+c.id)return;
  const mine=generation;actionBusy=true;submit.disabled=true;
  try{
   const ok=await rpc('wai_contacto_alias',{p_sucursal:sessionLocal.id,p_piloto:c.id,p_alias:value});
   if(ok!==true)throw Error('No se confirmó el alias.');
   if(mine!==generation)return;
   const current=chats.find(x=>x.id===c.id);if(current)current.alias=value||null;
   cancelMessageAction();renderList();renderThread(true);await refreshScopedChat('hilo',c.id);
  }catch(e){if(mine===generation&&status.isConnected)status.textContent=e.message;}
  finally{if(mine===generation){actionBusy=false;submit.disabled=false;}}
 };
 const form=node('form',{class:'message-action-form alias-form',onsubmit:e=>{e.preventDefault();void save(input.value.trim()||null);}},
  node('strong',{},'Alias del contacto'),node('p',{class:'hint'},'Número: '+c.cliente),
  c.nombre_agenda?node('p',{class:'hint'},'Nombre sincronizado de WhatsApp: '+c.nombre_agenda):node('p',{class:'hint'},'WhatsApp todavía no compartió un nombre agendado.'),
  node('label',{},'Alias dentro de GESTLOK WAI',input),status,
  node('div',{class:'message-action-buttons'},submit,c.alias?button('Quitar alias',()=>void save(null),'btn'):null,button('Cancelar',()=>cancelMessageAction(),'btn')));
 actionDraft={id:'alias:'+c.id,chat:c.id,kind:'alias'};messageActionHost.replaceChildren(form);input.focus();
}
const orderLabels={preparacion:'Recibido · en preparación',listo:'Listo para retirar',en_camino:'En camino',entregado:'Entregado al cliente'};
function orderReady(c){return c?.puede_responder===true&&rows.some(r=>r.id===c.linea&&r.estado==='conectado'&&(!(typeof summaryMode!=='undefined'&&summaryMode)||summarySignalDeadline.get(r.id)>Date.now()))&&Date.parse(c.vence_at)>Date.now();}
function canReopenConversation(c){
 return !!(c&&(c.archivado||c.cerrado_at)&&['gestionar','configurar'].includes(sessionLocal?.nivel)&&rows.some(r=>r.id===c.linea&&r.estado==='conectado'&&r.recepcion_prueba&&(!(typeof summaryMode!=='undefined'&&summaryMode)||summarySignalDeadline.get(r.id)>Date.now()))&&(c.mensajes||[]).some(m=>m.direccion==='entrada'));
}
const retiraPreviewPending=new Set();
function puedeOperarChat(){return !!sessionLocal?.id&&['gestionar','configurar'].includes(sessionLocal?.nivel);}
const RETIRA_MUNRO_TEXT='¡Hola Soy de Mi Gusto Munro. ¡Su pedido ya está listo para retirar!\n\nNos ayudarías mucho dejándonos tu reseña y contándonos tu experiencia https://g.page/r/CZKKTkNsZpoiEBM/review\n*Gracias por elegirnos!* ✨🥰';
function canSendRetira(c){
 return puedeOperarChat()&&!!c&&!c.archivado&&!c.cerrado_at&&orderReady(c)&&!claimed&&!orderBusy&&!pendingUnknown.has(c.id);
}
async function sendRetira(c){
 if(!canSendRetira(c)||selected!==c.id)return;
 if(textarea.value.trim()){orderMessage('Enviá o borrá el borrador actual antes de usar Aviso Retira.');return;}
 const mine=generation,local=sessionLocal.id;
 const key=local+':'+c.id;
 if(retiraPreviewPending.has(key))return;
 retiraPreviewPending.add(key);
 let text;
 try{
  text=sessionLocal.slug==='mi-gusto-munro'?RETIRA_MUNRO_TEXT:await rpc('wai_aviso_retira',{p_sucursal:local});
  if(mine!==generation||sessionLocal?.id!==local||selected!==c.id||textarea.value.trim()||!canSendRetira(chats.find(x=>x.id===c.id)))return;
  if(typeof text!=='string'||!text.trim())throw Error('No se pudo preparar el aviso.');
  if(!await confirmInPanel(text,{title:'¿Enviar Aviso Retira?',accept:'Enviar aviso'}))return;
 }catch{
  if(mine===generation&&sessionLocal?.id===local&&selected===c.id)orderMessage('No se pudo preparar el aviso de este local. No se envió ningún mensaje.');
  return;
 }finally{retiraPreviewPending.delete(key);}
 const current=chats.find(x=>x.id===c.id);
 if(mine!==generation||sessionLocal?.id!==local||selected!==c.id||!canSendRetira(current)||textarea.value.trim())return;
 textarea.value=text;updateComposer();
 await respond();
}
function publicidadBlockedReason(c){
 if(publicidadLabel(c))return publicidadLabel(c);
 if(!publicidadReady())return 'Configurá la publicidad desde Ajustes';
 if(publicidadPending.has(c.id)||pendingUnknown.has(c.id))return 'Verificá el envío pendiente en el chat';
 if(c.cerrado_at||c.archivado)return canReopenConversation(c)?'Reabrí el chat para enviar publicidad':'Historial: sin autorización o conexión para reabrir';
 if(!orderReady(c))return 'Esperá una conexión y un contacto autorizado';
 if(publicidadConfig?.imagen_url&&!c.imagenes_activas)return 'El conector aún no permite enviar imágenes';
 return '';
}
function renderCanalState(){
 const c=chats.find(x=>x.id===selected);
 if(c&&!boardOpen){orderSignature='';renderOrder(c);}
}
function loadCanal(){
 if(!sessionLocal||destroyed||canalFetch||Date.now()-canalFetchedAt<120000)return;
 const mine=generation,id=sessionLocal.id;canalFetchedAt=Date.now();
 const request=rpc('wai_canal_config',{p_sucursal:id});canalFetch=request;
 void request.then(data=>{
  if(mine!==generation||sessionLocal?.id!==id||canalFetch!==request)return;
  if(data?.sucursal_id!==id)throw Error('Configuración no disponible');
  canalConfig=data;renderCanalState();
 }).catch(()=>{
  if(mine===generation&&sessionLocal?.id===id&&canalFetch===request){canalConfig=null;renderCanalState();}
 }).finally(()=>{if(canalFetch===request)canalFetch=null;});
}
function loadPublicidad(){
 if(!sessionLocal||destroyed||publicidadFetch||Date.now()-publicidadFetchedAt<120000)return;
 const mine=generation,id=sessionLocal.id;publicidadFetchedAt=Date.now();
 const request=rpc('wai_publicidad_config',{p_sucursal:id});publicidadFetch=request;
 void request.then(data=>{
  if(mine!==generation||sessionLocal?.id!==id||publicidadFetch!==request)return;
  if(data?.sucursal_id!==id)throw Error('Configuración no disponible');
  publicidadConfig=data;renderCanalState();
 }).catch(()=>{
  if(mine===generation&&sessionLocal?.id===id&&publicidadFetch===request){publicidadConfig=null;renderCanalState();}
 }).finally(()=>{if(publicidadFetch===request)publicidadFetch=null;});
}
async function sendPublicidad(c){
 if(orderBusy||claimed||selected!==c.id||publicidadBlockedReason(c))return;
 const mine=generation,id=sessionLocal.id,version=publicidadConfig.version;
 if(!await confirmInPanel('Confirmá que este cliente aceptó recibir publicidad. Se enviará únicamente el contenido guardado para este local.',{title:'¿Enviar publicidad?',accept:'Enviar publicidad'}))return;
 const current=chats.find(x=>x.id===c.id);
 if(mine!==generation||sessionLocal?.id!==id||selected!==c.id||!current||orderBusy||claimed||publicidadConfig?.version!==version||publicidadBlockedReason(current))return;
 const event=crypto.randomUUID();let comprobar=true;
 orderBusy=true;publicidadPending.set(c.id,event);renderCanalState();orderMessage('Preparando publicidad…');
 try{
  if(await rpc('wai_publicidad_enviar',{p_sucursal:id,p_piloto:c.id,p_evento:event,p_version:version})!==true)throw Error('No confirmado');
  if(mine===generation&&selected===c.id)orderMessage('Publicidad en cola. Verificá el envío en el chat.');
 }catch(e){
  if(mine===generation){
   if(e.waiRejected){comprobar=false;publicidadPending.delete(c.id);if(/versi[oó]n|configuraci[oó]n/i.test(e.message||'')){publicidadFetchedAt=0;loadPublicidad();}if(selected===c.id)orderMessage(e.message);}
   else if(selected===c.id)orderMessage('No se confirmó la publicidad. No la repitas hasta verificar el chat.');
  }
 }finally{
  if(mine===generation){orderBusy=false;renderCanalState();if(comprobar)void refreshScopedChat('hilo',c.id);}
 }
}
async function inviteCanal(c){
 if(orderBusy||claimed||pendingUnknown.has(c.id)||canalPending.has(c.id)||canalLabel(c)||selected!==c.id||!canalReady()||!orderReady(c)||c.cerrado_at)return;
 const mine=generation,id=sessionLocal.id;
 if(!await confirmInPanel('Se enviará la invitación al canal de WhatsApp de este local únicamente a este cliente.',{title:'¿Invitar al canal?',accept:'Enviar invitación'}))return;
 const current=chats.find(x=>x.id===c.id);
 if(mine!==generation||sessionLocal?.id!==id||selected!==c.id||orderBusy||claimed||pendingUnknown.has(c.id)||canalPending.has(c.id)||!canalReady()||!orderReady(current)||current.cerrado_at||canalLabel(current))return;
 const event=crypto.randomUUID();let comprobar=true;orderBusy=true;renderCanalState();orderMessage('Enviando invitación…');
 try{
  if(await rpc('wai_canal_invitar',{p_sucursal:id,p_piloto:c.id,p_evento:event})!==true)throw Error('No confirmado');
  if(mine===generation){const target=chats.find(x=>x.id===c.id);if(target)target.canal_invitacion_estado=target.canal_invitacion_estado||'pendiente';if(selected===c.id)orderMessage('Invitación en cola. Verificá el envío en el chat.');}
 }catch(e){
  if(mine===generation){
   if(e.waiRejected){comprobar=false;if(selected===c.id)orderMessage(e.message);}
   else{canalPending.set(c.id,event);if(selected===c.id)orderMessage('No se confirmó la invitación. No la repitas hasta verificar el chat.');}
  }
 }finally{
  if(mine===generation){orderBusy=false;renderCanalState();if(comprobar)void refreshScopedChat('hilo',c.id);}
 }
}
function orderMessage(text){if(orderStatus){orderStatus.hidden=!text;orderStatus.textContent=text;}}
async function orderAction(c,accion,pedido=null,extra={}){
 if(orderBusy||selected!==c.id||!sessionLocal)return;
 if(!['resolver','entregar'].includes(accion)&&!orderReady(['transferencia','listo'].includes(accion)?{...c,puede_responder:c.puede_operar_pedido??c.puede_responder}:c)){orderMessage('Esperá una conexión activa y un mensaje autorizado.');return;}
 const mine=generation,chat=c.id;orderBusy=true;orderSignature='';renderOrder(c);orderMessage('Guardando…');
 try{
  const ok=await rpc('wai_pedido',{p_sucursal:sessionLocal.id,p_hilo:chat,p_accion:accion,p_pedido:pedido?.id||null,p_evento:crypto.randomUUID(),...extra});
  if(ok!==true)throw Error('No se confirmó la solicitud.');
  if(mine===generation&&selected===chat)orderMessage(accion==='resolver'?'Reclamo resuelto.':accion==='entregar'?'Pedido finalizado. No se envió ningún aviso al cliente.':accion==='listo'?'Pedido marcado '+(pedido?.modalidad==='retiro'?'listo para retirar':'en camino')+'. Verificá el aviso al cliente en el chat.':'Solicitud registrada. El aviso figurará en el chat.');
  if(mine===generation)await refreshScopedChat('hilo',chat);
 }catch(e){if(mine===generation&&selected===chat)orderMessage(e.message||'No se confirmó la solicitud. Actualizá el chat antes de repetir.');}
 finally{if(mine===generation){orderBusy=false;orderSignature='';const x=chats.find(v=>v.id===selected);if(x)renderOrder(x);}}
}
async function showOrderPhoto(c,o){
 if(selected!==c.id||!sessionLocal)return;
 const mine=generation;
 try{
  const photo=await rpc('wai_pedido_foto',{p_sucursal:sessionLocal.id,p_pedido:o.id});
  if(mine!==generation||selected!==c.id)return;
  if(typeof photo!=='string'||photo.length>400000||!/^\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(photo))throw Error('Foto no disponible.');
  cancelMessageAction();
  messageActionHost.replaceChildren(node('div',{class:'order-photo'},node('strong',{},'Foto enviada por el cliente'),node('img',{alt:'Foto adjunta al reclamo',src:'data:image/jpeg;base64,'+photo}),button('Cerrar foto',cancelMessageAction)));
 }catch(e){if(mine===generation&&selected===c.id)orderMessage(e.message);}
}
async function attentionAction(c,a){
 if(orderBusy||selected!==c.id||!sessionLocal)return;
 const me=generation,chat=c.id;orderBusy=true;orderSignature='';renderOrder(c);
 try{const ok=await rpc('wai_atencion_accion',{p_sucursal:sessionLocal.id,p_hilo:chat,p_accion:a,p_evento:crypto.randomUUID()});if(ok!==true)throw Error('No se confirmó la solicitud.');if(me===generation){if(selected===chat)orderMessage(a==='reabrir'?'Chat reabierto. Ya podés escribirle.':a==='sync_revisado'?'Incidencia marcada como revisada.':a==='finalizar'?'Conversación finalizada. Verificá el estado del aviso al cliente.':a==='descartar_pedido'?'Pedido pendiente descartado. El historial se conserva.':a==='enviar'?'Opciones en cola para WhatsApp.':a==='manual'?'Atención manual. Respuestas del menú pausadas.':a==='asistido'?'Atención asistida reactivada.':'Solicitud atendida.');await refreshScopedChat('hilo',chat);}}
 catch(e){if(me===generation&&selected===chat)orderMessage(e.message);}
 finally{if(me===generation){orderBusy=false;orderSignature='';const x=chats.find(v=>v.id===selected);if(x)renderOrder(x);}}
}
const orderMoney=n=>n==null?'—':new Intl.NumberFormat('es-AR',{style:'currency',currency:'ARS',maximumFractionDigits:2,minimumFractionDigits:0}).format(n);
function scheduledLabel(v){const n=Date.parse(v||'');return Number.isFinite(n)?new Intl.DateTimeFormat('es-AR',{timeZone:'America/Argentina/Buenos_Aires',dateStyle:'short',timeStyle:'short'}).format(n):'';}
// The board is a second view of the same authorized chat/order snapshot. It never
// creates a second order or sends its own WhatsApp messages.
const BOARD_STATES=[['pending','Pendientes de aceptar'],['preparation','En preparación'],['ready','Listos / En camino']];
function orderBoardEntries(list,now=Date.now()){
 const pending=new Set(pendingOrderAlerts(list).map(p=>p.id)),entries=[];
 const validTime=t=>Number.isFinite(Date.parse(t||''))?t:null;
 const code=id=>'#'+String(id||'sin-id').replace(/[^a-z0-9]/gi,'').slice(0,8).toUpperCase();
 for(const c of list){
  const orders=Array.isArray(c.pedidos)?c.pedidos:[];
  const active=o=>o.estado!=='entregado'&&Date.parse(o.creado_at)>now-14400000;
  if(pending.has(c.id)){
   const f=c.ficha||{},cycle=c.ciclo_activo||f.id||c.id;
   const date=validTime(c.pedido_solicitado_at)||validTime((c.mensajes||[]).filter(m=>m.direccion==='entrada'&&(!c.ciclo_activo||m.ciclo_id===c.ciclo_activo)).at(-1)?.fecha)||validTime((c.ciclos||[]).find(x=>x.id===c.ciclo_activo)?.inicio_at);
   entries.push({key:'pending:'+c.id+':'+cycle,code:code(cycle),chat:c,order:null,ficha:f,group:'pending',state:'pendiente',mode:f.modalidad||c.modalidad_detectada,date,active:true,scheduled:!!f.programado_para,future:Date.parse(f.programado_para||'')>now,blocked:orders.some(active)||orders.some(o=>o.valoracion==='problema'&&!o.resuelto),notice:null});
  }
  for(const o of orders){
   if(!o?.id||!['preparacion','listo','en_camino','entregado'].includes(o.estado))continue;
   const f=o.ficha||{},cycle=o.ciclo_id||o.id;
   const event='pedido:'+o.id+':'+o.estado;
   const notice=(c.mensajes||[]).find(m=>m.direccion==='salida'&&m.evento===event);
   entries.push({key:'order:'+o.id,code:code(cycle),chat:c,order:o,ficha:f,group:o.estado==='preparacion'?'preparation':'ready',state:o.estado,mode:o.modalidad||f.modalidad,date:validTime(o.creado_at),active:active(o),scheduled:!!f.programado_para,future:false,blocked:false,notice:notice?{estado:notice.estado,entregado:notice.entregado}:null});
  }
 }
 return entries.sort((a,b)=>{const group=BOARD_STATES.findIndex(x=>x[0]===a.group)-BOARD_STATES.findIndex(x=>x[0]===b.group);if(group)return group;const d=(Date.parse(a.date||'')||0)-(Date.parse(b.date||'')||0);return (a.group==='ready'?-d:d)||a.key.localeCompare(b.key);});
}
function filterOrderBoard(entries,{period='active',mode='all',state='all',query='',now=Date.now()}={}){
 const day=t=>new Date(t).toLocaleDateString('en-CA',{timeZone:'America/Argentina/Buenos_Aires'});
 const today=day(now),q=query.trim().toLowerCase();
 return entries.filter(e=>{
  if(period==='active'&&!e.active)return false;
  if(period==='today'&&!(e.date&&day(e.date)===today))return false;
  if(mode==='scheduled'&&!e.scheduled||['retiro','delivery'].includes(mode)&&e.mode!==mode)return false;
  if(state!=='all'&&e.group!==state)return false;
  if(q&&!([e.code,displayName(e.chat),e.ficha.nombre,e.chat.pedido_texto,e.chat.cliente,...(e.ficha.carrito||[]).map(x=>x.producto),e.ficha.producto].some(v=>String(v||'').toLowerCase().includes(q))))return false;
  return true;
 });
}
function resetOrderBoard(){
 boardOpen=false;boardLoaded=false;boardError=false;boardSignature='';boardBusyKey=null;boardEvents.clear();
 orderBoard=orderBoardButton=orderBoardBadge=orderBoardGrid=orderBoardStatus=orderBoardPeriod=orderBoardMode=orderBoardState=orderBoardSearch=orderBoardSummary=null;
}
function buildOrderBoard(){
 const options=(label,values)=>node('label',{class:'wai-board-filter'},node('span',{},label),node('select',{'aria-label':label,onchange:()=>renderOrderBoard(true)},...values.map(([v,l])=>node('option',{value:v},l))));
 const date=options('Período',[['active','Activos'],['today','Hoy'],['history','Historial completo']]);
 const mode=options('Modalidad',[['all','Todas'],['retiro','Retiro'],['delivery','Delivery'],['scheduled','Programados']]);
 const state=options('Estado',[['all','Todos los estados'],...BOARD_STATES]);
 orderBoardPeriod=date.querySelector('select');orderBoardMode=mode.querySelector('select');orderBoardState=state.querySelector('select');
 orderBoardSearch=node('input',{type:'search',placeholder:'Buscar comanda o cliente…','aria-label':'Buscar pedido',oninput:()=>renderOrderBoard(true)});
 orderBoardStatus=node('p',{class:'wai-board-status',role:'status','aria-live':'polite',hidden:true});
 orderBoardSummary=node('p',{class:'wai-board-summary','aria-live':'polite'});
 orderBoardGrid=node('div',{class:'wai-board-grid','aria-label':'Comandas por estado'});
 const filters=node('div',{class:'wai-board-filters'},date,mode,state,node('label',{class:'wai-board-filter wai-board-search'},node('span',{},'Buscar'),orderBoardSearch));
 return node('section',{class:'wai-orders-board',hidden:true,'aria-label':'Listado de pedidos'},node('div',{class:'wai-board-top'},node('div',{},node('p',{class:'eyebrow'},'GESTIÓN DEL LOCAL'),node('h1',{},'Listado de pedidos'),node('p',{},'Todas las comandas en un solo lugar. Los pedidos del bot aparecen acá cuando el cliente termina de confirmarlos.')),node('div',{class:'wai-board-top-actions'},button('‹ Conversaciones',()=>closeOrderBoard(),'btn'),button('Actualizar',()=>void refresh(),'btn'))),filters,orderBoardSummary,orderBoardStatus,orderBoardGrid);
}
function openOrderBoard(state='all'){
 if(!orderBoard||!workspace)return;
 if(orderBoardButton?.hidden){const alert=state==='pending'?pendingOrderAlerts(chats)[0]:state==='ready'?readyOrderAlerts(chats)[0]:null;if(alert)selection(alert.id);return;}
 boardOpen=true;if(drawerKind)closeDrawer();
 workspace.hidden=true;orderBoard.hidden=false;shell.classList.add('orders-view');
 orderBoardButton.setAttribute('aria-pressed','true');
 if(state==='ready'){orderBoardState.value='ready';orderBoardPeriod.value='active';orderBoardMode.value='all';orderBoardSearch.value='';}
 else if(state==='pending'){orderBoardState.value='all';orderBoardPeriod.value='active';orderBoardMode.value='all';orderBoardSearch.value='';}
 renderOrderBoard(true);void refresh();
}
function closeOrderBoard(restore=true){
 if(!boardOpen||!orderBoard||!workspace)return;
 boardOpen=false;if((typeof summaryMode!=='undefined'&&summaryMode)){boardChats=[];boardLoaded=false;boardError=false;}workspace.hidden=false;orderBoard.hidden=true;shell.classList.remove('orders-view');orderBoardButton.setAttribute('aria-pressed','false');
 if(restore){renderThread(true);void markVisibleRead();orderBoardButton.focus();}
}
function boardMessage(message){
 if(orderBoardStatus){orderBoardStatus.textContent=message||'';orderBoardStatus.hidden=!message;}
}
function orderBoardActionReason(e){
 if(orderBusy)return 'Guardando otro cambio…';
 if(!e.active)return 'Pedido archivado.';
 if(e.group==='pending'&&e.future)return 'Disponible cuando abra el local.';
 if(e.group==='pending'&&e.blocked)return 'Revisá el pedido anterior o el reclamo pendiente en el chat.';
 if(e.group==='pending'&&e.chat.cerrado_at)return 'Conversación finalizada.';
 if(e.group==='ready')return '';
 const c=e.group==='preparation'?{...e.chat,puede_responder:e.chat.puede_operar_pedido??e.chat.puede_responder}:e.chat;
 if(!orderReady(c))return 'Esperando WhatsApp y una conversación autorizada.';
 return '';
}
function orderBoardAge(date,now){
 const n=Date.parse(date||'');if(!Number.isFinite(n))return 'Hora no disponible';
 const minutes=Math.max(0,Math.floor((now-n)/60000));if(minutes<1)return 'Recién';
 if(minutes<60)return 'Hace '+minutes+' min';
 return 'Hace '+Math.floor(minutes/60)+' h'+(minutes%60?' '+minutes%60+' min':'');
}
function orderBoardCard(e,now){
 const f=e.ficha,c=e.chat,isPending=e.group==='pending',isPrep=e.group==='preparation',isReady=e.group==='ready'&&e.state!=='entregado'&&e.active;
 const mode=e.mode==='delivery'?'Delivery':e.mode==='retiro'?'Retiro':'Modalidad pendiente';
 const name=f.nombre||displayName(c)||'Cliente';
 const items=[...(Array.isArray(f.carrito)?f.carrito:[]),...(f.producto_id||(!f.carrito&&f.producto)?[f]:[])];
 const detail=items.length?items.map(item=>node('li',{class:'wai-board-item'},node('div',{class:'wai-board-item-name'},node('strong',{},(item.cantidad>1?item.cantidad+' × ':'')+(item.producto||'Producto')),item.precio!=null?node('small',{},orderMoney(item.precio)):null),
  ...(item.selecciones||[]).map(g=>node('div',{class:'wai-board-option'},node('span',{},g.grupo+': '),(g.valores||[]).map(v=>(v.cantidad||1)+' × '+v.nombre).join(' · '))),
  ...(item.extras||[]).map(v=>node('div',{class:'wai-board-option'},'+ '+v.nombre+(v.precio!=null?' · '+orderMoney(v.precio):''))))):[node('li',{class:'wai-board-item'},c.pedido_texto||'Consultá el detalle en la conversación.')];
 const reason=(isPending||isPrep||isReady)?orderBoardActionReason(e):'';
 const action=isPending?'aceptar':isPrep?'listo':'entregar';
 const actionLabel=isPending?(e.future?'Disponible al abrir':'Recibido y en preparación'):isPrep?(e.mode==='retiro'?'Listo para retirar':'Marcar en camino'):'Finalizar pedido';
 const statusLabel=e.state==='entregado'?'Entregado':orderLabels[e.state]||e.state;
 const payment=f.pago?(f.pago_nombre||f.pago.replaceAll('_',' ')):'A confirmar';
 const deliveredNotice=e.notice?messageStatus({direccion:'salida',estado:e.notice.estado,entregado:e.notice.entregado}):null;
 return node('article',{class:'wai-board-card '+e.group,'data-board-key':e.key},
  node('div',{class:'wai-board-card-head'},node('div',{},node('h3',{},e.code+' · '+name),node('small',{},(e.date?(isPending?'Ingresó ':'Confirmado ')+scheduledLabel(e.date):'')+(e.date?' · ':'')+orderBoardAge(e.date,now))),button('Ver chat',()=>selection(c.id),'wai-board-chat-link',{'aria-label':'Ver chat de '+name})),
  node('div',{class:'wai-board-tags'},node('span',{class:'wai-board-mode'},mode),e.scheduled?node('span',{class:'wai-board-scheduled'},'Programado · '+scheduledLabel(f.programado_para)):null,!e.active?node('span',{class:'wai-board-history'},'Historial'):null),
  node('ul',{class:'wai-board-items'},...detail),
  node('div',{class:'wai-board-details'},
   node('div',{},node('b',{},'WhatsApp: '),c.cliente||'No informado'),
   node('div',{},node('b',{},'Pago: '),payment),
   e.mode==='delivery'?node('div',{},node('b',{},'Dirección: '),f.direccion||'A confirmar',f.entrecalles?' · Entre '+f.entrecalles:null):null,
   f.demora?node('div',{},node('b',{},'Demora: '),f.demora):null,
   f.subtotal!=null?node('div',{},node('b',{},'Subtotal: '),orderMoney(f.subtotal)):null,
   e.mode==='delivery'&&f.envio!=null?node('div',{},node('b',{},'Envío: '),f.envio===0?'Sin cargo':orderMoney(f.envio)):null),
  node('div',{class:'wai-board-total'},node('span',{},'Total'),node('strong',{},orderMoney(f.total))),
  isPending||isPrep||isReady?button(boardBusyKey===e.key?'Guardando…':actionLabel,()=>void runBoardAction(e.key,action),'btn primary wai-board-action'+(isReady?' wai-board-finish':''),{disabled:!!reason,'data-board-action':e.key+':'+action}):node('div',{class:'wai-board-complete'},'✓ '+statusLabel),
  isReady?node('small',{class:'wai-board-note'},'✓ '+statusLabel+' · el cliente ya fue avisado. Finalizar no le envía mensajes.'):null,
  reason?node('p',{class:'wai-board-note'},reason):null,
  deliveredNotice?node('small',{class:'wai-board-notification'},'Aviso WhatsApp: '+deliveredNotice):null,
  c.alerta_sync?node('small',{class:'wai-board-note'},'⚠ Revisá una incidencia de sincronización en el chat.'):null);
}
function renderOrderBoard(force=false){
 if(!orderBoardButton||!orderBoardGrid)return;
 const now=Date.now(),entries=orderBoardEntries(((typeof summaryMode!=='undefined'&&summaryMode)?boardChats:chats),now),count=entries.filter(e=>e.group==='pending').length;
 orderBoardBadge.hidden=!count||!boardLoaded||boardError;orderBoardBadge.textContent=count?String(count):'';
 orderBoardButton.setAttribute('aria-label','Listado de pedidos'+(boardError?' · sin datos actualizados':count?' · '+count+' pendientes de aceptar':''));
 const liveKeys=new Set(entries.map(e=>e.key+':'+(e.group==='pending'?'aceptar':e.group==='preparation'?'listo':'entregar')));
 if(boardLoaded&&!boardError)for(const k of boardEvents.keys())if(!liveKeys.has(k))boardEvents.delete(k);
 if(!boardOpen)return;
 if(!boardLoaded||boardError){orderBoardSummary.textContent=boardError?'No se pudo actualizar el listado. No se muestran datos sin verificar.':'Cargando pedidos…';orderBoardGrid.replaceChildren();boardSignature='';return;}
 const visible=filterOrderBoard(entries,{period:orderBoardPeriod.value,mode:orderBoardMode.value,state:orderBoardState.value,query:orderBoardSearch.value,now});
 orderBoardSummary.textContent=visible.length+' pedido'+(visible.length===1?'':'s')+' · '+count+' pendiente'+(count===1?'':'s')+' de aceptar en este local.';
 const sig=JSON.stringify([orderBoardState.value,Math.floor(now/60000),orderBusy,boardBusyKey,visible.map(e=>[e.key,e.code,e.group,e.state,e.mode,e.date,e.active,e.future,e.blocked,e.scheduled,e.ficha,e.notice,displayName(e.chat),e.chat.cliente,e.chat.pedido_texto,e.chat.alerta_sync,orderBoardActionReason(e)])]);
 if(!force&&sig===boardSignature)return;
 boardSignature=sig;
 const focusKey=document.activeElement?.dataset?.boardAction;
 const columns=BOARD_STATES.filter(([key])=>orderBoardState.value==='all'||key===orderBoardState.value).map(([key,label])=>{
  const matches=visible.filter(e=>e.group===key);
  return node('section',{class:'wai-board-column '+key,'aria-label':label},node('header',{class:'wai-board-column-head'},node('h2',{},label),node('span',{class:'wai-board-column-count'},matches.length)),node('div',{class:'wai-board-column-cards'},...(matches.length?matches.map(e=>orderBoardCard(e,now)):[node('p',{class:'wai-board-empty'},'No hay pedidos en este estado.')])));});
 orderBoardGrid.classList.toggle('one-column',orderBoardState.value!=='all');
 orderBoardGrid.replaceChildren(...columns);
 if(focusKey){const focus=[...orderBoardGrid.querySelectorAll('[data-board-action]')].find(x=>x.dataset.boardAction===focusKey);if(focus&&!focus.disabled)focus.focus({preventScroll:true});}
}
async function runBoardAction(key,action){
 if(!boardOpen||!sessionLocal||orderBusy||boardError||!boardLoaded)return;
 const entry=orderBoardEntries(((typeof summaryMode!=='undefined'&&summaryMode)?boardChats:chats)).find(e=>e.key===key);
 if(!entry||action==='aceptar'&&entry.group!=='pending'||action==='listo'&&entry.group!=='preparation'||action==='entregar'&&(entry.group!=='ready'||entry.state==='entregado')||!['aceptar','listo','entregar'].includes(action))return;
 const reason=orderBoardActionReason(entry);if(reason){boardMessage(reason);return;}
 const mine=generation,chat=entry.chat.id,local=sessionLocal.id,eventKey=key+':'+action,event=boardEvents.get(eventKey)||crypto.randomUUID();
 boardEvents.set(eventKey,event);orderBusy=true;boardBusyKey=key;boardMessage('Guardando comanda…');renderOrderBoard(true);
 let error=null,confirmed=false;
 try{
  const ok=await rpc('wai_pedido',{p_sucursal:local,p_hilo:chat,p_accion:action,p_pedido:entry.order?.id||null,p_evento:event});
  if(ok!==true)throw Error('No se confirmó la solicitud.');
  confirmed=true;
 }catch(e){error=e.message||'No se confirmó la solicitud.';}
 finally{
  if(mine===generation){
   // If a poll began before the mutation, wait for it and then fetch a fresh snapshot.
   if(refreshPromise)await refreshPromise;
   if(mine===generation)await refresh();
   if(mine===generation){
    orderBusy=false;boardBusyKey=null;orderSignature='';
    const current=orderBoardEntries(((typeof summaryMode!=='undefined'&&summaryMode)?boardChats:chats)).find(e=>e.key===key);
    const changed=action==='aceptar'?!current:current?.group==='ready';
    if(error)boardMessage(error+' Revisá el estado actualizado antes de repetir.');
    else if(confirmed&&changed&&!boardError)boardMessage(action==='aceptar'?'Pedido recibido y en preparación. Aviso al cliente registrado.':'Pedido actualizado. Aviso al cliente registrado.');
    else boardMessage('Solicitud registrada; esperando que se actualice el estado del pedido.');
    renderOrderBoard(true);
    const c=chats.find(x=>x.id===selected);if(c&&!boardOpen)renderOrder(c);
   }
  }
 }
}
function privateOrderSheet(c,f){
 const row=(label,value)=>node('div',{class:'wai-sheet-row'},node('span',{},label),node('strong',{},value||'Pendiente'));
 const items=[...(f.carrito||[]),...(f.producto_id||(!f.carrito&&f.producto)?[f]:[])];
 const itemLines=items.map((item,i)=>node('div',{class:'wai-sheet-item'},node('strong',{},(i+1)+'. '+item.producto+' · '+orderMoney(item.precio)),
  ...(item.selecciones||[]).map(g=>node('div',{class:'wai-sheet-group'},node('strong',{},g.grupo),...(g.valores||[]).map(v=>node('small',{},v.cantidad+' × '+v.nombre)))),
  ...(item.extras||[]).map(v=>node('small',{class:'wai-sheet-extra'},v.nombre+' · '+orderMoney(v.precio)))));

 const detail=node('details',{class:'wai-order-menu wai-sheet-menu'});
 detail.append(node('summary',{class:'btn order-btn wai-sheet-summary','aria-label':'Ver ficha privada del pedido'},'Ver pedido'),node('div',{class:'wai-order-popover wai-sheet'},
  node('strong',{class:'wai-sheet-title'},'Detalle del pedido'),
  node('small',{class:'hint'},'Solo el equipo autorizado del local puede verla.'),
  node('h3',{class:'wai-sheet-heading'},'Cliente'),row('Nombre',f.nombre),row('WhatsApp',c.cliente),node('h3',{class:'wai-sheet-heading'},'Pedido'),...itemLines,node('h3',{class:'wai-sheet-heading'},'Entrega y pago'),
  row('Modalidad',f.modalidad==='delivery'?'Delivery':f.modalidad==='retiro'?'Retiro en el local':'Pendiente'),
  f.modalidad==='delivery'?row('Dirección',f.direccion):null,f.modalidad==='delivery'?row('Entre calles',f.entrecalles||'No indicadas'):null,row('Forma de pago',f.pago?(f.pago_nombre||f.pago.replaceAll('_',' ')):null),
  row('Subtotal',orderMoney(f.subtotal)),Number(f.descuento_wai)>0?row('Descuento por efectivo',orderMoney(f.descuento_wai)):null,row('Envío',orderMoney(f.envio)),row('Demora',f.demora),f.programado_para?row('Programado para',scheduledLabel(f.programado_para)):null,
  node('div',{class:'wai-sheet-total'},node('span',{},'TOTAL'),node('strong',{},orderMoney(f.total))),node('span',{class:'order-state'},f.estado==='pendiente'?'Esperando confirmación':f.estado==='confirmado'||f===c.pedidos?.[0]?.ficha?'Confirmado':'Completando datos')));
 return detail;
}
function renderOrder(c){
 if(!orderHost)return;
 orderHost.hidden=false;
 const ready=orderReady(c),orderTransport=orderReady({...c,puede_responder:c.puede_operar_pedido??c.puede_responder}),orders=c.pedidos||[],last=orders[0],issues=orders.filter(o=>o.valoracion==='problema'&&!o.resuelto);
 const scheduledFuture=!!c.ficha?.programado_para&&Date.parse(c.ficha.programado_para)>Date.now();
 const postventaActiva=Date.parse(c.postventa_hasta||'')>Date.now();
 const reopen=canReopenConversation(c);
 const sig=JSON.stringify([c.id,ready,orderTransport,reopen,c.archivado,scheduledFuture,postventaActiva,c.postventa_hasta,!!last&&Date.parse(last.atencion_finalizada_at||last.creado_at)>Date.now()-14400000,c.transferencia_configurada,c.resena_configurada,canalReady(),canalPending.has(c.id),publicidadMode(),publicidadReady(),publicidadConfig?.version,publicidadPending.has(c.id),publicidadEstado(c),c.canal_invitacion_estado,claimed,pendingUnknown.has(c.id),orders,c.ficha,orderBusy,c.opciones_activas,c.imagenes_activas,c.atencion_manual,c.atencion_pendiente,c.pedido_pendiente,c.pedido_texto,c.pedidos_habilitados,c.modalidad_detectada,c.seguimiento_min,c.agente_activo,c.ciclo_activo,c.cerrado_at,c.aviso_cierre,c.aviso_cierre_estado,c.alerta_sync,c.alerta_sync_at]);
 if(sig===orderSignature)return;orderSignature=sig;
 const disabled=orderBusy||!ready||!!c.cerrado_at;
 const recent=!!last&&Date.parse(last.atencion_finalizada_at||last.creado_at)>Date.now()-14400000, activeOrder=recent&&last.estado!=='entregado'&&!last.atencion_finalizada_at, collecting=!!c.ficha&&!['pendiente','confirmado'].includes(c.ficha.estado),newRequest=!!c.pedido_pendiente||collecting,ficha=newRequest?c.ficha:last?.ficha||c.ficha,modeKey=newRequest?c.modalidad_detectada:recent?last.modalidad:c.modalidad_detectada;
 const orderDisabled=orderBusy||!orderTransport;
 const mode=modeKey==='retiro'?'Retiro':modeKey==='delivery'?'Delivery':null;
 const status=c.cerrado_at?'Finalizada':c.atencion_manual?'Atención manual · bot pausado':c.agente_activo?'Asistente activo':'Asistente apagado';
 const closeDisabled=postventaActiva||orderBusy||!c.ciclo_activo||!!c.cerrado_at||!!c.atencion_pendiente||!!c.pedido_pendiente||orders.some(o=>o.estado!=='entregado'&&!o.atencion_finalizada_at&&Date.parse(o.creado_at)>Date.now()-14400000||o.valoracion==='problema'&&!o.resuelto);
 const menu=node('details',{class:'wai-order-menu',open:orderMenuOpen,ontoggle:e=>{if(e.currentTarget.isConnected)orderMenuOpen=e.currentTarget.open;}});
 // Reset before actions re-render synchronously; the old node's toggle may never fire.
 const cerrarMenu=()=>{orderMenuOpen=false;menu.open=false;};
 const options=node('div',{class:'wai-order-popover'},node('strong',{},'Gestionar conversación'),
   node('span',{class:'order-state'+(c.atencion_manual?' human-mode':'')},status),
   button('Enviar opciones',()=>{cerrarMenu();void attentionAction(c,'enviar');},'btn order-btn',{disabled:disabled||!c.opciones_activas}),
   button('Enviar datos de transferencia',()=>{cerrarMenu();void orderAction(c,'transferencia');},'btn order-btn',{disabled:(c.cerrado_at?orderDisabled||!recent||last?.ficha?.pago!=='transferencia':disabled)||!c.transferencia_configurada}),
   button(c.atencion_manual?'Reactivar asistente':'Tomar atención manual',()=>{cerrarMenu();void attentionAction(c,c.atencion_manual?'asistido':'manual');},'btn order-btn',{disabled:orderBusy||!!c.cerrado_at||!c.agente_activo,title:c.atencion_manual?'Volver a habilitar respuestas automáticas de este chat':'Pausar el asistente solo en este chat'}),
   c.atencion_pendiente?button('Marcar atendido',()=>{cerrarMenu();void attentionAction(c,'atendido');},'btn order-btn',{disabled:orderBusy}):null,
   (c.pedido_pendiente||collecting)?button('Descartar pedido pendiente',async()=>{if(await confirmInPanel('El historial de mensajes se conserva.',{title:'¿Descartar el pedido pendiente?',accept:'Descartar pedido',danger:true})){cerrarMenu();void attentionAction(c,'descartar_pedido');}},'btn order-btn danger',{disabled:orderBusy}):null,
   button('Finalizar chat',async()=>{if(await confirmInPanel('Podrás reabrir el chat manualmente o cuando el cliente vuelva a escribir.',{title:'¿Finalizar esta atención?',accept:'Finalizar chat'})){cerrarMenu();void attentionAction(c,'finalizar');}},'btn order-btn',{disabled:closeDisabled}),
   c.aviso_cierre?node('small',{class:'hint'},c.aviso_cierre==='sin_autorizacion'?'Cierre guardado; no se pudo avisar al cliente (ensayo no autorizado).':c.aviso_cierre==='limite'?'Cierre guardado; no se pudo enviar el aviso por el límite de prueba.':'Aviso de cierre: '+({entregado:'Entregado',aceptado:'Enviado',pendiente:'En cola',reservado:'Enviando',incierto:'No confirmado'}[c.aviso_cierre_estado]||'En cola')):null,
   node('small',{class:'hint'},postventaActiva?'Postventa abierta hasta '+scheduledLabel(c.postventa_hasta)+'.':'La invitación a reseñar abre cuatro horas de postventa. Los reclamos pendientes nunca se cierran automáticamente.'),
   !c.transferencia_configurada?node('small',{class:'hint'},'Transferencia: completá los datos en Ajustes.'):null,
   ready&&!c.imagenes_activas?node('small',{class:'hint'},'Fotos de carta: actualizá el conector privado para enviarlas como imagen.'):null,
   c.archivado&&!reopen?node('small',{class:'hint'},'Historial guardado. Para reabrir, necesitás conexión y una conversación previa.'):null,
   last?.valoracion==='problema'?node('small',{class:'hint'},last.resuelto?'Reclamo atendido':'Reclamo pendiente'):null);
 menu.append(node('summary',{class:'wai-manage','aria-label':'Más opciones de la conversación',title:'Gestionar conversación'},'⋯'),options);
 const info=node('div',{class:'wai-order-info'},node('strong',{},c.pedido_pendiente?(scheduledFuture?'Pedido programado':'Pedido para confirmar'):collecting?'Completando pedido':recent?orderLabels[last.estado]||last.estado:'Atención al cliente'),
   mode&&(c.pedidos_habilitados!==false||recent)?node('span',{class:'order-detected confirmed'},mode):null,
   c.pedido_pendiente&&c.ficha?.programado_para?node('small',{class:'hint'},'Programado · '+scheduledLabel(c.ficha.programado_para)):null,
   !mode&&c.pedido_pendiente?node('small',{class:'hint'},'Esperando modalidad'):null,
   c.pedido_pendiente&&c.pedido_texto?node('small',{class:'wai-order-draft',title:c.pedido_texto},c.pedido_texto):null);
 let next=null;
 if(c.pedidos_habilitados!==false&&(!activeOrder&&!issues.length)&&c.pedido_pendiente===true&&mode&&!c.cerrado_at&&!collecting&&(!c.ficha||c.ficha.estado==='pendiente')){
   next=button(scheduledFuture?'Disponible al abrir':'Recibido y en preparación',()=>void orderAction(c,'aceptar'),'btn primary order-btn order-main',{disabled:disabled||scheduledFuture});
 }else if(!newRequest&&recent&&last?.estado==='preparacion'){
   next=button(last.modalidad==='retiro'?'Listo para retirar':'En camino',()=>void orderAction(c,'listo',last),'btn order-btn order-main',{disabled:orderDisabled});
 }else if(!newRequest&&recent&&['listo','en_camino'].includes(last?.estado)){
   next=button('Finalizar pedido',()=>void orderAction(c,'entregar',last),'btn order-btn order-main',{disabled:orderBusy,title:'Lo pasa a finalizado. No se envía aviso al cliente.'});
 }
 const transferSelected=ficha?.pago==='transferencia'&&(newRequest||recent);
 const transfer=transferSelected?button('Enviar datos de transferencia',()=>void orderAction(c,'transferencia'),'btn order-btn wai-transfer-direct',{disabled:orderDisabled||!c.transferencia_configurada,title:c.transferencia_configurada?'Enviar el alias y titular de este local':'Completá los datos en Ajustes'}):null;
 const canal=button(canalLabel(c)||'📢 Enviar canal',()=>void inviteCanal(c),'btn order-btn wai-canal-direct',{disabled:disabled||!canalReady()||claimed||pendingUnknown.has(c.id)||canalPending.has(c.id)||!!canalLabel(c),title:canalLabel(c)||(publicidadMode()==='publicidad'?'Envío manual del canal desactivado en Ajustes':!canalReady()?'Este local todavía no tiene un canal configurado':canalPending.has(c.id)?'Invitación sin confirmar; verificá el chat':'Enviar la invitación al canal de este local')});
 const pubLabel=publicidadLabel(c),pubEstado=publicidadEstado(c);
 const pubReason=publicidadBlockedReason(c),pubReopen=!!(c.archivado||c.cerrado_at)&&reopen&&publicidadReady()&&!pubLabel&&!pendingUnknown.has(c.id)&&!publicidadPending.has(c.id);
 const publicidad=button(pubLabel||(pubReopen?'📣 Publicidad · Reabrir':'📣 Publicidad'),()=>pubReopen?void attentionAction(c,'reabrir'):void sendPublicidad(c),'btn order-btn wai-canal-direct wai-publicidad-direct'+(pubEstado==='enviada'?' wai-publicidad-enviada':''),{disabled:orderBusy||claimed||(!pubReopen&&!!pubReason),title:pubReason||'Enviar publicidad guardada a este cliente'});
 const retira=puedeOperarChat()?button('Aviso Retira',()=>void sendRetira(c),'btn order-btn',{disabled:!canSendRetira(c),title:'Enviar aviso de retiro de este local'}):null;
 const reopenButton=(c.archivado||c.cerrado_at)?button('Reabrir chat',()=>void attentionAction(c,'reabrir'),'btn primary order-btn',{disabled:orderBusy||!reopen||claimed||pendingUnknown.has(c.id),title:reopen?'Iniciar una atención nueva sin enviar mensajes':'Esperá una conexión y un mensaje previo autorizado'}):null;
 const panel=node('div',{class:'wai-order-strip'+(c.pedido_pendiente&&!activeOrder?' wai-order-alert':'')},info,ficha?privateOrderSheet(c,ficha):null,transfer,canal,publicidad,retira,reopenButton,next,menu);
 const content=[panel];
 if(!pubLabel&&pubReason)content.push(node('small',{class:'hint'},'Publicidad: '+pubReason));
 if(c.alerta_sync&&c.alerta_sync_at)content.unshift(node('div',{class:'order-complaint compact'},node('strong',{},'⚠ Incidencia de sincronización · '+time(c.alerta_sync_at)),node('small',{},c.alerta_sync.startsWith('voto_')?'Una selección no se confirmó. Pedile al cliente que escriba su respuesta.':(c.alerta_sync==='foto_descarga_fallida'?'La foto no se pudo preparar; no llegó a WhatsApp.':c.alerta_sync==='foto_transporte_incierto'?'WhatsApp no confirmó la foto. No se reenvía automáticamente.':c.alerta_sync==='foto_sesion_no_vigente'?'La sesión cambió antes del envío de la foto.':'Revisá la conexión y los mensajes recibidos.')),button('Marcar revisado',()=>void attentionAction(c,'sync_revisado'),'btn order-btn',{disabled:orderBusy})));
 if(c.cerrado_at&&c.aviso_cierre)content.unshift(node('div',{class:'wai-close-status'},c.aviso_cierre==='sin_autorizacion'?'⚠ Chat cerrado. No se pudo avisar al cliente: ensayo vencido o sin autorización.':c.aviso_cierre==='limite'?'⚠ Chat cerrado. Se alcanzó el límite de envíos.':'Aviso de cierre: '+({entregado:'entregado',aceptado:'enviado',pendiente:'en cola',reservado:'enviando',incierto:'sin confirmación'}[c.aviso_cierre_estado]||'en cola')));
 for(const issue of issues){
  content.unshift(node('div',{class:'order-complaint compact'},node('strong',{},'⚠ Problema con el pedido'),issue.detalle?node('p',{},issue.detalle):null,node('div',{class:'order-actions'},issue.tiene_foto?button('Ver foto',()=>void showOrderPhoto(c,issue),'btn order-btn'):null,button('Resolver reclamo',async()=>{if(await confirmInPanel('¿El reclamo ya fue atendido?',{accept:'Resolver reclamo'}))void orderAction(c,'resolver',issue);},'btn order-btn',{disabled:orderBusy}))));
 }
 orderHost.replaceChildren(...content);
}
// Historical rows may share a transaction timestamp. Keep the server's order
// for distinct timestamps and show the customer's message before tied replies.
function orderedMessages(messages){
 return [...messages].sort((a,b)=>a.fecha===b.fecha?Number(a.direccion!=='entrada')-Number(b.direccion!=='entrada'):0);
}
function renderThread(force=false){
 const c=chats.find(x=>x.id===selected);
 if(panelDiagnostic){
  compose.hidden=true;orderHost.hidden=true;messageActionHost.replaceChildren();historyNotice.hidden=true;
  if(!c){head.replaceChildren(node('strong',{},'Historial de texto'));thread.replaceChildren(empty('Lectura manual','Seleccioná una conversación de los mensajes recientes.'));return;}
  head.replaceChildren(button('‹',()=>selection(null),'icon-btn back-mobile',{'aria-label':'Volver a chats'}),node('strong',{},displayName(c)));
  thread.replaceChildren(...c.mensajes.map(m=>node('div',{class:'message '+(m.direccion==='entrada'?'in':'out')},node('p',{},m.texto),node('small',{},time(m.fecha)))));
  return;
 }
 if((typeof summaryMode!=='undefined'&&summaryMode)&&selected&&(!summaryDetailReady||!c)){if(orderHost)orderHost.hidden=true;if(orderStatus)orderStatus.hidden=true;historyNotice.hidden=true;compose.hidden=true;messageActionHost.replaceChildren();head.replaceChildren(button('‹',()=>selection(null),'icon-btn back-mobile',{'aria-label':'Volver a chats'}),node('strong',{},'Conversación'));thread.replaceChildren(empty(summaryDetailError?'No se pudo consultar':'Cargando conversación',summaryDetailError?'Reintentá la lectura dirigida. No se habilitan envíos sin historial verificado.':'Consultando sólo este historial.'),summaryDetailError?button('Reintentar chat',()=>void loadSummaryDetail(selected),'btn'):node('span',{}));return;}
 if(!c){cancelMessageAction();if(orderHost)orderHost.hidden=true;if(orderStatus)orderStatus.hidden=true;if(historyNotice)historyNotice.hidden=true;selected=null;shell.classList.remove('selected');head.replaceChildren(node('strong',{},'Atención por WhatsApp'));thread.replaceChildren(empty('Tu espacio de atención','Seleccioná una conversación o vinculá el WhatsApp del local. Los clientes siguen escribiendo desde su WhatsApp.'));compose.hidden=true;return;}
 renderOrder(c);
 const saved=historyLabel(c);if(historyNotice){historyNotice.hidden=!saved;if(historyNotice.textContent!==saved)historyNotice.textContent=saved;}
 const sig=JSON.stringify([c.mensajes,c.alias,c.nombre_agenda,c.cliente,c.archivado,c.conexion_activa,c.vence_at,c.ciclos,c.cerrado_at,c.postventa_hasta,Date.parse(c.postventa_hasta||'')>Date.now()]);
 if(force||sig!==lastThreadSignature){
   const nearBottom=thread.scrollHeight-thread.scrollTop-thread.clientHeight<100;lastThreadSignature=sig;
   head.replaceChildren(button('‹',()=>selection(null),'icon-btn back-mobile',{'aria-label':'Volver a chats'}),node('span',{class:'avatar'},'WA'),node('div',{class:'contact-heading'},node('strong',{},displayName(c)),node('small',{},(displayName(c)!==c.cliente?c.cliente+' · ':'')+(c.alias?'Alias de WAI'+(c.nombre_agenda?' · Agenda: '+c.nombre_agenda:''):c.nombre_agenda?'Nombre sincronizado de WhatsApp':'Contacto de ensayo')+(c.vence_at?(rows.some(r=>r.id===c.linea&&r.recepcion_prueba)?' · recepción de prueba':' · ensayo hasta '+time(c.vence_at)):' · historial'))),button(c.alias?'Editar alias':'Asignar alias',()=>openAlias(c),'btn alias-btn',{'aria-label':c.alias?'Editar alias del contacto':'Asignar alias al contacto'}),(typeof summaryMode!=='undefined'&&summaryMode)?button('Actualizar chat',()=>void loadSummaryDetail(c.id),'btn',{'aria-label':'Actualizar chat'}):null);
   const elements=[];let cycle=null;
   for(const m of c.mensajes||[]){
    if(m.ciclo_id&&m.ciclo_id!==cycle){cycle=m.ciclo_id;const info=(c.ciclos||[]).find(x=>x.id===cycle);elements.push(node('div',{class:'cycle-divider'},'Nueva atención'+(info?' · '+messageTime(info.inicio_at):'')));}
    elements.push(renderMessage(c,m));
   }
   if(c.cerrado_at)elements.push(node('div',{class:'cycle-divider'},'Atención finalizada · '+messageTime(c.cerrado_at)));
   thread.replaceChildren(...(elements.length?elements:[empty('Esperando mensaje','El contacto de prueba debe escribir primero desde WhatsApp.')]));
   if(force||nearBottom)thread.scrollTop=thread.scrollHeight;
 }
 compose.hidden=false;updateComposer();
}
function updateComposer(){const c=chats.find(x=>x.id===selected);const ready=(!(typeof summaryMode!=='undefined'&&summaryMode)||summaryDetailReady)&&c?.puede_responder===true&&rows.some(r=>r.id===c.linea&&r.estado==='conectado'&&(!(typeof summaryMode!=='undefined'&&summaryMode)||summarySignalDeadline.get(r.id)>Date.now()))&&Date.parse(c.vence_at)>Date.now();const unknown=pendingUnknown.get(selected);textarea.placeholder=c&&(c.cerrado_at||c.archivado)?(canReopenConversation(c)?'Tocá Reabrir chat para escribirle':'Historial guardado · esperando conexión o mensaje'):c&&c.conexion_activa===false?'Historial guardado · esperando conexión':'Escribí un mensaje';textarea.disabled=!ready||claimed||!!unknown;send.disabled=!ready||claimed||!!unknown||!textarea.value.trim();}
async function respond(){
 const id=selected,txt=textarea.value.trim();
 if(claimed||!id||!txt||send.disabled)return;
 claimed=true;updateComposer();const event=crypto.randomUUID();const mine=generation;
 try{await rpc('wai_bandeja',{p_sucursal:sessionLocal.id,p_accion:'responder',p_piloto:id,p_texto:txt,p_evento:event});if(mine!==generation)return;drafts.delete(id);if(selected===id)textarea.value='';if(await refreshScopedChat('hilo',id)===null&&mine===generation&&selected===id)orderMessage('Mensaje registrado. No se pudo actualizar el chat todavía.');}
 catch{if(mine===generation){pendingUnknown.set(id,event);connectionNotice('notice bad','No se confirmó la respuesta. El envío queda bloqueado hasta que se verifique en la bandeja.');}}
 finally{claimed=false;if(!destroyed)updateComposer();}
}
// Consultar señal no reinicia ni revoca el vínculo y nunca solicita otro QR.
function connectionRefreshTools(){
 return node('span',{class:'wai-connection-refresh'},button(connectionManualBusy?'Actualizando conexión…':'Actualizar conexión',()=>void manualConnectionRefresh(),'btn',{'data-refresh-wai-connection':'',disabled:connectionManualBusy||connectionBusy}),connectionFeedback?node('small',{class:'hint',role:'status'},connectionFeedback):null);
}
function paintConnectionRefresh(){
 if(!connectionRefreshHost?.isConnected)return;
 const sig=JSON.stringify([connectionManualBusy,connectionBusy,connectionFeedback]);
 if(connectionRefreshHost.dataset.sig===sig)return;
 connectionRefreshHost.dataset.sig=sig;connectionRefreshHost.replaceChildren(connectionRefreshTools());
}
async function manualConnectionRefresh(){
 if(connectionManualBusy||connectionBusy||destroyed||!sessionLocal)return;
 const mine=generation;connectionManualBusy=true;connectionFeedback='';
 showNotice(connectionReadError||!connectionKnown||boardError);paintConnectionRefresh();
 const ok=await refreshConnection(true);
 if(mine!==generation||destroyed)return;
 connectionManualBusy=false;connectionFeedback=ok?'Estado consultado · '+time(Date.now()):((typeof summaryMode!=='undefined'&&summaryMode)?'No se pudo consultar. Volvé a actualizar.':'No se pudo consultar. Reintentando automáticamente.');
 showNotice(connectionReadError||!connectionKnown||boardError);paintConnectionRefresh();
}
function connectionNotice(cls,message,live=false,warningId=null){
 const sig=JSON.stringify([cls,message,live,warningId,connectionManualBusy,connectionBusy,connectionFeedback]);
 if(notice.dataset.connectionSig===sig&&notice.querySelector('[data-refresh-wai-connection]'))return;
 notice.dataset.connectionSig=sig;notice.className=cls;
 notice.replaceChildren(...(live?[node('span',{class:'status-dot'}),node('strong',{},message)]:[node('span',{},message)]),...(warningId?[button('Revisar conversación',()=>selection(warningId),'btn',{'data-review-wai-sync':'','aria-label':'Revisar conversación con incidencia'})]:[]),connectionRefreshTools());
}
function showNotice(error){
 if(error){connectionNotice('notice bad',boardError&&connectionKnown&&!connectionReadError?'No se pudo actualizar la bandeja. La vinculación de WhatsApp se comprueba por separado. '+(rows.some(r=>r.habilitada&&r.estado==='conectado'&&r.wa_verificada_at)?'WhatsApp vinculado y verificado. ':'WhatsApp sin señal verificada. ')+'No se pueden enviar respuestas desde este panel.':'Sin acceso o sin señal verificable. No se pueden enviar respuestas.');return;}
 if(selected&&pendingUnknown.has(selected)){connectionNotice('notice bad','Verificando una respuesta incierta. No la repitas hasta comprobar el estado.');return;}
 const disconnected=rows.filter(r=>r.habilitada&&r.estado!=='conectado');
 if(disconnected.length){if((typeof summaryMode!=='undefined'&&summaryMode)&&drawerKind!=='conexion'){connectionNotice('notice bad','La señal comprobada de WhatsApp venció o todavía no está disponible. Tocá Actualizar conexión para volver a consultarla. No se reinicia ni vincula el motor.');return;}const waiting=disconnected.some(r=>['qr','reconectando','verificando'].includes(r.estado));connectionNotice('notice bad','⚠ WhatsApp sin señal verificada en '+disconnected.length+' número(s). '+(waiting?'Si ya escaneaste el QR, esperá la confirmación automática. No vuelvas a escanear mientras se confirma.':'Revisá Vincular; pueden quedar mensajes o selecciones sin sincronizar.'));return;}
 const live=rows.filter(r=>r.habilitada&&r.estado==='conectado').length;
 const warnings=((typeof summaryMode!=='undefined'&&summaryMode)?(summaryData?.incidencias?.ultima?[{id:summaryData.incidencias.ultima.hilo,alerta_sync:summaryData.incidencias.ultima.estado,alerta_sync_at:summaryData.incidencias.ultima.fecha}]:[]):chats).filter(c=>c.alerta_sync&&c.alerta_sync_at).sort((a,b)=>Date.parse(b.alerta_sync_at)-Date.parse(a.alerta_sync_at));
 const warning=warnings[0];
 if(warning){
  const when=new Date(warning.alerta_sync_at).toLocaleDateString('es-AR',{day:'2-digit',month:'2-digit'})+' '+time(warning.alerta_sync_at);
  const status=live?'WhatsApp conectado · ':'WhatsApp sin señal comprobada · ';
  connectionNotice(live?'notice':'notice bad',status+'Incidencia de sincronización pendiente de revisar ('+warnings.length+'). Última incidencia: '+when+'. '+(warning.alerta_sync.startsWith('voto_')?'Una selección de WhatsApp no pudo registrarse. Pedile al cliente que escriba su respuesta.':'Revisá la conversación afectada; una incidencia registrada no significa que WhatsApp esté desconectado ahora.'),false,warning.id);return;
 }
 const label=live?live+' número(s) con señal de WhatsApp comprobada':rows.length?rows.map(r=>labels[r.estado]||'Estado no verificado').join(' · '):'Sin número autorizado';
 connectionNotice('notice'+(live?' good':''),label+' · '+(portal.piloto_disponible?(trialEnvironment()?'Bandeja de prueba · atención asistida y manual':'Atención asistida y manual'):'Mensajería todavía no habilitada'),!!live);
}
// The QR is a control-plane read, not an inbox read. An expensive or failed inbox
// must never block the next WhatsApp confirmation or erase a verified connection.
function refreshConnection(fresh=false){
 if((typeof summaryMode!=='undefined'&&summaryMode)&&drawerKind!=='conexion')return refreshSummarySignal();
 if(destroyed||!sessionLocal||connectionBusy)return Promise.resolve(false);
 const mine=generation,id=sessionLocal.id;
 if(connectionPoll?.mine===mine&&connectionPoll.epoch===connectionEpoch&&!fresh)return connectionPoll.promise;
 // La consulta manual sustituye una lectura anterior (nunca una orden de vinculación).
 if(connectionPoll){connectionPoll.controller.abort();connectionPoll=null;connectionEpoch++;}
 const epoch=connectionEpoch,controller=new AbortController();
 const request={mine,epoch,controller,promise:null};connectionPoll=request;
 const previous=JSON.stringify([connectionKnown,connectionReadError,rows]);
 const stateBefore=JSON.stringify(rows.map(r=>[r.id,r.estado,r.habilitada,r.recepcion_prueba]));
 const current=()=>mine===generation&&!destroyed&&epoch===connectionEpoch&&!connectionBusy;
 request.promise=(async()=>{let timer;try{
  const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(Error('Tiempo de consulta vencido'));},6000);});
  const value=await Promise.race([rpc('wai_conexiones',{p_sucursal:id},controller.signal),timeout]);
  if(!current())return false;
  if(!Array.isArray(value))throw Error('Estado de vinculación inválido');
  if(globalPause&&value.some(r=>r?.piloto_pausado===true)){
   pilotClosed=true;destroyed=true;clearInterval(navigatorTimer);sb.auth.stopAutoRefresh?.();
   access('GESTLOK WAI en pausa','Piloto detenido para proteger el consumo. Tus datos y vinculaciones se conservan.',node('a',{href:'/'},'Volver a GESTLOK'));return false;
  }
  rows=value;connectionKnown=true;connectionReadError=false;
  if(typeof panelHardPaused==='function'&&panelHardPaused()){showPausedPanel();return false;}
  if(typeof autoEnrollLocalPC==='function'&&typeof portal!=='undefined'&&portal?.piloto_disponible===true)autoEnrollLocalPC();
  if(connectionFeedback.startsWith('No se pudo'))connectionFeedback='';return true;
 }catch{
  if(current()){rows=[];connectionKnown=false;connectionReadError=true;}return false;
 }finally{
  clearTimeout(timer);
  if(connectionPoll===request)connectionPoll=null;
  if(current()){
   if(previous!==JSON.stringify([connectionKnown,connectionReadError,rows])){
    if(drawerKind==='conexion')renderConnection();
    showNotice(connectionReadError||!connectionKnown||boardError);paintConnectionRefresh();
   }
   if(stateBefore!==JSON.stringify(rows.map(r=>[r.id,r.estado,r.habilitada,r.recepcion_prueba]))){
    renderOrderBoard();if(!boardOpen&&selected)renderThread();
   }
   updateComposer();
  }
 }})();return request.promise;
}
// Volver desde WhatsApp o reabrir la pestaña confirma sin esperar el próximo intervalo.
// Las reentradas se deduplican; nunca reanudan un motor detenido.
let lastPanelReturn=0;
function refreshOnReturn(visibility=false){if((typeof summaryMode!=='undefined'&&summaryMode)&&sessionLocal&&!destroyed&&!document.hidden)expireSummarySignal();if(!sessionLocal||destroyed||document.hidden||drawerKind==='nuevo_chat'||scopedRefreshes.size||panelDiagnostic||panelHardPaused()||(!visibility&&Date.now()-lastPanelReturn<15000))return;lastPanelReturn=Date.now();if((typeof summaryMode!=='undefined'&&summaryMode)){if(boardOpen||summaryCursor||summaryHistory||search?.value.trim()||summaryStale)return;if(Date.now()-lastInboxRequest<summaryPollDelay(Date.now(),!!selected,lastInboxChange))return;}void refresh();}
window.addEventListener('focus',()=>refreshOnReturn(false));
// Mantener la atención activa rápida y bajar las consultas completas cuando no hay cambios.
function inboxPollDelay(now,visible){
 return visible?(pendingUnknown.size?1500:now-lastInboxChange<30000?3000:15000):30000;
}
// Pausa explícita (no confundir línea sin señal con servicio suspendido).
function isExplicitPanelPause(portalState,known,lineStates){return portalState?.piloto_disponible===false||(known&&lineStates.length>0&&lineStates.every(r=>r.piloto_pausado===true||r.habilitada===false||r.estado==='pausado'));}
function panelHardPaused(){return panelDiagnostic||(!trialEnvironment()&&isExplicitPanelPause(portal,connectionKnown,rows));}
function showPausedPanel(){
 clearInterval(navigatorTimer);sb.auth.stopAutoRefresh?.();
 if(portal?.piloto_disponible===false||rows.some(r=>r.piloto_pausado===true)||(rows.length>0&&rows.every(r=>r.estado==='pausado'))){
  destroyed=true;access('GESTLOK WAI en pausa','WhatsApp pausado. No se consulta la bandeja ni se sincroniza. Volvé a ingresar sólo después de reanudar el servicio.',node('a',{href:'/'},'Volver a GESTLOK'));return;
 }
 // Línea deshabilitada: conservar herramientas y descarga de instalación bajo acción manual,
 // sin sondeo, bandeja ni enrolamiento hasta reabrir el panel tras reanudación.
 if(notice)notice.replaceChildren(node('strong',{},'Sin línea habilitada. Sin sincronización ni sondeo automático. Reingresá después de reanudar.'));
}
function operatorPollPlan(now,visible,alerts,drawer,lineStates,known,paused,normalInbox,uncertain){
 if(paused||(!visible&&!alerts))return {connection:null,inbox:null};
 // A draft is not a reason to poll the entire inbox. Explicit alerts retain slow checks.
 if(drawer==='nuevo_chat')return alerts?{connection:60000,inbox:30000}:{connection:null,inbox:null};
 const pairing=visible&&(drawer==='conexion'||lineStates.some(r=>r.habilitada===true&&['qr','reconectando','verificando','qr_vencido'].includes(r.estado)));
 const live=lineStates.some(r=>r.habilitada!==false&&r.estado==='conectado');
 if(pairing)return {connection:1000,inbox:live?normalInbox:null};
 if(!known||!live)return {connection:visible?30000:60000,inbox:uncertain?normalInbox:visible?60000:null};
 return {connection:visible?15000:60000,inbox:visible?normalInbox:30000};
}
let diagnosticCursor=null,diagnosticExpiryTimer=null;
function endPanelDiagnostic(){
 if(!panelDiagnostic||destroyed)return;
 if(diagnosticExpiryTimer!==null){clearTimeout(diagnosticExpiryTimer);diagnosticExpiryTimer=null;}
 sb.auth.stopAutoRefresh?.();clearPrivate();
 access('Diagnóstico WAI cerrado','La ventana de prueba finalizó. WhatsApp permanece suspendido.',node('a',{href:'/'},'Volver a GESTLOK'));
}
async function refreshDiagnosticHistory(append=false){
 if(!panelDiagnostic||!sessionLocal||destroyed||running||(append&&!diagnosticCursor))return;
 if(!diagnosticWindowActive()){endPanelDiagnostic();return;}
 running=true;const mine=generation,local=sessionLocal.id,c=append?diagnosticCursor:null;
 try{
  const data=await rpc('wai_historial_munro_lectura',{p_sucursal:local,p_antes:c?.fecha??null,p_antes_id:c?.id??null,p_limite:25});
  if(mine!==generation||destroyed)return;
  if(!diagnosticWindowActive()){endPanelDiagnostic();return;}
  if(!Array.isArray(data))throw Error('Historial no disponible');
  const byClient=new Map(append?chats.map(chat=>[chat.id,chat]):[]);
  for(const m of data){
   const key=m.hilo;if(!key)continue;if(!byClient.has(key))byClient.set(key,{id:key,cliente:m.cliente,conexion_activa:false,mensajes:[]});
   const chat=byClient.get(key);if(!chat.mensajes.some(old=>old.id===m.id))chat.mensajes.push({...m,leido:true});
   chat.mensajes.sort((a,b)=>String(a.fecha).localeCompare(String(b.fecha)));
  }
  chats=[...byClient.values()];diagnosticCursor=data.length===25?data.at(-1):null;
  renderList();renderThread(true);
  notice.replaceChildren(node('strong',{},'WhatsApp suspendido · historial manual · '+data.length+' mensajes consultados'));
 }catch(e){if(mine===generation&&!destroyed){if(e?.waiRejected||!diagnosticWindowActive())endPanelDiagnostic();else notice.replaceChildren(node('strong',{},'No se pudo consultar el historial. No hay reintento automático.'));}}
 finally{if(mine===generation)running=false;}
}
// An explicit action reads its conversation only. Never fallback to full inbox.
function refreshScopedChat(accion,value){
 if(destroyed||!sessionLocal||panelHardPaused()||!['hilo','contacto'].includes(accion)||!value)return Promise.resolve(null);
 const mine=generation,local=sessionLocal.id,key=mine+':'+accion+':'+value;
 if(scopedRefreshes.has(key))return scopedRefreshes.get(key);
 const alive=()=>mine===generation&&!destroyed&&sessionLocal?.id===local&&!panelHardPaused();
 const task=(async()=>{try{
  // An already-started global read may finish first; this function never starts one.
  if(refreshPromise)await refreshPromise;
  if(!alive())return null;
  const args={p_sucursal:local,p_accion:accion,...(accion==='hilo'?{p_piloto:value}:{p_texto:value})};
  const data=await rpc('wai_bandeja',args);
  if(!alive()||!Array.isArray(data?.chats)||data.chats.some(c=>!c?.id||!Array.isArray(c.mensajes??[])||(accion==='hilo'?c.id!==value:![c.numero,c.cliente].some(v=>newChatContactDigits(v)===newChatContactDigits(value)))))return null;
  if(accion==='hilo'&&data.chats.length>1)return null;
  const fresh=data.chats.map(c=>({...c,mensajes:orderedMessages(c.mensajes||[])}));
  lastInboxRequest=Date.now(); // Do not immediately duplicate the just-completed explicit read.
  for(const c of fresh){
   const pos=chats.findIndex(x=>x.id===c.id);
   if(pos>=0)chats[pos]=c;else chats.unshift(c);
   const seen=event=>event&&c.mensajes.some(m=>m.evento===event);
   if(seen(canalPending.get(c.id))){canalPending.delete(c.id);if(selected===c.id)orderMessage('Invitación registrada. Verificá el envío en el chat.');}
   if(seen(publicidadPending.get(c.id))){publicidadPending.delete(c.id);if(selected===c.id)orderMessage('Publicidad registrada. Verificá el envío en el chat.');}
   if(seen(pendingUnknown.get(c.id))){pendingUnknown.delete(c.id);drafts.delete(c.id);if(selected===c.id)textarea.value='';}
  }
  if((typeof summaryMode!=='undefined'&&summaryMode)){if(selected&&fresh.some(c=>c.id===selected)){summaryDetailReady=true;summaryDetailError=false;}chats=chats.filter(c=>c.id===selected||fresh.some(f=>f.id===c.id)).slice(0,2);summaryEtag=null;renderList();}
  const sig=JSON.stringify(chats);if(lastSignature!==sig){lastInboxChange=Date.now();lastSignature=sig;renderList();}
  if(!(typeof summaryMode!=='undefined'&&summaryMode)){updateOrderAlerts();renderOrderBoard();}
  if(!boardOpen){renderThread();void markVisibleRead();}
  return fresh;
 }catch{return null;}
 })();
 scopedRefreshes.set(key,task);void task.finally(()=>{if(scopedRefreshes.get(key)===task)scopedRefreshes.delete(key);});
 return task;
}
// Lista resumida opt-in: el histórico permanece en el RPC dirigido y en memoria del hilo activo.
function buildSummaryControls(){
 const actions=node('div',{class:'wai-subtabs',role:'group','aria-label':'Vistas de conversaciones'},
 button('Activas',()=>void changeSummaryView('activas'),'btn',{'data-summary-view':'activas','aria-pressed':'true'}),
 button('Sin leer',()=>void changeSummaryView('sin_leer'),'btn',{'data-summary-view':'sin_leer','aria-pressed':'false'}),
 button('Urgentes',()=>void changeSummaryView('urgentes'),'btn',{'data-summary-view':'urgentes','aria-pressed':'false'}));
 const history=button('Buscar también en mensajes',()=>{if(search.value.trim().length>=3){clearTimeout(summaryTimer);summaryHistory=true;void resetSummary();}},'btn',{'data-summary-history':'1','aria-label':'Buscar también en mensajes'});
 summaryPrev=button('Página anterior',()=>void stepSummary(false),'btn',{disabled:true});
 summaryNext=button('Página siguiente',()=>void stepSummary(true),'btn',{disabled:true});
 summaryStatus=node('p',{class:'hint',role:'status','aria-live':'polite'},'Cargando conversaciones…');
 return summaryControls=node('section',{'aria-label':'Filtros y páginas'},actions,node('div',{class:'wai-subtabs'},history,button('Actualizar bandeja',()=>void resetSummary(),'btn'),summaryPrev,summaryNext),summaryStatus);
}
function renderSummaryControls(){
 if(!summaryControls||!summaryStatus)return;
 for(const b of summaryControls.querySelectorAll('[data-summary-view]'))b.setAttribute('aria-pressed',String(b.dataset.summaryView===summaryView));
 const h=summaryControls.querySelector('[data-summary-history]');h.disabled=search.value.trim().length<3;h.setAttribute('aria-pressed',String(summaryHistory));
 summaryPrev.disabled=running||summaryStale||!summaryPrevious.length;
 summaryNext.disabled=running||summaryStale||!summaryData?.siguiente;
 const page=summaryPrevious.length+1;
 summaryStatus.textContent=summaryReadError?'No se pudo actualizar. Datos anteriores; tocá Actualizar bandeja.':summaryStale?'La bandeja cambió o está consultando. Actualizá para continuar.':summaryData?'Página '+page+' · '+summaryRows.length+' de '+summaryData.total_vista+' conversaciones'+(summaryHistory?' · búsqueda histórica manual':''):'Cargando conversaciones…';
 if(humanAlertHost&&summaryData){
  const u=summaryData.urgencias||{},n=(u.reclamos||0)+(u.pedidos||0)+(u.humanos||0);
  const label='Reclamos: '+(u.reclamos||0)+' · Pedidos: '+(u.pedidos||0)+' · Atención humana: '+(u.humanos||0)+(summaryStale?' (sin actualizar)':'');
  humanAlertHost.hidden=!n;if(humanAlertHost.dataset.summaryLabel!==label){humanAlertHost.dataset.summaryLabel=label;humanAlertHost.replaceChildren(node('strong',{},label),button('Ver urgentes',()=>void changeSummaryView('urgentes'),'btn'));}
 }
 if(orderBoardButton&&summaryData)orderBoardButton.hidden=summaryData.modo_ligero!==false||summaryData.listado_pedidos_habilitado!==true;
}
async function changeSummaryView(v){
 summaryView=v;showArchived=v==='archivadas';summaryHistory=false;search.value='';return resetSummary();
}
async function resetSummary(){
 clearTimeout(summaryTimer);summaryCursor=null;summaryPrevious=[];summaryEtag=null;summaryEpoch++;summaryStale=true;summaryReadError=false;if(typeof list!=='undefined'&&list)list.scrollTop=0;renderSummaryControls();
 return refreshSummary(false,true);
}
async function stepSummary(next){
 if(running||summaryStale||!summaryData)return;
 const current=summaryCursor;
 if(next){
  if(!summaryData.siguiente)return;
  summaryPrevious.push(current);summaryCursor={snapshot:summaryData.snapshot,cursor:summaryData.siguiente,rev:summaryData.revision_orden};
 }else{
  if(!summaryPrevious.length)return;
  summaryCursor=summaryPrevious.pop();
 }
 summaryEpoch++;summaryEtag=null;summaryStale=true;if(typeof list!=='undefined'&&list)list.scrollTop=0;return refreshSummary(false,true);
}
async function loadSummaryDetail(id,refreshSignal=true){
 if(!id||!(typeof summaryMode!=='undefined'&&summaryMode)||selected!==id)return;
 if(refreshSignal&&!rows.some(r=>summarySignalDeadline.get(r.id)>Date.now())&&drawerKind!=='conexion')await refreshSummarySignal();
 if(selected!==id||destroyed)return;
 const result=await refreshScopedChat('hilo',id);
 if(selected!==id||destroyed)return result;
 summaryDetailReady=!!result?.some(c=>c.id===id);summaryDetailError=!summaryDetailReady;
 if(!summaryDetailReady){renderThread(true);return result;}
 renderThread();void markVisibleRead();return result;
}
// No separate status polling on observer PCs. Verification expires locally without an RPC.
function summaryPollDelay(now,active,lastChange){return active||now-lastChange<60000?30000:60000;}
function signalInvalid(){
 rows=[];summarySignalDeadline.clear();connectionKnown=false;connectionReadError=true;
 showNotice(true);if(selected&&!boardOpen)renderThread();updateComposer();
}
function applySummarySignal(b,elapsed=0,epoch=summarySignalEpoch){
 if(b?.piloto_pausado===true){rows=[{piloto_pausado:true}];connectionKnown=true;connectionReadError=false;showPausedPanel();return false;}
 if(epoch!==summarySignalEpoch||drawerKind==='conexion')return true;
 if(!Array.isArray(b?.conexion)||b.conexion.some(r=>!r?.id||typeof r.habilitada!=='boolean'||typeof r.estado!=='string'||'qr' in r||'numero' in r||'clave' in r))throw Error('Señal inválida');
 const before=JSON.stringify(rows.map(r=>[r.id,r.estado,r.habilitada,r.recepcion_prueba]));
 summarySignalDeadline.clear();
 rows=b.conexion.map(r=>{
  const validity=Math.max(0,Math.min(30000,Number(r.vigencia_ms)||0)-Math.max(0,elapsed));
  if(r.estado==='conectado'&&validity>0)summarySignalDeadline.set(r.id,Date.now()+validity);
  // Never cache extra properties from a future server response.
  return {id:r.id,estado:r.estado==='conectado'&&validity<=0?'verificando':r.estado,habilitada:r.habilitada,recepcion_prueba:r.recepcion_prueba===true,senal_at:r.senal_at,wa_verificada_at:r.wa_verificada_at};
 });
 connectionKnown=true;connectionReadError=false;const after=JSON.stringify(rows.map(r=>[r.id,r.estado,r.habilitada,r.recepcion_prueba]));
 if(before!==after&&selected&&!boardOpen)renderThread();showNotice(false);updateComposer();return true;
}
function expireSummarySignal(){
 if(drawerKind==='conexion'||!summarySignalDeadline.size)return;
 let changed=false;const now=Date.now();
 for(const r of rows)if(r.estado==='conectado'&&(!summarySignalDeadline.has(r.id)||summarySignalDeadline.get(r.id)<=now)){r.estado='verificando';summarySignalDeadline.delete(r.id);changed=true;}
 if(changed){showNotice(false);if(selected&&!boardOpen)renderThread();updateComposer();}
}
async function refreshSummarySignal(){
 if(destroyed||!sessionLocal||panelHardPaused())return false;
 if(summarySignalPromise)return summarySignalPromise;
 const mine=generation,id=sessionLocal.id,started=Date.now(),epoch=++summarySignalEpoch;
 const task=(async()=>{try{
  const b=await rpc('wai_bandeja_resumen',{p_sucursal:id,p_solo_senal:true});
  if(mine!==generation||destroyed)return false;
  return applySummarySignal(b,Date.now()-started,epoch);
 }catch{if(mine===generation&&!destroyed&&epoch===summarySignalEpoch)signalInvalid();return false;}
 finally{if(mine===generation)summarySignalPromise=null;}})();
 summarySignalPromise=task;return task;
}
async function refreshSummary(withConnection=true,explicit=false){
 if(destroyed||!sessionLocal||panelHardPaused()||boardOpen)return false;
 const epoch=summaryEpoch;
 if(running){if(!explicit)return false;await refreshPromise;if(epoch!==summaryEpoch||destroyed||running)return false;}
 running=true;lastInboxRequest=Date.now();const mine=generation,id=sessionLocal.id,active=selected;
 const cursor=summaryCursor,query=search?.value.trim()||'',view=summaryView,history=summaryHistory;
 const markerBefore=summaryMarkerOwner===active?summaryMarker:null;
 let refreshDetail=false;
 const task=(async()=>{try{
  if(mine!==generation||epoch!==summaryEpoch||destroyed||panelHardPaused())return false;
  const args={p_sucursal:id,p_vista:view,p_busqueda:query,p_buscar_mensajes:history,p_limite:25,p_snapshot:cursor?.snapshot||null,p_cursor:cursor?.cursor||null,p_revision_orden:cursor?.rev||null,p_etag:!history&&!cursor?summaryEtag:null,p_hilo_activo:active};
  const started=Date.now(),signalEpoch=++summarySignalEpoch,b=await rpc('wai_bandeja_resumen',args);
  if(mine!==generation||epoch!==summaryEpoch||destroyed)return false;
  if(!applySummarySignal(b,Date.now()-started,signalEpoch))return false;
  if(b?.reiniciar===true){summaryStale=true;summaryReadError=false;summaryEtag=null;return false;}
  if(!b||typeof b.etag!=='string'||(!b.sin_cambios&&!Array.isArray(b.chats)))throw Error('Bandeja inválida');
  if(!b.sin_cambios){
   if(b.chats.length>25||b.chats.some(c=>!c?.id||'mensajes' in c))throw Error('Bandeja inválida');
   summaryRows=b.chats;summaryData=b;lastInboxChange=Date.now();
   const current=active===selected?chats.find(c=>c.id===active):null;
   if(active&&selected===active){
    const marker=JSON.stringify(b.seleccion);
    const currentLast=current?.mensajes?.at(-1)?.id||null;
    refreshDetail=!!current&&summaryDetailReady&&(markerBefore!==null?markerBefore!==marker:(b.seleccion?.ultimo_id||null)!==currentLast);
    summaryMarker=marker;summaryMarkerOwner=active;
   }
  }else if(!summaryData)throw Error('Bandeja inválida');
  else summaryData={...summaryData,snapshot:b.snapshot,siguiente:b.siguiente,revision_orden:b.revision_orden};
  summaryEtag=b.etag;summaryStale=false;summaryReadError=false;if(!b.sin_cambios){renderList();showNotice(false);}return true;
 }catch{
  if(mine===generation&&epoch===summaryEpoch&&!destroyed){summaryReadError=true;summaryStale=true;summaryEtag=null;signalInvalid();if(selected){summaryDetailReady=false;summaryDetailError=true;renderThread(true);}}
  return false;
 }finally{
  if(mine===generation){running=false;refreshPromise=null;renderSummaryControls();}
 }})();
 refreshPromise=task;const ok=await task;
 // The detail is fetched once when a selected thread changes, never by its own timer.
 if(ok&&refreshDetail&&active===selected&&!document.hidden&&!drawerKind&&!boardOpen&&mine===generation)void loadSummaryDetail(active,false);
 return ok;
}
async function refreshExplicitBoard(withConnection=true){
 if(!boardOpen||!summaryData||summaryData.modo_ligero!==false||summaryData.listado_pedidos_habilitado!==true||destroyed||!sessionLocal||panelHardPaused())return false;
 if(running)await refreshPromise;if(running||!boardOpen||destroyed)return false;
 running=true;const mine=generation,id=sessionLocal.id;
 const task=(async()=>{try{
  if(withConnection||!connectionKnown)await refreshConnection();
  if(mine!==generation||!boardOpen||destroyed||panelHardPaused())return false;
  const b=await rpc('wai_bandeja',{p_sucursal:id});
  if(mine!==generation||!boardOpen||destroyed)return false;
  if(!Array.isArray(b?.chats)||b.listado_pedidos_habilitado!==true)throw Error('Listado no disponible');
  boardChats=b.chats;boardLoaded=true;boardError=false;renderOrderBoard(true);return true;
 }catch{if(mine===generation){boardChats=[];boardLoaded=false;boardError=true;renderOrderBoard(true);}return false;}
 finally{if(mine===generation){running=false;refreshPromise=null;}}})();
 refreshPromise=task;return task;
}
function refresh(withConnection=true){
 if((typeof summaryMode!=='undefined'&&summaryMode))return boardOpen?refreshExplicitBoard(withConnection):refreshSummary(withConnection);
 if(destroyed||!sessionLocal||panelHardPaused())return Promise.resolve(false);
 if(running)return refreshPromise||Promise.resolve(false);running=true;lastInboxRequest=Date.now();const mine=generation,id=sessionLocal.id;
 const connection=withConnection||!connectionKnown?refreshConnection():Promise.resolve(!connectionReadError);
 refreshPromise=(async()=>{try{
  const connected=await connection;
  if(mine!==generation||destroyed)return false;
  if(panelHardPaused()){showPausedPanel();return false;}
  const b=await rpc('wai_bandeja',{p_sucursal:id});
  if(mine!==generation||destroyed)return false;
  chats=Array.isArray(b?.chats)?b.chats.map(c=>({...c,mensajes:orderedMessages(c.mensajes||[])})):[];if(orderBoardButton){orderBoardButton.hidden=b?.listado_pedidos_habilitado===false;if(orderBoardButton.hidden&&boardOpen)closeOrderBoard(false);}boardLoaded=true;boardError=false;updateOrderAlerts();renderOrderBoard();
  for(const [id,event] of canalPending){const c=chats.find(x=>x.id===id);if(c?.mensajes?.some(m=>m.evento===event)){canalPending.delete(id);if(selected===id)orderMessage('Invitación registrada. Verificá el envío en el chat.');}}
  for(const [id,event] of publicidadPending){const c=chats.find(x=>x.id===id);if(c?.mensajes?.some(m=>m.evento===event)){publicidadPending.delete(id);if(selected===id)orderMessage('Publicidad registrada. Verificá el envío en el chat.');}}
  for(const [id,event] of pendingUnknown){const c=chats.find(x=>x.id===id);if(c?.mensajes?.some(m=>m.evento===event)){pendingUnknown.delete(id);drafts.delete(id);if(selected===id)textarea.value='';}}
  const sig=JSON.stringify(chats);if(lastSignature!==sig){lastInboxChange=Date.now();lastSignature=sig;renderList();}
  if(!boardOpen){renderThread();void markVisibleRead();}showNotice(connectionReadError||!connectionKnown);if(drawerKind==='conexion')renderConnection();
  return connected&&mine===generation&&!destroyed;
 }catch{if(mine===generation&&!destroyed){chats=[];boardLoaded=false;boardError=true;if(orderAlertHost)orderAlertHost.hidden=true;if(humanAlertHost)humanAlertHost.hidden=true;if(readyOrderAlertHost)readyOrderAlertHost.hidden=true;lastSignature='';renderList();renderOrderBoard(true);if(!boardOpen)renderThread();showNotice(true);if(drawerKind==='conexion')renderConnection();}return false;}
 finally{if(mine===generation){running=false;refreshPromise=null;}}})();return refreshPromise;
}
function openDrawer(kind,section=''){
 if(panelDiagnostic)return;
 settingsPanel?.destruir();settingsPanel=null;drawerBody.replaceChildren();connectionList=null;connectionRefreshHost=null;authorizationHost=null;authorizationDraft=null;riskHost=null;riesgo=null;if(!drawerKind)drawerOpener=document.activeElement;drawerKind=kind;overlay.hidden=false;workspace.inert=true;orderBoard.inert=true;shell.querySelector('.topbar').inert=true;
 const linkAccount=kind==='config'&&section==='cuenta'&&!puedeEditarLocal()&&!trialEnvironment();
 drawerTitle.textContent=kind==='config'&&!linkAccount?(puedeEditarLocal()?'Configuración del local':'Herramientas del local'):'Vinculación de WhatsApp';
 overlay.querySelector('.icon-btn')?.focus();
 if(kind==='nuevo_chat'){drawerTitle.textContent='Nuevo chat';renderNewChat(drawerBody);return;}
 if(kind==='config'){
  const slot=node('div'),tabs=node('div',{class:'wai-config-tabs'});
  let host=null;
  function show(render){settingsPanel?.destruir();settingsPanel=null;if(host)host.waiSettings=null;host=node('div');slot.replaceChildren(host);render(host);}
  const tab=(label,render)=>{const b=button(label,()=>{for(const x of tabs.querySelectorAll('button')){x.classList.remove('primary');x.setAttribute('aria-pressed','false');}b.classList.add('primary');b.setAttribute('aria-pressed','true');show(render);},'btn',{'aria-pressed':'false'});tabs.append(b);return b;};
  const panel=section=>h=>{settingsPanel=window.GestLokChatPanel.montar(h,{sb,embebido:true,waiSlug:slug,waiSection:section});};
  const admin=puedeEditarLocal();
  if(linkAccount){
   drawerBody.append(button('← Volver a vinculación',()=>openDrawer('conexion')),slot);
   show(h=>void window.GestlokLocalAccess.renderContact(h,sb,sessionLocal.id,{soloVinculacion:true,askConfirmation:confirmInPanel,onConnect:()=>openDrawer('conexion')}));
   return;
  }
  // Panel ordenado (30/11): 6 pestañas; cada tema en un solo lugar, con secciones internas.
  const group=items=>h=>{
   const nav=node('div',{class:'wai-subtabs',role:'group','aria-label':'Secciones'}),body=node('div',{class:'wai-subtab-body'});
   const open=i=>{settingsPanel?.destruir();settingsPanel=null;const sub=node('div');body.replaceChildren(sub);[...nav.children].forEach((b,j)=>{b.classList.toggle('primary',j===i);b.setAttribute('aria-pressed',String(j===i));});items[i][1](sub);};
   nav.append(...items.map(([label],i)=>button(label,()=>open(i),'btn wai-subtab',{'aria-pressed':'false'})));
   h.append(nav,body);open(0);
  };
  if(admin)tab('Local',panel('ajustes'));
  const bot=admin?tab('Bot',group([['Bienvenida y menús',h=>void renderWaiAutogestion(h)],['Respuestas automáticas',h=>void renderAutomaticReplies(h,true)],['Respuestas base y reseña',h=>void renderAutomaticReplies(h)],['Asistente y pedidos',h=>void renderAttentionSettings(h)],['Reseña y textos',panel('mensajes')]])):sessionLocal?.nivel==='configurar'?tab('Bot',group([['Asistente y pedidos',h=>void renderOrderLinkSettings(h)],['Respuestas automáticas',h=>void renderAutomaticReplies(h,true)]])):null;
  tab('Publicidad',group([['Publicidad',h=>void renderPublicidadSettings(h)],['Canal de WhatsApp',h=>void renderCanalSettings(h)]]));
  const menu=admin?tab('Carta',group([['Disponibilidad',h=>void renderMenuSettings(h)],['Catálogo y promociones',panel('carta')],['Precios',h=>void renderPriceSettings(h)],['Fotos de este local',h=>void renderLocalPhotos(h)],['Fotos de la carta',h=>void renderCartaEditor(h)]])):tab('Menú',puedeOperarChat()?group([['Disponibilidad',h=>void renderMenuSettings(h)],['Fotos de este local',h=>void renderLocalPhotos(h)]]):h=>void renderMenuSettings(h));
  tab('Números excluidos',h=>void renderWaiExclusions(h));
  if(admin)tab('Estadísticas',h=>void renderWaiStatistics(h));
  const sync=tab('Sincronización y descarga',h=>void renderBackupSettings(h,sessionLocal.id));
  // Mi cuenta: la ven la administradora y cada usuario del local (usuario, WhatsApp vinculado y cambio de contraseña).
  const account=!trialEnvironment()?tab('Mi cuenta',h=>void window.GestlokLocalAccess.renderContact((h.classList.add('wai-account-host'),h),sb,sessionLocal.id,{askConfirmation:confirmInPanel,onConnect:()=>openDrawer('conexion'),puedeCambiarClave:portal?.administradora===true})):null;
  drawerBody.append(tabs,slot);
  (section==='sincronizacion'?sync:section==='cuenta'&&account?account:bot||menu).click();
 }
 else{if((typeof summaryMode!=='undefined'&&summaryMode)){rows=[];connectionKnown=false;summarySignalDeadline.clear();}renderConnection();void refreshConnection();}
}
// First contact is a single explicitly authorized transactional message.
const normalizeNewChatNumber=value=>{const n=String(value||'').trim().replace(/[\s()-]/g,'');return /^\+[1-9]\d{7,14}$/.test(n)&&String(value||'').length<=40?n:null;};
const newChatOnline=()=>rows.some(r=>r.habilitada!==false&&r.estado==='conectado'&&(!(typeof summaryMode!=='undefined'&&summaryMode)||summarySignalDeadline.get(r.id)>Date.now()));
function newChatContactDigits(value){
 const raw=String(value||'').trim().replace(/[\s()+.\-]/g,'');
 if(!/^\d{8,15}$/.test(raw))return '';
 return /^549\d{10}$/.test(raw)?'54'+raw.slice(3):raw;
}
function renderNewChat(host){
 if(!['gestionar','configurar'].includes(sessionLocal?.nivel)){host.replaceChildren(node('p',{class:'hint'},'No tenés permiso para iniciar un chat en este local.'));return;}
 const mine=generation,local=sessionLocal.id;
 const tel=node('input',{type:'tel',placeholder:'+54 9 11…',required:true,autocomplete:'off',maxlength:'40','aria-label':'Número de WhatsApp'});
 const msg=node('textarea',{rows:'5',maxlength:'1000',required:true,'aria-label':'Primer mensaje',placeholder:'Escribí el primer mensaje'});
 const consent=node('input',{type:'checkbox',required:true,'aria-label':'El contacto autorizó este mensaje'});
 const status=node('p',{class:'hint',role:'status','aria-live':'polite'});
 const submit=node('button',{type:'submit',class:'btn primary'},'Enviar primer mensaje');
 let busy=false,pending=null,preparing=false;
 const alive=()=>mine===generation&&!destroyed&&sessionLocal?.id===local&&drawerKind==='nuevo_chat'&&form.isConnected;
 const retira=button('Aviso Retira',async()=>{
  if(!alive()||busy||pending||preparing)return;
  if(msg.value.trim()){status.textContent='Borrá el borrador antes de cargar el Aviso Retira.';return;}
  preparing=true;retira.disabled=true;
  try{
   const aviso=sessionLocal.slug==='mi-gusto-munro'?RETIRA_MUNRO_TEXT:await rpc('wai_aviso_retira',{p_sucursal:local});
   if(!alive()||busy||pending||msg.value.trim())return;
   if(typeof aviso!=='string'||!aviso.trim()||aviso.length>1000)throw Error('Aviso no disponible');
   msg.value=aviso;status.textContent='Aviso cargado. Revisalo antes de enviar.';msg.focus();
  }catch{if(alive())status.textContent='No se pudo cargar el Aviso Retira de este local.';}
  finally{preparing=false;retira.disabled=false;}
 },'btn');
 const publicidad=button('Publicidad',async()=>{
  if(!alive()||busy||pending||preparing)return;
  const numero=normalizeNewChatNumber(tel.value);
  if(!numero){status.textContent='Ingresá el número completo para buscar su conversación.';tel.focus();return;}
  if(msg.value.trim()||consent.checked){status.textContent='Para abrir otro chat, primero borrá el borrador y quitá la autorización marcada.';return;}
  preparing=true;publicidad.disabled=true;status.textContent='Buscando la conversación…';
  try{
   if(refreshPromise)await refreshPromise;
   if(!alive()||busy||pending||normalizeNewChatNumber(tel.value)!==numero||msg.value.trim()||consent.checked)return;
   const target=newChatContactDigits(numero);
   let matches=chats.filter(c=>[c.numero,c.cliente].some(v=>newChatContactDigits(v)===target));
   if(matches.length===0){
    const found=await refreshScopedChat('contacto',numero);
    if(found===null)throw Error('Consulta de contacto no confirmada');
    matches=found;
   }
   if(!alive()||busy||pending||normalizeNewChatNumber(tel.value)!==numero||msg.value.trim()||consent.checked)return;
   if(matches.length!==1){
    status.textContent='Para enviar publicidad, abrí una conversación existente con un contacto autorizado. No se envió nada.';return;
   }
   const chat=matches[0];search.value='';showArchived=chat.visibilidad==='archivada';closeDrawer();selection(chat.id);
   orderMessage('Revisá si el contacto está habilitado y usá el botón Publicidad de esta conversación.');
  }catch{if(alive())status.textContent='No se pudo abrir la conversación. No se envió nada.';}
  finally{preparing=false;publicidad.disabled=false;}
 },'btn');
 const verificar=button('Actualizar conexión',async()=>{
  if(!alive()||busy||pending||preparing)return;
  preparing=true;verificar.disabled=true;
  try{const ok=await refreshConnection();if(alive())status.textContent=ok&&newChatOnline()?'WhatsApp conectado.':'Sin conexión verificada. No se envió nada.';}
  finally{preparing=false;verificar.disabled=false;}
 },'btn');
 const form=node('form',{class:'connection-card wai-new-chat-form',onsubmit:async e=>{
  e.preventDefault();if(busy||preparing||!alive())return;
  if(!pending){
   const number=normalizeNewChatNumber(tel.value),text=msg.value.trim();
   if(!number||!text||text.length>1000||!consent.checked){status.textContent='Ingresá el número internacional, un mensaje y confirmá la autorización.';return;}
   if(!newChatOnline()){status.textContent='Consultá la conexión con el botón Actualizar conexión antes de enviar.';return;}
   busy=true;submit.disabled=true;
   const ok=await confirmInPanel('Se enviará un único mensaje al número '+number+'. Confirmá que autorizó este contacto.',{title:'¿Iniciar un chat?',accept:'Enviar mensaje'});
   if(!alive()||!ok){busy=false;submit.disabled=false;return;}
   pending={p_sucursal:local,p_numero:number,p_texto:text,p_evento:crypto.randomUUID(),p_consentimiento:true};
  }else{busy=true;submit.disabled=true;}
  tel.disabled=msg.disabled=consent.disabled=true;status.textContent='Registrando el mensaje…';
  try{
   const result=await rpc('wai_nuevo_chat',pending);
   if(result?.registrado!==true||!result.hilo)throw Error('No se confirmó la solicitud');
   if(!alive())return;
   status.textContent='Mensaje en cola. Verificá su estado en la conversación.';
   const found=await refreshScopedChat('hilo',result.hilo);
   if(!alive())return;
   if(found?.some(c=>c.id===result.hilo)){search.value='';showArchived=false;closeDrawer();selection(result.hilo);}
   else{status.textContent='Mensaje registrado. No se pudo abrir el chat todavía; no lo vuelvas a enviar.';submit.textContent='Mensaje registrado';submit.disabled=true;}
  }catch(err){
   if(!alive())return;
   if(err.waiRejected){pending=null;tel.disabled=msg.disabled=consent.disabled=false;submit.textContent='Enviar primer mensaje';status.textContent=err.message;}
   else{submit.textContent='Consultar / reintentar registro';status.textContent='No se confirmó el registro. Reintentá la misma solicitud; no se duplicará el mensaje.';}
   submit.disabled=false;
  }finally{busy=false;}
 }},node('label',{class:'wai-new-chat-field'},'Número de WhatsApp (formato internacional)',tel),
 node('div',{class:'wai-new-chat-actions',role:'group','aria-label':'Accesos para el mensaje'},retira,publicidad,verificar),
 node('label',{class:'wai-new-chat-field'},'Primer mensaje',msg),
 node('label',{class:'wai-new-chat-consent'},consent,' El contacto autorizó recibir este mensaje.'),
 node('p',{class:'hint'},'Después del primer mensaje, esperá la respuesta del contacto para continuar desde WAI.'),submit,status);
 host.replaceChildren(form);
}
/* Editor del bot: exclusivo de administración. Cada local controla todos sus menús;
 * cada botón ejecuta una acción del sistema o responde con un texto y/o foto propios.
 * The preview never sends WhatsApp. */
async function renderWaiAutogestion(host){
 host.classList.add('wai-tab-pad');
 if(!puedeEditarLocal())return;
 const local=sessionLocal.id,mine=generation;
 const alive=()=>host.isConnected&&mine===generation&&puedeEditarLocal();
 const status=node('p',{role:'status',class:'hint'},'Cargando el editor del bot…');
 host.replaceChildren(node('h2',{},'Editor del bot'),status);
 try{
  let data=await rpc('wai_autogestion',{p_sucursal:local});
  if(!alive())return;
  if(data.franquicia&&!data.franquicia.modelo){
   const dates=new Set(data.config?.cierres||[]), date=node('input',{type:'date','aria-label':'Fecha de cierre excepcional'}),list=node('div',{class:'wai-autog-dates'});
   const draw=()=>list.replaceChildren(...[...dates].sort().map(d=>node('div',{class:'actions'},node('span',{},d.split('-').reverse().join('/')),button('Quitar',()=>{dates.delete(d);draw();}))));
   draw();
   const save=button('Guardar horarios especiales',async()=>{
    save.disabled=true;status.textContent='Guardando…';
    try{await rpc('wai_autogestion',{p_sucursal:local,p_accion:'guardar',p_version:data.version,p_config:{...data.config,cierres:[...dates].sort()}});if(alive())await renderWaiAutogestion(host);}
    catch(e){if(alive())status.textContent=e.message||'No se pudo guardar.';}
    finally{save.disabled=false;}
   },'btn primary');
   status.textContent='Bot de franquicia · compartido desde '+data.franquicia.nombre+'.';
   host.append(node('p',{class:'hint'},'Editá los menús, promociones, botones y textos en el local modelo. Tus horarios, enlaces y disponibilidad son propios.'),
    node('section',{class:'connection-card wai-autog-card'},node('h3',{},'Horarios especiales de este local'),node('div',{class:'actions'},date,button('Agregar fecha',()=>{if(date.value&&dates.size<60){dates.add(date.value);date.value='';draw();}})),list,save));
   return;
  }
  let draft=structuredClone(data.config||{}),busy=false;
  const form=node('div',{class:'wai-settings wai-autog-form'});
  const label=(text,input,hint)=>node('label',{},node('strong',{},text),input,hint?node('small',{class:'hint'},hint):null);
  const toggle=(text,checked,change)=>{const x=node('input',{type:'checkbox',checked,onchange:()=>change(x.checked)});return {input:x,view:node('label',{class:'wai-autog-toggle'},x,text)};};
  function card(title,...items){return node('section',{class:'connection-card wai-autog-card'},node('h3',{},title),...items);}
  const pages=(data.paginas||[]).map(p=>[p.id,'Mostrar: '+(p.label||p.titulo||p.nombre||p.id)]);
  const names={catalogo:'Mostrar la carta (elegir una parte)',menu_mas:'Mostrar otras partes de la carta',horario:'Horarios y ubicación',pedido:'Tomar pedido',humano:'Pasar a una persona',inicio:'Volver al menú de inicio',reciente_humano:'Atención al cliente (pasa a una persona)',reciente_problema:'Reclamo por un pedido',programar_carta:'Ver la carta',programar_si:'Programar un pedido para cuando abran',programar_no:'Despedirse («No, gracias»)',respuesta:'Responder con mi mensaje o foto'};
  const idForText=()=> 'resp_'+crypto.randomUUID().replace(/-/g,'');
  const editors=[];
  // One editor per bot menu; system actions keep their IDs, custom answers use resp_ IDs.
  function menuEditor(key,{titulo,ayuda,acciones,base,obligatoria}){
   const actions=[...acciones.map(k=>[k,names[k]]),...(key==='cerrado'?[]:pages),['respuesta',names.respuesta]];
   const actionName=id=>actions.find(([k])=>k===id)?.[1]||(id.startsWith('resp_')?names.respuesta:'Acción no vigente');
   const own=draft[key]&&typeof draft[key]==='object';
   const menu=structuredClone(own?draft[key]:base||{pregunta:'',opciones:[]});
   if(!menu.pregunta)menu.pregunta=base?.pregunta||'';
   const opts=node('div',{class:'wai-autog-options'}),preview=node('div',{class:'wai-autog-preview'});
   const question=node('input',{type:'text',maxlength:120,'aria-label':'Título del menú: '+titulo,placeholder:base?.pregunta||''});
   question.value=menu.pregunta;
   let photos=[];
   const sync=()=>{for(const {o,field} of photos){const u=field.value();if(u)o.imagen_url=u;else delete o.imagen_url;}};
   const custom=toggle(obligatoria?'Usar bienvenida y botones personalizados':'Personalizar este menú',own,()=>draw());
   question.addEventListener('input',()=>{menu.pregunta=question.value;paintPreview();});
   function paintPreview(){
    const cfg=custom.input.checked?menu:base;
    const answer=node('p',{class:'hint',role:'status'},'Seleccioná una opción de ejemplo.');
    preview.replaceChildren(node('strong',{},cfg?.pregunta||''),...(cfg?.opciones||[]).map(o=>button(o.label||'Sin nombre',()=>{answer.textContent=(o.id.startsWith('resp_')?(o.respuesta||'')+(o.imagen_url?' 📷 Envía también la foto.':''):'Acción: '+actionName(o.id))||'Sin respuesta';},'btn')),answer);
   }
   function draw(){
    sync();
    question.disabled=!custom.input.checked;photos=[];
    opts.replaceChildren(...menu.opciones.map((o,i)=>{
     const name=node('input',{type:'text',maxlength:60,placeholder:'Nombre del botón','aria-label':'Nombre del botón '+(i+1)});
     name.value=o.label||'';name.oninput=()=>{o.label=name.value;paintPreview();};
     const selected=o.id.startsWith('resp_')?'respuesta':o.id;
     const select=node('select',{'aria-label':'Qué hace el botón '+(i+1)},...actions.map(([k,v])=>node('option',{value:k},v)));
     if(!actions.some(([k])=>k===selected))select.append(node('option',{value:selected},'Acción no vigente: '+selected));
     select.value=selected;
     select.onchange=()=>{sync();o.id=select.value==='respuesta'?idForText():select.value;if(!o.id.startsWith('resp_')){delete o.respuesta;delete o.imagen_url;}draw();};
     let extra=null;
     if(selected==='respuesta'){
      const response=node('textarea',{rows:4,maxlength:1000,placeholder:'Escribí lo que responde el bot (podés dejarlo vacío si solo envía una foto)','aria-label':'Respuesta del botón '+(i+1)});
      response.value=o.respuesta||'';response.oninput=()=>{o.respuesta=response.value;paintPreview();};
      const field=waiPhotoField(local,o.imagen_url,alive);photos.push({o,field});
      extra=node('div',{class:'wai-autog-answer'},label('Texto que responde',response),node('strong',{},'Foto (opcional)'),field.view);
     }
     return node('div',{class:'wai-autog-option'},label('Nombre del botón',name),label('Qué hace el botón',select),extra,
      node('div',{class:'actions'},button('↑',()=>{sync();[menu.opciones[i-1],menu.opciones[i]]=[menu.opciones[i],menu.opciones[i-1]];draw();},'btn',{disabled:i===0,'aria-label':'Subir botón'}),button('↓',()=>{sync();[menu.opciones[i+1],menu.opciones[i]]=[menu.opciones[i],menu.opciones[i+1]];draw();},'btn',{disabled:i===menu.opciones.length-1,'aria-label':'Bajar botón'}),button('Quitar',()=>{sync();menu.opciones.splice(i,1);draw();},'btn',{disabled:menu.opciones.length<=2})));
    }),button('+ Agregar botón',()=>{sync();menu.opciones.push({id:idForText(),label:'',respuesta:''});draw();},'btn',{disabled:menu.opciones.length>=6}));
    opts.hidden=!custom.input.checked;paintPreview();
   }
   draw();
   const ed={key,titulo,
    value(){sync();return custom.input.checked?{pregunta:question.value.trim(),opciones:menu.opciones}:null;},
    busy:()=>photos.some(x=>x.field.busy()),
    error(){
     if(!custom.input.checked)return '';
     if(obligatoria&&!question.value.trim())return 'Completá el título de «'+titulo+'».';
     const bad=menu.opciones.find(o=>!o.label?.trim()||(o.id.startsWith('resp_')&&!o.respuesta?.trim()&&!o.imagen_url));
     return bad?'En «'+titulo+'», cada botón necesita nombre y, si responde con tu mensaje, un texto o una foto.':'';
    },
    view:card(titulo,node('p',{class:'hint'},ayuda),custom.view,label(obligatoria?'Mensaje de bienvenida':'Título del menú',question,obligatoria?null:'Vacío = '+(base?.pregunta||'el predeterminado')),opts,node('h4',{},'Vista previa · no envía mensajes'),preview)};
   editors.push(ed);return ed;
  }
  const md=data.menus_default||{};
  const menus=[
   menuEditor('inicio',{titulo:'Bienvenida',ayuda:'Lo primero que recibe el cliente cuando saluda o escribe «volver».',acciones:['catalogo','horario','pedido','humano'],base:data.inicio_default,obligatoria:true}),
   menuEditor('continuar',{titulo:'Después de cada foto de la carta',ayuda:'Se envía debajo de cada foto de la carta.',acciones:['menu_mas','catalogo','horario','pedido','humano','inicio'],base:md.continuar}),
   menuEditor('regreso',{titulo:'Cliente que vuelve',ayuda:'Para quien ya hizo un pedido y vuelve a saludar.',acciones:['pedido','reciente_humano','reciente_problema','catalogo','horario','humano'],base:md.regreso}),
   menuEditor('cerrado',{titulo:'Local cerrado',ayuda:'Se envía con el aviso de cerrado. «Ver la carta» aparece solo si hay carta con productos.',acciones:['programar_carta','programar_si','programar_no','humano'],base:md.cerrado})];
  const td=data.titulos_default||{},titles={};
  const titleFields=[['producto','Elegir producto o promoción'],['algo_mas','¿Agregar algo más?'],['entrega','Forma de entrega'],['pago','Forma de pago'],['confirmar','Confirmar el pedido']].map(([k,t])=>{
   const x=node('input',{type:'text',maxlength:120,placeholder:td[k]||'','aria-label':'Título: '+t});x.value=draft.titulos?.[k]||'';titles[k]=x;return label(t,x);});
  const dates=node('div',{class:'wai-autog-dates'}),date=node('input',{type:'date','aria-label':'Fecha de cierre excepcional'});
  const closures=new Set(draft.cierres||[]);
  function dateList(){dates.replaceChildren(...[...closures].sort().map(d=>node('div',{class:'actions'},node('span',{},d.split('-').reverse().join('/')),button('Quitar',()=>{closures.delete(d);dateList();}))));}
  dateList();
  const promos=toggle('Aplicar las reglas de promociones del catálogo',draft.promos===true,v=>{draft.promos=v;});
  const discounts=toggle('Aplicar el descuento en efectivo configurado en Datos del local',draft.descuento===true,v=>{draft.descuento=v;});
  let revision=node('select',{'aria-label':'Versión anterior'},node('option',{value:''},'Elegí una versión anterior'),...(data.historial||[]).map(h=>node('option',{value:h.version},'Versión '+h.version+' · '+new Date(h.fecha).toLocaleString('es-AR'))));
  async function save(action){
   if(busy||!alive())return;
   if(action==='restaurar'&&(!revision.value||!await confirmInPanel('¿Restaurar esta versión del bot? El menú, los pedidos y los datos del local se conservan.',{accept:'Restaurar versión'})||busy||!alive()))return;
   if(action==='guardar'){
    if(editors.some(e=>e.busy())){status.textContent='Esperá a que termine de subir la foto.';return;}
    const problem=editors.map(e=>e.error()).find(Boolean);if(problem){status.textContent=problem;return;}
    for(const e of editors)draft[e.key]=e.value();
    draft.titulos=Object.fromEntries(Object.entries(titles).map(([k,x])=>[k,x.value.trim()]));
    draft.cierres=[...closures].sort();
    draft.promos=promos.input.checked;draft.descuento=discounts.input.checked;
   }
   busy=true;form.inert=true;status.textContent='Guardando…';
   try{
    await rpc('wai_autogestion',{p_sucursal:local,p_accion:action,p_version:data.version,...(action==='guardar'?{p_config:draft}:{p_restaurar:Number(revision.value)})});
    if(alive())await renderWaiAutogestion(host);
   }catch(e){if(alive())status.textContent=e.message||'No se pudo guardar.';}
   finally{busy=false;form.inert=false;}
  }
  form.append(node('p',{class:'hint'},(data.franquicia?.modelo?'Local modelo: los menús, títulos y respuestas se comparten con todas las sucursales de la franquicia. Los cierres son solo de este local. ':'Controlás todos los menús del bot de este local. ')+'Los productos, salsas y precios del pedido salen de la carta.'),
   ...menus.map(m=>m.view),
   card('Títulos de los pasos del pedido',node('p',{class:'hint'},'Los botones de estos pasos salen de la carta y de los medios de pago. Podés cambiar el texto que acompaña a cada paso; vacío = el predeterminado.'),...titleFields),
   card('Horarios especiales',node('p',{class:'hint'},'Agregá cierres de día completo. Los horarios regulares se editan en Datos del local.'),node('div',{class:'actions'},date,button('Agregar fecha',()=>{if(date.value&&closures.size<60){closures.add(date.value);date.value='';dateList();}})),dates),
   card('Promociones y descuentos',promos.view,discounts.view,node('p',{class:'hint'},'Activá únicamente las reglas que hayas revisado en Catálogo y promociones y Datos del local.')),
   node('div',{class:'actions wai-autog-save'},button('Guardar el bot',()=>void save('guardar'),'btn primary'),button('Descartar cambios',async()=>{if(await confirmInPanel('¿Descartar los cambios sin guardar?',{accept:'Descartar cambios',danger:true})&&alive()&&!busy)void renderWaiAutogestion(host);},'btn')),
   card('Historial del bot',node('p',{class:'hint'},'Recuperá una configuración anterior de este editor.'),revision,button('Restaurar versión',()=>void save('restaurar'),'btn',{disabled:!data.historial?.length})));
  status.textContent='Versión '+data.version+' · cambios guardados';
  host.append(form);
 }catch(e){if(alive())status.textContent=e.message||'No se pudo cargar el editor del bot.';}
}
async function renderAutomaticReplies(host,localScope=false){
 host.classList.add('wai-tab-pad');
 const allowed=()=>localScope?(puedeEditarLocal()||sessionLocal?.nivel==='configurar'):puedeEditarLocal();
 if(!allowed())return;
 const local=sessionLocal.id,mine=generation,identity=Symbol();
 host.waiReplies=identity;
 const alive=()=>host.isConnected&&mine===generation&&host.waiReplies===identity&&sessionLocal?.id===local&&allowed();
 const status=node('p',{class:'hint',role:'status','aria-live':'polite'},'Cargando respuestas…');
 host.replaceChildren(node('h2',{},'Respuestas automáticas'),node('p',{class:'hint'},localScope?'Los cambios solo se aplican a '+(sessionLocal.nombre||'este local')+'.':'Configuración de '+(sessionLocal.nombre||'este local')+'.'),status);
 try{
  const data=await rpc(localScope?'wai_respuestas_locales':'wai_autogestion',{p_sucursal:local});
  if(!alive())return;
  const defaults=localScope?data.catalogo:data.respuestas_default;
  if(!defaults||!Object.keys(defaults).length){status.textContent='El catálogo todavía no está disponible en este entorno. No se hicieron cambios.';return;}
  const draft=structuredClone(data.config||{}),fieldsByKey={},groups=new Map();
  const restored=new Set();
  const form=node('div',{class:'wai-settings wai-autog-form'});
  let busy=false;
  const label=(text,input,hint)=>node('label',{},node('strong',{},text),input,hint?node('small',{class:'hint'},hint):null);
  const card=(title,...items)=>node('section',{class:'connection-card wai-autog-card'},node('h3',{},title),...items);
  const examples={empresa:sessionLocal.nombre||'Tu empresa',apertura:'hoy a las 11:00 hs',proxima:' Volvemos a abrir hoy a las 11:00 hs.',fecha:'martes a las 11:00 hs'};
  for(const [key,base] of Object.entries(defaults)){
   const inherited=localScope?(data.base?.[key]||base):base;
   const config=localScope?(data.locales?.[key]||inherited):(draft.respuestas_automaticas?.[key]||base);
   const enabled=node('input',{type:'checkbox',checked:config.habilitado!==false});
   const input=node('textarea',{rows:4,maxlength:800,'aria-label':base.titulo});
   input.value=config.texto??base.texto;
   const state=node('small',{class:'hint'}),preview=node('p',{class:'wai-autog-preview',style:'white-space:pre-wrap'});
   const refresh=()=>{state.textContent=enabled.checked?'Activada':'Desactivada';preview.textContent=enabled.checked?input.value.replace(/\{\{([^{}]+)\}\}/g,(all,k)=>examples[k]??all):'No se envía esta respuesta automática.';};
   enabled.onchange=input.oninput=()=>{restored.delete(key);refresh();};refresh();
   const restore=()=>{restored.add(key);enabled.checked=inherited.habilitado!==false;input.value=inherited.texto;refresh();};
   fieldsByKey[key]={base,config,enabled,input,restore};
   if(!groups.has(base.grupo))groups.set(base.grupo,[]);
   groups.get(base.grupo).push(card(base.titulo,node('p',{class:'hint'},base.detalle),
    node('label',{class:'wai-autog-toggle'},enabled,'Enviar automáticamente · ',state),
    label('Mensaje',input,base.variables?.length?'Usá las variables: '+base.variables.map(k=>'{{'+k+'}}').join(', '):null),
    node('strong',{},'Vista previa · no envía mensajes'),preview,button(localScope?'Volver al texto base':'Restaurar predeterminado',restore,'btn')));
  }
  const review=node('select',{},node('option',{value:'confirmacion'},'Con el aviso de Listo para retirar / En camino'),node('option',{value:'entrega'},'Al entregar el pedido'),node('option',{value:'desactivada'},'No solicitar reseña'));
  review.value=['entrega','desactivada'].includes(draft.resena)?draft.resena:'confirmacion';
  const messages={};
  const fields=[['confirmacion','Pedido aceptado · mensaje adicional'],['listo','Pedido listo · mensaje adicional'],['en_camino','Pedido en camino · mensaje adicional'],['entregado','Pedido entregado · mensaje adicional'],['cerrado','Fuera de horario · mensaje adicional'],['despedida','Cierre de conversación · mensaje adicional'],['resena','Invitación a reseña · texto opcional']];
  const inputs=fields.map(([k,title])=>{const x=node('textarea',{rows:2,maxlength:320,placeholder:'Dejar vacío para conservar el mensaje predeterminado'});x.value=draft.mensajes?.[k]||'';messages[k]=x;return label(title,x);});

  function validate(){
   const overrides={};
   for(const [key,{base,config,enabled,input}] of Object.entries(fieldsByKey)){
    const value=input.value;
    if(!value.trim()||value.length>800)throw Error('Completá el mensaje de «'+base.titulo+'» (1 a 800 caracteres).');
    const vars=[...value.matchAll(/\{\{([^{}]+)\}\}/g)].map(m=>m[1]);
    if(vars.some(v=>!base.variables?.includes(v)))throw Error('Variable no admitida en «'+base.titulo+'».');
    if((base.requeridas||[]).some(v=>vars.filter(x=>x===v).length!==1))throw Error('Conservá una vez cada variable obligatoria en «'+base.titulo+'».');
    if(localScope){
     if(restored.has(key)){if(Object.hasOwn(data.locales||{},key))overrides[key]=null;}
     else if(value!==config.texto||enabled.checked!==(config.habilitado!==false))overrides[key]={texto:value,habilitado:enabled.checked};
    }else if(value!==base.texto||enabled.checked!==(base.habilitado!==false))overrides[key]={texto:value,habilitado:enabled.checked};
   }
   if(localScope)return overrides;
   draft.respuestas_automaticas=overrides;
   draft.mensajes={...draft.mensajes,...Object.fromEntries(Object.entries(messages).map(([k,x])=>[k,x.value.trim()]))};
   draft.resena=review.value;
  }
  async function save(){
   if(busy||!alive())return;
   let cambios;
   try{cambios=validate();}catch(e){status.textContent=e.message;return;}
   if(localScope&&!Object.keys(cambios).length){status.textContent='No hay cambios para guardar.';return;}
   busy=true;form.inert=true;status.textContent='Guardando…';
   try{
    if(localScope){
     await rpc('wai_respuestas_locales',{p_sucursal:local,p_cambios:cambios,p_version:data.version});
     if(alive())await renderAutomaticReplies(host,true);
     return;
    }
    const result=await rpc('wai_autogestion',{p_sucursal:local,p_accion:'guardar',p_version:data.version,p_config:draft});
    if(!alive())return;
    const saved=await rpc('wai_autogestion',{p_sucursal:local});
    if(!alive())return;
    if(saved.version!==result.version||Object.keys(fieldsByKey).some(k=>{const actual=saved.config?.respuestas_automaticas?.[k]||defaults[k];const {enabled,input}=fieldsByKey[k];return actual.texto!==input.value||(actual.habilitado!==false)!==enabled.checked;}))throw Error('No se pudo confirmar el guardado. Volvé a cargar antes de editar.');
    await renderAutomaticReplies(host);
   }catch(e){if(alive())status.textContent=e.message||'No se pudo verificar el guardado. Volvé a cargar.';}
   finally{busy=false;form.inert=false;}
  }
  form.append(node('p',{class:'hint'},'Editá, activá o desactivá cada respuesta. Las acciones del pedido y de atención humana siguen funcionando aunque apagues sus avisos. Los textos de los botones se editan en Bienvenida y menús.'),
   ...[...groups].map(([group,cards],i)=>node('details',{class:'connection-card wai-autog-card',open:i===0},node('summary',{},group+' ('+cards.length+')'),...cards)),
   ...(localScope?[]:[card('Textos adicionales de pedidos y reseña',node('p',{class:'hint'},'Dejá vacío un texto adicional para no agregarlo al aviso del sistema. Los datos del pedido se mantienen.'),...inputs,label('Cuándo pedir la reseña',review,'Conserva el enlace de Google de Datos del local.'))]),
   node('div',{class:'actions wai-autog-save'},button('Guardar respuestas',()=>void save(),'btn primary'),button('Descartar cambios',async()=>{if(!busy&&await confirmInPanel('¿Descartar los cambios sin guardar?',{accept:'Descartar cambios',danger:true})&&alive())void renderAutomaticReplies(host,localScope);},'btn')));
  status.textContent=localScope?'Configuración guardada para este local.':data.franquicia?(data.franquicia.modelo?'Local modelo · respuestas compartidas con toda la franquicia':'Respuestas compartidas desde '+data.franquicia.nombre+' · solo lectura'):'Versión '+data.version+' · configuración guardada';
  if(!localScope&&data.franquicia&&!data.franquicia.modelo)form.querySelectorAll('input,textarea,select,button').forEach(x=>{x.disabled=true;});
  host.append(form);
 }catch(e){if(alive())status.textContent=e.message||'No se pudieron cargar las respuestas.';}
}
async function renderWaiStatistics(host){
 host.classList.add('wai-tab-pad');
 if(!puedeEditarLocal())return;
 const local=sessionLocal.id,mine=generation,period=node('select',{'aria-label':'Período'},...[[7,'7 días'],[30,'30 días'],[90,'90 días']].map(([n,l])=>node('option',{value:n},'Últimos '+l))),out=node('div',{role:'status'});
 period.value='30';let seq=0;
 host.replaceChildren(node('h2',{},'Estadísticas del local'),node('p',{class:'hint'},'Pedidos y conversaciones de este local. Los importes son cotizados, no acreditaciones de pago.'),period,out);
 async function update(){const id=++seq;out.textContent='Consultando…';try{
  const d=await rpc('wai_estadisticas',{p_sucursal:local,p_dias:Number(period.value)});
  if(seq!==id||!host.isConnected||mine!==generation)return;
  const entries=[['Conversaciones',d.conversaciones],['Pedidos aceptados',d.pedidos],['Entregados',d.entregados],['Retiro',d.retiro],['Delivery',d.delivery],['Reclamos',d.reclamos],['Importe cotizado',orderMoney(d.importe)],['Pedidos sin importe registrado',d.sin_importe]];
  out.replaceChildren(node('div',{class:'wai-autog-metrics'},...entries.map(([k,v])=>node('section',{class:'connection-card'},node('strong',{},String(v??0)),node('p',{},k)))),node('h3',{},'Productos más pedidos'),...(d.productos||[]).map(p=>node('p',{},p.nombre+' · '+p.cantidad+' líneas de pedido')));
 }catch(e){if(seq===id&&host.isConnected)out.textContent=e.message||'No se pudieron consultar las estadísticas.';}}
 period.onchange=()=>void update();void update();
}
/* Disponibilidad WAI. La base autoriza cada acción por empresa y sucursal.
 * El catálogo se comparte; los interruptores nunca afectan otro local. */
async function renderMenuSettings(host){
 const mine=generation,local=sessionLocal?.id,identity=Symbol();
 host.waiSettings=identity;
 const alive=()=>mine===generation&&host.isConnected&&host.waiSettings===identity&&drawerKind==='config';
 const status=node('p',{class:'menu-status',role:'status','aria-live':'polite'}),list=node('div',{class:'menu-categories'}),formHost=node('div',{class:'menu-editor'});
 const toolbar=node('div',{class:'menu-toolbar'});
 let data=null,busy=false,bulkAsk=null;
 const names={azul:'Azul',celeste:'Celeste',naranja:'Naranja',brillante:'Azul brillante',rojo:'Rojo',verde:'Verde',violeta:'Violeta'};
 const ctrl=(label,fn,kind='')=>button(label,fn,'menu-control '+kind);
 const search=node('input',{type:'search',placeholder:'Buscar producto…','aria-label':'Buscar en Menú'});
 search.addEventListener('input',()=>paint());
 host.replaceChildren(node('section',{class:'wai-menu-settings'},
   node('div',{class:'menu-intro'},node('div',{},node('h2',{},'Menú'),node('p',{},'Disponibilidad · '+(sessionLocal?.nombre||'Tu local'))),
     ctrl('Actualizar',()=>void action('ver'))),
   node('p',{class:'hint'},'Encendé o apagá lo que hay en stock. Los agotados siguen visibles para el cliente, pero no se pueden agregar al pedido. Cada local tiene sus propios estados.'),
   node('div',{class:'menu-legend'},node('span',{class:'menu-dot on'}),'Disponible',node('span',{class:'menu-dot off'}),'Sin stock'),
   node('div',{class:'menu-search'},search,toolbar),status,formHost,list));
 function setBusy(value){busy=value;host.querySelectorAll('button,input,select').forEach(x=>{if(x!==search)x.disabled=value;});}
 async function action(name,params={}){
  if(busy||!alive())return;
  setBusy(true);status.textContent=name==='ver'?'Cargando disponibilidad…':'Guardando…';
  try{
   const result=await rpc('wai_menu_ajustes',{p_sucursal:local,p_accion:name,p_datos:params});
   if(!alive())return;
   if(!Array.isArray(result?.categorias))throw Error('No se pudo comprobar el catálogo.');
   data={...result,administradora:puedeEditarLocal()&&result.administradora===true};
   if(name!=='ver')formHost.replaceChildren();
   bulkAsk=null;
   status.textContent=name==='ver'?'':name.startsWith('stock')?'Disponibilidad guardada.':'Catálogo actualizado.';
   paint();
  }catch(e){if(alive())status.textContent=e.message||'No se pudo guardar. Volvé a intentar.';}
  finally{if(alive())setBusy(false);}
 }
 /* QA B3: «Encender/Apagar todo» con una búsqueda activa actúa solo sobre
  * los productos visibles, y siempre pide confirmar con la cantidad real. */
 async function bulk(category,products,on){
  if(busy||!alive())return;
  const ids=products.filter(p=>p.disponible!==on).map(p=>p.id);
  bulkAsk=null;
  if(!ids.length){status.textContent=on?'Ya están todos encendidos.':'Ya están todos apagados.';paint();return;}
  if(products.length===category.productos.length){await action('stock_categoria',{categoria_id:category.id,disponible:on});return;}
  setBusy(true);let done=0,result=null;
  try{
   for(const id of ids){
    if(!alive())return;
    status.textContent='Guardando '+(done+1)+' de '+ids.length+'…';
    result=await rpc('wai_menu_ajustes',{p_sucursal:local,p_accion:'stock',p_datos:{id,disponible:on}});
    done++;
   }
   if(!alive())return;
   if(Array.isArray(result?.categorias))data={...result,administradora:puedeEditarLocal()&&result.administradora===true};
   status.textContent='Disponibilidad guardada: '+done+' producto'+(done===1?'':'s')+(on?' encendido':' apagado')+(done===1?'.':'s.');
  }catch(e){if(alive())status.textContent=(done?'Se guardaron '+done+' de '+ids.length+'. ':'')+(e.message||'No se pudo guardar. Volvé a intentar.');}
  finally{if(alive()){setBusy(false);paint();}}
  if(done&&done<ids.length)void action('ver');
 }
 function edit(category,item=null){
  if(!puedeEditarLocal()||!data?.administradora||busy)return;
  const isProduct=category&&item!==undefined, editing=!!item;
  const name=node('input',{type:'text',required:true,maxlength:isProduct?160:80,'aria-label':'Nombre'});
  const order=node('input',{type:'number',min:0,max:10000,required:true,'aria-label':'Orden'});
  name.value=item?.nombre||'';order.value=String(item?.orden??(isProduct?(Math.max(0,...category.productos.map(p=>p.orden))+10):(Math.max(0,...data.categorias.map(c=>c.orden))+10)));
  const note=node('input',{type:'text',maxlength:160,'aria-label':'Referencia'});note.value=item?.nota||'';
  const color=node('select',{'aria-label':'Color'},Object.entries(names).map(([k,v])=>node('option',{value:k},v)));color.value=item?.color||'azul';
  const cat=node('select',{'aria-label':'Categoría'},data.categorias.map(c=>node('option',{value:c.id},c.nombre)));if(isProduct)cat.value=category.id;
  const mapping=node('input',{type:'text',maxlength:160,'aria-label':'Nombre en carta existente',placeholder:'Opcional: nombre exacto en la carta de precios'});
  const form=node('form',{class:'menu-edit-form',onsubmit:e=>{
   e.preventDefault();const payload={nombre:name.value.trim(),orden:Number(order.value)};
   if(editing)payload.id=item.id;
   if(isProduct){payload.categoria_id=cat.value;payload.nota=note.value.trim();if(!editing&&mapping.value.trim())payload.producto_nombre=mapping.value.trim();}
   else payload.color=color.value;
   void action((editing?'editar_':'crear_')+(isProduct?'producto':'categoria'),payload);
  }},node('h3',{},(editing?'Editar ':'Agregar ')+(isProduct?'producto':'categoría')),node('label',{},'Nombre',name),
  isProduct?node('label',{},'Categoría',cat):node('label',{},'Color',color),node('label',{},'Orden',order),
  isProduct?node('label',{},'Referencia (opcional)',note):null,
  isProduct&&!editing?node('label',{},'Vinculación con un producto de carta existente',mapping,node('small',{},'Sin un precio cargado no se podrá agregar al pedido.')):null,
  node('p',{class:'hint'},portal?.administradora===true?'Este cambio del catálogo se aplica a toda la empresa, incluidos futuros locales.':'Este cambio se aplica únicamente a tu local de prueba.'),
  node('div',{class:'actions'},node('button',{type:'submit',class:'btn primary'},'Guardar'),button('Cancelar',()=>formHost.replaceChildren())));
  formHost.replaceChildren(form);form.scrollIntoView({block:'nearest',behavior:'smooth'});name.focus();
 }
 // category: null for a new category; category object for a product editor.
 function paint(){
  if(!data||!alive())return;
  toolbar.replaceChildren(data.administradora?ctrl('+ Categoría',()=>edit(null,null),'admin'):node('span',{class:'hint'},'Edición del catálogo reservada a la administradora.'));
  const norm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  const q=norm(search.value.trim());const terms=q.split(/\s+/).filter(Boolean);
  const cards=data.categorias.map(c=>{
   const products=c.productos.filter(p=>!q||terms.every(term=>norm(p.nombre+' '+p.nota+' '+c.nombre).includes(term)));
   if(q&&!products.length)return null;
   const count=c.productos.filter(p=>p.disponible).length,filtered=!!q&&products.length<c.productos.length;
   const header=node('div',{class:'menu-category-head','data-color':names[c.color]?c.color:'azul'},
     node('h3',{},c.nombre),node('span',{class:'menu-count'},count+'/'+c.productos.length+(filtered?' · viendo '+products.length:'')));
   const ask=bulkAsk&&bulkAsk.id===c.id?bulkAsk:null;
   const scope=n=>filtered?(n===1?'el producto que estás viendo':'los '+n+' productos que estás viendo')+' de '+c.nombre:(n===1?'el único producto':'los '+n+' productos')+' de '+c.nombre;
   const actions=ask?node('div',{class:'menu-category-actions menu-confirm',role:'group','aria-label':'Confirmar cambio'},
     node('span',{class:'menu-confirm-text'},'¿'+(ask.on?'Encender ':'Apagar ')+scope(products.length)+'?'),
     ctrl(ask.on?'Sí, encender':'Sí, apagar',()=>void bulk(c,products,ask.on),ask.on?'on':'off'),
     ctrl('Cancelar',()=>{bulkAsk=null;paint();})):node('div',{class:'menu-category-actions'},
    products.length?ctrl(filtered?'Encender '+(products.length===1?'este':'estos '+products.length):'Encender todo',()=>{bulkAsk={id:c.id,on:true};paint();},'on'):null,
    products.length?ctrl(filtered?'Apagar '+(products.length===1?'este':'estos '+products.length):'Apagar todo',()=>{bulkAsk={id:c.id,on:false};paint();},'off'):null,
    data.administradora?ctrl('+ Producto',()=>edit(c,null),'admin'):null,
    data.administradora?ctrl('Editar categoría',()=>edit(null,c),'admin'):null,
    data.administradora?ctrl('Quitar categoría',async()=>{if(await confirmInPanel(portal?.administradora===true?'¿Quitar esta categoría y sus productos del menú de toda la empresa? Los pedidos y precios históricos se conservan.':'¿Quitar esta categoría y sus productos del menú de este local? Los pedidos y precios históricos se conservan.',{accept:'Quitar categoría',danger:true}))void action('quitar_categoria',{id:c.id});},'admin'):null);
   const rows=products.map(p=>node('div',{class:'menu-product'},
     node('span',{class:'menu-dot '+(p.disponible?'on':'off'),'aria-hidden':'true'}),
     node('div',{class:'menu-product-name'},node('strong',{},p.nombre),p.nota?node('small',{},p.nota):null,
       data.administradora&&!p.vinculado?node('small',{class:'menu-pending'},'Sin precio asociado'):null),
     ctrl(p.disponible?'Apagar':'Encender',()=>void action('stock',{id:p.id,disponible:!p.disponible}),p.disponible?'off':'on'),
     node('span',{class:'menu-sr'},p.disponible?'Disponible':'Sin stock'),
     data.administradora?node('div',{class:'menu-row-admin'},ctrl('Editar',()=>edit(c,p),'admin'),ctrl('Quitar',async()=>{if(await confirmInPanel('¿Quitar '+p.nombre+' del menú '+(portal?.administradora===true?'de toda la empresa':'de este local')+'?',{accept:'Quitar producto',danger:true}))void action('quitar_producto',{id:p.id});},'admin')):null));
   const section=node('section',{class:'menu-category'},header,actions,node('div',{class:'menu-products'},rows.length?rows:node('p',{class:'hint'},'Sin productos')));
   return section;
  }).filter(Boolean);
  list.replaceChildren(...(cards.length?cards:[node('p',{class:'hint'},q?'No encontramos productos.':'Esta empresa todavía no tiene categorías de disponibilidad.')]));
 }
 await action('ver');
}

/* JPEG for the customer uses a complete, server-provided list. An old photo is
 * kept in storage; never overlay a price of unknown position or leave a stale
 * printed price in a generated image. */
async function renderPricePhoto(page){
 const rows=page.productos||[];
 if(!rows.length)throw Error('No hay productos asociados a esta foto.');
 const canvas=document.createElement('canvas'),w=1080,g=canvas.getContext('2d');
 if(!g)throw Error('Este navegador no permite generar la carta.');
 const wrap=(value,max)=>{const lines=[];let line='';for(const word of String(value).split(/\s+/)){const next=(line?line+' ':'')+word;if(g.measureText(next).width>max&&line){lines.push(line);line=word;}else line=next;}if(line)lines.push(line);return lines;};
 const plan=()=>{g.font='600 30px Arial';return rows.map(p=>({p,lines:wrap(p.nombre,650)}));};
 const artwork={
  almuerzos:['almuerzos',.51,.16,.47,.17],
  empanadas_promos:['empanadas-promos',.72,.31,.16,.095],
  empanadas_sabores:['empanadas-sabores',.12,.57,.36,.135],
  pizzas_family:['pizzas-family',.44,.008,.51,.138],
  pizzas_indi:['pizzas-indi-promos',.70,.042,.293,.218]
 };
 const known=/^mi gusto(?: \(prueba\))?$/i.test(String(sessionLocal.empresa||'').trim())?artwork[page.clave]:null;
 let photo=null;
 if(known){photo=await new Promise(resolve=>{const im=new Image();im.onload=()=>resolve(im);im.onerror=()=>resolve(null);im.src='/chat/carta-wai/'+known[0]+'.jpg';});}
 const banner=photo?210:0;
 const layout=plan();const h=240+banner+layout.reduce((sum,r)=>sum+72+32*(r.lines.length-1),0);
 if(h>12000)throw Error('Esta carta tiene demasiados productos para una sola foto.');
 canvas.width=w;canvas.height=h;
 g.fillStyle='#111110';g.fillRect(0,0,w,h);g.fillStyle='#d7b976';g.fillRect(45,30,w-90,4);
 g.textAlign='center';g.font='700 43px Arial';g.fillStyle='#fff';g.fillText(sessionLocal.empresa||'Carta del comercio',w/2,94,w-96);
 g.font='600 33px Arial';g.fillStyle='#d7b976';g.fillText(page.titulo,w/2,148,w-96);
 if(photo){const [,x,y,cw,ch]=known;const sw=photo.naturalWidth*cw,sh=photo.naturalHeight*ch,scale=Math.min(900/sw,180/sh);const dw=sw*scale,dh=sh*scale;g.drawImage(photo,photo.naturalWidth*x,photo.naturalHeight*y,sw,sh,(w-dw)/2,172,dw,dh);}
 g.textAlign='left';let y=200+banner;
 for(const r of layout){
  g.font='600 30px Arial';g.fillStyle='#f5f5f3';r.lines.forEach((line,i)=>g.fillText(line,48,y+32*i));
  g.font='700 35px Arial';g.textAlign='right';g.fillStyle='#d7b976';g.fillText(new Intl.NumberFormat('es-AR',{style:'currency',currency:'ARS',maximumFractionDigits:2,minimumFractionDigits:0}).format(Number(r.p.precio)),w-48,y);
  g.textAlign='left';y+=48+32*(r.lines.length-1);g.fillStyle='#393630';g.fillRect(48,y,w-96,1);y+=24;
 }
 g.textAlign='center';g.font='22px Arial';g.fillStyle='#d7b976';g.fillText('Disponibilidad según el stock de cada sucursal.',w/2,h-28);
 const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.83));
 if(!blob||blob.size>2097152)throw Error('La foto generada excede el tamaño permitido.');
 return blob;
}
async function renderPriceSettings(host){
 host.classList.add('wai-tab-pad');
 if(!puedeEditarLocal())return;
 const local=sessionLocal?.id,mine=generation,identity=Symbol();host.waiSettings=identity;
 const alive=()=>mine===generation&&host.isConnected&&host.waiSettings===identity&&drawerKind==='config';
 const status=node('p',{class:'hint',role:'status'}),list=node('div',{class:'menu-categories'}),editor=node('div',{class:'menu-editor'});
 host.replaceChildren(node('h2',{},'Precios y carta'),node('p',{class:'hint'},(portal?.administradora===true?'Elegí si el precio cambia únicamente en este local o en toda la empresa, incluidos futuros locales. ':'Los cambios de precio se aplican exclusivamente a este local. ')+'No modifica el stock. Si el producto ya figura en una foto, se genera una carta actualizada con sus precios; los nuevos artículos no se agregan a las fotos.'),status,editor,list);
 let data=null,busy=false;
 async function load(){try{data=await rpc('wai_precios',{p_sucursal:local});if(alive()){paint();if(data.franquicia)status.textContent=data.franquicia.modelo?'Precios compartidos · los cambios se aplican a toda la franquicia.':'Precios compartidos desde '+data.franquicia.nombre+' · solo lectura.';}}catch(e){if(alive())status.textContent=e.message;}}
 function paint(){
  list.replaceChildren(...Object.entries((data?.precios||[]).reduce((acc,p)=>{(acc[p.categoria]??=[]).push(p);return acc;},Object.create(null))).map(([cat,rows])=>node('section',{class:'menu-category'},
    node('div',{class:'menu-category-head','data-color':'azul'},node('h3',{},cat)),
    node('div',{class:'menu-products'},rows.map(p=>node('div',{class:'menu-product'},node('div',{class:'menu-product-name'},node('strong',{},p.nombre),node('small',{},p.precio==null?'Sin precio':new Intl.NumberFormat('es-AR',{style:'currency',currency:'ARS'}).format(Number(p.precio)))),data.franquicia&&!data.franquicia.modelo?null:button('Editar precio',()=>edit(p),'menu-control admin')))))));
 }
 function edit(p){
  if(busy)return;
  const input=node('input',{type:'number',min:0.01,max:100000000,step:'0.01',required:true,'aria-label':'Nuevo precio'});input.value=p.precio??'';
  const scope=node('select',{'aria-label':'Aplicar precio'},data.franquicia?.modelo?null:node('option',{value:'local'},'Solo este local'),portal?.administradora===true?node('option',{value:'empresa'},'Toda la empresa (actuales y futuros locales)'):null);
  if(data.franquicia?.modelo)scope.value='empresa';
  const submit=node('button',{type:'submit',class:'btn primary'},'Guardar precio');
  const form=node('form',{class:'menu-edit-form',onsubmit:async e=>{
   e.preventDefault();if(busy||!alive())return;
   const payload={id:p.id,precio:Number(input.value),alcance:scope.value,...(p.tipo==='producto'?{tipo:'producto'}:{})};
   if(!Number.isFinite(payload.precio)||payload.precio<=0)return;
   busy=true;submit.disabled=true;status.textContent='Comprobando precios y fotos…';
   try{
    const plan=await rpc('wai_precios',{p_sucursal:local,p_accion:'preparar',p_datos:payload});
    if(!alive())return;
    const fotos=[];
    for(const page of plan.fotos||[]){
     status.textContent='Generando foto actualizada: '+page.titulo;
     const blob=await renderPricePhoto(page);
     if(!alive())return;
     const bucket=sb.storage.from('gestlok-chat-cartas'),path=page.sucursal+'/'+crypto.randomUUID()+'.jpg';
     const {error}=await bucket.upload(path,blob,{contentType:'image/jpeg',upsert:false});if(error)throw Error(error.message||'No se pudo actualizar la foto.');
     fotos.push({sucursal:page.sucursal,clave:page.clave,url:bucket.getPublicUrl(path).data.publicUrl});
    }
    if(!alive())return;
    data=await rpc('wai_precios',{p_sucursal:local,p_accion:'guardar',p_datos:{...payload,version:plan.version,fotos}});
    if(alive()){editor.replaceChildren();paint();status.textContent='Precio guardado'+(payload.alcance==='empresa'?' para toda la empresa':' para este local')+(fotos.length?' y '+fotos.length+(fotos.length===1?' foto actualizada.':' fotos actualizadas.'):'.');}
   }catch(e){if(alive())status.textContent=e.message||'No se pudo guardar. Revisá la carta y volvé a intentar.';}
   finally{busy=false;submit.disabled=false;}
  }},node('h3',{},p.nombre),node('label',{},'Nuevo precio (ARS)',input),node('label',{},'Aplicar a',scope),node('p',{class:'hint'},'Las fotos asociadas se actualizan con este precio. Las promociones mantienen su precio propio, que también podés editar.'),submit,button('Cancelar',()=>{if(!busy)editor.replaceChildren();},'btn'));
  editor.replaceChildren(form);form.scrollIntoView({block:'nearest'});input.focus();
 }
 await load();
}

async function renderBackupSettings(host,local){
 if(pilotActive()){host.replaceChildren(node('h2',{},'Servidor central'),node('p',{class:'hint'},'Durante el piloto atiende exclusivamente la central. Los respaldos permanecen desactivados y las vinculaciones se conservan.'));return;}
 if(local)host.classList.add('wai-tab-pad');
 const mine=generation,identity=Symbol();host.waiSettings=identity;
 const alive=()=>mine===generation&&!destroyed&&host.isConnected&&host.waiSettings===identity&&(!local||drawerKind==='config');
 const status=node('p',{role:'status',class:'hint'}),list=node('div',{class:'wai-settings'}),codeHost=node('div');
 const heading=node('h2',{},local?'Servidor y vinculación':'Equipos de respaldo por sucursal');
 const url=local?(trialEnvironment()?new URL(portalHref(slug),location.origin).href:'https://gestlok.com.ar/wai/'):'';
 const html=local?'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>GESTLOK WAI</title><h1>GESTLOK WAI</h1><p>Ingresá con tu cuenta autorizada para esta sucursal.</p><a href="'+url+'">Abrir GESTLOK WAI</a>':'';
 const instructions=local?node('section',{class:'wai-setting-card wai-download-card'},node('strong',{},'Instalador Windows · '+sessionLocal.nombre),node('a',{class:'btn primary',href:trialEnvironment()?'https://github.com/mgstock-app/mgstock-app.github.io/releases/download/wai-local-ensayo/GESTLOK-WAI-ENSAYO-Windows.exe':'https://github.com/mgstock-app/mgstock-app.github.io/releases/download/wai-local-v1/GESTLOK-WAI.exe',target:'_blank',rel:'noopener noreferrer'},'⬇ Descargar instalador Windows (.exe)'),node('strong',{},'Acceso web opcional'),node('p',{class:'hint'},'Es un acceso directo (archivo .html) para abrir el panel en otra PC o teléfono e ingresar con tu usuario y contraseña. No es el instalador del respaldo, no contiene claves ni el servidor global.'),node('a',{class:'btn',href:'data:text/html;charset=utf-8,'+encodeURIComponent(html),download:'GESTLOK-WAI-'+slug+'.html'},'Descargar acceso web (.html) — no instala el motor'),node('a',{class:'btn',href:url,target:'_blank',rel:'noopener'},'Abrir WAI'),node('p',{class:'hint'},'iPhone / iPad · App de gestión: en Safari, Compartir → Agregar a inicio. iOS no permite un servidor continuo con la pantalla apagada.')):null;
 host.replaceChildren(heading,instructions,node('section',{class:'wai-setting-card'},node('strong',{},'Respaldo autónomo'),node('p',{class:'hint'},'Instalá GESTLOK WAI una sola vez en la PC Windows de tu sucursal. Abrí WAI, ingresá con tu usuario y escaneá el QR de WhatsApp. La PC se autoriza automáticamente, sin copiar códigos. El motor inicia al ingresar a Windows y recupera la conexión cuando vuelve internet si WhatsApp conserva la sesión. Mantené la PC encendida y con internet para atender.'),status,list,codeHost));
 let busy=false,pairTimer=0,pairField=null,pairType=null;
 const stopPairPoll=()=>{clearInterval(pairTimer);pairTimer=0;pairField=null;pairType=null;};
 // Confirmación dentro del panel: algunos navegadores integrados no muestran confirm().
 const ask=(text,yes,fn)=>{stopPairPoll();codeHost.replaceChildren(node('div',{class:'wai-setting-card wai-inline-confirm',role:'alertdialog','aria-label':'Confirmar'},node('p',{},text),node('div',{class:'actions'},button(yes,()=>{codeHost.replaceChildren();fn();},'btn primary'),button('Cancelar',()=>codeHost.replaceChildren(),'btn'))));codeHost.querySelector('button')?.focus();};
 const call=(action='listar',id=null)=>rpc('wai_respaldo_panel',{p_sucursal:local,p_accion:action,p_dispositivo:id});
 async function update(action='listar',id=null,quiet=false){
  if(busy||!alive())return;busy=true;if(!quiet)status.textContent='Consultando…';
  try{
   const d=await call(action,id);if(!alive())return;
   if(action==='codigo'||action==='codigo_android'){
    stopPairPoll();
    const android=action==='codigo_android';
    const code=(android?'A':'')+(trialEnvironment()?'T-':'P-')+d.codigo;
    const field=node('input',{type:'text',readonly:true,value:code,'aria-label':'Código de vinculación'});
    codeHost.replaceChildren(node('div',{class:'wai-setting-card'},node('strong',{},(android?'Android':'Windows')+' · Código privado · vence en 10 minutos'),node('p',{class:'hint'},'Pegalo en '+(android?'la aplicación Android':'el instalador de esta PC')+'. Autoriza automáticamente el equipo. No compartas el código. Se usa una sola vez y únicamente para esta sucursal.'),field,button('Copiar código',async()=>{try{await navigator.clipboard.writeText(code);status.textContent='Código copiado.';}catch{field.select();}},'btn'),button('Ocultar código',()=>{stopPairPoll();codeHost.replaceChildren();},'btn')));
    pairField=field;pairType=android?'android':'windows';
    pairTimer=setInterval(()=>{if(!alive()||!codeHost.contains(field)){stopPairPoll();return;}if(!document.hidden)void update('listar',null,true);},4000);
    setTimeout(()=>{if(alive()&&codeHost.contains(field)){stopPairPoll();codeHost.replaceChildren();}},600000);
    status.textContent='Código preparado.';return;
   }
   const paired=pairField&&codeHost.contains(pairField)&&(d.equipos||[]).some(x=>x.tipo===pairType&&x.aprobado&&!x.revocado);
   if(quiet&&!paired)return;
   const isAdmin=d.administradora===true;
   // Download is available to every local; server-side authorization remains unchanged.
   const installURL=trialEnvironment()?'https://github.com/mgstock-app/mgstock-app.github.io/releases/download/wai-local-ensayo/GESTLOK-WAI-ENSAYO-Windows.exe':'https://github.com/mgstock-app/mgstock-app.github.io/releases/download/wai-local-v1/GESTLOK-WAI.exe';
   const androidURL=trialEnvironment()?'https://github.com/mgstock-app/mgstock-app.github.io/releases/download/wai-local-ensayo/GESTLOK-WAI-ENSAYO-Android.apk':'https://github.com/mgstock-app/mgstock-app.github.io/releases/download/wai-local-android-v1/GESTLOK-WAI-Android.apk';
   const actions=node('div',{class:'actions'},button('Actualizar equipos',()=>void update(),'btn'),
    trialEnvironment()&&portal?.administradora===true?node('a',{class:'btn',href:'https://github.com/mgstock-app/mgstock-app.github.io/releases/download/wai-local-ensayo/GESTLOK-WAI-ENSAYO-Windows.exe',download:'',rel:'noopener noreferrer'},'⬇ Windows · ensayo (.exe)'):null,
    trialEnvironment()&&portal?.administradora===true?node('a',{class:'btn',href:'https://github.com/mgstock-app/mgstock-app.github.io/releases/download/wai-local-ensayo/GESTLOK-WAI-ENSAYO-Android.apk',download:'',rel:'noopener noreferrer'},'⬇ Android · ensayo (.apk)'):null,
    local?node('a',{class:'btn primary',href:installURL,target:'_blank',rel:'noopener noreferrer'},trialEnvironment()?'⬇ Instalador de ensayo para Windows':'⬇ Descargar GESTLOK WAI para Windows'):null,
    local&&d.habilitado&&!(d.equipos||[]).some(x=>x.tipo==='windows'&&x.aprobado&&!x.revocado)?button('Generar código de vinculación',()=>void update('codigo'),'btn'):null,
    local&&d.android_habilitado?node('a',{class:'btn primary',href:androidURL,target:'_blank',rel:'noopener noreferrer'},trialEnvironment()?'⬇ APK de ensayo para Android':'⬇ Descargar GESTLOK WAI para Android'):null,
    local&&d.android_habilitado&&!(d.equipos||[]).some(x=>x.tipo==='android'&&x.aprobado&&!x.revocado)?button('Código para Android',()=>void update('codigo_android'),'btn primary'):null,
    isAdmin&&!local&&d.habilitado&&(trialEnvironment()||d.android_habilitado)?button(d.android_habilitado?'Pausar respaldo Android':'Habilitar respaldo Android',()=>{
     ask(d.android_habilitado?'¿Pausar los teléfonos Android? Las PC y el servidor central no cambian.':'¿Habilitar Android después de publicar el instalador único y verificar la recuperación con la pantalla apagada y datos móviles?',d.android_habilitado?'Sí, pausar Android':'Sí, habilitar Android',()=>void update(d.android_habilitado?'deshabilitar_android':'habilitar_android'));
    },'btn'):null,
    isAdmin&&!local?button(d.habilitado?'Deshabilitar respaldo local':'Habilitar respaldo local',()=>{
     ask(d.habilitado?'¿Pausar los conectores de respaldo local? El servidor central conserva sus líneas.':'¿Habilitar respaldo local después de verificar que el instalador fue publicado y el conector central actualizado?',d.habilitado?'Sí, pausar':'Sí, habilitar',()=>void update(d.habilitado?'deshabilitar':'habilitar'));
    },'btn'):null);
   const cards=(d.equipos||[]).map(x=>{
    const online=Date.parse(x.senal_at||'')>Date.now()-45000;
    return node('article',{class:'wai-setting-card'},node('strong',{},x.nombre),node('small',{class:'hint'},(x.empresa||'')+' · '+(x.local||'')+' · '+(x.tipo==='android'?'Android (respaldo 4)':'Windows (principal)')),
      x.aprobado&&!x.revocado?node('small',{class:'wai-health-ok'},'Equipo autorizado'):null,
      node('span',{class:x.revocado?'wai-health-warn':x.atendiendo?'wai-health-ok':'hint'},x.revocado?'Revocado':!x.aprobado?'Registro anterior sin autorización. Revocalo y vinculá con un código nuevo.':(!d.habilitado||(x.tipo==='android'&&!d.android_habilitado))?'Pausado':x.atendiendo?'Atendiendo el local':!x.preparado?'Esperando la clave de la sesión existente':online?'Esperando el turno':'Equipo sin señal'),
      node('div',{class:'actions'},
      !x.revocado?button('Revocar equipo',()=>{ask('¿Desvincular este equipo? No es necesario revocarlo para actualizarlo. Dejará de sincronizar. Se conserva el historial. Si ya no es confiable, revisá también los dispositivos vinculados de WhatsApp.','Sí, desvincular',()=>void update('revocar',x.id));},'btn danger'):null));
   });
   list.replaceChildren(node('p',{class:'hint'},d.habilitado?'Windows sincroniza en segundo plano al iniciar sesión. Instalá la edición con actualización automática una sola vez: las próximas mejoras compatibles del motor se descargan solas cuando no hay envíos en curso. F5 actualiza el panel; no hace falta otro código ni QR. La atención local requiere que la PC permanezca encendida y con internet.':'Podés descargar el instalador Windows. La autorización del equipo requiere habilitar el respaldo local.'),
    
    actions,...(cards.length?cards:[node('p',{class:'hint'},'Todavía no hay equipos registrados.')]));
   if(paired){
    stopPairPoll();codeHost.replaceChildren(node('p',{class:'wai-health-ok',role:'status'},'¡Equipo vinculado y autorizado automáticamente!'));status.textContent='';
   }else if(!quiet)status.textContent='';
  }catch(e){if(alive()&&!quiet){
   const missing=/wai_respaldo_panel|schema cache|no existe|does not exist/i.test(e.message||'');
   status.textContent=missing?'Respaldo autónomo pendiente de publicación para producción. El acceso al panel no depende de este servicio.':e.message?.includes('Solo')?'Solo el dueño y la administradora pueden gestionar los equipos.':e.message?.includes('Ya existe un equipo')?'Ya existe un equipo autorizado de este tipo. Revocalo primero.':'No pudimos consultar el estado del respaldo. Volvé a intentar.';
   if(!missing&&!e.message?.includes('Ya existe un equipo'))list.replaceChildren(button('Reintentar',()=>void update(),'btn'));else if(missing)list.replaceChildren();
  }}
  finally{busy=false;}
 }
 await update();
}

async function renderWaiExclusions(host){
 host.classList.add('wai-tab-pad');
 const me=generation,local=sessionLocal?.id,identity=Symbol();host.waiSettings=identity;
 const alive=()=>generation===me&&host.isConnected&&host.waiSettings===identity&&drawerKind==='config';
 const number=node('input',{type:'tel',required:true,placeholder:'+54911…',autocomplete:'off','aria-label':'Número excluido'});
 const name=node('input',{type:'text',maxlength:60,placeholder:'Dueño, gerente, proveedor…','aria-label':'Referencia'});
 const status=node('p',{class:'hint',role:'status'}),list=node('div');
 const submit=node('button',{type:'submit',class:'btn primary'},'Agregar número excluido');
 let busy=false;
 async function change(action,n=null,ref=null){
  if(busy||!alive())return;busy=true;submit.disabled=true;status.textContent='Actualizando…';
  try{
   const data=await rpc('panel_whatsapp_excluidos',{p_sucursal:local,p_accion:action,p_numero:n,p_nombre:ref});
   if(!alive())return;
   if(!Array.isArray(data?.numeros))throw Error('No se pudo comprobar la lista.');
   list.replaceChildren(...(data.numeros.length?data.numeros.map(x=>node('article',{class:'connection-card'},node('strong',{},x.nombre||'Sin referencia'),node('p',{},x.numero),button('Quitar de exclusiones',async()=>{if(await confirmInPanel('¿Quitar este número? Podrá recibir atención de WAI cuando vuelva a escribir.',{accept:'Quitar de exclusiones'}))void change('quitar',x.numero);},'btn'))):[node('p',{class:'hint'},'No hay números excluidos.')]));
   status.textContent=action==='ver'?'Lista privada de este local.':action==='agregar'?'Número excluido.':'Exclusión actualizada.';
   if(action==='agregar'){number.value='';name.value='';}
  }catch(e){if(alive())status.textContent=e.message;}
  finally{busy=false;if(alive())submit.disabled=false;}
 }
 const form=node('form',{class:'wai-settings',onsubmit:e=>{e.preventDefault();const n=number.value.trim().replace(/[\s()-]/g,'');if(!/^\+[1-9]\d{7,14}$/.test(n)){const d=n.replace(/\D/g,'');status.textContent=!n.startsWith('+')?'Ingresá el número con + y código de país (ej.: +54 9 11 1234-5678).':/[^+\d]/.test(n)?'El número solo puede tener dígitos después del +.':d.length<8?'El número es demasiado corto: incluí código de país, área y número (ej.: +54 9 11 1234-5678).':'El número es demasiado largo: revisá que no tenga dígitos de más.';return;}void change('agregar',n,name.value.trim());}},node('label',{},'Número internacional',number),node('label',{},'Referencia (opcional)',name),submit);
 host.replaceChildren(node('h2',{},'Números excluidos del bot'),node('p',{class:'hint'},'Estos números no reciben respuestas automáticas. Podés atenderlos manualmente desde WhatsApp; no se bloquea el contacto. La administración y los usuarios autorizados comparten la lista de esta sucursal.'),form,status,list);
 void change('ver');
}
// Only the same-local public image bucket is writable; no arbitrary URL is fetched.
function waiPhotoField(local,initial,alive,publicidad=false,permitirQuitar=true){
 if(settingsDiagnostic)return {view:node('div',{class:'wai-setting-card'},node('p',{class:'hint'},initial?'Imagen guardada. Se conserva sin descargarla.':'Sin imagen guardada.')),value:()=>initial||'',busy:()=>false};
 let url=initial||'',uploading=false;
 const photo=node('img',{alt:'Vista previa de la foto',style:'max-width:100%;max-height:220px;object-fit:contain;border-radius:8px',hidden:!url});
 const file=node('input',{type:'file',accept:'image/jpeg,image/png,image/webp','aria-label':'Elegir foto'});
 const message=node('small',{class:'hint',role:'status'});
 const preview=()=>{photo.hidden=!url;if(url)photo.src=url;else photo.removeAttribute('src');};
 const upload=button('Subir foto',async()=>{
  if(uploading||!alive())return;const f=file.files?.[0],ext={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'}[f?.type];
  if(!f||!ext||f.size>2097152){message.textContent='Elegí JPG, PNG o WebP de hasta 2 MB.';return;}
  uploading=true;upload.disabled=true;message.textContent='Cargando…';
  try{
   const bucket=sb.storage.from('gestlok-chat-cartas'),path=local+'/'+(publicidad?'ad'+crypto.randomUUID().slice(2):crypto.randomUUID())+'.'+ext;
   const {error}=await bucket.upload(path,f,{contentType:f.type,upsert:false});if(error)throw error;
   if(!alive())return;url=bucket.getPublicUrl(path).data.publicUrl;preview();message.textContent='Foto lista. Guardá la configuración para aplicarla.';
  }catch{if(alive())message.textContent='No pudimos subir la foto. Revisá el formato y tus permisos.';}
  finally{uploading=false;upload.disabled=false;}
 },'btn');
 const remove=button('Quitar foto',()=>{if(uploading)return;url='';preview();message.textContent='Guardá para quitar la asociación. No se borra la imagen original.';},'btn');
 preview();return {view:node('div',{class:'wai-setting-card'},photo,file,node('div',{class:'actions'},upload,permitirQuitar?remove:null),message),value:()=>url,busy:()=>uploading};
}
async function renderLocalPhotos(host){
 const local=sessionLocal?.id, me=generation, identity=Symbol();
 host.waiSettings=identity;
 const alive=()=>me===generation&&sessionLocal?.id===local&&drawerKind==='config'&&host.isConnected&&host.waiSettings===identity;
 const status=node('p',{class:'hint',role:'status'},'Cargando fotos…'),list=node('div',{class:'wai-settings'});
 host.replaceChildren(node('h2',{},'Fotos de este local'),node('p',{class:'hint'},'Reemplazá la foto de un botón de la carta. Las otras sucursales conservan sus fotos.'),status,list);
 const paint=rows=>{
  if(!alive())return;
  list.replaceChildren(...(rows.length?rows.map(p=>{
   const photo=waiPhotoField(local,p.imagen_url,alive,false,false);
   const save=button('Guardar foto',async()=>{
    if(!alive()||save.disabled||photo.busy())return;
    const url=photo.value();
    if(!url||url===p.imagen_url){status.textContent='Elegí y subí una foto nueva antes de guardar.';return;}
    save.disabled=true;status.textContent='Guardando…';
    try{
     const current=await rpc('wai_fotos_locales',{p_sucursal:local,p_clave:p.clave,p_version:p.version,p_url:url});
     if(alive()){
      const updated=current.find(x=>x.clave===p.clave);
      if(!updated||updated.imagen_url!==url)throw Error('No se pudo confirmar el guardado.');
      p.imagen_url=updated.imagen_url;p.version=updated.version;
      status.textContent='Foto guardada solo para '+sessionLocal.nombre+'.';
     }
    }catch(e){if(alive())status.textContent=e.message;}
    finally{if(alive())save.disabled=false;}
   },'btn primary');
   return node('article',{class:'wai-setting-card'},node('strong',{},p.titulo),photo.view,save);
  }):[node('p',{class:'hint'},'Todavía no hay botones con fotos para editar en este local.')]));
 };
 try{const rows=await rpc('wai_fotos_locales',{p_sucursal:local});if(alive()){status.textContent='';paint(rows);}}
 catch(e){if(alive())status.textContent=e.message;}
}
async function renderCartaEditor(host){
 host.classList.add('wai-tab-pad');
 const me=generation,local=sessionLocal?.id,identity=Symbol();host.waiSettings=identity;
 const alive=()=>me===generation&&drawerKind==='config'&&host.isConnected&&host.waiSettings===identity;
 host.replaceChildren(node('p',{class:'hint'},'Cargando botones del local…'));
 try{
  let data=await rpc('wai_carta_editor',{p_sucursal:local});if(!alive())return;
  const list=node('div',{class:'wai-settings'}),status=node('p',{class:'hint',role:'status'});
  const header=node('div',{class:'actions'},data.franquicia&&!data.franquicia.modelo?node('p',{class:'hint'},'Carta compartida desde '+data.franquicia.nombre+' · solo lectura.'):button('+ Agregar botón',()=>edit(null),'btn primary'));
  function show(){if(!alive())return;showPhotos();list.replaceChildren(...(data.paginas.length?data.paginas.map(p=>node('article',{class:'wai-setting-card'},node('strong',{},p.titulo),node('p',{class:'hint'},(p.activa?'Activo':'Archivado')+' · Orden '+p.orden+' · '+(p.categorias||[]).join(', ')),p.imagen_url?node('img',{src:p.imagen_url,alt:'Foto de '+p.titulo,style:'max-width:100%;max-height:130px;object-fit:contain'}):null,data.franquicia&&!data.franquicia.modelo?null:button('Editar',()=>edit(p),'btn'))):[node('p',{class:'hint'},'Todavía no hay botones de carta. Agregá el primero cuando quieras.')]));}
  function edit(p){
   const title=node('input',{type:'text',maxlength:60,required:true,value:p?.titulo||''});
   const order=node('input',{type:'number',min:0,max:9999,required:true,value:p?.orden??Math.min(9999,Math.max(0,...data.paginas.map(x=>x.orden))+10)});
   const enabled=node('input',{type:'checkbox',checked:p?.activa!==false});
   const photo=waiPhotoField(local,p?.imagen_url,alive);
   const cats=[...new Set([...data.categorias.map(c=>c.nombre),...(p?.categorias||[])])];
   const catFields=cats.map(n=>({n,field:node('input',{type:'checkbox',checked:(p?.categorias||[]).includes(n)})}));
   const productRows=data.productos.map(x=>({n:x.nombre,c:x.categoria,field:node('input',{type:'checkbox',checked:(p?.productos_nombres||[]).includes(x.nombre)})}));
   const legacy=(p?.productos_nombres||[]).filter(n=>!productRows.some(x=>x.n===n)).map(n=>({n,c:null,field:node('input',{type:'checkbox',checked:true})}));
   const products=productRows.concat(legacy),productList=node('div');
   const all=node('input',{type:'checkbox',checked:!(p?.productos_nombres||[]).length});
   const catList=node('div',{},...catFields.map(x=>node('label',{class:'wai-check'},x.field,x.n)));
   function sync(){const selected=new Set(catFields.filter(x=>x.field.checked).map(x=>x.n));productList.replaceChildren(...products.filter(x=>x.c===null||selected.has(x.c)).map(x=>node('label',{class:'wai-check'},x.field,x.n+(x.c?' · '+x.c:' (asociación anterior)'))));productList.hidden=all.checked;}
   for(const x of catFields)x.field.addEventListener('change',sync);all.addEventListener('change',sync);sync();
   const detail=node('select',{},node('option',{value:''},'Sin foto de detalle'),...data.paginas.filter(x=>x.clave!==p?.clave).map(x=>node('option',{value:x.clave},x.titulo)));detail.value=p?.detalle_clave||'';
   const group=node('input',{type:'text',maxlength:120,value:p?.detalle_grupo||'',placeholder:'Ej.: empanadas'});
   const save=node('button',{type:'submit',class:'btn primary'},'Guardar botón');
   const form=node('form',{class:'wai-settings',onsubmit:async e=>{
    e.preventDefault();if(photo.busy()||!alive()||save.disabled)return;
    if(enabled.checked&&!photo.value()){status.textContent='Subí una foto para activar esta opción visual.';return;}
    const selected=catFields.filter(x=>x.field.checked).map(x=>x.n);
    const names=all.checked?[]:products.filter(x=>x.field.checked&&(x.c===null||selected.includes(x.c))).map(x=>x.n);
    if(!all.checked&&!names.length){status.textContent='Elegí productos o activá Todos los productos.';return;}
    if(p?.activa&&!enabled.checked&&!await confirmInPanel('¿Archivar esta opción? Su configuración y su historial se conservan.',{accept:'Archivar'}))return;
    if(!form.isConnected||!alive()||save.disabled)return;
    save.disabled=true;status.textContent='Guardando…';
    try{data=await rpc('wai_carta_editor',{p_sucursal:local,p_cambio:{clave:p?.clave||null,version:p?.version||null,titulo:title.value.trim(),imagen_url:photo.value(),orden:Number(order.value),activa:enabled.checked,categorias:selected,productos_nombres:names,detalle_clave:detail.value||null,detalle_grupo:detail.value?group.value.trim():null}});if(alive()){status.textContent='Botón guardado para este local.';show();}}
    catch(err){if(alive())status.textContent=err.message;}finally{save.disabled=false;}
   }},node('h3',{},p?'Editar opción':'Nueva opción'),node('label',{},'Nombre que ve el cliente',title),node('label',{class:'wai-check'},enabled,'Opción activa (destildá para archivar)'),node('label',{},'Orden',order),node('h4',{},'Foto asociada'),photo.view,node('h4',{},'Categorías de la carta'),catList,node('label',{class:'wai-check'},all,'Todos los productos de las categorías elegidas'),productList,node('details',{},node('summary',{},'Foto adicional para elegir gustos u opciones'),node('label',{},'Otra foto de carta',detail),node('label',{},'ID del grupo de opciones del producto',group),node('p',{class:'hint'},'Opcional: conservá el vínculo existente o dejalo vacío. El grupo debe coincidir con el configurado en Carta y precios.')),save,button('Cancelar',()=>{status.textContent='';show();},'btn'));
   list.replaceChildren(form);status.textContent='';
  }
  // Fotos por categoría (opcionales, por sucursal): cada una es un botón visual de esa sola categoría.
  const photos=node('section',{class:'wai-category-photos','aria-label':'Fotos por categoría'});
  const photoStatus=node('p',{class:'hint',role:'status'});
  let photoBusy=false;
  const own=cat=>data.paginas.filter(p=>(p.categorias||[]).length===1&&p.categorias[0]===cat&&!(p.productos_nombres||[]).length&&!p.detalle_clave);
  const save=async(change,done)=>{
   if(photoBusy||!alive())return false;photoBusy=true;photos.querySelectorAll('button,input').forEach(x=>x.disabled=true);photoStatus.textContent='Guardando…';
   try{data=await rpc('wai_carta_editor',{p_sucursal:local,p_cambio:change});if(!alive())return false;photoStatus.textContent=done;show();return true;}
   catch(err){if(alive())photoStatus.textContent=err.message||'No se pudo guardar.';return false;}
   finally{photoBusy=false;if(alive())photos.querySelectorAll('button,input').forEach(x=>x.disabled=false);}
  };
  const changeOf=(p,cat,extra)=>({clave:p?.clave||null,version:p?.version||null,titulo:p?.titulo||cat.slice(0,60),imagen_url:p?.imagen_url||'',orden:p?.orden??Math.min(9999,Math.max(0,...data.paginas.map(x=>x.orden))+10),activa:p?.activa!==false,categorias:[cat],productos_nombres:[],detalle_clave:null,detalle_grupo:null,...extra});
  function photoEditor(cat,p,row){
   const field=waiPhotoField(local,p?.imagen_url,alive);
   const ok=button('Guardar foto',async()=>{
    if(field.busy())return;
    if(!field.value()){photoStatus.textContent='Subí una foto primero. Para dejar de enviarla usá «Quitar del WhatsApp».';return;}
    await save(changeOf(p,cat,{imagen_url:field.value(),activa:true}),'Foto de «'+cat+'» guardada para '+(sessionLocal?.nombre||'este local')+'.');
   },'btn primary');
   row.replaceChildren(node('strong',{},cat),field.view,node('div',{class:'actions'},ok,button('Cancelar',()=>{if(!photoBusy)showPhotos();},'btn')));
  }
  function showPhotos(){
   if(!alive())return;
   const cats=data.categorias.filter(c=>c.activa!==false).map(c=>c.nombre);
   const active=data.paginas.filter(p=>p.activa).length;
   photos.replaceChildren(node('h3',{},'Fotos por categoría'),
    node('p',{class:'hint'},'Opcional y solo para '+(sessionLocal?.nombre||'este local')+'. Cuando el cliente pide la carta, cada categoría con foto aparece como opción y recibe su foto con los productos de esa categoría. Sin fotos, el asistente ofrece los productos sin imágenes. Usás '+active+' de 6 botones activos.'),photoStatus,
    ...(cats.length?cats.map(cat=>{
     const mine=own(cat),p=mine.find(x=>x.activa)||mine[0]||null,row=node('article',{class:'wai-setting-card wai-category-photo'});
     const state=!p?'Sin foto':p.activa?'Se envía por WhatsApp':'Guardada, no se envía';
     row.append(...[node('strong',{},cat),node('span',{class:p?.activa?'wai-health-ok':'hint'},state),
      p?.imagen_url?node('img',{src:p.imagen_url,alt:'Foto de '+cat,loading:'lazy'}):null,
      node('div',{class:'actions'},
       button(p?.imagen_url?'Cambiar foto':'Agregar foto',()=>{if(!photoBusy)photoEditor(cat,p,row);},'btn'),
       p&&p.activa?button('Quitar del WhatsApp',()=>void save(changeOf(p,cat,{activa:false}),'La foto de «'+cat+'» ya no se envía. Queda guardada por si querés volver a usarla.'),'btn'):null,
       p&&!p.activa&&p.imagen_url?button('Volver a enviar',()=>void save(changeOf(p,cat,{activa:true}),'La foto de «'+cat+'» se vuelve a enviar.'),'btn'):null),
      mine.length>1?node('small',{class:'hint'},'Hay '+mine.length+' botones solo de esta categoría; se muestra el activo. Revisalos en la lista de abajo.'):null].filter(Boolean));
     return row;
    }):[node('p',{class:'hint'},'Este local todavía no tiene categorías en su carta.')]));
  }
  host.replaceChildren(node('h2',{},'Botones y respuestas'),node('p',{class:'hint'},'Cada comercio edita su propia carta visual (hasta 6 botones activos). El nombre será la opción que recibe el cliente; podés asociar una foto, elegir productos, ordenar o archivar. Los precios se toman del catálogo del local. Para consultas o servicios sin pedido, usá Editar respuestas de atención.'),photos,node('h3',{},'Todos los botones de la carta'),header,status,list);show();
 }catch(err){if(alive())host.replaceChildren(node('p',{class:'error'},err.message));}
}
function orderLinkForm(r,enlaces,{disabled=()=>false,onSaved=()=>{}}={}){
  const current=enlaces.find(x=>x.tenant===r.tenant&&x.local_id===r.local_id)?.url||'';
  const input=node('input',{type:'url',value:current,maxlength:2048,placeholder:'https://…',disabled:disabled()||!r.id,'aria-label':'Enlace para realizar pedidos de '+r.nombre});
  const feedback=node('p',{role:'status','aria-live':'polite',class:'hint'});
  const save=node('button',{type:'submit',class:'btn primary',disabled:disabled()||!r.id},'Guardar enlace');
  return node('form',{class:'wa-admin-order-link',onsubmit:async e=>{
   e.preventDefault();if(save.disabled)return;
   const url=input.value.trim();
   if(url){try{const parsed=new URL(url);if(!['https:','http:'].includes(parsed.protocol)||!parsed.hostname||parsed.username||parsed.password||/\s|\\/.test(url))throw Error();}catch{feedback.textContent='Ingresá una URL válida que empiece con https:// o http://.';return;}}
   save.disabled=input.disabled=true;feedback.textContent='Guardando enlace…';
   try{
    const result=await rpc('wai_admin_enlace_pedidos',{p_accion:'guardar',p_tenant:r.tenant,p_local:r.local_id,p_url:url});
    if(!Array.isArray(result))throw Error('No se confirmó el guardado.');
    enlaces=result;onSaved(result);input.value=result.find(x=>x.tenant===r.tenant&&x.local_id===r.local_id)?.url||'';
    feedback.textContent='Enlace guardado exitosamente.';
   }catch(err){feedback.textContent=err.message||'No se pudo guardar el enlace.';}
   finally{save.disabled=input.disabled=false;}
  }},node('h4',{},'Enlace para realizar pedidos'),node('label',{},'URL externa de pedidos',input),node('p',{class:'hint'},'El bot enviará este enlace al elegir Hacer un pedido. Dejalo vacío para usar la opción actual.'),save,feedback);
 }
function orderMessageForm(r,data,{disabled=()=>false}={}){
 if(data.franquicia&&!data.franquicia.modelo)return node('section',{class:'wa-admin-order-message'},node('h4',{},'Mensaje automático para realizar pedidos'),node('p',{class:'hint'},'Mensaje compartido desde '+data.franquicia.nombre+' · solo lectura. WAI utiliza el enlace guardado de este local.'),node('p',{style:'white-space:pre-wrap'},data.plantilla));
 const answer=node('textarea',{rows:10,maxlength:850,required:true,'aria-label':'Mensaje de pedidos de '+r.nombre});answer.value=data.plantilla;
 const feedback=node('p',{role:'status','aria-live':'polite',class:'hint'});
 const save=node('button',{type:'submit',class:'btn primary'},'Guardar mensaje');
 const restore=button('Restaurar mensaje original',()=>{answer.value=data.predeterminado;feedback.textContent='Mensaje original listo. Presioná Guardar mensaje para aplicarlo.';},'btn');
 async function submit(e){
  e.preventDefault();if(save.disabled||disabled())return;
  const text=answer.value.trim();
  if(!text||text.length>850||text.split('{{enlace}}').length!==2){feedback.textContent='Incluí {{enlace}} una sola vez y usá hasta 850 caracteres.';return;}
  save.disabled=answer.disabled=restore.disabled=true;feedback.textContent='Guardando mensaje…';
  try{
   const result=await rpc('wai_admin_mensaje_pedido',{p_accion:text===data.predeterminado?'restaurar':'guardar',p_tenant:r.tenant,p_local:r.local_id,p_plantilla:text});
   if(result?.sucursal_id!==r.id||typeof result.plantilla!=='string')throw Error('No se confirmó el guardado del mensaje.');
   if(disabled())return;
   data=result;answer.value=result.plantilla;feedback.textContent=data.franquicia?.modelo?'Mensaje guardado exitosamente para toda la franquicia.':'Mensaje guardado exitosamente para '+r.nombre+'.';
  }catch(err){if(!disabled())feedback.textContent=err.message||'No se pudo guardar el mensaje.';}
  finally{save.disabled=answer.disabled=restore.disabled=false;}
 }
 return node('form',{class:'wa-admin-order-message',onsubmit:submit},node('h4',{},'Mensaje automático para realizar pedidos'),
  node('p',{class:'hint'},'Se envía al cliente cuando hace un pedido con el enlace externo del local. Podés cambiar el saludo, texto y emojis.'),
  node('label',{},'Mensaje de '+r.nombre,answer),
  node('p',{class:'hint'},'Dejá {{enlace}} una sola vez en el texto: WAI lo reemplaza por el enlace guardado de esta tienda. El aviso de local cerrado se agrega automáticamente donde corresponda.'),
  node('div',{class:'actions'},save,restore),feedback);
}
async function renderOrderMessageSettings(host,store,current){
 host.replaceChildren(node('p',{class:'hint'},'Cargando mensaje de pedidos…'));
 try{
  const data=await rpc('wai_admin_mensaje_pedido',{p_accion:'obtener',p_tenant:store.tenant,p_local:store.local_id});
  if(!current()||!host.isConnected)return;
  if(data?.sucursal_id!==store.id||typeof data.plantilla!=='string'||typeof data.predeterminado!=='string')throw Error('No se pudo consultar el mensaje de este local.');
  host.replaceChildren(orderMessageForm(store,data,{disabled:()=>!current()||!host.isConnected}));
 }catch(e){if(current()&&host.isConnected)host.replaceChildren(node('p',{class:'error'},e.message),button('Reintentar mensaje',()=>void renderOrderMessageSettings(host,store,current),'btn'));}
}
async function renderPublicidadSettings(host){
 host.classList.add('wai-tab-pad');
 const mine=generation,id=sessionLocal?.id;
 const current=()=>mine===generation&&sessionLocal?.id===id&&drawerKind==='config'&&host.isConnected;
 host.replaceChildren(node('p',{class:'hint'},'Cargando publicidad…'));
 try{
  const data=await rpc('wai_publicidad_config',{p_sucursal:id});
  if(!current())return;
  if(data?.sucursal_id!==id)throw Error('No se pudo consultar la publicidad de este local.');
  const canalActivo=node('input',{type:'checkbox',checked:data.modo!=='publicidad','aria-label':'Activar envío manual del canal'});
  const answer=node('textarea',{rows:6,maxlength:1000,placeholder:'Ej.: ¡Buen día! Estamos abiertos. Hoy tenemos menú del día…','aria-label':'Texto publicitario'});answer.value=data.texto||'';
  const photo=waiPhotoField(id,data.imagen_url,current,true);
  const status=node('p',{class:'hint',role:'status','aria-live':'polite'},data.configurado?'Publicidad guardada.':'Todavía no hay publicidad configurada.');
  const save=node('button',{type:'submit',class:'btn primary'},'Guardar publicidad');
  const form=node('form',{class:'wa-admin-order-message',onsubmit:async e=>{
   e.preventDefault();if(!current()||save.disabled)return;
   if(photo.busy()){status.textContent='Esperá a que termine de subir la imagen.';return;}
   const text=answer.value.trim(),url=photo.value();
   if(!text&&!url){status.textContent='Sin contenido, el botón Publicidad quedará desactivado.';}
   save.disabled=answer.disabled=canalActivo.disabled=true;photo.view.querySelectorAll('input,button').forEach(el=>el.disabled=true);
   status.textContent='Guardando…';
   try{
    const result=await rpc('wai_publicidad_config',{p_sucursal:id,p_accion:'guardar',p_texto:text,p_imagen_url:url,p_modo:canalActivo.checked?'ambos':'publicidad'});
    if(result?.sucursal_id!==id)throw Error('No se confirmó el guardado.');
    if(mine!==generation||sessionLocal?.id!==id)return;
    publicidadFetch=null;publicidadFetchedAt=Date.now();publicidadConfig=result;renderCanalState();renderList();
    if(current()){answer.value=result.texto;canalActivo.checked=result.modo!=='publicidad';status.textContent=result.configurado?'Publicidad guardada con éxito para '+sessionLocal.nombre+'.':'Guardado con éxito. Publicidad sin contenido (desactivada).';}
   }catch(err){if(current())status.textContent=err.message||'No se pudo guardar.';}
   finally{save.disabled=answer.disabled=canalActivo.disabled=false;photo.view.querySelectorAll('input,button').forEach(el=>el.disabled=false);}
  }},node('h3',{},'Publicidad'),node('p',{class:'hint'},'Configuración independiente de '+sessionLocal.nombre+'. En cada conversación abierta podrás enviar el contenido guardado con un toque. Solo enviá promociones a clientes que aceptaron recibirlas.'),node('label',{class:'wai-check'},canalActivo,'Activar botón Enviar canal'),node('p',{class:'hint'},'El botón sigue visible aunque esté desactivado. El enlace y mensaje del canal se editan en Canal de WhatsApp.'),node('label',{},'Texto publicitario (opcional)',answer),node('strong',{},'Imagen publicitaria (opcional)'),photo.view,node('p',{class:'hint'},'Podés enviar solo texto, solo imagen o ambos (en dos mensajes seguidos). No subas información privada. Publicidad enviada ✓ queda registrada por cliente. Al cambiar el contenido se habilita una nueva publicidad. Para desactivarla, quitá imagen y texto.'),save,status);
  host.replaceChildren(form);
 }catch(err){if(current())host.replaceChildren(node('p',{class:'error'},err.message),button('Reintentar',()=>void renderPublicidadSettings(host)));}
}
async function renderCanalSettings(host){
 host.classList.add('wai-tab-pad');
 const mine=generation,id=sessionLocal?.id;
 const current=()=>mine===generation&&sessionLocal?.id===id&&drawerKind==='config'&&host.isConnected;
 host.replaceChildren(node('p',{class:'hint'},'Cargando canal de WhatsApp…'));
 try{
  const data=await rpc('wai_canal_config',{p_sucursal:id});
  if(!current())return;
  if(data?.sucursal_id!==id)throw Error('No se pudo consultar el canal de este local.');
  const url=node('input',{type:'url',maxlength:400,value:data.url,placeholder:'https://whatsapp.com/channel/…'});
  const answer=node('textarea',{rows:6,maxlength:850,required:true});answer.value=data.plantilla;
  const status=node('p',{class:'hint',role:'status'},data.configurado?'Enlace del canal configurado.':'Botón desactivado: sin enlace.');
  const save=node('button',{type:'submit',class:'btn primary'},'Guardar canal');
  host.replaceChildren(node('form',{class:'wa-admin-order-message',onsubmit:async e=>{
   e.preventDefault();if(!current()||save.disabled)return;
   const link=url.value.trim(),text=answer.value.trim();
   if(link&&!/^https:\/\/(www\.)?whatsapp\.com\/channel\/[A-Za-z0-9_-]+\/?$/.test(link)){status.textContent='Ingresá un enlace de canal de WhatsApp válido.';return;}
   if(!text||text.split('{{enlace}}').length!==2||text.length>850||text.replace('{{enlace}}',link).length>1000){status.textContent='Incluí {{enlace}} una sola vez y acortá el mensaje si supera el límite.';return;}
   save.disabled=url.disabled=answer.disabled=true;status.textContent='Guardando…';
   try{
    const result=await rpc('wai_canal_config',{p_sucursal:id,p_accion:'guardar',p_url:link,p_plantilla:text});
    if(result?.sucursal_id!==id)throw Error('No se confirmó el guardado.');
    if(mine!==generation||sessionLocal?.id!==id)return;
    canalFetch=null;canalFetchedAt=Date.now();canalConfig=result;renderCanalState();
    if(current()){url.value=result.url;answer.value=result.plantilla;status.textContent=result.configurado?'Guardado con éxito. Enlace del canal configurado.':'Guardado con éxito. Botón desactivado.';}
   }catch(err){if(current())status.textContent=err.message||'No se pudo guardar.';}
   finally{save.disabled=url.disabled=answer.disabled=false;}
  }},node('h3',{},'Canal de WhatsApp'),node('p',{class:'hint'},'Invitación manual desde cada conversación. Configurá el enlace y mensaje aquí; el interruptor de Enviar canal está en Publicidad. Si no hay enlace, el botón está desactivado.'),node('label',{},'Enlace del canal',url),node('label',{},'Mensaje de invitación',answer),node('p',{class:'hint'},'Incluí {{enlace}} una sola vez; se reemplaza por el enlace de este local.'),save,status));
 }catch(e){if(current())host.replaceChildren(node('p',{class:'error'},e.message),button('Reintentar',()=>void renderCanalSettings(host)));}
}
async function renderLocalOrderSettings(host){
 const mine=generation,local=sessionLocal?.id;
 const current=()=>mine===generation&&sessionLocal?.id===local&&drawerKind==='config'&&host.isConnected;
 const call=(accion,valor=null)=>rpc('wai_pedidos_ajustes_local',{p_sucursal:local,p_accion:accion,p_valor:valor});
 host.replaceChildren(node('p',{class:'hint'},'Cargando ajustes de pedidos de este local…'));
 try{
  const data=await call('obtener');if(!current())return;
  if(data?.sucursal_id!==local)throw Error('No se pudieron consultar los ajustes de este local.');
  const url=node('input',{type:'url',maxlength:900,value:data.url||'',placeholder:'https://…','aria-label':'Enlace para pedidos de este local'});
  const text=node('textarea',{rows:7,maxlength:850,required:true,'aria-label':'Mensaje para pedidos de este local'});text.value=data.plantilla||'';
  const status=node('p',{class:'hint',role:'status'});
  const saveLink=node('button',{type:'submit',class:'btn primary'},'Guardar enlace');
  const saveText=node('button',{type:'submit',class:'btn primary'},'Guardar mensaje');
  const reset=node('button',{type:'button',class:'btn',disabled:!data.personalizado},'Volver al mensaje base');
  let busy=false,custom=data.personalizado===true,savedUrl=url.value;
  const save=async(action,value)=>{
   if(!current()||busy)return;
   busy=true;url.disabled=text.disabled=saveLink.disabled=saveText.disabled=reset.disabled=true;
   try{
    if(action==='guardar_url'&&!value&&savedUrl&&!await confirmInPanel('Sin enlace, el bot deja de ofrecer el botón de pedidos de este local.',{title:'¿Quitar el enlace?',accept:'Quitar enlace'}))return;
    if(action==='restaurar_texto'&&!await confirmInPanel('Se reemplazará el mensaje personalizado de este local.',{title:'¿Volver al mensaje base?',accept:'Restaurar'}))return;
    if(!current())return;
    const result=await call(action,value);if(!current())return;
    if(result?.sucursal_id!==local)throw Error('No se confirmó el guardado.');
    if(action==='guardar_url'){savedUrl=result.url||'';url.value=savedUrl;}
    else{text.value=result.plantilla||'';custom=result.personalizado===true;}
    status.textContent=action==='guardar_url'&&!result.enlace_activo?'Enlace quitado. El botón de pedidos queda oculto.':'Guardado para este local.';
   }catch(e){if(current())status.textContent=e.message||'No se pudo guardar.';}
   finally{busy=false;url.disabled=text.disabled=saveLink.disabled=saveText.disabled=false;reset.disabled=!custom;}
  };
  reset.onclick=()=>void save('restaurar_texto',null);
  host.replaceChildren(
   node('form',{class:'wa-admin-order-link',onsubmit:e=>{e.preventDefault();return save('guardar_url',url.value.trim());}},
    node('h4',{},'Enlace para realizar pedidos'),node('p',{class:'hint'},'Es exclusivo de este local. Dejalo vacío para quitar el botón de pedidos.'),node('label',{},'Enlace del local',url),saveLink),
   node('form',{class:'wa-admin-order-message',onsubmit:e=>{e.preventDefault();return save('guardar_texto',text.value.trim());}},
    node('h4',{},'Mensaje automático para realizar pedidos'),node('p',{class:'hint'},'Solo cambia este local. Incluí {{enlace}} una vez y WAI colocará el enlace guardado arriba.'),node('label',{},'Mensaje del local',text),saveText,reset),status);
 }catch(e){if(current())host.replaceChildren(node('p',{class:'error'},e.message),button('Reintentar',()=>void renderLocalOrderSettings(host),'btn'));}
}
async function renderOrderLinkSettings(host){
 if(sessionLocal?.nivel==='configurar')return renderLocalOrderSettings(host);
 if(portal?.administradora!==true)return;
 const mine=generation,local=sessionLocal?.id;
 const current=()=>mine===generation&&sessionLocal?.id===local&&drawerKind==='config'&&host.isConnected;
 host.replaceChildren(node('p',{class:'hint'},'Cargando enlace de pedidos…'));
 try{
  const [stores,links]=await Promise.all([rpc('wai_admin_comercial'),rpc('wai_admin_enlace_pedidos')]);
  if(!current())return;
  const store=stores.find(r=>r.id===local);
  if(!store||!Array.isArray(links))throw Error('No se pudo consultar el enlace de este local.');
  const msgHost=node('section',{class:'wai-settings-order-message'});
  host.replaceChildren(orderLinkForm(store,links,{disabled:()=>!current()}),msgHost);
  void renderOrderMessageSettings(msgHost,store,current);
 }catch(e){if(current())host.replaceChildren(node('p',{class:'error'},e.message),button('Reintentar',()=>void renderOrderLinkSettings(host),'btn'));}
}
async function renderAttentionSettings(host){
 host.classList.add('wai-tab-pad');
 const me=generation,local=sessionLocal?.id,identity=Symbol();host.waiSettings=identity;
 host.replaceChildren(node('p',{class:'hint',style:'padding:18px'},'Cargando configuración de atención…'));
 try{
  const data=await rpc('wai_atencion_config',{p_sucursal:local});
  if(me!==generation||drawerKind!=='config'||!host.isConnected||host.waiSettings!==identity)return;
  if(data.franquicia&&!data.franquicia.modelo){
   const linkHost=node('section',{class:'wai-settings-order-link'});
   host.replaceChildren(linkHost,node('h2',{},'Asistente compartido'),node('p',{class:'hint'},'La configuración del asistente y sus botones se administra desde '+data.franquicia.nombre+'. Los horarios, enlaces, pagos, delivery, transferencia y publicidad pertenecen a este local.'),node('p',{},data.agente_activo?'Asistente activo':'Asistente desactivado'));
   void renderOrderLinkSettings(linkHost);return;
  }
  const title=node('input',{type:'text',maxlength:120,value:data.pregunta||'',required:true});
  const auto=node('input',{type:'checkbox',checked:data.bienvenida_auto===true});
  const orders=node('input',{type:'checkbox',checked:data.pedidos!==false});
  const agent=node('input',{type:'checkbox',checked:data.agente_activo===true});
  const follow=node('input',{type:'number',min:1,max:20,required:true,value:data.seguimiento_min||2});
  const closeAuto=node('input',{type:'checkbox',checked:data.cierre_auto===true});
  const closeMinutes=node('input',{type:'number',min:1,max:1440,required:true,value:data.cierre_min||15});
  const items=node('div',{class:'wai-setting-options'}),fields=[],status=node('p',{class:'hint',role:'status'});
  const add=()=>{
   if(fields.length>=6)return;row({label:'',respuesta:'',humano:true});
  };
  const row=(o)=>{
   const label=node('input',{type:'text',maxlength:60,required:true,value:o.label||''});
   const answer=node('textarea',{rows:2,maxlength:400,placeholder:'Respuesta configurada para esta opción'});answer.value=o.respuesta||'';
   const person=node('input',{type:'checkbox',checked:o.humano!==false});
   const box=node('div',{class:'wai-setting-card'});
   const photo=waiPhotoField(local,o.imagen_url,()=>me===generation&&host.isConnected&&host.waiSettings===identity&&drawerKind==='config');
   const f={label,answer,person,box,photo};fields.push(f);
   const remove=button('Quitar',()=>{if(fields.length<=2){status.textContent='Mantené al menos dos opciones.';return;}fields.splice(fields.indexOf(f),1);box.remove();},'btn');
   const sync=()=>{answer.disabled=person.checked;photo.view.hidden=person.checked;};person.addEventListener('change',sync);sync();
   box.append(node('label',{},'Texto de opción',label),node('label',{class:'wai-check'},person,'Derivar a una persona'),node('label',{},'Respuesta automática',answer),photo.view,button('Subir orden',()=>{const i=fields.indexOf(f);if(i>0){[fields[i-1],fields[i]]=[fields[i],fields[i-1]];items.replaceChildren(...fields.map(x=>x.box));}},'btn'),button('Bajar orden',()=>{const i=fields.indexOf(f);if(i<fields.length-1){[fields[i+1],fields[i]]=[fields[i],fields[i+1]];items.replaceChildren(...fields.map(x=>x.box));}},'btn'),remove);items.append(box);
  };
  for(const o of data.opciones||[])row(o);
  const submit=node('button',{class:'btn primary',type:'submit'},'Guardar asistente y pedidos');
  const form=node('form',{class:'wai-settings',onsubmit:async e=>{
   e.preventDefault();if(fields.some(f=>f.photo.busy())){status.textContent='Esperá a que termine la carga de fotos.';return;}submit.disabled=true;status.textContent='Guardando…';
   try{
    const config={pregunta:title.value.trim(),bienvenida_auto:auto.checked,pedidos:orders.checked,agente_activo:agent.checked,seguimiento_min:Number(follow.value),cierre_auto:closeAuto.checked,cierre_min:Number(closeMinutes.value),opciones:fields.map(f=>({label:f.label.value.trim(),respuesta:f.answer.value.trim(),humano:f.person.checked,imagen_url:f.person.checked?'':f.photo.value()}))};
    await rpc('wai_atencion_config',{p_sucursal:local,p_config:config});if(me===generation&&host.waiSettings===identity){status.textContent=data.franquicia?.modelo?'Configuración guardada para toda la franquicia.':'Configuración guardada para este local.';void refresh();}
   }catch(e){status.textContent=e.message;}finally{submit.disabled=false;}
  }},node('h2',{},'Asistente y pedidos'),node('p',{class:'hint'},'La bienvenida, los menús, los botones y sus respuestas se editan en Bot → Bienvenida y menús.'),node('label',{class:'wai-check'},agent,'Activar asistente de atención (sin API paga)'),node('p',{class:'hint'},'El asistente interpreta consultas habituales y la modalidad de entrega; si no entiende, deriva a una persona. Si lo apagás, el bot solo envía la bienvenida y sus botones; el resto lo atiende una persona.'),node('label',{class:'wai-check'},orders,'Habilitar seguimiento de pedidos y entregas'),node('h3',{},'Entrega y retiro'),node('p',{class:'hint'},'Delivery es opcional. Configuralo en Datos del local → Entrega y pago. Si desactivás Envío a domicilio, dejá Retiro en el local activo: el asistente no pedirá dirección ni cobrará envío.'),node('h3',{},'Horarios y pedidos programados'),node('p',{class:'hint'},'En Datos del local → Días y horarios de apertura, configurá tus turnos. Cuando el local esté cerrado, el asistente informa el horario y ofrece dejar un pedido para la próxima apertura. El gerente lo confirma al abrir.'),node('h3',{},'Finalización de chats'),node('p',{class:'hint'},'El chat del cliente termina con el aviso de Listo para retirar o En camino (con la invitación a la reseña, si está activa). Después tiene 4 horas para volver con Tuve un problema, otro pedido o hablar con una persona. Ustedes cierran el pedido con «Finalizar pedido», sin aviso al cliente. Los reclamos pendientes no se cierran solos y el historial se conserva.'),submit,status);
  const linkHost=node('section',{class:'wai-settings-order-link'});
  host.replaceChildren(linkHost,form);
  void renderOrderLinkSettings(linkHost);
 }catch(e){if(host.isConnected)host.replaceChildren(node('p',{class:'error'},e.message));}
}
function closeDrawer(){const wasConnection=drawerKind==='conexion';if(drawerKind==='nuevo_chat')lastInboxRequest=Date.now();settingsPanel?.destruir();settingsPanel=null;drawerKind='';authorizationDraft=null;authorizationHost=null;connectionList=null;connectionRefreshHost=null;drawerBody.replaceChildren();overlay.hidden=true;workspace.inert=false;orderBoard.inert=false;shell.querySelector('.topbar').inert=false;if(drawerOpener?.isConnected)drawerOpener.focus();drawerOpener=null;if((typeof summaryMode!=='undefined'&&summaryMode)&&wasConnection){signalInvalid();void refreshSummarySignal();}void markVisibleRead();}
let connectionBusy=false;
// Only the installed PC may enroll. Never replace another PC or reset WhatsApp.
async function localPCRequest(path,payload={}){
 const port=trialEnvironment()?17484:17483;
 let response;
 try{response=await fetch('http://127.0.0.1:'+port+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),credentials:'omit',redirect:'error',signal:AbortSignal.timeout(path==='/status'?3000:20000)});}
 catch{throw Error('Abrí WAI desde la aplicación instalada en la PC del local. Si el navegador solicita acceso a la red local, permitilo.');}
 const result=await response.json();
 if(!response.ok||result.ok!==true)throw Error('No se pudo comprobar la PC instalada. Se conserva su vinculación.');
 return result;
}
async function enrollLocalPC(local,{skipIfAuthorized=false}={}){
 const mine=generation,current=()=>mine===generation&&sessionLocal?.id===local&&!destroyed;
 const args={p_sucursal:local,p_dispositivo:null};
 const state=await rpc('wai_respaldo_panel',{...args,p_accion:'listar'});
 if(!current())return false;
 const authorized=(state.equipos||[]).filter(x=>x.tipo==='windows'&&x.aprobado&&!x.revocado);
 if(skipIfAuthorized&&authorized.length)return 'authorized';
 const device=await localPCRequest('/status');
 if(!current())return false;
 if(device.paired){
  if(device.sucursal!==local||!authorized.some(x=>x.id===device.deviceId))throw Error('Esta PC no corresponde al equipo autorizado de este local. Se conserva la conexión existente.');
  return true;
 }
 if(authorized.length)throw Error('El local ya tiene otra PC autorizada. Ingresá desde esa PC; no se reemplazó su conexión.');
 if(!state.habilitado)throw Error('La administración debe habilitar la PC de este local.');
 const d=await rpc('wai_respaldo_panel',{...args,p_accion:'codigo'});
 if(!current())return false;
 await localPCRequest('/pair',{codigo:(trialEnvironment()?'T-':'P-')+d.codigo});
 return current();
}
let localEnrollment=null,localEnrollmentAt=0,localEnrollmentDone=-1,localEnrollmentAttempted=-1;
function autoEnrollLocalPC(){
 if(pilotActive()||panelHardPaused())return;
 if(!sessionLocal||destroyed||localEnrollmentAttempted===generation||localEnrollmentDone===generation||localEnrollment||Date.now()-localEnrollmentAt<30000)return;
 if(!rows.some(r=>r.habilitada&&r.estado!=='pendiente_aceptacion'))return;
 const mine=generation,local=sessionLocal.id;localEnrollmentAt=Date.now();localEnrollmentAttempted=mine;
 localEnrollment=enrollLocalPC(local,{skipIfAuthorized:true}).then(result=>{
  if(result&&mine===generation&&!destroyed){localEnrollmentDone=mine;if(result===true&&!rows.some(r=>r.estado==='conectado'))openDrawer('conexion');}
 }).catch(e=>{if(mine===generation&&drawerKind==='conexion')drawerStatus.textContent=e.message;})
 .finally(()=>{localEnrollment=null;});
}
async function connectionAction(action,id){
 if(connectionBusy)return;connectionBusy=true;connectionEpoch++;
 try{const mine=generation,local=sessionLocal.id;if(action==='qr'){try{if(!pilotActive())await enrollLocalPC(local,{skipIfAuthorized:true});}catch{/* Local enrollment is optional for requesting a server-authorized QR. */}if(mine!==generation||sessionLocal?.id!==local||destroyed)return;}const r=await rpc('wai_conexiones',{p_sucursal:local,p_accion:action,p_id:id});if(Array.isArray(r)){rows=r;connectionKnown=true;connectionReadError=false;}drawerStatus.textContent='Solicitud registrada. Esperando señal real.';}
 catch(e){drawerStatus.textContent=e.message;}
 finally{connectionBusy=false;if(drawerKind==='conexion')renderConnection();void refreshConnection();}
}
async function prepareTrial(row,rotate=false){
 if(!trialEnvironment()||!portal?.administradora||connectionBusy||!row.habilitada)return;
 if(!await confirmInPanel(rotate?'¿Rotar la clave? El dispositivo anterior dejará de funcionar y deberás importar la nueva configuración.':'¿Preparar esta línea de ensayo? El archivo privado se descarga una sola vez. Solo el contacto que autorices podrá recibir avisos de ensayo.')||connectionBusy||drawerKind!=='conexion')return;
 connectionBusy=true;connectionEpoch++;const current=generation;
 try{
  const r=await rpc('wai_conexiones',{p_sucursal:sessionLocal.id,p_accion:rotate?'rotar_clave':'preparar',p_id:row.id});
  if(current!==generation||r?.id!==row.id||typeof r?.clave!=='string'||!/^[a-f0-9]{64}$/.test(r.clave||''))throw Error('No se recibió una configuración válida.');
  const C=window.GESTLOK_CHAT_CONFIG;
  const config={url:C.url,anonKey:C.key,testOnly:true,enableTestMessages:true,sessions:[{id:row.id,number:row.numero,key:r.clave}]};
  const href=URL.createObjectURL(new Blob([JSON.stringify(config,null,2)],{type:'application/json'}));
  const a=node('a',{href,download:'gestlok-wai-config.json'});document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(href),1000);
  drawerStatus.textContent='Configuración privada descargada. Importala en la computadora que ejecutará Node.js. No la compartas.';
 }catch(e){if(current===generation)drawerStatus.textContent=e.message;}
 finally{connectionBusy=false;if(drawerKind==='conexion')renderConnection();void refreshConnection();}
}
async function toggleInbound(row){
 if(!trialEnvironment()||!portal?.administradora||connectionBusy||!row.centralizada)return;
 const enable=!row.recepcion_prueba;
 if(!await confirmInPanel(enable?'¿Activar la recepción automática en esta línea de ensayo? Usá únicamente un WhatsApp de pruebas autorizado; las personas que escriban podrán recibir respuestas del bot. No se iniciarán mensajes a contactos desconocidos.':'¿Pausar la recepción automática en esta línea? Se conservará el historial.')||connectionBusy||drawerKind!=='conexion')return;
 connectionBusy=true;connectionEpoch++;
 try{await rpc('wai_recepcion_admin',{p_id:row.id,p_activo:enable});drawerStatus.textContent=enable?'Recepción entrante activa en Prueba.':'Recepción automática pausada.';}
 catch(e){drawerStatus.textContent=e.message;}
 finally{connectionBusy=false;if(drawerKind==='conexion')renderConnection();void refreshConnection();}
}
function renderConnection(){
 if(drawerKind!=='conexion')return;
 // Keep the contact form mounted while the connection status polls faster.
 if(!connectionList||!connectionList.isConnected){
   authorizationHost=node('div',{class:'authorization-host'});
   connectionList=node('div',{class:'connection-cards'});
   connectionRefreshHost=node('div',{class:'wai-connection-refresh-host'});
   riskHost=node('div',{class:'wai-riesgo'});
   drawerBody.replaceChildren(node('div',{class:'connection-grid'},node('p',{class:'hint'},'Cada local habilitado puede quitar o cambiar su WhatsApp y vincularlo por QR sin pedir otra alta. Solo un número activo por local. Si WhatsApp revoca la sesión, el titular deberá escanear un QR nuevo. Los cortes de internet se intentan recuperar automáticamente.'),!trialEnvironment()?button('Cargar o cambiar mi número de WhatsApp',()=>openDrawer('config','cuenta'),'btn primary'):null,riskHost,drawerStatus,connectionRefreshHost,authorizationHost,connectionList,button('Sincronización y descarga',()=>openDrawer('config','sincronizacion'),'btn')));
   void loadRisk();
 }
 paintRisk();paintConnectionRefresh();
 const visibleRows=trialEnvironment()?rows:rows.filter(r=>r.habilitada);
 const cards=visibleRows.map(r=>{
  const linked=r.estado==='conectado'&&!!r.wa_verificada_at;
  const box=node('article',{class:'connection-card'},node('h3',{},r.numero),node('strong',{class:linked?'wai-health-ok':''},labels[r.estado]||'Sin estado comprobado'),node('p',{class:'hint'},'Última señal de Node.js: '+(r.senal_at?time(r.senal_at):'Nunca')));
  if(linked){
   box.append(node('p',{class:'wai-health-ok',role:'status'},'WhatsApp vinculado. '+(r.habilitada&&portal.piloto_disponible&&r.recepcion_prueba?'Tu local ya está habilitado para recibir mensajes.':'La conexión está confirmada.')),node('p',{class:'hint'},'Última respuesta de WhatsApp: '+time(r.wa_verificada_at)));
   if(['Solicitud registrada. Esperando señal real.','Listo. En unos segundos aparece el QR para vincular el WhatsApp del local.'].includes(drawerStatus.textContent))drawerStatus.textContent='';
  }
  if(['verificando','reconectando'].includes(r.estado))box.append(node('p',{class:'hint'},'WhatsApp todavía está confirmando la vinculación. Esperá la confirmación automática sin volver a escanear.'));
  if(trialEnvironment()&&r.habilitada&&r.preparada&&['conectado','verificando','desconectado','qr_vencido'].includes(r.estado))box.append(button('Volver a vincular (nuevo QR)',()=>openRelink(r.id),'btn primary',{disabled:connectionBusy}));
  if(r.estado==='qr'&&typeof r.qr==='string'&&r.qr.length<=2048&&Date.parse(r.qr_vence)>Date.now()){
   try{const q=window.qrcode(0,'M');q.addData(r.qr);q.make();box.append(node('img',{src:q.createDataURL(5,4),alt:'QR privado de WhatsApp', 'data-expira':r.qr_vence}),node('p',{},'Desde el WhatsApp del local: Dispositivos vinculados → Vincular un dispositivo. Escaneá este código, válido hasta '+time(r.qr_vence)+'. Después de escanear, esperá la confirmación automática en esta pantalla. Si no cambia, tocá Actualizar conexión; no genera un QR nuevo.'));}catch{/* No QR simulado */}
  }
  if(r.habilitada&&r.preparada&&['qr','qr_vencido','desconectado'].includes(r.estado))box.append(node('div',{class:'actions'},button('Restablecer señal',()=>void connectionAction('reconectar',r.id),'btn',{disabled:connectionBusy}),button('Generar nuevo QR',()=>void connectionAction('qr',r.id),'btn primary',{disabled:connectionBusy})));
  if(r.estado==='pendiente_aceptacion')box.append(node('p',{class:'hint'},'El titular debe aceptar la vinculación no oficial desde su cuenta. No hace falta reinstalar el servidor.'));
  if(r.estado==='desconectado')box.append(node('p',{class:'hint'},'El servidor tiene señal, pero WhatsApp no confirma la sesión. Intentá restablecer la señal; si no vuelve, solicitá un QR nuevo.'));
  if(['sin_senal','sin_conector'].includes(r.estado))box.append(node('p',{class:'hint'},'Para generar el QR, la PC Windows autorizada de este local o el servidor central de respaldo debe estar en línea. Si acabás de guardar el número y aceptar la vinculación, esperá unos segundos. Si no hay señal, revisá Sincronización y descarga.'));
  if(trialEnvironment()&&portal.administradora&&r.habilitada&&!r.centralizada&&!r.preparada)box.append(button('Preparar y descargar configuración',()=>void prepareTrial(r),'btn primary',{disabled:connectionBusy}));
  if(trialEnvironment()&&portal.administradora&&r.habilitada&&!r.centralizada&&r.preparada&&r.estado==='sin_senal')box.append(button('Reemplazar configuración privada',()=>void prepareTrial(r,true),'btn',{disabled:connectionBusy}));
  if(r.centralizada)box.append(node('p',{class:'hint'},'El servidor central tiene prioridad. La PC Windows autorizada del local actúa como respaldo si el central pierde señal; una sesión anterior puede necesitar su clave de sesión para transferirse sin volver a escanear el QR.'));
  if(trialEnvironment()&&portal.administradora&&portal.piloto_disponible&&r.centralizada&&r.habilitada&&(r.estado==='conectado'||r.recepcion_prueba)){
   box.append(node('p',{class:'hint'},r.recepcion_prueba?'Recepción automática de mensajes entrantes de ensayo activa. Se respetan las exclusiones del local.':'Recepción automática desactivada. Podés probar clientes entrantes sin autorizar cada contacto.'));
   box.append(button(r.recepcion_prueba?'Pausar recepción automática':'Activar recepción entrante (Prueba)',()=>void toggleInbound(r),'btn '+(r.recepcion_prueba?'':'primary'),{disabled:connectionBusy}));
  }
  if(trialEnvironment()&&portal.administradora&&portal.piloto_disponible&&r.estado==='conectado'&&!r.recepcion_prueba){
    const active=Number(r.ensayos_activos??chats.filter(c=>c.linea===r.id&&c.piloto_activo).length);
    if(active)box.append(node('p',{class:'hint'},active+' contacto(s) de ensayo autorizado(s). Cada conversación y pedido se mantiene separado.'));
    if(!active||r.multi_ensayos&&active<5)box.append(button(active?'Autorizar otro contacto de ensayo':'Autorizar contacto de ensayo',()=>openAuthorization(r.id),'btn primary',{disabled:connectionBusy}));
    if(active&&!r.multi_ensayos)box.append(node('p',{class:'hint'},'Actualizá el conector privado para probar varios contactos simultáneos.'));
    if(active)box.append(button(active>1?'Cancelar todos los ensayos de esta línea':'Cancelar ensayo',async()=>{if(active===1||await confirmInPanel('¿Cancelar los '+active+' ensayos de esta línea? Se conservarán sus historiales.',{accept:'Cancelar ensayos',danger:true}))void authorize(r.id,true);},'btn danger',{disabled:connectionBusy}));
  }
  return box;
 });
 connectionList.replaceChildren(...(connectionReadError?[node('p',{class:'error',role:'status'},'No pudimos comprobar la vinculación. Reintentando automáticamente…')]:!connectionKnown?[node('p',{class:'hint',role:'status'},'Consultando estado de WhatsApp…')]:cards.length?cards:[node('p',{},trialEnvironment()?'No hay números disponibles.':'El local continúa habilitado. Cargá y guardá un número para vincularlo por QR.')]));
 if(authorizationDraft){
   const online=rows.some(r=>r.id===authorizationDraft.id&&r.estado==='conectado'&&r.habilitada);
   authorizationDraft.submit.disabled=connectionBusy||!online;
   authorizationDraft.signal.textContent=online?'':'Esperando que vuelva la señal de WhatsApp.';
 }
}
// El dueño acepta una sola vez que la conexión no es la API oficial de WhatsApp.
// Sin esa aceptación el servidor central no abre la sesión ni muestra QR.
async function loadRisk(){
 const local=typeof sessionLocal==='undefined'?null:sessionLocal?.id;if(!local)return;
 const mine=generation;
 try{const r=await rpc('wai_riesgo',{p_sucursal:local});if(mine===generation&&sessionLocal?.id===local){riesgo=r;paintRisk();}}
 catch(e){if(mine===generation){riesgo={error:e.message};paintRisk();}}
}
let riskPainted=null,riskSignature='';
function paintRisk(){
 if(!riskHost||!riskHost.isConnected)return;
 // Se repinta solo si cambió el estado, para no borrar la casilla mientras el dueño la marca.
 const sig=riesgo?JSON.stringify(riesgo):'';if(riskPainted===riskHost&&riskSignature===sig)return;riskPainted=riskHost;riskSignature=sig;
 if(!riesgo){riskHost.replaceChildren(node('p',{class:'hint'},'Comprobando la aceptación del dueño…'));return;}
 if(riesgo.error){riskHost.replaceChildren(node('p',{class:'error'},riesgo.error));return;}
 if(riesgo.aceptado){riskHost.replaceChildren(node('p',{class:'hint'},'Aceptación de conexión no oficial registrada el '+new Date(riesgo.aceptado_at).toLocaleDateString('es-AR')+'.'));return;}
 const check=node('input',{type:'checkbox'}),status=node('p',{class:'hint',role:'status'});
 const accept=button('Aceptar y continuar',async()=>{
  if(!check.checked||riesgoBusy)return;riesgoBusy=true;accept.disabled=true;
  try{riesgo=await rpc('wai_riesgo',{p_sucursal:sessionLocal.id,p_accion:'aceptar'});paintRisk();try{await enrollLocalPC(sessionLocal.id);}catch(e){drawerStatus.textContent='No se pudo vincular la PC automáticamente: '+e.message;void refresh();return;}drawerStatus.textContent='Listo. En unos segundos aparece el QR para vincular el WhatsApp del local.';void refresh();}
  catch(e){status.textContent=e.message;accept.disabled=false;}finally{riesgoBusy=false;}
 },'btn primary',{disabled:true});
 check.onchange=()=>{accept.disabled=!check.checked;};
 riskHost.replaceChildren(node('article',{class:'connection-card wai-riesgo-card'},node('h3',{},'Antes de vincular'),
  node('p',{},'GESTLOK WAI se conecta como un dispositivo vinculado de WhatsApp, igual que WhatsApp Web. No es la API oficial de Meta: WhatsApp puede restringir o bloquear el número si detecta uso automatizado.'),
  node('p',{class:'hint'},'Para reducir el riesgo: usá un número dedicado al local, el asistente responde solo a clientes que escriben primero y nunca envía mensajes masivos. Podés seguir atendiendo desde el teléfono en todo momento.'),
  ...(riesgo.puede_aceptar?[node('label',{class:'consent-line'},check,node('span',{},'Entiendo el riesgo y lo acepto para este local')),accept,status]:[node('p',{class:'hint'},'La persona responsable habilitada para este local tiene que aceptarlo desde su cuenta para que se genere el QR.')])));
}
function openRelink(id){
 if(connectionBusy||!authorizationHost||!rows.some(r=>r.id===id&&r.habilitada&&r.preparada))return;
 authorizationDraft=null;
 authorizationHost.replaceChildren(node('article',{class:'connection-card'},node('h3',{},'Volver a vincular este número'),node('p',{class:'hint'},'Se reemplaza únicamente la sesión de este número. Escaneá el QR desde su WhatsApp. El ensayo anterior se cierra; no se cambian otros locales ni sus ajustes.'),node('div',{class:'actions'},button('Confirmar nuevo QR',()=>{authorizationHost.replaceChildren();void connectionAction('revalidar',id);},'btn primary'),button('Volver',()=>authorizationHost.replaceChildren(),'btn'))));
}
function openAuthorization(id){
 if(!portal?.administradora||!portal.piloto_disponible||connectionBusy||!authorizationHost)return;
 if(authorizationDraft?.id===id){authorizationDraft.input.focus();return;}
 const row=rows.find(r=>r.id===id&&r.estado==='conectado'&&r.habilitada);
 if(!row)return;
 const input=node('input',{type:'tel',placeholder:'+54911…',autocomplete:'off',required:true,'aria-label':'Número del contacto de ensayo'});
 const consent=node('input',{type:'checkbox',required:true});
 const signal=node('p',{class:'hint',role:'status'});
 const formStatus=node('p',{class:'hint',role:'status'});
 const submit=node('button',{type:'submit',class:'btn primary'},'Iniciar ensayo');
 const form=node('form',{class:'authorization-form connection-card',onsubmit:async ev=>{
   ev.preventDefault();
   const tester=input.value.trim();
   if(!/^\+[1-9]\d{7,14}$/.test(tester)){formStatus.textContent='Ingresá un número en formato internacional, incluyendo + y código de país.';return;}
   if(!consent.checked){formStatus.textContent='Confirmá que el contacto aceptó participar.';return;}
   await authorize(id,false,tester);
 }},node('h3',{},'Autorizar contacto de ensayo'),node('p',{class:'hint'},'Ingresá el número de OTRO teléfono autorizado. Las nuevas pruebas duran 6 horas; solo al contacto que aceptó participar. La atención y postventa pueden enviar avisos automáticos; no se contacta a otros números.'),node('label',{},'Número del contacto',input),node('label',{class:'consent-line'},consent,node('span',{},'Este contacto aceptó participar en la prueba.')),signal,formStatus,node('div',{class:'actions'},submit,button('Volver',()=>{if(!connectionBusy){authorizationDraft=null;authorizationHost.replaceChildren();}},'btn')));
 authorizationDraft={id,input,submit,signal,status:formStatus};
 authorizationHost.replaceChildren(form);
 input.focus();
}
async function authorize(id,cancel=false,tester=null){
 if(!portal?.administradora||!portal.piloto_disponible||connectionBusy)return;
 if(!cancel&&(!authorizationDraft||authorizationDraft.id!==id||!/^\+[1-9]\d{7,14}$/.test(tester||'')||!rows.some(r=>r.id===id&&r.estado==='conectado'&&r.habilitada)))return;
 const mine=generation;
 connectionBusy=true;connectionEpoch++;
 if(authorizationDraft)authorizationDraft.submit.disabled=true;
 try{
   await rpc('wai_piloto_autorizar',{p_sucursal:sessionLocal.id,p_id:id,p_tester:tester,p_accion:cancel?'cancelar':'autorizar'});
   if(mine!==generation)return;
   drawerStatus.textContent=cancel?'Ensayo cancelado.':'Ensayo autorizado. Esperá unos segundos y pedile al contacto que envíe un Hola al WhatsApp vinculado.';
   authorizationDraft=null;authorizationHost?.replaceChildren();void refresh();
 }catch(e){if(mine===generation){if(authorizationDraft)authorizationDraft.status.textContent=e.message;else drawerStatus.textContent=e.message;}}
 finally{connectionBusy=false;if(mine===generation&&drawerKind==='conexion')renderConnection();void refreshConnection();}
}
document.addEventListener('keydown',e=>{if(cancelPanelConfirmation||e.defaultPrevented)return;if(e.key==='Tab'&&drawerKind&&!photoViewer){const focusable=[...overlay.querySelectorAll('button:not([disabled]),a[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex="0"]')].filter(x=>x.getClientRects().length);const first=focusable[0],last=focusable[focusable.length-1];if(first&&((e.shiftKey&&document.activeElement===first)||(!e.shiftKey&&document.activeElement===last))){e.preventDefault();(e.shiftKey?last:first).focus();}}if(e.key==='Escape'){if(photoViewer){e.preventDefault();closePhotoViewer();}else if(drawerKind){e.preventDefault();closeDrawer();}else if(actionDraft){e.preventDefault();cancelMessageAction();}else if(boardOpen){e.preventDefault();closeOrderBoard();}else if(selected){e.preventDefault();selection(null);}}});
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!panelDiagnostic){updateOrderAlertButton();refreshOnReturn(true);}});
window.addEventListener('focus',()=>{if(!panelDiagnostic)updateOrderAlertButton();});
if(!panelDiagnostic)setInterval(()=>{for(const im of root.querySelectorAll('[data-expira]'))if(Date.parse(im.dataset.expira)<=Date.now())im.remove();},1000);
sb.auth.onAuthStateChange(event=>{if(event==='SIGNED_OUT')setTimeout(()=>{clearPrivate();login();},0);});
void init();
})();





