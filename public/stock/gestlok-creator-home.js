/* Inicio de la creadora: panel prolijo con el resumen de toda la plataforma.
   Es de SOLO LECTURA y exclusivo de la administradora: los datos los entrega la función
   gestlok_creator_dashboard, que el servidor limita a la cuenta kmu15lopez@gmail.com verificada.
   Si la función no responde o rechaza el acceso, app.js muestra el panel anterior (falla cerrada). */
(() => {
  'use strict';
  const serviciosPausados=()=>!(typeof location!=='undefined' && ['localhost','127.0.0.1','[::1]'].includes(location.hostname)) && window.SPM_CONFIG?.serviciosPausados===true;
  const TAB_KEY = 'gestlok-admin-tab';
  const PREMIUM_ADMIN_EMAIL = 'kmu15lopez@gmail.com';
  const TABS = Object.freeze([
    ['inicio', 'Inicio', '<path d="m4 11 8-7 8 7v9H4z"/><path d="M10 20v-6h4v6"/>'],
    ['empresas', 'Empresas', '<path d="M4 20V8l8-4 8 4v12"/><path d="M9 20v-6h6v6M9 10h.01M15 10h.01"/>'],
    ['usuarios', 'Usuarios', '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7"/>'],
    ['empleados', 'Empleados', '<circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.6 2.7-6 6-6s6 2.4 6 6"/><circle cx="17" cy="9" r="2.5"/><path d="M16 14.2c3 .1 5 2 5 5.3"/>'],
    ['locales', 'Locales', '<path d="M5 9l1.5-5h11L19 9z"/><path d="M6 9v11h12V9M10 20v-5h4v5"/>'],
    ['gestlok-chat', 'GESTLOK Chat', '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M7 9h10M7 13h6"/>'],
    ['wai', 'WAI', '<rect x="3" y="4" width="18" height="16" rx="4"/><path d="M7 9l2 5 3-5 3 5 2-5"/>'],
    ['habilitacion', 'Habilitación', '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="m8 12 3 3 5-6M8 3v4M16 3v4"/>'],
    ['chat-prueba', 'Prueba GESTLOK Chat', '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M7 9h10M7 13h6M9 20l-3 2"/>'],
    ['resenas', 'Reseñas GESTLOK', '<path d="M4 5h16v14H4z"/><path d="M8 10h8M8 14h5"/>'],
    ['nfc', 'NFC y QR', '<rect x="5" y="3" width="10" height="18" rx="2"/><path d="M9 18h2M18 9a4 4 0 0 1 0 6M20.5 7a7.5 7.5 0 0 1 0 10"/>'],
    ['herramientas', 'Herramientas', '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"/>'],
    // Mensajes del formulario de Contacto de gestlok.com.ar (gestlok-contacto-web.js).
    ['contacto', 'Mensajes web', '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>']
  ]);
  // Agrupación exclusiva de la administradora: las rutas existentes y sus permisos no cambian.
  const ADMIN_GROUPS = Object.freeze([
    ['Inicio', 'inicio', ['inicio']],
    ['Comercios', 'locales', ['locales','empresas','usuarios','empleados']],
    ['GESTLOK Chat', 'gestlok-chat', ['gestlok-chat','habilitacion','chat-prueba']],
    ['WAI', 'wai', ['wai']],
    ['Comunicación', 'contacto', ['contacto','resenas']],
    ['Herramientas', 'herramientas', ['herramientas','nfc']]
  ]);
  const ADMIN_LEAF_LABELS = Object.freeze({'gestlok-chat':'Panel y entornos','chat-prueba':'Demostración','resenas':'Reseñas','herramientas':'Configuración general'});
  function adminNavigation(cur,p) {
    const unread = num(window.GestLokContactoWeb?.unread?.());
    const pending = num(p.pending);
    const badge = n => n > 0 ? '<b>'+esc(n)+'</b>' : '';
    const main = ADMIN_GROUPS.map(([label,id,children]) => {
      const active=children.includes(cur);
      const icon=TABS.find(t=>t[0]===id)[2];
      return '<button type="button" title="'+esc(label)+'" aria-label="'+esc(label)+'" data-ch-tab="'+id+'" data-ch-group="'+id+'"'+
        (active?' class="on" aria-current="'+(id===cur?'page':'true')+'"':'')+'>'+svg(icon,20)+'<span>'+esc(label)+'</span>'+
        badge(id==='locales'?pending:id==='contacto'?unread:0)+'</button>';
    }).join('');
    const tools=ADMIN_GROUPS.filter(g=>g[2].length>1).map(([label,id,children])=>
      '<nav class="gl-ch-section-tools" aria-label="Secciones de '+esc(label)+'"'+(children.includes(cur)?'':' hidden')+'>'+
      children.map(id=>{
        const leaf=TABS.find(t=>t[0]===id);
        const label=ADMIN_LEAF_LABELS[id]||leaf[1];
        return '<button type="button" data-ch-tab="'+id+'"'+(id===cur?' class="on" aria-current="page"':'')+'>'+
          svg(leaf[2],18)+'<span>'+esc(label)+'</span>'+badge(id==='usuarios'?pending:id==='contacto'?unread:0)+'</button>';
      }).join('')+'</nav>').join('');
    return {main,tools};
  }
  function adminStart(p) {
    const t=data.totals||{};
    const shortcuts=[
      ['locales','Locales y microapps','Administrá comercios, sucursales y aplicaciones.'],
      ['habilitacion','Habilitación GESTLOK Chat','Activá comercios, autorizá números y ayudá con la configuración.'],
      ['wai','GESTLOK WAI','Administrá locales, rubros, números y vinculación.'],
      ['usuarios','Usuarios y accesos',num(p.pending)+' solicitudes pendientes.'],
      ['contacto','Mensajes web',num(window.GestLokContactoWeb?.unread?.())+' mensajes sin leer.'],
      ['herramientas','Configuración general','Ajustes administrativos y herramientas.']
    ];
    return '<section class="gl-ch-admin-summary" aria-label="Resumen de administración">'+
      [['Empresas',t.companies],['Locales',t.locals],['Usuarios',t.users]].map(([label,value])=>
        '<div><small>'+label+'</small><strong>'+num(value)+'</strong></div>').join('')+'</section>'+
      '<section class="gl-ch-card gl-ch-admin-actions" aria-label="Accesos frecuentes"><header><h2>Accesos frecuentes</h2></header><div class="gl-ch-admin-grid">'+
      shortcuts.map(([id,label,detail])=>'<button type="button" data-ch-tab="'+id+'">'+
        '<span class="gl-ch-admin-action-icon">'+svg(TABS.find(t=>t[0]===id)[2],24)+'</span><span><b>'+esc(label)+'</b><small>'+esc(detail)+'</small></span><span aria-hidden="true">›</span></button>').join('')+
      '</div></section>';
  }
  const MOLINO_TENANT = '6c8717ea-5f78-426b-9458-74a5dcac6e4e';
  const MOLINO_NEXT = 'gestlok:creator-molino-microapp:v1';
  const MOLINO_TOOLS = Object.freeze([
    ['precios', 'Precios', 'Valores compartidos entre las dos sucursales'],
    ['pedidos', 'Pedidos', 'Acassuso realiza pedidos y San Isidro confirma con OK'],
    ['envios', 'Productos enviados', 'Envíos de San Isidro a Acassuso'],
    ['devoluciones', 'Devoluciones', 'Productos devueltos y confirmación de recepción'],
    ['historial', 'Historial', 'Archivo diario de movimientos y precios']
  ]);
  const ACTIONS = Object.freeze({
    module_enabled: ['Empleados habilitado', 'ok'], module_disabled: ['Empleados deshabilitado', 'warn'],
    recibonet_linked: ['Empresa vinculada con Empleados', 'ok'], employee_space_created: ['Espacio de empleados creado', 'ok'],
    editing_enabled: ['Edición habilitada', 'warn'], editing_disabled: ['Edición cerrada', 'ok'],
    support_view_opened: ['Consulta de empresa abierta', 'info'], support_view_closed: ['Consulta de empresa cerrada', 'info'],
    login: ['Ingreso', 'user']
  });
  let api, data = null, status = 'idle', busy = false, timer = 0, tab = 'inicio', molinoBusy = false;
  let showroomPerfil = 'local', showroomExpandido = !!window.matchMedia?.('(max-width: 620px)')?.matches;
  let couponRows = {munro:null,torcuato:null}, couponBusy=false, couponError='', couponAttempted=false;
  // Preferencia global, persistida en base y controlada por la creadora.
  // Predeterminado: oculto. Nunca se guarda como una preferencia de navegador.
  let diarioVisible=false, diarioLoaded=false, diarioLoading=false, diarioBusy=false;
  let diarioError='', diarioUser='';
  function dailyVisible(){return diarioLoaded && diarioVisible;}
  async function refreshDaily(force=false){
    const id=String(api?.S?.uid||api?.S?.me?.id||'');
    if(!id || !window.GestLokSupabase?.rpc)return;
    if(id!==diarioUser){
      diarioUser=id;diarioVisible=false;diarioLoaded=false;
    }
    if(diarioLoading||diarioBusy||(!force&&diarioLoaded))return;
    diarioLoading=true;
    try {
      const res=await window.GestLokSupabase.rpc('gestlok_mi_gusto_daily_visibility');
      if(res.error)throw res.error;
      if(diarioUser!==id)return;
      diarioVisible=res.data===true;diarioLoaded=true;diarioError='';
    } catch(e){
      if(diarioUser!==id)return;
      diarioVisible=false;diarioLoaded=true;
      diarioError='No se pudo consultar el estado. Conteo diario continúa oculto.';
    } finally {
      diarioLoading=false;
      if(diarioUser===id && tab!=='chat-prueba'){api?.renderLocal?.();api?.render?.();}
    }
  }
  function dailySettingsView(){
    if(!api?.isCreadora?.())return '';
    if(!diarioLoaded&&!diarioLoading)queueMicrotask(()=>refreshDaily());
    return '<section class="gl-admin-card gl-daily-visibility" aria-label="Visibilidad del Conteo diario de Mi Gusto">'+
      '<header><h2>Mi Gusto · Conteo diario</h2><small>Solo la creadora</small></header>'+
      '<p>La planilla y su historial se conservan. Mientras permanezca oculto, no aparece en el menú ni en el inicio de Munro.</p>'+
      '<div class="gl-daily-visibility-row"><span>Mostrar Conteo diario en Munro</span>'+
      '<button type="button" role="switch" data-ch-diario-visibility aria-label="Mostrar Conteo diario en Munro" aria-checked="'+dailyVisible()+'" '+
        ((!diarioLoaded||diarioBusy||diarioLoading)?'disabled':'')+
        '><span aria-hidden="true"></span><b>'+(dailyVisible()?'Visible':'Oculto')+'</b></button></div>'+
      (diarioLoading?'<p role="status">Consultando configuración…</p>':'')+
      (diarioError?'<p role="alert">'+esc(diarioError)+'</p>':'')+
      '<small>La restauración de la pestaña solo puede autorizarse desde esta cuenta de Creadora.</small></section>';
  }
  async function toggleDailyVisibility(){
    if(!api?.isCreadora?.()||!diarioLoaded||diarioBusy)return;
    const next=!diarioVisible;
    if(!window.confirm(next?'¿Restablecer la visualización de Conteo diario en Mi Gusto Munro?':'¿Ocultar Conteo diario sin borrar ningún dato?'))return;
    diarioBusy=true;diarioError='';api?.render?.();
    try {
      const {data,error}=await window.GestLokSupabase.rpc('gestlok_creator_set_mi_gusto_daily_visibility',{p_visible:next});
      if(error)throw error;
      diarioVisible=data===true;
      diarioLoaded=true;
      api?.toast?.(diarioVisible?'Conteo diario visible nuevamente.':'Conteo diario oculto. Los datos se conservaron.');
    } catch(e){
      diarioError='No se pudo actualizar la visibilidad. '+String(e?.message||'');
    } finally {diarioBusy=false;api?.renderLocal?.();api?.render?.();}
  }
  // GESTLOK Chat · micro app general: la administradora la enciende por empresa. El servidor (require_admin)
  // valida cada acción; cada local queda con su chat apagado hasta que el dueño o el gerente lo configure.
  let chatAdmin=null, chatBusy=false, chatError='', chatTried=false;
  // Altas propias de GESTLOK Chat: comercios que crearon su cuenta y esperan aprobación (solo la administradora).
  let altasChat=[], altasBusy=false, altasTried=false, altasError='';
  async function loadAltasChat(){
    if(!premiumAdmin()||altasBusy||!window.GestLokSupabase?.rpc)return;
    altasBusy=true;altasTried=true;altasError='';
    try{
      const {data,error}=await window.GestLokSupabase.rpc('gestlok_creator_registration_requests');if(error)throw error;
      altasChat=(Array.isArray(data)?data:[]).filter(r=>JSON.stringify(r.modulosSolicitados)==='["gestlok_chat"]');
    }catch{altasError='No se pudieron consultar las solicitudes de comercios.';}
    finally{altasBusy=false;api?.render?.();}
  }
  function altasChatView(){
    if(!premiumAdmin())return '';
    if(!altasTried&&!altasBusy)queueMicrotask(loadAltasChat);
    const rubros=window.GestLokRegistration?.rubros||{};
    const filas=altasChat.map(r=>{const n=r.negocio||{};
      return '<article class="gl-ch-chat-row gl-ch-chat-alta" data-ch-chat-alta-row="'+esc(r.registrationUserId)+'"><div><h3>'+esc(n.nombre||'Comercio sin nombre')+'</h3><small>'+
        esc([rubros[n.rubro]||n.rubro,n.localidad,r.email].filter(Boolean).join(' · '))+
        (r.fecha?' · '+esc(new Date(r.fecha).toLocaleDateString('es-AR',{timeZone:'America/Argentina/Buenos_Aires'})):'')+'</small></div>'+
        '<div class="gl-ch-chat-actions"><button type="button" class="btn primary" data-ch-chat-alta="'+esc(r.registrationUserId)+'" data-v="si"'+(altasBusy?' disabled':'')+'>Aprobar y crear</button>'+
        '<button type="button" class="btn" data-ch-chat-alta="'+esc(r.registrationUserId)+'" data-v="no"'+(altasBusy?' disabled':'')+'>Rechazar</button></div></article>';}).join('');
    if(!filas&&!altasError)return '';
    return '<div class="gl-ch-chat-altas" aria-label="Comercios que pidieron GESTLOK Chat"><h3>Comercios que pidieron GESTLOK Chat</h3>'+
      '<p>Al aprobar se crea la empresa con su local, el dueño queda vinculado y su chat queda apagado hasta que cargue la carta.</p>'+
      (altasError?'<p role="alert">'+esc(altasError)+'</p>':'')+filas+'</div>';
  }
  async function altaChatAction(user,aprobar){
    const r=altasChat.find(x=>x.registrationUserId===user);if(!r||altasBusy)return;
    const nombre=r.negocio?.nombre||r.email;
    if(!window.confirm(aprobar?'¿Aprobar a '+nombre+' ('+r.email+')? Se crea su empresa con GESTLOK Chat. No modifica otros comercios.'
      :'¿Rechazar la solicitud de '+nombre+'? Podrá corregirla y volver a enviarla.'))return;
    altasBusy=true;api?.render?.();
    try{
      const {data,error}=aprobar?await window.GestLokSupabase.rpc('gestlok_creator_aprobar_chat',{p_user:user})
        :await window.GestLokSupabase.rpc('gestlok_review_registration',{p_user:user,p_status:'rejected'});
      if(error)throw error;
      api?.toast?.(aprobar?nombre+' aprobado. Su chat: gestlok.com.ar/chat/?s='+(data?.slug||'')+' (apagado hasta que lo configure).':'Solicitud de '+nombre+' rechazada.');
      if(aprobar)await window.GestLokOwnerAreas?.refreshAdmin?.();
    }catch(e){api?.toast?.((aprobar?'No se pudo aprobar: ':'No se pudo rechazar: ')+String(e?.message||''),true);}
    finally{altasBusy=false;altasTried=false;chatTried=false;void loadAltasChat();void loadChatAdmin();}
  }
  // Cobros con Mercado Pago por empresa (solo la administradora): estado, links de cuota y adaptación.
  let cobros=null;
  const ESTADO_COBRO={sin_suscripcion:'sin suscribirse',pendiente:'esperando el pago',activa:'suscripción activa',en_mora:'pago rechazado',cancelada:'suscripción cancelada'};
  const pesosAR=n=>'$ '+String(Math.round(Number(n)||0)).replace(/\B(?=(\d{3})+(?!\d))/g,'.');
  async function loadCobros(){
    if(!premiumAdmin())return;
    try{const {data,error}=await window.GestLokSupabase.rpc('gestlok_chat_admin_cobros');if(error)throw error;cobros=data||null;}
    catch{cobros=null;}
  }
  function cobroFila(tenant){
    const c=(cobros?.empresas||[]).find(x=>x.tenant_id===tenant);if(!premiumAdmin()||!c)return '';
    if(!c.requiere_cobro)return '<p class="gl-ch-cobro"><small>Cobro: no se le cobra</small> <button type="button" class="btn" data-ch-cobro-req="'+esc(tenant)+'" data-v="si">Cobrar cuota</button></p>';
    const fecha=v=>v?new Date(v).toLocaleDateString('es-AR',{timeZone:'America/Argentina/Buenos_Aires'}):'';
    const estado=c.pausada?'chat pausado por falta de pago':(ESTADO_COBRO[c.estado]||c.estado);
    return '<p class="gl-ch-cobro"><small>Cobro: '+esc(estado)+' · '+esc(pesosAR(c.cuota))+'/mes'+(c.proximo_cobro&&c.estado==='activa'?' · próximo '+esc(fecha(c.proximo_cobro)):'')+
      (c.vence?' · vence el plazo el '+esc(fecha(c.vence)):'')+(c.adaptacion_pagada?' · adaptación pagada':'')+'</small> '+
      (c.estado==='activa'?'':'<button type="button" class="btn" data-ch-cobro-link="'+esc(tenant)+'" data-t="cuota">Copiar link de cuota</button>')+
      (c.adaptacion_pagada?'':'<button type="button" class="btn" data-ch-cobro-link="'+esc(tenant)+'" data-t="adaptacion">Link de adaptación '+esc(pesosAR(c.adaptacion))+'</button>')+
      '<button type="button" class="btn" data-ch-cobro-req="'+esc(tenant)+'" data-v="no">No cobrar</button></p>';
  }
  async function cobroAccion(btn){
    const tenant=btn.dataset.chCobroLink||btn.dataset.chCobroReq;if(!tenant||chatBusy)return;
    chatBusy=true;api?.render?.();
    try{
      if(btn.dataset.chCobroReq){
        const si=btn.dataset.v==='si';
        if(!window.confirm(si?'¿Cobrarle la cuota mensual a esta empresa? Al activar su chat tiene '+(cobros?.ajustes?.gracia_dias??3)+' días para suscribirse.':'¿Dejar de cobrarle a esta empresa? Si su chat estaba pausado por falta de pago, se vuelve a encender.'))return;
        const {error}=await window.GestLokSupabase.rpc('gestlok_chat_admin_cobro_requerir',{p_tenant:tenant,p_requiere:si});if(error)throw error;
        api?.toast?.(si?'Listo: esta empresa tiene cobro de cuota.':'Listo: a esta empresa no se le cobra.');
      }else{
        const {data,error}=await window.GestLokSupabase.functions.invoke('gestlok-cobros',{body:{accion:'link',tenant,tipo:btn.dataset.t}});
        let m=data?.error||'';
        if(error||!data?.link){try{m=m||(await error?.context?.json?.())?.error||'';}catch{}throw new Error(m||'No se pudo crear el link de Mercado Pago.');}
        try{await navigator.clipboard.writeText(data.link);api?.toast?.('Link de Mercado Pago copiado. Mandáselo al dueño.');}
        catch{window.prompt('Copiá el link de Mercado Pago y mandáselo al dueño:',data.link);}
      }
    }catch(e){api?.toast?.(String(e?.message||'No se pudo completar.'),true);}
    finally{chatBusy=false;await loadCobros();api?.render?.();}
  }
  async function loadChatAdmin(){
    if(!api?.isCreadora?.()||chatBusy||!window.GestLokSupabase?.rpc)return;
    chatBusy=true;chatTried=true;chatError='';
    try{const {data,error}=await window.GestLokSupabase.rpc('gestlok_chat_admin_empresas');if(error)throw error;chatAdmin=Array.isArray(data)?data:[];await loadCobros();}
    catch{chatError='No se pudo consultar GESTLOK Chat. Revisá la conexión.';}
    finally{chatBusy=false;api?.render?.();}
  }
  function chatResumen(){
    if(!chatTried&&!chatBusy&&api?.isCreadora?.())queueMicrotask(loadChatAdmin);
    const on=(chatAdmin||[]).filter(e=>e.habilitada).map(e=>e.nombre);
    return on.length?'Activa en '+on.join(', '):'Se activa por empresa';
  }
  function chatAdminView(){
    if(!api?.isCreadora?.())return '';
    if(!chatTried&&!chatBusy)queueMicrotask(loadChatAdmin);
    const companies=window.GestLokOwnerAreas?.creatorCompanies?.()||[];
    const porId=new Map((chatAdmin||[]).map(e=>[e.tenant_id,e]));
    const filas=companies.map(c=>{
      const e=porId.get(c.tenant_id), n=Array.isArray(c.locals)?c.locals.length:0;
      const sucs=(e?.sucursales||[]).map(x=>'<li><b>'+esc(x.nombre)+'</b> · '+(x.activa?'chat abierto':'chat apagado')+' · '+num(x.productos)+' productos'+
        (x.pendientes?' · '+num(x.pendientes)+' en preparación':'')+' · <a href="/chat/?s='+encodeURIComponent(x.slug)+'" target="_blank" rel="noopener">enlace</a></li>').join('');
      const estado=!e?'No activa':e.habilitada?'Activa · '+(e.sucursales||[]).length+' chat'+((e.sucursales||[]).length===1?'':'s'):'Pausada';
      const boton=!e?'<button type="button" class="btn primary" data-ch-chat-on="'+esc(c.tenant_id)+'"'+(n&&!chatBusy?'':' disabled')+'>Activar GESTLOK Chat</button>':
        e.habilitada?'<button type="button" class="btn" data-ch-chat-estado="'+esc(c.tenant_id)+'" data-v="no"'+(chatBusy?' disabled':'')+'>Pausar</button>'+
          '<button type="button" class="btn" data-ch-chat-on="'+esc(c.tenant_id)+'"'+(chatBusy?' disabled':'')+'>Sumar locales nuevos</button>':
        '<button type="button" class="btn primary" data-ch-chat-estado="'+esc(c.tenant_id)+'" data-v="si"'+(chatBusy?' disabled':'')+'>Reactivar</button>';
      return '<article class="gl-ch-chat-row" data-ch-chat-company="'+esc(c.tenant_id)+'"><div><h3>'+esc(c.name)+'</h3><small>'+esc(estado)+
        (n?'':' · sin locales cargados')+'</small>'+(sucs?'<ul>'+sucs+'</ul>':'')+(e?cobroFila(c.tenant_id):'')+'</div><div class="gl-ch-chat-actions">'+boton+'</div></article>';
    }).join('');
    return '<section class="gl-admin-card gl-ch-chat-admin" aria-label="GESTLOK Chat por empresa">'+
      '<header><h2>GESTLOK Chat</h2><small>Atención y pedidos por chat · un chat por local</small></header>'+
      '<p>Encendela para cada comercio. Cada local queda con su propio chat y su enlace, apagado hasta que el dueño o el gerente carguen la carta, los mensajes y los ajustes en su Central de mensajes.</p>'+
      altasChatView()+
      (chatBusy&&!chatAdmin?'<p role="status">Consultando…</p>':'')+(chatError?'<p role="alert">'+esc(chatError)+'</p>':'')+
      '<div class="gl-ch-chat-list">'+(filas||'<p>No hay empresas cargadas.</p>')+'</div></section>';
  }
  async function chatAdminAction(tenant, encender){
    const c=(window.GestLokOwnerAreas?.creatorCompanies?.()||[]).find(x=>x.tenant_id===tenant);
    if(!c||chatBusy||!window.GestLokSupabase?.rpc)return;
    const existe=(chatAdmin||[]).some(e=>e.tenant_id===tenant);
    const pregunta=encender===null?(existe?'¿Sumar a GESTLOK Chat los locales nuevos de '+c.name+'?':'¿Activar GESTLOK Chat en '+c.name+'? Cada local queda con su chat apagado hasta que lo configuren.')
      :encender?'¿Reactivar GESTLOK Chat en '+c.name+'?':'¿Pausar GESTLOK Chat en '+c.name+'? Los clientes no van a poder escribir; los datos se conservan.';
    if(!window.confirm(pregunta))return;
    chatBusy=true;chatError='';api?.render?.();
    try{
      const {error}=encender===null?await window.GestLokSupabase.rpc('gestlok_chat_admin_habilitar',{p_tenant:tenant,p_nombre:c.name,p_sucursales:null})
        :await window.GestLokSupabase.rpc('gestlok_chat_admin_estado',{p_tenant:tenant,p_habilitada:encender});
      if(error)throw error;
      api?.toast?.(encender===false?'GESTLOK Chat pausado en '+c.name+'.':'GESTLOK Chat activo en '+c.name+'.');
    }catch(e){chatError='No se pudo actualizar GESTLOK Chat. '+String(e?.message||'');}
    finally{chatBusy=false;chatTried=false;void loadChatAdmin();}
  }

  // Catálogo y asignación por empresa: las operaciones son RPC con identidad de creadora validada.
  let microapps=[],microappsLoaded=false,microappsBusy=false,microappsTried=false,microappsError='',companyBusy=false;
  const premiumAdmin=()=>api?.isCreadora?.() &&
    String(api?.S?.me?.email||'').trim().toLowerCase()===PREMIUM_ADMIN_EMAIL;
  // Habilitación comercial: no solicita credenciales ni llama al proveedor WhatsApp.
  let premiumWAManualReady=false,premiumWAReady=false,premiumWAConnections={},premiumWALink=null,premiumWAProvider='sin_consultar';
  let premiumWhatsApp=null,premiumWABusy=false,premiumWAError='',premiumWATried=false,premiumWALocal='',premiumWADraft='';
  const premiumWAAllowed=()=>premiumAdmin();
  const premiumWAKey=l=>JSON.stringify([l.tenant_id,l.local_id]);
  const premiumWAValidPhone=p=>{
    const n=String(p||'').trim().replace(/[ ()-]/g,'');
    return /^\+[0-9 ()-]+$/.test(String(p||'').trim())&&/^\+[1-9][0-9]{7,14}$/.test(n)&&(!n.startsWith('+54')||/^\+54(9)?[0-9]{10}$/.test(n));
  };
  const premiumWAConfigLink=(l,section='ajustes')=>l?.sucursal_id?'/chat/panel/?configurar='+encodeURIComponent(l.sucursal_id)+'&seccion='+section:'';
  const premiumWACompany=l=>(window.GestLokOwnerAreas?.creatorCompanies?.()||[]).find(c=>c.tenant_id===l.tenant_id)?.name||l.empresa;
  // Soporte de un conector externo; no depende de la autorización comercial de YCloud.

  // Comercial WAI is independent of legacy Premium and laboratory connections.
  let waiCommercialRows=null,waiOrgRows=[],waiCommercialBusy=false,waiCommercialError='',waiOrgError='',waiCommercialEpoch=0;
  const waiRubros=Object.freeze({gastronomia:'Gastronomía',cafeteria:'Cafetería o panadería',almacen:'Almacén o kiosco',perfumeria:'Perfumería o cosmética',ferreteria:'Ferretería',mascotas:'Pet shop',servicios:'Servicios',otro:'Otro rubro'});
  function waiCommercialReset(){waiCommercialEpoch++;waiCommercialRows=null;waiOrgRows=[];waiCommercialBusy=false;waiCommercialError='';waiOrgError='';}
  async function waiCommercialRequest(args={p_accion:'listar'},orgAction=false){
    if(serviciosPausados())return;
    if(!premiumAdmin()||tab!=='wai'||waiCommercialBusy)return;
    const epoch=waiCommercialEpoch;
    waiCommercialBusy=true;waiCommercialError='';waiOrgError='';api?.render?.();
    try{
      if(orgAction==='rubro'){
        const saved=await window.GestLokSupabase.rpc('gestlok_chat_wai_admin_rubro',args);
        if(saved.error)throw Error(saved.error.message||'No se pudo guardar el rubro');
      }
      const r=await window.GestLokSupabase.rpc('gestlok_chat_wai_admin_comercial',orgAction?{p_accion:'listar'}:args);
      const o=await window.GestLokSupabase.rpc('gestlok_chat_wai_admin_organizacion',orgAction===true?args:{p_accion:'listar'});
      if(epoch!==waiCommercialEpoch||!premiumAdmin()||tab!=='wai')return;
      if(r.error||!Array.isArray(r.data))throw Error(r.error?.message||'Respuesta inválida');
      waiCommercialRows=r.data;
      if(o.error||!Array.isArray(o.data)){waiOrgRows=[];waiOrgError=o.error?.message||'No se pudo consultar la organización.';}else waiOrgRows=o.data;
    }catch(e){if(epoch===waiCommercialEpoch){waiCommercialRows=null;waiCommercialError='No se pudo confirmar el estado comercial de WAI: '+String(e.message||'servicio no disponible');}}
    finally{if(epoch===waiCommercialEpoch){waiCommercialBusy=false;if(premiumAdmin()&&tab==='wai')api?.render?.();}}
  }
  function waiCommercialView(){
    if(serviciosPausados())return premiumAdmin()?'<section class="gl-admin-card" aria-label="Administración de GESTLOK WAI"><header><h2>GESTLOK WAI · Administración</h2></header><p>WhatsApp permanece apagado. Tus datos y vinculaciones se conservan.</p><p>Entrá al panel para administrar Munro, Don Torcuato y los demás locales autorizados.</p><div class="gl-ch-chat-actions"><a class="btn primary" href="/chat/wai/comercial/">Abrir panel WAI</a></div><p><small>Abrir el panel no activa WhatsApp ni el respaldo. Los datos se consultan al ingresar.</small></p></section>':'';
    if(!premiumAdmin())return '';
    if(!waiCommercialRows&&!waiCommercialBusy&&!waiCommercialError)queueMicrotask(()=>waiCommercialRequest());
    const rows=waiCommercialRows||[],disable=waiCommercialBusy?' disabled':'';
    const safeSlug=v=>typeof v==='string'&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(v)&&v.length>=3&&v.length<=60;
    const orgFor=r=>waiOrgRows.find(o=>o.tenant===r.tenant&&o.local_id===r.local_id)||{};
    const ownerFor=r=>{const o=orgFor(r),owners=Array.isArray(o.duenos)?o.duenos:[];return o.responsable?{id:o.responsable_id,nombre:o.responsable}:owners.length===1?owners[0]:{id:'',nombre:'Sin responsable asignado'};};
    const cards=rows.map((r,i)=>{
      const o=orgFor(r),owners=Array.isArray(o.duenos)?o.duenos:[];
      const ownerOptions=owners.map(x=>'<option value="'+esc(x.id)+'"'+(x.id===o.responsable_id?' selected':'')+'>'+esc(x.nombre)+'</option>').join('');
      const ownerForm=owners.length?'<form data-wai-owner-form data-row="'+i+'" style="display:flex;flex-wrap:wrap;gap:8px;margin:8px 0"><label>Dueño responsable <select name="owner"'+disable+'><option value="">Sin asignar</option>'+ownerOptions+'</select></label><button class="btn" type="submit"'+disable+'>Guardar responsable</button></form>':'';
      const numbers=Array.isArray(r.numeros)?r.numeros:[],enabled=!!r.activo;
      const rubro=o.rubro||r.rubro||'',motorDisponible=Object.hasOwn(waiRubros,rubro);
      const rubroOptions=Object.entries(waiRubros).map(([k,t])=>'<option value="'+esc(k)+'"'+(k===rubro?' selected':'')+'>'+esc(t)+'</option>').join('');
      const rubroForm='<form data-wai-rubro-form data-row="'+i+'" style="display:flex;flex-wrap:wrap;gap:8px;margin:8px 0"><label>Rubro <select name="rubro" required'+(disable||(enabled?' disabled':''))+'><option value="">Elegir rubro</option>'+rubroOptions+'</select></label><button class="btn" type="submit"'+(disable||(enabled?' disabled':''))+'>Guardar rubro</button></form>';
      const rubroNote=!rubro?'<p><small>Elegí el rubro para poder activar WAI en este local.</small></p>':'';
      const registered=numbers.filter(n=>n.registrado);
      const numberRows=registered.map((n,j)=>'<div class="gl-ch-chat-row"><div><b>'+esc(n.numero)+'</b><p>'+esc(waiLabels[n.estado]||'Estado no comprobado')+'</p></div><button type="button" class="btn" data-wai-commercial="numero" data-row="'+i+'" data-number="'+j+'"'+(disable||(!enabled&&!n.activo?' disabled':''))+'>'+ (n.activo?'Desactivar número':'Activar número')+'</button></div>').join('');
      const href=safeSlug(r.slug)?'/chat/wai/?local='+encodeURIComponent(r.slug):'';
      return '<article class="gl-ch-chat-row"><div style="width:100%"><h4>'+esc(r.nombre)+'</h4><p><strong>'+ (enabled?'🟢 Activo':'⚪ Inactivo')+'</strong> · '+(enabled?registered.filter(n=>n.activo).length:0)+' número(s) activo(s)</p>'+
        '<p>Rubro: '+esc(waiRubros[rubro]||'Sin asignar')+' · '+(o.plantilla?'Configuración base de empresa':'Configuración independiente')+'</p>'+rubroForm+rubroNote+ownerForm+
        (safeSlug(r.slug)?'<p><small>Espacio del local: <a href="/wai/?local='+esc(r.slug)+'" target="_blank" rel="noopener">gestlok.com.ar/wai</a> · ingresan con su usuario y contraseña</small></p>':'')+
        '<div class="gl-ch-chat-actions"><button type="button" class="btn '+(!enabled?'primary':'')+'" data-wai-commercial="local" data-row="'+i+'"'+(disable||(!enabled&&!motorDisponible?' disabled':''))+'>'+(enabled?'Desactivar local':motorDisponible?'Activar WAI':'Elegí el rubro')+'</button>'+
        (enabled&&href?'<a class="btn" href="'+esc(href)+'" target="_blank" rel="noopener">Abrir local · ajustes y QR</a>':'')+(r.id&&motorDisponible?'<button class="btn" type="button" data-wai-commercial="plantilla" data-row="'+i+'"'+disable+'>Usar carta como base de empresa</button>':'')+'</div>'+
        numberRows+(enabled?'<form data-wai-commercial-register data-row="'+i+'" style="display:flex;flex-wrap:wrap;gap:8px;margin-top:12px"><label>Número internacional <input type="tel" name="numero" placeholder="+54911…" required autocomplete="off"'+disable+'></label><button class="btn primary" type="submit"'+disable+'>Agregar número</button></form>':'')+
        '</div></article>';
    });
    const companies=new Map();
    rows.forEach((r,i)=>{if(!companies.has(r.tenant))companies.set(r.tenant,{nombre:r.empresa,owners:new Map()});const group=companies.get(r.tenant),owner=ownerFor(r);if(!group.owners.has(owner.id))group.owners.set(owner.id,{nombre:owner.nombre,locals:[]});group.owners.get(owner.id).locals.push(cards[i]);});
    const grouped=Array.from(companies.values()).map(g=>'<section class="gl-admin-card" aria-label="Empresa '+esc(g.nombre)+'"><h3>'+esc(g.nombre)+'</h3>'+Array.from(g.owners.values()).map(({nombre:owner,locals})=>'<section class="gl-ch-chat-list" aria-label="Dueño '+esc(owner)+'"><h4>Dueño: '+esc(owner)+'</h4>'+locals.join('')+'</section>').join('')+'</section>').join('');
    return '<section class="gl-admin-card" aria-label="Panel de prueba de GESTLOK WAI"><header><h2>GESTLOK WAI · Prueba</h2><a class="btn primary" href="/chat/wai/prueba/">Abrir panel de prueba</a></header><p>Laboratorio privado de gastronomía: Mi Gusto (prueba), carta, números de ensayo, QR, conversaciones y pedidos. Administrá y alterná tus números sin afectar los locales reales.</p><p><small>La sesión de ensayo se valida por separado; permanece en gestlok.com.ar. No se utilizan números comerciales.</small></p><div class="gl-ch-chat-actions"><a class="btn" href="/chat/wai/prueba/?local=mi-gusto-munro">Probar Munro</a><a class="btn" href="/chat/wai/prueba/?local=mi-gusto-torcuato">Probar Don Torcuato</a><a class="btn" href="/wai/demo/" target="_blank" rel="noopener">Ver presentación y demo pública</a></div></section>'+
      '<section class="gl-admin-card gl-ch-chat-admin" aria-label="Control comercial de GESTLOK WAI"><header><h2>GESTLOK WAI · Locales</h2><button class="btn" type="button" data-wai-commercial="listar"'+disable+'>Actualizar</button></header>'+
      '<p>Administrá cada sucursal y sus números de forma independiente. La habilitación no confirma la conexión de WhatsApp. El local configura su atención y catálogo desde su espacio privado.</p><div class="gl-ch-chat-actions"><a class="btn" href="/wai/">Abrir panel de administración WAI · empresas, cuotas y conexiones</a></div>'+
      (waiCommercialRows?'<p><b>'+rows.filter(r=>r.activo).length+' activos · '+rows.filter(r=>!r.activo).length+' inactivos</b></p>':'')+
      (waiCommercialError?'<p role="alert" class="gl-wa-error">'+esc(waiCommercialError)+'</p>':'')+(waiOrgError?'<p role="alert">'+esc(waiOrgError)+'</p>':'')+
      (waiCommercialBusy?'<p role="status">Consultando…</p>':'')+
      '<p><small>Todos los rubros usan el mismo motor de atención y pedidos; el rubro define la atención inicial y las palabras (carta o catálogo). Antes de vincular, el dueño acepta el riesgo de la conexión no oficial. <a href="/wai/" target="_blank" rel="noopener">Servidor central y espacios WAI</a> · Todos los locales usan gestlok.com.ar/wai</small></p>'+
      '<div class="gl-ch-chat-list">'+(grouped||(waiCommercialRows?'<p>Sin locales registrados.</p>':''))+'</div></section>';
  }
  function waiCommercialAct(btn){
    if(!premiumAdmin()||tab!=='wai'||waiCommercialBusy)return;
    const action=btn.dataset.waiCommercial;
    if(action==='listar'){void waiCommercialRequest();return;}
    const r=waiCommercialRows?.[Number(btn.dataset.row)];
    if(!r)return;
    const base={p_accion:action,p_tenant:r.tenant,p_local:r.local_id};
    if(action==='local'){
      const rubro=waiOrgRows.find(o=>o.tenant===r.tenant&&o.local_id===r.local_id)?.rubro||r.rubro;
      if(!r.activo&&!Object.hasOwn(waiRubros,rubro||''))return;
      if(!window.confirm(r.activo?'¿Pausar WAI de este local? Se conserva el historial.':'¿Habilitar WAI para este local ('+waiRubros[rubro]+')?'))return;
      void waiCommercialRequest({...base,p_activo:!r.activo,p_rubro:rubro||r.rubro});
    }else if(action==='plantilla'){
      if(!window.confirm('¿Usar la carta y ajustes comunes de '+r.nombre+' como base para futuros locales de esta empresa? No cambia los locales existentes.'))return;
      void waiCommercialRequest(base,true);
    }else if(action==='numero'){
      const n=r.numeros.filter(x=>x.registrado)[Number(btn.dataset.number)];
      if(!n||!window.confirm((n.activo?'¿Pausar ':'¿Habilitar ')+n.numero+' en este local?'))return;
      void waiCommercialRequest({...base,p_id:n.id,p_activo:!n.activo});
    }
  }
  function waiRubroRegister(form){
    if(!premiumAdmin()||tab!=='wai'||waiCommercialBusy)return;
    const r=waiCommercialRows?.[Number(form.dataset.row)],rubro=String(form.elements.rubro.value||'');
    if(!r||r.activo||!Object.hasOwn(waiRubros,rubro))return;
    void waiCommercialRequest({p_tenant:r.tenant,p_local:r.local_id,p_rubro:rubro},'rubro');
  }
  function waiOwnerRegister(form){
    if(!premiumAdmin()||tab!=='wai'||waiCommercialBusy)return;
    const r=waiCommercialRows?.[Number(form.dataset.row)];if(!r)return;
    const owner=String(form.elements.owner.value||'');
    void waiCommercialRequest({p_accion:'responsable',p_tenant:r.tenant,p_local:r.local_id,p_owner:owner},true);
  }
  function waiCommercialRegister(form){
    if(!premiumAdmin()||tab!=='wai'||waiCommercialBusy)return;
    const r=waiCommercialRows?.[Number(form.dataset.row)];
    const numero=String(form.elements.numero.value||'').trim().replace(/[ ()-]/g,'');
    if(!r?.activo||!/^\+[1-9]\d{7,14}$/.test(numero)){api?.toast?.('Ingresá un número internacional válido.',true);return;}
    if(!window.confirm('¿Registrar '+numero+' en '+r.nombre+'?'))return;
    void waiCommercialRequest({p_accion:'registrar',p_tenant:r.tenant,p_local:r.local_id,p_numero:numero,p_activo:true});
  }

  let waiRows=null,waiBusy=false,waiError='',waiPrepared=null,waiGeneration=0,waiChecked=0;
  const waiLabels={pausado:'⚪ Pausado',sin_conector:'⚪ Sin conector configurado',sin_senal:'🔴 Conector sin señal',
    conectado:'🟢 Sesión conectada',reconectando:'🟡 Recuperando sesión',qr:'🟡 Escanear QR',qr_vencido:'🟡 QR vencido',desconectado:'🔴 Sesión desconectada'};
  function waiReset(){waiGeneration++;waiRows=null;waiBusy=false;waiError='';waiPrepared=null;waiChecked=0;}
  async function waiSupport(accion='listar',id=null){
    if(serviciosPausados())return;
    if(!premiumAdmin()||tab!=='usuarios'||waiBusy||!window.GestLokSupabase?.rpc)return;
    if(accion!=='listar'&&!waiRows?.some(r=>r.id===id&&r.habilitada))return;
    if(accion==='rotar_clave'&&!window.confirm('¿Reemplazar la clave del conector? El dispositivo anterior dejará de enviar señales y habrá que instalar la clave nueva en el dispositivo autorizado. No borra la sesión de WhatsApp.'))return;
    if(accion==='preparar'&&!window.confirm('¿Preparar el conector de este número? Se genera una clave privada para instalarlo. No vincula WhatsApp ni autoriza envíos.'))return;
    const generation=waiGeneration;
    waiBusy=true;waiError='';
    if(accion!=='listar')api?.render?.();
    try{
      const r=await window.GestLokSupabase.rpc('gestlok_chat_wai_conexiones',{p_accion:accion,p_id:id});
      if(generation!==waiGeneration||!premiumAdmin()||tab!=='usuarios')return;
      if(r.error)throw r.error;
      if(['preparar','rotar_clave'].includes(accion)){
        if(r.data?.id!==id||!/^[a-f0-9]{64}$/.test(r.data?.clave||''))throw Error();
        waiPrepared={id,clave:r.data.clave};waiRows=waiRows.map(row=>row.id===id?{...row,preparada:true,estado:'sin_senal',senal_at:null,qr:null,qr_vence:null}:row);
      }else{
        if(!Array.isArray(r.data))throw Error();
        waiRows=r.data;
      }
      waiChecked=Date.now();
    }catch(e){
      if(generation!==waiGeneration)return;
      waiError=e?.code==='22023'?String(e.message):'No se pudo comprobar el estado. Reintentá; no se confirmará ninguna conexión.';
      if(accion==='listar'){waiRows=null;waiChecked=0;}
    }finally{
      if(generation===waiGeneration){waiBusy=false;if(premiumAdmin()&&tab==='usuarios')api?.render?.();}
    }
  }
  function waiQR(r){
    if(r.estado!=='qr'||typeof r.qr!=='string'||r.qr.length>2048||!(Date.parse(r.qr_vence)>Date.now()))return '';
    try{const q=window.qrcode(0,'M');q.addData(r.qr);q.make();
      return '<div><p><b>Autorización de WhatsApp</b> · abrí Dispositivos vinculados en el teléfono del comercio y escaneá este QR privado.</p><img alt="QR de vinculación de WhatsApp" data-wai-qr-vence="'+esc(r.qr_vence)+'" style="max-width:100%;width:240px;height:auto" src="'+esc(q.createDataURL(5,4))+'"><small>Vence: '+esc(new Date(r.qr_vence).toLocaleTimeString('es-AR'))+'</small></div>';
    }catch{return '<p>No se pudo dibujar el QR. Actualizá el estado.</p>';}
  }
  function waiSupportView(){
    if(serviciosPausados())return premiumAdmin()?'<p>GESTLOK WAI en pausa. Datos conservados.</p>':'';
    if(!premiumAdmin())return '';
    if(!waiRows&&!waiBusy&&!waiError)queueMicrotask(()=>waiSupport());
    const fresh=Date.now()-waiChecked<45000;
    const rows=(waiRows||[]).slice().sort((a,b)=>Number(a.estado==='conectado')-Number(b.estado==='conectado'));
    const online=rows.filter(r=>r.habilitada&&fresh&&r.estado==='conectado'&&Date.now()-Date.parse(r.senal_at)<90000).length;
    const active=rows.filter(r=>r.habilitada).length;
    const cards=rows.map(r=>{
      const signal=fresh&&Date.now()-Date.parse(r.senal_at)<90000, state=!r.habilitada?'pausado':!r.preparada?'sin_conector':!signal?'sin_senal':r.estado;
      const canRecover=r.habilitada&&signal&&['desconectado','qr','qr_vencido'].includes(state);
      return '<article class="gl-ch-chat-row"><div><h3>'+esc(r.empresa||'Comercio')+' · '+esc(r.local)+'</h3><small>'+esc(r.numero)+'</small><p class="gl-wa-status"><strong>'+esc(waiLabels[state]||'Estado sin comprobar')+'</strong></p>'+
       '<small>Última señal: '+esc(r.senal_at?new Date(r.senal_at).toLocaleString('es-AR'):'Nunca')+'</small>'+
       (signal?waiQR(r):'')+
       (waiPrepared?.id===r.id?'<p><b>Clave privada del conector (solo esta vez)</b></p><code style="overflow-wrap:anywhere;user-select:all">'+esc(waiPrepared.clave)+'</code><p><small>Guardala en el dispositivo autorizado. No la envíes por mensajes ni la publiques. ID: '+esc(r.id)+'</small></p><button type="button" class="btn" data-wai-hide-key>Ocultar clave</button>':'')+'</div><div class="gl-ch-chat-actions">'+
       (!r.preparada&&r.habilitada?'<small>La conecta el servidor central (INICIAR-WAI-PRODUCCION) cuando el dueño acepta el riesgo en Vincular.</small>':'')+
       (r.preparada&&r.habilitada?'<button type="button" class="btn" data-wai-support="reconectar" data-id="'+esc(r.id)+'"'+(!canRecover||waiBusy?' disabled':'')+'>Restablecer señal</button><button type="button" class="btn" data-wai-support="qr" data-id="'+esc(r.id)+'"'+(!canRecover||waiBusy?' disabled':'')+'>Generar nuevo QR</button>':'')+
       (r.preparada&&r.habilitada&&!signal?'<small>Revisá que INICIAR-WAI-PRODUCCION esté abierto en la PC y con internet. Sin internet no se puede recuperar a distancia.</small>':'')+'</div></article>';
    }).join('');
    return '<section class="gl-admin-card gl-ch-chat-admin gl-wa-premium" aria-label="Centro de conexiones GESTLOK WAI"><header><h2>GESTLOK WAI · Conexiones por usuario y local</h2><button type="button" class="btn" data-wai-support="listar"'+(waiBusy?' disabled':'')+'>Actualizar estado</button></header>'+
      '<p><a class="btn" href="/chat/wai/" target="_blank" rel="noopener">Abrir espacios WAI de los locales</a></p><p>Incidencias de todos los comercios y recuperación de sesiones. No requieren contratar YCloud. El estado de sesión no confirma que la IA esté respondiendo.</p>'+
      (waiRows?'<p role="status"><b>'+online+' sesiones conectadas · '+(active-online)+' requieren revisión · '+(rows.length-active)+' pausadas</b></p>':'')+
      (waiError?'<p role="alert" class="gl-wa-error">'+esc(waiError)+'</p>':'')+
      (waiBusy?'<p role="status">Consultando conexiones…</p>':'')+
      '<div class="gl-ch-chat-list">'+(cards||(waiRows?'<p>No hay números registrados.</p>':''))+'</div><small>Actualización cada 10 segundos mientras esta sección está abierta. No se generan QR ficticios ni se activan mensajes.</small></section>';
  }
  setInterval(()=>{if(premiumAdmin()&&tab==='usuarios'&&document.visibilityState==='visible')void waiSupport();},10000);
  setInterval(()=>{if(tab==='usuarios')for(const img of document.querySelectorAll?.('[data-wai-qr-vence]')||[])if(Date.parse(img.dataset.waiQrVence)<=Date.now())img.remove();},1000);
  async function premiumWARequest(params={p_accion:'listar'}){
    if(serviciosPausados())return;
    if(!premiumWAAllowed()||premiumWABusy||!window.GestLokSupabase?.rpc)return;
    premiumWABusy=true;premiumWATried=true;premiumWAError='';premiumWAReady=false;premiumWAManualReady=false;premiumWAProvider='consultando';premiumWALink=null;
    if(params.p_accion!=='listar')api?.render?.();
    try{
      const {data:result,error}=await window.GestLokSupabase.rpc('gestlok_chat_admin_whatsapp_premium',params);
      if(error)throw error;
      if(!premiumWAAllowed())return;
      if(!Array.isArray(result?.locales)||!Array.isArray(result?.numeros))throw new Error('Respuesta inválida.');
      premiumWhatsApp=result;
      premiumWAReady=false;premiumWAConnections={};premiumWALink=null;
      // Fallar cerrado en la conexión oficial, sin impedir administrar el registro interno.
      try{
        const connections=await window.GestLokSupabase.rpc('gestlok_chat_admin_whatsapp_conexiones');
        const connectionsOK=!connections.error&&connections.data&&typeof connections.data==='object'&&!Array.isArray(connections.data);
        if(connectionsOK)premiumWAConnections=connections.data;
        const readiness=window.GestLokSupabase.functions?.invoke?await window.GestLokSupabase.functions.invoke('gestlok-ycloud-partner',{body:{action:'status'}}):null;
        premiumWAReady=!!(connectionsOK&&!readiness?.error&&readiness?.data?.ready===true);
        premiumWAManualReady=premiumWAReady&&readiness.data?.manualReady===true;
        premiumWAProvider=premiumWAReady?'listo':connectionsOK&&!readiness?.error&&readiness?.data?.ready===false?'pendiente':'error';
      }catch{premiumWAProvider='error';}
      if(params.p_accion==='agregar'){premiumWADraft='';api?.toast?.('Números habilitados internamente. La conexión con WhatsApp sigue pendiente.');}
      if(params.p_accion==='estado')api?.toast?.(params.p_habilitada?'Habilitación interna reactivada.':'Número pausado.');
    }catch(e){premiumWAProvider='error';premiumWAError=['22023','23505','P0002'].includes(String(e?.code))?String(e.message):'No se pudo consultar o guardar. Revisá la conexión y los permisos.';}
    finally{premiumWABusy=false;if(premiumWAAllowed())api?.render?.();}
  }
  function premiumWAView(){
    if(serviciosPausados())return '';
    if(!premiumWAAllowed())return '';
    if(!premiumWATried&&!premiumWABusy)queueMicrotask(()=>premiumWARequest());
    const locales=premiumWhatsApp?.locales||[],numeros=premiumWhatsApp?.numeros||[];
    const selected=locales.find(l=>premiumWAKey(l)===premiumWALocal);
    const visible=selected?numeros.filter(n=>premiumWAKey(n)===premiumWAKey(selected)):numeros;
    const options=locales.map(l=>'<option value="'+esc(premiumWAKey(l))+'"'+(selected===l?' selected':'')+'>'+esc(premiumWACompany(l)+' · '+l.nombre)+'</option>').join('');
    const configActions=l=>l?.sucursal_id?'<a class="btn" href="'+esc(premiumWAConfigLink(l))+'" target="_blank" rel="noopener">Configurar local</a> <a class="btn" href="'+esc(premiumWAConfigLink(l,'excluidos'))+'" target="_blank" rel="noopener">Números excluidos del bot</a>':'<small>Primero asigná GESTLOK Chat al local desde Locales para configurar el bot.</small>';
    const active=visible.filter(n=>n.habilitada&&n.local_existe).length;
    const statusNames={enlace_emitido:'Esperando autorización del comercio',enlace_vencido:'Enlace vencido',cuenta_autorizada:'Cuenta autorizada · falta comprobar número',numero_verificado:'Número comprobado · automatización apagada'};
    const providerStatus={
      listo:'Conexión oficial disponible: podés vincular los números.',
      pendiente:'Vinculación oficial aún no habilitada por el proveedor. Podés cargar, activar o desactivar números y administrar exclusiones.',
      error:'No se pudo comprobar la conexión oficial. Actualizá el estado y volvé a intentar. Los envíos permanecen bloqueados.',
      consultando:'Comprobando conexión oficial…',
      sin_consultar:'Comprobando conexión oficial…'
    }[premiumWAProvider];
    const rows=visible.map(n=>{
      const l=locales.find(l=>premiumWAKey(l)===premiumWAKey(n)),c=premiumWAConnections[n.id];
      const enabled=n.habilitada&&n.local_existe;
      const state=c?.estado||'pendiente';
      const canUse=premiumWAReady&&enabled&&!premiumWABusy;
      const needsVerify=['cuenta_autorizada','numero_verificado'].includes(state);
      const link=premiumWALink?.id===n.id&&premiumWALink.expiresAt>Date.now()&&canUse;
      const connectionLabel=!enabled?'WhatsApp desactivado en GESTLOK':premiumWAProvider==='error'?'Estado de conexión no comprobado':statusNames[state]||'WhatsApp: pendiente de vinculación';
      return '<article class="gl-ch-chat-row"><div><h3>'+esc(n.numero)+'</h3><small>'+esc(premiumWACompany(n)+' · '+n.nombre)+'</small><p class="gl-wa-status"><strong class="'+(enabled?'gl-wa-on':'gl-wa-off')+'">'+(enabled?'Activo en GESTLOK':'Desactivado')+'</strong><span>'+esc(connectionLabel)+'</span></p>'+
        (state==='numero_verificado'&&c?.verificado_at?'<small>Última comprobación: '+esc(new Date(c.verificado_at).toLocaleString('es-AR'))+'</small>':'')+
        (link?'<p><a class="btn primary" href="'+esc(premiumWALink.url)+'" target="_blank" rel="noopener noreferrer">Abrir autorización oficial</a><small> Vence: '+esc(new Date(premiumWALink.expiresAt).toLocaleTimeString('es-AR'))+'</small></p>':'')+
        (!selected&&l?.sucursal_id?'<p>'+configActions(l)+'</p>':'')+
        '</div><div class="gl-ch-chat-actions">'+
        '<button type="button" class="btn '+(enabled?'':'primary')+'" data-ch-wa-state="'+esc(n.id)+'" data-v="'+(!n.habilitada?'si':'no')+'"'+(premiumWABusy||(!n.local_existe&&!n.habilitada)?' disabled':'')+'>'+(n.habilitada?'Desactivar número':'Activar número')+'</button>'+
        (needsVerify?'<button type="button" class="btn" data-ch-wa-verify="'+esc(n.id)+'"'+(!canUse?' disabled':'')+'>Comprobar número</button>':'<button type="button" class="btn" data-ch-wa-link="'+esc(n.id)+'"'+(!canUse?' disabled':'')+'>'+(state==='enlace_emitido'||state==='enlace_vencido'?'Generar nuevo enlace':'Vincular WhatsApp')+'</button>')+
        (needsVerify?'<button type="button" class="btn" data-ch-wa-pilot="'+esc(n.id)+'"'+(!canUse||!premiumWAManualReady||state!=='numero_verificado'?' disabled':'')+'>Autorizar prueba manual</button><button type="button" class="btn" data-ch-wa-cancel="'+esc(n.id)+'"'+(premiumWABusy?' disabled':'')+'>Cancelar prueba</button>':'')+
        '</div></article>';
    }).join('');
    return '<section class="gl-admin-card gl-ch-chat-admin gl-wa-premium" aria-label="Habilitación de GESTLOK WAI">'+
      '<header><h2>GESTLOK WAI · Administrar WhatsApp</h2><button type="button" class="btn" data-ch-wa-refresh'+(premiumWABusy?' disabled':'')+'>Actualizar estado</button></header>'+
      '<p>Elegí un local para registrar, activar o desactivar sus números comerciales, vincular WhatsApp y configurar el bot. Solo vos autorizás números comerciales; los gerentes pueden configurar su propio local.</p>'+
      '<div class="gl-wa-notice" role="status"><strong>'+esc(providerStatus)+'</strong><p>Activar un número en GESTLOK no lo vincula a WhatsApp ni inicia envíos. La autorización oficial del titular es indispensable. La IA automática permanece apagada.</p></div>'+
      (premiumWAError?'<p role="alert" class="gl-wa-error">'+esc(premiumWAError)+'</p>':'')+
      (premiumWABusy?'<p role="status">Consultando o guardando…</p>':'')+
      (premiumWhatsApp?'<form data-ch-wa-form class="gl-wa-form"><label for="gl-wa-local">Empresa y local</label><select id="gl-wa-local" name="local" required'+(premiumWABusy?' disabled':'')+'><option value="">Todos los locales · elegí uno para agregar números</option>'+options+'</select>'+
        (selected?'<p>'+configActions(selected)+'</p>':'')+
        '<h3>Agregar número comercial</h3><label for="gl-wa-numeros">Número o números de WhatsApp del comercio</label><textarea id="gl-wa-numeros" name="numeros" required rows="3" maxlength="3050" placeholder="+5491100000000 (uno por línea)"'+(!selected||premiumWABusy?' disabled':'')+'>'+esc(premiumWADraft)+'</textarea><small>Siempre con + y código de país. Argentina: +549 para celulares o +54 para líneas fijas, seguido de 10 dígitos. Otros países: formato internacional. Uno por línea o separados por coma. Para dueños y otros contactos que no deben recibir respuestas, usá Números excluidos del bot.</small>'+
        '<button type="submit" class="btn primary"'+(!selected||premiumWABusy?' disabled':'')+'>Agregar y activar número(s)</button></form>'+
        '<h3>Números '+(selected?'del local':'registrados')+' · '+active+' activos / '+visible.length+' registrados</h3><div class="gl-ch-chat-list">'+(rows||'<p>Todavía no hay números registrados'+(selected?' en este local':'')+'.</p>')+'</div>':'')+'</section>';
  }
  async function premiumWAConnect(id,action){
    if(!premiumWAAllowed()||tab!=='habilitacion'||premiumWABusy||!premiumWAReady)return;
    const row=premiumWhatsApp?.numeros?.find(n=>n.id===id&&n.habilitada&&n.local_existe);
    if(!row)return;
    let onboardingType;
    if(action==='link'){
      const app=window.confirm('¿Este comercio usa la app WhatsApp Business en su celular y quiere conservarla? Aceptar: Sí. Cancelar: elegir la plataforma sin app.');
      if(!app&&!window.confirm('¿Confirmás que el comercio desea usar la plataforma de WhatsApp Business sin vincular su app existente?'))return;
      onboardingType=app?'WHATSAPP_BUSINESS_APP':'WHATSAPP_BUSINESS_PLATFORM';
    }
    premiumWABusy=true;premiumWAError='';premiumWALink=null;api?.render?.();
    let pendingLink=null;
    try{
      const {data,error}=await window.GestLokSupabase.functions.invoke('gestlok-ycloud-partner',{body:{action,id,onboardingType}});
      if(error||!data||!premiumWAAllowed())throw new Error();
      if(action==='link'){
        const url=new URL(data.onboardingUrl);
        if(url.origin!=='https://connect.ycloud.com'||url.username||url.password||url.pathname!=='/open/whatsapp/onboard'||url.search||!new URLSearchParams(url.hash.slice(1)).get('token')||!Number.isFinite(data.expiresAt)||data.expiresAt<=Date.now())throw new Error();
        pendingLink={id,url:url.href,expiresAt:data.expiresAt};
      }
    }catch{premiumWAError='No se pudo completar la vinculación. Verificá la autorización y el número del comercio.';}
    finally{premiumWABusy=false;}
    if(premiumWAAllowed()&&!premiumWAError){
      await premiumWARequest();
      if(pendingLink&&premiumWAAllowed()&&tab==='habilitacion'&&premiumWAReady)premiumWALink=pendingLink;
    }
    if(premiumWAAllowed())api?.render?.();
  }
  async function premiumWAPilot(id,cancel=false){
    if(!premiumWAAllowed()||tab!=='habilitacion'||premiumWABusy||(!cancel&&!premiumWAManualReady))return;
    const row=premiumWhatsApp?.numeros?.find(n=>n.id===id);if(!row)return;
    let tester=null;
    if(cancel){if(!window.confirm('¿Cancelar la prueba manual de este número?'))return;}
    else {
      const raw=window.prompt('Número personal de prueba, con + y código de país. No ingreses el de un cliente real.');
      if(raw===null)return;tester=raw.replace(/[ ()-]/g,'');
      if(!premiumWAValidPhone(raw)){premiumWAError='Ingresá el número internacional válido.';api?.render?.();return;}
      if(!window.confirm('¿Autorizar una única respuesta manual a ese teléfono desde '+row.nombre+' durante 2 horas? No se habilitarán otros clientes ni IA automática.'))return;
    }
    premiumWABusy=true;premiumWAError='';api?.render?.();
    try{
      const {error}=await window.GestLokSupabase.rpc('gestlok_chat_admin_whatsapp_piloto',{p_id:id,p_tester:tester,p_accion:cancel?'cancelar':'autorizar'});
      if(error)throw error;
      api?.toast?.(cancel?'Prueba cancelada.':'Prueba autorizada. Abrí WhatsApp en la Central de mensajes del local.');
    }catch(e){premiumWAError=['22023','42501'].includes(String(e?.code))?String(e.message):'No se pudo autorizar la prueba.';}
    finally{premiumWABusy=false;if(premiumWAAllowed())api?.render?.();}
  }
  document.addEventListener('input',ev=>{if(premiumWAAllowed()&&tab==='habilitacion'&&ev.target?.id==='gl-wa-numeros')premiumWADraft=ev.target.value;});
  document.addEventListener('change',ev=>{
    if(hqAllowed()&&ev.target?.id==='gl-hq-chat-recipient'&&HQ_PEOPLE[ev.target.value]){hqMeetingRecipient=ev.target.value;hqChatError='';api?.render();return;}if(premiumWAAllowed()&&tab==='habilitacion'&&ev.target?.id==='gl-wa-local'&&!premiumWABusy){if(premiumWALocal!==ev.target.value)premiumWADraft='';premiumWALocal=ev.target.value;premiumWAError='';api?.render?.();}});
  document.addEventListener('submit',ev=>{
    if(!ev.target?.matches?.('[data-ch-wa-form]'))return;
    ev.preventDefault();if(!premiumWAAllowed()||tab!=='habilitacion'||premiumWABusy)return;
    const f=ev.target,premiumLocal=(premiumWhatsApp?.locales||[]).find(l=>premiumWAKey(l)===f.elements.local.value);
    if(!premiumLocal)return;
    const phones=String(f.elements.numeros.value||'').split(/[\n,;]+/).map(s=>s.trim()).filter(Boolean);
    premiumWALocal=f.elements.local.value;premiumWADraft=f.elements.numeros.value;
    if(!phones.length||phones.length>50||phones.some(p=>!premiumWAValidPhone(p))){premiumWAError='Ingresá de 1 a 50 números internacionales válidos. Ejemplo argentino: +5491100000000.';api?.render?.();return;}
    if(!window.confirm('¿Habilitar '+phones.length+' número(s) de '+premiumLocal.nombre+' para GESTLOK WAI? No se conectará WhatsApp todavía.'))return;
    void premiumWARequest({p_accion:'agregar',p_tenant:premiumLocal.tenant_id,p_local:premiumLocal.local_id,p_numeros:phones});
  });
  async function loadMicroapps(force=false){
    if(!premiumAdmin()||!window.GestLokSupabase?.rpc||microappsBusy||(!force&&(microappsLoaded||microappsTried)))return;
    microappsBusy=true;microappsTried=true;microappsError='';
    try{
      const r=await window.GestLokSupabase.rpc('gestlok_creator_microapps');
      if(r.error||!Array.isArray(r.data))throw (r.error||Error('Respuesta inválida'));
      microapps=r.data;microappsLoaded=true;
    }catch(e){microappsError='No se pudieron consultar las apps asignadas. '+String(e?.message||'');}
    finally{microappsBusy=false;if(tab==='locales')api?.render?.();}
  }
  function microappsEmpresa(tenant,empresa){
    if(!premiumAdmin())return '';
    const apps=microapps.filter(a=>a.tenant_id===tenant);
    const activas=apps.filter(a=>a.habilitada);
    const asignadas=activas.map(a=>'<div class="gl-ch-app-row"><span><b>'+esc(a.nombre)+'</b><small>'+
      (a.estado==='activa'?'Activa':a.estado==='esperando_configuracion'?'Configuración pendiente':a.app_code==='sistema_ventas'?'Pendiente: registro del dueño':'Pendiente')+
      '</small></span><button type="button" class="btn sm" data-ch-app-remove="'+esc(tenant)+'" data-app="'+esc(a.app_code)+'"'+
      (microappsBusy?' disabled':'')+'>Desactivar</button></div>').join('');
    const disponibles=apps.filter(a=>!a.habilitada);
    return '<section class="gl-ch-company-apps" aria-label="Aplicaciones de '+esc(empresa)+'">'+
      '<h4>Apps asignadas</h4>'+
      (microappsError?'<p role="alert">'+esc(microappsError)+'</p><button type="button" class="btn" data-ch-app-refresh>Reintentar consulta</button>':'')+
      (!microappsLoaded?'<p role="status">Cargando aplicaciones…</p>':(asignadas||'<p>Sin aplicaciones asignadas.</p>'))+
      (disponibles.length?'<div class="gl-ch-app-picker"><label>Asignar app<select data-ch-app-select="'+esc(tenant)+'">'+
        disponibles.map(a=>'<option value="'+esc(a.app_code)+'">'+esc(a.nombre)+'</option>').join('')+
        '</select></label><button type="button" class="btn primary" data-ch-app-add="'+esc(tenant)+'"'+(microappsBusy?' disabled':'')+'>+ Apps</button></div>':
        (microappsLoaded?'<small>Ya se asignaron todas las apps disponibles.</small>':''))+
      '<p class="gl-ch-app-tip">El diseño y las reglas de permisos vienen de la microapp. La empresa configura su catálogo, productos y ajustes por local.</p>'+
      '</section>';
  }
  // Accesos de WAI/Chat: altas por usuario y contraseña, sin depender de un email público.
  let managedAccounts=[],managedLoaded=false,managedBusy=false,managedError='';
  async function loadManagedAccounts(force=false){
    if(!premiumAdmin()||managedBusy||(!force&&managedLoaded))return;
    managedBusy=true;managedError='';
    try{
      const r=await window.GestLokSupabase.rpc('gestlok_chat_local_account_admin',{p_accion:'listar'});
      if(r.error||!Array.isArray(r.data))throw Error('No pudimos consultar los accesos administrados.');
      managedAccounts=r.data;
    }catch(e){managedError=e.message||'No se pudieron consultar los accesos.';}
    finally{managedBusy=false;managedLoaded=true;if(tab==='locales')api?.render?.();}
  }
  const managedFor=(tenant,id)=>managedAccounts.find(a=>a.tenant_id===tenant&&a.local_id===id);
  const accessOptions=(plan='wai')=>(!plan?'<option value="" selected>Elegí el plan</option>':'')+'<option value="wai"'+(plan==='wai'?' selected':'')+'>GESTLOK WAI</option><option value="chat"'+(plan==='chat'?' selected':'')+'>GESTLOK Chat</option>';
  const accessRubros=()=>Object.entries({gastronomia:'Gastronomía',cafeteria:'Cafetería / panadería',almacen:'Almacén / kiosco',perfumeria:'Perfumería',ferreteria:'Ferretería',mascotas:'Mascotas',servicios:'Servicios',otro:'Otro'}).map(([k,v])=>'<option value="'+k+'">'+v+'</option>').join('');
  function managedCreateForm({tenant='',id='',company='',name='',plan='wai',scope='local'}={}){
    if(!premiumAdmin())return '';
    const heading=scope==='company'?'+ Agregar empresa con acceso WAI / Chat':scope==='branch'?'+ Agregar local con acceso WAI / Chat':'Crear usuario y contraseña';
    return '<details class="gl-ch-add-company gl-managed-access" data-managed-details><summary>'+heading+'</summary>'+
      '<form data-managed-create class="gl-ch-add-company-form" data-tenant="'+esc(tenant)+'" data-local="'+esc(id)+'" data-company="'+esc(company)+'">'+
      (scope==='company'?'<label>Nombre de la empresa<input name="company" required minlength="2" maxlength="80" autocomplete="organization"></label>':'')+
      (scope!=='local'?'<label>Nombre del local<input name="local_name" required minlength="2" maxlength="80" autocomplete="off" placeholder="Ej. Local principal"></label>':'<p>Local: '+esc(name)+'</p>')+
      '<label>Usuario<input name="username" required minlength="3" maxlength="40" autocomplete="off" placeholder="Ej. mi-gusto-munro"></label>'+
      '<label>Contraseña<input name="password" required type="password" minlength="10" maxlength="72" autocomplete="new-password"></label>'+
      '<label>Plan<select name="plan" required>'+accessOptions(plan)+'</select></label>'+
      '<label>Rubro<select name="rubro">'+accessRubros()+'</select></label>'+
      '<label>Email de contacto (opcional)<input name="email" type="email" maxlength="254" autocomplete="off"></label>'+
      '<label>WhatsApp (opcional · un número)<input name="phone" type="tel" maxlength="25" placeholder="+54 9 11 …" autocomplete="off"></label>'+
      '<p><small>La cuenta se habilita para este local. El usuario podrá poner o cambiar su número y email. La contraseña no se puede consultar después: podés reemplazarla desde acá.</small></p>'+
      '<button class="btn primary" type="submit">Crear usuario y habilitar local</button><p role="status" data-managed-status></p></form></details>';
  }
  function managedEditForm(a,name){
    const link=a.plan==='wai'?'/wai/':'/chat/panel/';
    return '<details class="gl-managed-access gl-ch-add-company" data-managed-details><summary>Editar usuario y contraseña · '+esc(a.username)+' · '+(a.enabled?'Habilitado':'Pausado')+'</summary>'+
      '<form data-managed-edit data-user="'+esc(a.user_id)+'" class="gl-ch-add-company-form"><p><b>'+esc(name)+'</b> · Usuario: '+esc(a.username)+'</p>'+
      '<label>Plan<select name="plan">'+accessOptions(a.plan)+'</select></label>'+
      '<label><input type="checkbox" name="enabled"'+(a.enabled?' checked':'')+'> Cuenta habilitada</label>'+
      '<label>Email de contacto (opcional)<input type="email" name="email" value="'+esc(a.email||'')+'" maxlength="254"></label>'+
      '<label>WhatsApp (opcional · un número)<input type="tel" name="phone" value="'+esc(a.numero||'')+'" maxlength="25"></label>'+
      '<button type="submit" class="btn primary">Guardar acceso</button><p role="status" data-managed-status></p>'+
      '<small>Compartile el usuario y la contraseña que elegiste. <a href="'+link+'" target="_blank" rel="noopener">Abrir ingreso</a></small></form>'+
      '<form data-managed-reset data-user="'+esc(a.user_id)+'" class="gl-ch-add-company-form"><label>Nueva contraseña<input name="password" type="password" minlength="10" maxlength="72" required autocomplete="new-password"></label>'+
      '<button type="submit" class="btn">Cambiar contraseña</button><p role="status" data-managed-status></p></form></details>';
  }
  document.addEventListener('click',ev=>{
    if(ev.target?.closest?.('[data-managed-retry]'))void loadManagedAccounts(true);
  });
  document.addEventListener('submit',async ev=>{
    const f=ev.target;if(!f?.matches?.('[data-managed-create],[data-managed-edit],[data-managed-reset]'))return;
    ev.preventDefault();if(!premiumAdmin()||!f.reportValidity()||f.dataset.busy)return;
    const d=new FormData(f),value=k=>String(d.get(k)||'').trim(),status=f.querySelector('[data-managed-status]'),submit=f.querySelector('[type="submit"]');
    const create=f.hasAttribute('data-managed-create'),reset=f.hasAttribute('data-managed-reset');
    if(!window.confirm(create?'¿Crear y habilitar esta cuenta de local?':reset?'¿Cambiar la contraseña de esta cuenta?':'¿Guardar los cambios de este local? Si cambia el número, se pausa su vinculación anterior.'))return;
    f.dataset.busy='1';submit.disabled=true;status.textContent='Guardando…';
    try{
      const sb=window.GestLokSupabase;
      let result;
      if(create||reset){
        const body=create?{action:'create',tenant:f.dataset.tenant||null,local_id:f.dataset.local||null,company:value('company')||f.dataset.company||null,
          local_name:value('local_name')||null,username:value('username'),password:String(d.get('password')||''),plan:value('plan'),rubro:value('rubro'),email:value('email')||null,phone:value('phone')||null}
          :{action:'reset_password',user_id:f.dataset.user,password:String(d.get('password')||'')};
        result=await window.GestlokLocalAccess.invoke(sb,body);
      }else{
        const r=await sb.rpc('gestlok_chat_local_account_admin',{p_accion:'editar',p_user:f.dataset.user,p_plan:value('plan'),p_enabled:d.has('enabled'),...(value('email')!==(managedAccounts.find(a=>a.user_id===f.dataset.user)?.email||'')?{p_email:value('email')}:{}),...(value('phone')!==(managedAccounts.find(a=>a.user_id===f.dataset.user)?.numero||'')?{p_numero:value('phone')}:{})});
        if(r.error)throw Error(r.error.message);result=r.data;
      }
      if(!result?.ok)throw Error('No se confirmó el acceso.');
      if(f.elements.password)f.elements.password.value='';
      status.textContent=reset?'Contraseña actualizada.':'Acceso guardado.';
      api?.toast?.(reset?'Contraseña actualizada.':'Acceso guardado para '+(result.username||'el local')+'.');
      if(!reset){await Promise.all([window.GestLokOwnerAreas?.refreshAdmin?.(),loadManagedAccounts(true),loadLocalPlans()]);}
    }catch(e){status.textContent=e.message||'No se pudo guardar.';}
    finally{delete f.dataset.busy;if(submit.isConnected)submit.disabled=false;}
  });
  function crearEmpresaForm(){
    return '<details class="gl-ch-add-company"><summary>+ Agregar empresa de otras aplicaciones (por correo)</summary>'+
      '<form data-ch-create-business class="gl-ch-add-company-form">'+
      '<p>Creá un espacio independiente con su primer local. Solo se habilitan las apps que asignes después.</p>'+
      '<label>Nombre de la tienda<input name="nombre" required minlength="2" maxlength="100" autocomplete="organization" placeholder="Ej. Tienda Central"></label>'+
      '<label>Email del dueño<input name="dueno" type="email" required maxlength="254" autocomplete="off" placeholder="dueno@tienda.com"></label>'+
      '<label>Email del gerente (opcional)<input name="gerente" type="email" maxlength="254" autocomplete="off" placeholder="gerente@tienda.com"></label>'+
      '<button type="submit" class="btn primary"'+(companyBusy?' disabled':'')+'>Crear empresa</button>'+
      '<small>Se prepara «Local principal». Nadie recibe una contraseña automáticamente. Los accesos se autorizan por email y por empresa.</small>'+
      '</form></details>';
  }
  async function crearEmpresa(form){
    if(!premiumAdmin()||companyBusy||!form.reportValidity())return;
    const d=new FormData(form),nombre=String(d.get('nombre')||'').trim(),
      dueno=String(d.get('dueno')||'').trim().toLowerCase(),
      gerente=String(d.get('gerente')||'').trim().toLowerCase();
    if(!nombre||!dueno)return;
    if(!window.confirm('¿Crear la empresa '+nombre+' con dueño '+dueno+(gerente?' y gerente '+gerente:'')+'? No modifica otros comercios.'))return;
    companyBusy=true;const button=form.querySelector('[type="submit"]');if(button)button.disabled=true;
    try{
      const {data,error}=await window.GestLokSupabase.rpc('gestlok_creator_crear_empresa_microapps',
        {p_nombre:nombre,p_dueno_email:dueno,p_gerente_email:gerente||null});
      if(error||!data?.tenant_id)throw (error||Error('No se pudo confirmar el alta.'));
      api.toast?.('Empresa creada. Ahora podés asignarle sus microapps desde Locales.');
      form.reset();
      await Promise.all([window.GestLokOwnerAreas?.refreshAdmin?.(),loadMicroapps(true)]);
    }catch(e){api.toast?.('No se creó la empresa: '+String(e?.message||'Error de permisos.'),true);}
    finally{companyBusy=false;if(button?.isConnected)button.disabled=false;api?.render?.();}
  }
  async function asignarMicroapp(tenant,app,habilitar){
    if(!premiumAdmin()||microappsBusy)return;
    const company=(window.GestLokOwnerAreas?.creatorCompanies?.()||[]).find(c=>c.tenant_id===tenant);
    const selected=microapps.find(a=>a.tenant_id===tenant&&a.app_code===app);
    if(!company||!selected||selected.habilitada===habilitar)return;
    if(!window.confirm((habilitar?'¿Asignar ':'¿Desactivar ')+selected.nombre+' en '+company.name+
      '? Los datos de las demás empresas y sus apps no se modifican.'))return;
    microappsBusy=true;
    try{
      const {data,error}=await window.GestLokSupabase.rpc('gestlok_creator_asignar_microapp',
        {p_tenant:tenant,p_app:app,p_habilitar:habilitar});
      if(error||!data?.ok)throw (error||Error('No se pudo guardar.'));
      api.toast?.(habilitar?selected.nombre+' asignada a '+company.name+'.':'Microapp desactivada sin borrar sus datos.');
      microappsLoaded=false;chatTried=false;void loadChatAdmin();
    }catch(e){api.toast?.('No se pudo asignar la app: '+String(e?.message||''),true);}
    finally{microappsBusy=false;void loadMicroapps(true);api?.render?.();}
  }
  function linksChatView(){
    if(!premiumAdmin())return '';
    return '<section class="gl-admin-card gl-ch-links" aria-label="Enlaces GESTLOK Chat">'+
      '<header><h2>GESTLOK Chat</h2><small>Accesos rápidos de administradora</small></header>'+
      '<p>Producción y entornos de prueba separados. Las pruebas no deben ingresar pedidos reales.</p>'+
      '<div class="gl-ch-links-grid">'+
      '<a class="btn" href="https://gestlok.com.ar/chat/panel/" target="_blank" rel="noopener noreferrer">GESTLOK Chat · Panel</a>'+
      '<a class="btn" href="https://gestlok-prueba.vercel.app/" target="_blank" rel="noopener noreferrer">Abrir GESTLOK Prueba</a>'+
      '<a class="btn" href="https://gestlok-testing.vercel.app/" target="_blank" rel="noopener noreferrer">Abrir GESTLOK Testing</a>'+
      '</div><p class="gl-ch-app-tip">La habilitación y los números de WhatsApp se administran en una única sección.</p><button type="button" class="btn primary" data-ch-tab="habilitacion">Ir a Habilitación →</button></section>';
  }

  async function loadCoupons(){if(!api?.isCreadora?.()||couponBusy||!window.GestLokSupabase)return;couponBusy=true;couponAttempted=true;couponError='';try{for(const loc of ['munro','torcuato']){const {data,error}=await window.GestLokSupabase.rpc('gestlok_resenas_list',{p_local:loc});if(error)throw error;couponRows[loc]=Array.isArray(data)?data:[];}}catch{couponError='No se pudieron consultar los cupones. Revisá permisos y conexión.';}finally{couponBusy=false;if(api?.isCreadora?.())api.render();}}
  function couponView(){if(!couponAttempted&&!couponBusy)queueMicrotask(loadCoupons);return '<section class="gl-admin-card" aria-label="Cupones de Mi Gusto"><header><h2>Cupones de Mi Gusto</h2><button type="button" data-ch-coupons-refresh>Actualizar</button></header><p>Munro y Torcuato por separado. Beneficio del 10% independiente de publicar reseñas. La emisión y utilización se realizan desde la sección Reseñas de cada sucursal.</p>'+(couponError?'<p role="alert">'+esc(couponError)+'</p>':'')+['munro','torcuato'].map(loc=>{const a=couponRows[loc]||[];const counts={pending:0,used:0,expired:0};a.forEach(r=>{if(r.status in counts)counts[r.status]++;});return '<article style="border-top:1px solid #ddd;padding:12px 0"><h3>'+ (loc==='munro'?'Munro':'Torcuato') +'</h3><p>Total: '+a.length+' · Pendientes: '+counts.pending+' · Usados: '+counts.used+' · Vencidos: '+counts.expired+'</p><div style="overflow-x:auto"><table><thead><tr><th>Cupón</th><th>Cliente</th><th>Estado</th><th>Fecha</th></tr></thead><tbody>'+a.slice(0,50).map(r=>'<tr><td>'+esc(r.code)+'</td><td>'+esc(r.customer_name)+'</td><td>'+esc(r.status)+'</td><td>'+esc(String(r.created_at||'').slice(0,10))+'</td></tr>').join('')+'</tbody></table></div></article>';}).join('')+'</section>';}

  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  const num = v => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
  const svg = (d, w = 22) => '<svg viewBox="0 0 24 24" width="' + w + '" height="' + w + '" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + d + '</svg>';
  const store = {
    get() { try { return window.sessionStorage.getItem(TAB_KEY) || ''; } catch { return ''; } },
    set(v) { try { window.sessionStorage.setItem(TAB_KEY, v); } catch { /* sin almacenamiento: queda en memoria */ } }
  };
  const validTab = v => TABS.some(t => t[0] === v);
  function ago(iso) {
    const t = Date.parse(iso); if (!Number.isFinite(t)) return '';
    const m = Math.max(0, Math.round((Date.now() - t) / 60000));
    if (m < 2) return 'Ahora';
    if (m < 60) return 'Hace ' + m + ' min';
    const h = Math.round(m / 60); if (h < 24) return 'Hace ' + h + ' h';
    const d = Math.round(h / 24); return 'Hace ' + d + (d === 1 ? ' día' : ' días');
  }
  const ago2 = iso => { const a = ago(iso); return a ? a.replace(/^Hace /, 'hace ').replace(/^Ahora$/, 'recién') : ''; };
  // Fechas «AAAA-MM-DD» (sin hora) se leen tal cual, sin corrimiento de zona horaria.
  const dmy = iso => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
    if (m) return m[3] + '/' + m[2];
    try { return new Date(iso).toLocaleDateString('es-AR', {day: '2-digit', month: '2-digit'}); } catch { return ''; }
  };
  const maskMail = v => { const m = String(v || '').toLowerCase().split('@'); return m.length === 2 ? m[0].slice(0, 3) + '***@' + m[1] : ''; };
  function today() {
    const d = new Date();
    return {
      date: d.toLocaleDateString('es-AR', {weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'}).replace(/^./, c => c.toUpperCase()),
      time: d.toLocaleTimeString('es-AR', {hour: '2-digit', minute: '2-digit'})
    };
  }
  async function load() {
    if (!api || busy || !window.GestLokSupabase) return;
    busy = true;
    try {
      const {data: d, error} = await window.GestLokSupabase.rpc('gestlok_creator_dashboard');
      if (error || !d || d.scope !== 'creator_dashboard' || !d.totals || !Array.isArray(d.series)) throw Error('Sin autorización');
      const estabaListo = status === 'ready';
      const changed = JSON.stringify(d) !== JSON.stringify(data) || !estabaListo;
      data = d; status = 'ready';
      // No reconstruir los iframes en mitad de una demostración al actualizar
      // estadísticas en segundo plano. El primer ingreso sí debe renderizar.
      if (changed && (!estabaListo || tab !== 'chat-prueba')) api.render();
    } catch {
      const changed = status !== 'off';
      data = null; status = 'off'; hqReset();
      if (changed) api.render();
    } finally { busy = false; }
  }
  // Estado visible para app.js: 'ready' | 'loading' | 'off'. La primera consulta se dispara sola.
  function mode() {
    if (!api?.isCreadora?.()) return 'off';
    if (status === 'idle') { status = 'loading'; load(); clearInterval(timer); timer = setInterval(() => { if (document.visibilityState === 'visible') load(); }, 60000); }
    return status === 'ready' ? 'ready' : status === 'off' ? 'off' : 'loading';
  }
  function chart(series) {
    const W = 560, H = 250, L = 40, R = 14, T = 12, B = 30, iw = W - L - R, ih = H - T - B;
    const keys = [['empresas', '#7c4dff'], ['usuarios', '#2f7bf5'], ['empleados', '#27ae60']];
    const max = Math.max(4, ...series.flatMap(p => keys.map(k => num(p[k[0]]))));
    const step = [1, 2, 5, 10, 20, 25, 50, 100, 200, 500].find(s => max / s <= 4) || 1000, top = Math.ceil(max / step) * step;
    const x = i => L + (series.length > 1 ? i * iw / (series.length - 1) : iw / 2), y = v => T + ih - (num(v) / top) * ih;
    let g = '';
    for (let v = 0; v <= top; v += step) g += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v) + '" y2="' + y(v) + '" stroke="#e7e9f5"/><text x="' + (L - 8) + '" y="' + (y(v) + 4) + '" text-anchor="end">' + v + '</text>';
    series.forEach((p, i) => { g += '<text x="' + x(i) + '" y="' + (H - 8) + '" text-anchor="middle">' + esc(dmy(p.d)) + '</text>'; });
    let lines = '';
    keys.forEach(([k, color], n) => {
      const pts = series.map((p, i) => x(i).toFixed(1) + ',' + y(p[k]).toFixed(1));
      lines += '<defs><linearGradient id="gl-ch-g' + n + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + color + '" stop-opacity=".22"/><stop offset="1" stop-color="' + color + '" stop-opacity="0"/></linearGradient></defs>' +
        '<polygon points="' + x(0).toFixed(1) + ',' + y(0) + ' ' + pts.join(' ') + ' ' + x(series.length - 1).toFixed(1) + ',' + y(0) + '" fill="url(#gl-ch-g' + n + ')"/>' +
        '<polyline points="' + pts.join(' ') + '" fill="none" stroke="' + color + '" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>' +
        series.map((p, i) => '<circle cx="' + x(i).toFixed(1) + '" cy="' + y(p[k]).toFixed(1) + '" r="3.4" fill="#fff" stroke="' + color + '" stroke-width="2"/>').join('');
    });
    const last = series[series.length - 1] || {};
    return '<svg class="gl-ch-chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Crecimiento de la plataforma en los últimos 30 días: ' +
      num(last.empresas) + ' empresas, ' + num(last.usuarios) + ' usuarios y ' + num(last.empleados) + ' personas en Empleados">' + g + lines + '</svg>';
  }
  function donut(parts, total) {
    const R = 52, C = 2 * Math.PI * R; let off = 0, arcs = '';
    parts.forEach(p => {
      if (!p.n || !total) return;
      const len = C * p.n / total;
      arcs += '<circle cx="70" cy="70" r="' + R + '" fill="none" stroke="' + p.c + '" stroke-width="18" stroke-dasharray="' + (len - 2).toFixed(2) + ' ' + (C - len + 2).toFixed(2) + '" stroke-dashoffset="' + (-off).toFixed(2) + '" transform="rotate(-90 70 70)"/>';
      off += len;
    });
    return '<svg class="gl-ch-donut" viewBox="0 0 140 140" role="img" aria-label="' + total + ' personas con acceso"><circle cx="70" cy="70" r="' + R + '" fill="none" stroke="#eceefa" stroke-width="18"/>' + arcs +
      '<text x="70" y="68" text-anchor="middle" class="d1">' + total + '</text><text x="70" y="86" text-anchor="middle" class="d2">personas</text></svg>';
  }
  const kpi = (icon, cls, label, value, foot) => '<article class="gl-ch-kpi"><span class="gl-ch-ico ' + cls + '">' + svg(icon, 26) + '</span><div><small>' + esc(label) + '</small><b>' + esc(value) + '</b><em>' + foot + '</em></div></article>';
  const up = t => '<i aria-hidden="true">↑</i> ' + esc(t);
  // Inicio independiente de la cuenta creadora: accesos reales, sin métricas invasivas.
  // Las operaciones siguen delegadas a los módulos existentes y a sus permisos.
  function home(p) {
    if(!microappsLoaded&&!microappsBusy&&!microappsTried)queueMicrotask(()=>loadMicroapps());
    const grouped=window.GestLokOwnerAreas?.creatorBrands?.()||[];
    const indexed=grouped.length?grouped:(Array.isArray(p.companies)?p.companies:(window.GestLokOwnerAreas?.creatorCompanies?.()||[]));
    const companyRows=indexed.length?indexed:(data.recent_companies||[]);
    // Un registro crea una tarjeta independiente, también para empresas futuras.
    // Los locales se agrupan dentro de su empresa y conservan la apertura autorizada.
    const companies=companyRows.map(c=>{
      const own=c.tenant_id===api.S?.me?.tenant_id;
      const localRows=Array.isArray(c.locals)?c.locals:[];
      const n=Array.isArray(c.locals)?localRows.length:num(c.locals);
      const localCards=localRows.map(l=>{
        const molinoBrand=(l.tenant_id||c.tenant_id)===MOLINO_TENANT?
          (window.GestLokMolino?.logoHTML?.(l.id,'card',l.tenant_id||c.tenant_id)||''):'';
        const attrs=(l.tenant_id||c.tenant_id)===api.S?.me?.tenant_id?'data-act="local" data-id="'+esc(l.id)+'"':
          'data-company-local="'+esc(l.id)+'" data-company-tenant="'+esc(l.tenant_id||c.tenant_id)+'" data-company-name="'+esc(c.name)+'"';
        return '<button type="button" class="gl-ch-quick-local gl-ch-company-local" '+attrs+
          ' aria-label="Abrir el local '+esc(l.name||l.id)+' de '+esc(c.name)+'">'+
          (molinoBrand?molinoBrand:'<span class="gl-ch-quick-icon">'+svg('<path d="M5 9l1.5-5h11L19 9z"/><path d="M6 9v11h12V9M10 20v-5h4v5"/>',22)+'</span>')+
          '<span><b>'+esc(l.name||l.id)+'</b><small>Ingresar al local</small></span>'+
          '<span aria-hidden="true">→</span></button>';
      }).join('');
      const access=localRows.length?'<details class="gl-ch-company-locals"><summary>Ver locales'+
        '<span aria-hidden="true">⌄</span></summary><div class="gl-ch-company-local-grid">'+localCards+'</div></details>':
        n===0?'<span class="gl-ch-company-empty">Sin locales registrados</span>':
        '<button type="button" class="gl-ch-company-open" data-ch-tab="locales">Ver locales →</button>';
      const support=own?'':(window.GestLokCreatorSupport?.openButton?.(c.tenant_id,c.name)||'');
      return '<article class="gl-ch-company-card" data-creator-company="'+esc(c.tenant_id)+'">'+
        '<div class="gl-ch-company-top"><span class="gl-ch-ico p" aria-hidden="true">'+
        svg('<path d="M4 20V8l8-4 8 4v12"/><path d="M9 20v-6h6v6"/>',24)+
        '</span><div class="gl-ch-company-info"><h3>'+esc(c.name)+'</h3><p>'+
        n+(n===1?' local':' locales')+'</p></div></div>'+
        '<div class="gl-ch-company-actions">'+access+(window.GestLokOwnerAreas?.creatorAddLocalForm?.(c.tenant_id)||'')+support+'</div></article>';
    }).join('');
    // Una microapp se abre DENTRO de un local autorizado. El acceso empieza por su selector.
    const microapps = [
      ['Caja', 'Caja y movimientos diarios'],
      ['Stock Local', 'Productos y existencias'],
      ['Precios', 'Costos, márgenes y precios de venta'],
      ['Sistema de Ventas', 'Escáner y registro de cobros'],
      ['Plan Scanner', 'Escaneo con cámara, ventas y control de stock'],
      ['Horarios', 'Turnos y planillas'],
      ['Empleados', 'Legajos y recibos autorizados'],
      // GESTLOK Chat: se enciende empresa por empresa en Habilitación (gestlok_chat_admin_*).
      ['GESTLOK Chat', 'Atención y pedidos por chat, un chat por local']
    ].map(([name,detail]) => name === 'GESTLOK Chat'
      ? '<button type="button" class="gl-ch-microapp" data-ch-tab="' + (premiumAdmin()?'habilitacion':'herramientas') + '" aria-label="Activar GESTLOK Chat por empresa">' +
        '<b>' + name + '</b><small>' + detail + ' · ' + esc(chatResumen()) + '</small><span>Activar por empresa →</span></button>'
      : '<button type="button" class="gl-ch-microapp" data-ch-tab="locales" aria-label="Elegir local para ' + name + '">' +
      '<b>' + name + '</b><small>' + detail + '</small><span>Elegir local →</span></button>').join('');
    // Catálogo de herramientas compartidas de El Molino Café. No habilita estas
    // funciones para otras empresas: el servidor comprueba cada acceso.
    const molinoTools = MOLINO_TOOLS.map(([id,name,detail]) =>
      '<button type="button" class="gl-ch-microapp" data-ch-molino="'+id+'"'+
      ' aria-label="Abrir '+esc(name)+' de El Molino Café">'+
      '<b>'+esc(name)+'</b><small>'+esc(detail)+'</small><span>Abrir El Molino Café →</span></button>'
    ).join('');
    const shortcuts = [
      ['Empresas y locales', 'empresas', '<path d="M4 20V8l8-4 8 4v12"/><path d="M9 20v-6h6v6"/>'],
      ['Usuarios y accesos', 'usuarios', '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7"/>'],
      ['Empleados y horarios', 'empleados', '<path d="M3 20c0-4 4-7 9-7s9 3 9 7"/><circle cx="12" cy="7" r="4"/>'],
      ['Locales', 'locales', '<path d="M5 9l1.5-5h11L19 9z"/><path d="M6 9v11h12V9"/>'],
      ['Herramientas', 'herramientas', '<circle cx="12" cy="12" r="9"/><path d="M12 8v4l3 2"/>'],
      ['Prueba GESTLOK Chat', 'chat-prueba', '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M7 9h10M7 13h6"/>'],
      ['Reseñas', 'resenas', '<path d="M4 5h16v14H4z"/><path d="M8 10h8M8 14h5"/>'],
      ['Mensajes web', 'contacto', '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>']
    ].map(([name,id,icon]) => '<button type="button" class="gl-ch-shortcut" data-ch-tab="' + id + '">' +
      '<span class="gl-ch-ico b">' + svg(icon, 22) + '</span><b>' + name + '</b><span aria-hidden="true">›</span></button>').join('');
    const content = '<div class="gl-ch-creator-start">' +
      '<section class="gl-ch-company-area" aria-label="Empresas activas">' +
      '<header class="gl-ch-company-area-head"><h2>Empresas activas</h2>' +
      '<button type="button" class="gl-ch-link" data-ch-tab="empresas">Ver todas →</button></header>' +
      '<p class="gl-ch-company-intro">Elegí una empresa para consultar sus locales.</p>' +
      '<div class="gl-ch-company-grid">' + (companies || '<p class="gl-ch-company-empty">No hay empresas disponibles.</p>') + '</div></section>' +
      '<section class="gl-ch-card" aria-label="Mis microapps"><header><h2>Mis microapps</h2></header>' +
      '<p>Primero elegí la empresa y el local. Cada herramienta respeta sus permisos.</p>' +
      '<div class="gl-ch-microapps">' + microapps + '</div></section>' +
      '<section class="gl-ch-card gl-ch-branch-tools" aria-label="Operaciones entre sucursales">' +
      '<header><h2>Operaciones entre sucursales</h2></header>' +
      '<p><b>El Molino Café</b> · San Isidro y Acassuso. Las funciones están protegidas por los permisos de cada local.</p>' +
      '<div class="gl-ch-microapps">' + molinoTools + '</div></section>' +
      '<section class="gl-ch-card gl-ch-showroom-teaser"><header><h2>Prueba GESTLOK Chat</h2></header>' +
      '<p>Mostrá las vistas de cliente y gerente con pedidos ficticios. Probá nuevas funciones sin afectar a ninguna tienda.</p>' +
      '<button type="button" class="gl-ch-showroom-open" data-ch-tab="chat-prueba">Abrir demostración →</button></section>' +
      '<section class="gl-ch-card"><header><h2>Administración y herramientas</h2></header>' +
      '<p>Accesos rápidos a los módulos existentes. Cada empresa conserva sus propios datos y permisos.</p>' +
      '<div class="gl-ch-shortcuts">' + shortcuts + '</div></section></div>';
    return premiumAdmin()?'<div class="gl-ch-creator-start">'+adminStart(p)+
      '<details class="gl-ch-admin-more"><summary>Ver todas las empresas y otros accesos <span aria-hidden="true">⌄</span></summary>'+content+'</details></div>':content;
  }

  // Plan por sucursal. La autorización de números en el servidor es la fuente real de Premium;
  // seleccionar el plan no conecta WhatsApp ni habilita envíos. No hay datos comerciales en localStorage.
  let localPlans=null,localPlansBusy=false,localPlansTried=false,localPlansError='',localPlanSaving=false,localPlansIndex='';
  function localPlanIndex(){
    const grouped=window.GestLokOwnerAreas?.creatorBrands?.()||[];
    const companies=grouped.length?grouped:(window.GestLokOwnerAreas?.creatorCompanies?.()||[]);
    return JSON.stringify(companies.flatMap(c=>(Array.isArray(c.locals)?c.locals:[]).map(l=>[l.tenant_id||c.tenant_id,l.id])).sort());
  }
  const localPlanOpen=new Set(),localPlanDraft=new Map();
  const localPlanKey=(tenant,id)=>JSON.stringify([tenant,id]);
  function localPlanData(tenant,id){
    const empresa=localPlans?.empresas.find(e=>e.tenant_id===tenant);
    const local=localPlans?.locales.find(l=>l.tenant_id===tenant&&l.local_id===id);
    const numbers=(localPlans?.numeros||[]).filter(n=>n.tenant_id===tenant&&n.local_id===id&&n.local_existe);
    const enabled=numbers.filter(n=>n.habilitada);
    return {empresa,local,numbers,enabled,plan:enabled.length?'premium':local?.sucursal_id?'chat':''};
  }
  async function loadLocalPlans(){
    if(!premiumAdmin()||localPlansBusy||!window.GestLokSupabase?.rpc)return;
    localPlansBusy=true;localPlansTried=true;localPlansIndex=localPlanIndex();localPlansError='';
    try{
      const sb=window.GestLokSupabase;
      const [a,b]=await Promise.all([sb.rpc('gestlok_chat_admin_empresas'),sb.rpc('gestlok_chat_admin_whatsapp_premium',{p_accion:'listar'})]);
      if(!premiumAdmin())return;
      if(a.error||b.error||!Array.isArray(a.data)||!Array.isArray(b.data?.locales)||!Array.isArray(b.data?.numeros))throw Error('No se pudieron consultar los planes.');
      localPlans={empresas:a.data,locales:b.data.locales,numeros:b.data.numeros};
    }catch{localPlans=null;localPlansError='No se pudieron consultar los planes de Chat. Reintentá.';}
    finally{localPlansBusy=false;if(premiumAdmin()&&tab==='locales')api?.render?.();}
  }
  function localChatPlanView(c,l){
    const tenant=l.tenant_id||c.tenant_id,id=l.id,key=localPlanKey(tenant,id);
    const info=localPlanData(tenant,id),draft=localPlanDraft.get(key);
    const chosen=draft?.plan||info.plan;
    const pending=localPlansBusy||!localPlans||!info.local||localPlanSaving;
    const paused=info.empresa?.habilitada===false;
    const disabled=pending||paused?' disabled':'';
    const label=info.plan==='premium'?'GESTLOK WAI · '+info.enabled.length+' número(s) habilitado(s) internamente':info.plan==='chat'?'GESTLOK Chat · web':'Sin Chat asignado';
    return '<form class="gl-ch-local-chat-plan" data-ch-local-plan data-tenant="'+esc(tenant)+'" data-local="'+esc(id)+'">'+
      '<label>Plan de '+esc(l.name||id)+'<select name="plan" aria-label="Plan GESTLOK Chat de '+esc(l.name||id)+'"'+disabled+'>'+
      '<option value="" disabled'+(!chosen?' selected':'')+'>Elegir plan</option>'+
      '<option value="chat"'+(chosen==='chat'?' selected':'')+'>GESTLOK Chat</option>'+
      '<option value="premium"'+(chosen==='premium'?' selected':'')+'>GESTLOK WAI</option></select></label>'+
      '<small role="status">'+esc(!localPlans?'Consultando plan…':!info.local?'Local pendiente de registro':paused?'Empresa pausada · gestioná su estado desde Habilitación':label)+'</small>'+
      '<div data-ch-local-premium'+(chosen==='premium'?'':' hidden')+'>'+
      '<label>Número de WhatsApp del comercio<textarea name="numeros" rows="1" maxlength="25" placeholder="+54 9 11 …"'+disabled+'>'+esc(draft?.numbers||'')+'</textarea></label>'+
      '<small>GESTLOK WAI se habilita al guardar el primer número. No lo vincula ni activa la IA. Los números existentes se conservan.</small></div>'+
      '<button type="submit" class="btn primary"'+disabled+'>Guardar plan</button>'+
      (info.local?'<button type="button" class="btn" data-ch-local-wa="'+esc(key)+'"'+(pending?' disabled':'')+'>Administrar WAI (WhatsApp)</button>':'')+
      (info.local?.sucursal_id?'<a class="btn" href="'+esc(premiumWAConfigLink(info.local,'excluidos'))+'" target="_blank" rel="noopener">Números excluidos del bot</a>':'')+
      (info.local?.sucursal_id?'<a class="btn" href="/chat/panel/?configurar='+encodeURIComponent(info.local.sucursal_id)+'" target="_blank" rel="noopener">Configurar Chat</a>':'')+
      '</form>';
  }
  function localPlanDraftSave(form){
    const key=localPlanKey(form.dataset.tenant,form.dataset.local);
    localPlanDraft.set(key,{plan:form.elements.plan.value,numbers:form.elements.numeros.value});
  }
  function openLocalWhatsApp(key){
    if(!premiumAdmin()||tab!=='locales'||!localPlans?.locales.some(l=>premiumWAKey(l)===key))return;
    premiumWALocal=key;premiumWADraft='';goTab('habilitacion');
  }
  async function saveLocalChatPlan(form){
    if(!premiumAdmin()||tab!=='locales'||!localPlans||localPlansBusy||localPlanSaving)return;
    const tenant=form.dataset.tenant,id=form.dataset.local,key=localPlanKey(tenant,id);
    const info=localPlanData(tenant,id),plan=form.elements.plan.value;
    if(!info.local||info.empresa?.habilitada===false||!['chat','premium'].includes(plan))return;
    localPlanDraftSave(form);
    const phones=plan==='premium'?String(form.elements.numeros.value||'').split(/[\n,;]+/).map(x=>x.trim()).filter(Boolean):[];
    if(phones.length>1||phones.some(p=>!premiumWAValidPhone(p))){
      api?.toast?.('Ingresá un número válido con + y código de país.',true);return;
    }
    if(plan==='premium'&&!info.enabled.length&&!phones.length){
      api?.toast?.('Ingresá el número de WhatsApp para habilitar GESTLOK WAI.',true);return;
    }
    if(plan==='chat'&&info.enabled.length&&!window.confirm('¿Volver a GESTLOK Chat web y pausar los '+info.enabled.length+' número(s) de WhatsApp de este local? Los números y su información se conservan.'))return;
    if(!info.local.sucursal_id&&!window.confirm('¿Asignar GESTLOK Chat solo a '+info.local.nombre+'? Su chat web queda cerrado hasta que lo configuren.'))return;
    if(phones.length&&!window.confirm('¿Autorizar '+phones.length+' número(s) internos para '+info.local.nombre+'? No se vincularán ni se enviarán mensajes.'))return;
    localPlanSaving=true;
    let baseSaved=false;
    try{
      const sb=window.GestLokSupabase;
      if(!info.local.sucursal_id){
        const company=(window.GestLokOwnerAreas?.creatorCompanies?.()||[]).find(c=>c.tenant_id===tenant);
        const r=await sb.rpc('gestlok_chat_admin_habilitar',{p_tenant:tenant,p_nombre:info.empresa?.nombre||company?.name||info.local.empresa,p_sucursales:[{local_id:id}]});
        if(r.error)throw r.error;baseSaved=true;
      }
      if(plan==='premium'&&phones.length){
        const r=await sb.rpc('gestlok_chat_admin_whatsapp_premium',{p_accion:'agregar',p_tenant:tenant,p_local:id,p_numeros:phones});
        if(r.error)throw r.error;
      }
      if(plan==='chat')for(const n of info.enabled){
        const r=await sb.rpc('gestlok_chat_admin_whatsapp_premium',{p_accion:'estado',p_id:n.id,p_habilitada:false});
        if(r.error)throw r.error;
      }
      localPlanDraft.delete(key);chatTried=false;premiumWATried=false;microappsLoaded=false;
      api?.toast?.(plan==='premium'?'GESTLOK WAI habilitado internamente. Vinculá y comprobá el número antes de usar WhatsApp.':'Plan GESTLOK Chat guardado para este local.');
    }catch(e){api?.toast?.((baseSaved?'Chat web asignado; no se pudo completar GESTLOK WAI. ':'No se pudo completar el cambio de plan. ')+String(e?.message||'Revisá los números y la conexión.'),true);}
    finally{localPlanSaving=false;await loadLocalPlans();if(premiumAdmin()&&tab==='locales')void loadMicroapps(true);}
  }
  document.addEventListener('toggle',ev=>{
    const el=ev.target;
    if(tab==='locales'&&el?.matches?.('details[data-creator-company]')){
      if(el.open)localPlanOpen.add(el.dataset.creatorCompany);else localPlanOpen.delete(el.dataset.creatorCompany);
    }
  },true);

  // Vista exclusiva de la cuenta administradora aprobada. Solo cambia presentación.
  // La lista de empresas/locales y la autorización de ingreso siguen viniendo del servidor.
  function premiumLocales(p) {
    if(!managedLoaded&&!managedBusy)queueMicrotask(()=>loadManagedAccounts());
    if((!localPlansTried||localPlansIndex!==localPlanIndex())&&!localPlansBusy)queueMicrotask(()=>loadLocalPlans());
    const grouped=window.GestLokOwnerAreas?.creatorBrands?.()||[];
    const companies=grouped.length?grouped:(window.GestLokOwnerAreas?.creatorCompanies?.()||[]);
    const currentTenant=api.S?.me?.tenant_id;
    const fallback=window.GestLokOwnerAreas?.companyFolders?.()||p.parts?.locales||'';
    const loading=!companies.length&&/Cargando empresas|No pudimos cargar/.test(fallback);
    const totalLocals=companies.reduce((sum,c)=>sum+(Array.isArray(c.locals)?c.locals.length:0),0);
    const storeIcon='<path d="M5 9l1.5-5h11L19 9z"/><path d="M6 9v11h12V9M10 20v-5h4v5"/>';
    const businessIcon='<path d="M4 20V8l8-4 8 4v12"/><path d="M9 20v-6h6v6M9 10h.01M15 10h.01"/>';
    const lockIcon='<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/><path d="M12 14v3"/>';
    const showCount=n=>loading?'—':String(n);
    const stats='<div class="gl-ch-premium-stats" aria-label="Resumen de empresas y locales">'+
      '<article class="gl-ch-premium-stat"><span class="gl-ch-premium-stat-icon">'+svg(businessIcon,25)+'</span><div><span>Empresas activas</span><strong>'+showCount(companies.length)+'</strong></div></article>'+
      '<article class="gl-ch-premium-stat"><span class="gl-ch-premium-stat-icon">'+svg(storeIcon,25)+'</span><div><span>Locales totales</span><strong>'+showCount(totalLocals)+'</strong></div></article>'+
      '<article class="gl-ch-premium-stat"><span class="gl-ch-premium-stat-icon">'+svg(lockIcon,25)+'</span><div><span>Acceso de administradora</span><strong class="gl-ch-premium-verified"><span aria-hidden="true">✓</span> Verificado</strong></div></article>'+
      '</div>';
    const cards=companies.map(c=>{
      const locals=Array.isArray(c.locals)?c.locals:[];
      const n=locals.length;
      const attrs=l=>(l.tenant_id||c.tenant_id)===currentTenant
        ?'data-act="local" data-id="'+esc(l.id)+'"'
        :'data-company-local="'+esc(l.id)+'" data-company-tenant="'+esc(l.tenant_id||c.tenant_id)+'" data-company-name="'+esc(c.name)+'"';
      const appTenantIds=Array.isArray(c.tenant_ids)&&c.tenant_ids.length?c.tenant_ids:[c.tenant_id];
      const appsHTML=appTenantIds.map(t=>microappsEmpresa(t,c.name)).join('');
      const localCards=locals.map(l=>'<div class="gl-ch-premium-local-entry"><button type="button" class="gl-ch-premium-local" '+attrs(l)+
        ' aria-label="Ingresar a '+esc(l.name||l.id)+' de '+esc(c.name)+'">'+
        '<span class="gl-ch-premium-local-icon">'+svg(storeIcon,19)+'</span><span>'+esc(l.name||l.id)+'</span>'+
        '<span aria-hidden="true">→</span></button>'+
        (managedFor(l.tenant_id||c.tenant_id,l.id)?managedEditForm(managedFor(l.tenant_id||c.tenant_id,l.id),l.name||l.id):
          (managedLoaded&&!managedError?managedCreateForm({tenant:l.tenant_id||c.tenant_id,id:l.id,company:c.name,name:l.name||l.id,plan:localPlanData(l.tenant_id||c.tenant_id,l.id).plan==='premium'?'wai':''}):localChatPlanView(c,l)))+'</div>').join('');
      return '<details class="gl-ch-premium-company gl-company-folder" data-creator-company="'+esc(c.tenant_id)+'"'+(localPlanOpen.has(c.tenant_id)?' open':'')+'>'+
        '<summary aria-label="Seleccionar empresa '+esc(c.name)+'">'+
        '<span class="gl-ch-premium-company-icon">'+svg(businessIcon,27)+'</span>'+
        '<span class="gl-ch-premium-company-title"><b>'+esc(c.name)+'</b><small>Empresa · Sucursales</small></span>'+
        '<span class="gl-ch-premium-count">'+n+(n===1?' local':' locales')+'</span>'+
        '<span class="gl-ch-premium-select">Seleccionar empresa <span aria-hidden="true">→</span></span>'+
        '</summary><div class="gl-ch-premium-company-locals">'+
        (localCards||'<p>Esta empresa todavía no tiene locales creados.</p>')+
        managedCreateForm({tenant:c.tenant_id,company:c.name,scope:'branch'})+
        (window.GestLokOwnerAreas?.creatorAddLocalForm?.(c.tenant_id)||'')+
        appsHTML+'</div></details>';
    }).join('');
    return '<div class="gl-ch-premium-locales">'+stats+
      '<section class="gl-ch-premium-directory" aria-label="Empresas y locales">'+
      '<header><div><h2>Locales</h2><p>Elegí una empresa y asigná el plan de Chat de cada sucursal.</p><p><b>Tarifas mensuales (ARS):</b> GESTLOK Chat (web) $ 70.000 · GESTLOK WAI $ 150.000 · Local adicional (opcional) $ 50.000 por local. Importes informativos; no modifican los cobros automáticamente.</p></div></header>'+managedCreateForm({scope:'company'})+crearEmpresaForm()+
      (managedError?'<p role="alert">'+esc(managedError)+' <button type="button" class="btn" data-managed-retry>Reintentar accesos</button></p>' :'')+
      (localPlansError?'<p role="alert">'+esc(localPlansError)+' <button type="button" class="btn" data-ch-local-plans-refresh>Reintentar</button></p>':'')+
      (loading?fallback:'<div class="gl-ch-premium-company-grid">'+
        (cards||'<p class="gl-ch-premium-empty">No hay empresas disponibles.</p>')+'</div>')+
      '</section></div>';
  }
  // No inventar permisos: solo gestlok_my_role_contexts + elección autorizada
  // permiten pasar al tenant de El Molino Café. Los movimientos siguen por RPC/RLS.
  async function openMolinoTool(id) {
    if (!api?.isCreadora?.() || molinoBusy || !MOLINO_TOOLS.some(x => x[0] === id)) return;
    if (api.S?.me?.tenant_id === MOLINO_TENANT) {
      if (window.GestLokMolino?.open) window.GestLokMolino.open(id);
      else api.toast?.('No se pudo abrir la herramienta. Volvé a cargar GESTLOK.', true);
      return;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      api.toast?.('Necesitás internet para ingresar a El Molino Café.', true); return;
    }
    molinoBusy = true;
    try {
      const pending = await window.GestLokOffline?.pending?.();
      if (pending) throw Error('Tenés cambios pendientes de sincronizar. Guardalos antes de cambiar de empresa.');
      const sb = window.GestLokSupabase;
      if (!sb?.rpc) throw Error('No hay conexión con el sistema de permisos.');
      const contexts = await sb.rpc('gestlok_my_role_contexts');
      if (contexts.error || !Array.isArray(contexts.data) ||
          !contexts.data.some(c => c?.tenant_id === MOLINO_TENANT && c.role === 'creadora'))
        throw Error('Tu cuenta no tiene habilitado el acceso a El Molino Café.');
      if (window.GestLokCreatorSupport?.state?.().active) {
        const close = await sb.rpc('gestlok_creator_close_company');
        if (close.error) throw close.error;
      }
      const result = await sb.rpc('gestlok_choose_role_context', {p_tenant:MOLINO_TENANT});
      if (result.error || result.data?.tenant_id !== MOLINO_TENANT ||
          result.data?.role !== 'creadora') throw Error('El servidor no autorizó el cambio de empresa.');
      await window.GestLokOffline?.invalidateContext?.();
      window.sessionStorage.setItem(MOLINO_NEXT, JSON.stringify({
        email:String(api.S.me.email || '').toLowerCase(),tenant_id:MOLINO_TENANT,
        section:id,created_at:Date.now()
      }));
      window.sessionStorage.setItem(TAB_KEY, 'inicio');
      window.location.reload();
    } catch (e) {
      api.toast?.(String(e?.message || 'No se pudo abrir El Molino Café.'), true);
    } finally { molinoBusy = false; }
  }
  function resumeMolinoTool() {
    if (!api?.isCreadora?.() || api.S?.me?.tenant_id !== MOLINO_TENANT) return;
    let next;
    try {
      const raw = window.sessionStorage.getItem(MOLINO_NEXT);
      if (!raw) return;
      window.sessionStorage.removeItem(MOLINO_NEXT);
      next = JSON.parse(raw);
    } catch { return; }
    if (next?.tenant_id !== MOLINO_TENANT ||
        next.email !== String(api.S?.me?.email || '').toLowerCase() ||
        !MOLINO_TOOLS.some(x => x[0] === next.section) ||
        !Number.isFinite(next.created_at) || Date.now() - next.created_at > 300000 ||
        Date.now() < next.created_at) return;
    queueMicrotask(() => {
      if (api?.isCreadora?.() && api.S?.me?.tenant_id === MOLINO_TENANT)
        window.GestLokMolino?.open?.(next.section);
    });
  }
  // Ensayo aislado: dos iframes con los modos de prueba ya existentes.
  // Ambos se comunican SOLO por sessionStorage del mismo navegador y pestaña.
  function chatShowroomView() {
    if (!api?.isCreadora?.()) return '';
    const active = showroomPerfil === 'cliente' ? 'cliente' : 'local';
    const frame = (perfil, url, titulo) =>
      '<div class="gl-ch-showroom-pane" id="gl-ch-showroom-' + perfil + '" data-showroom-pane="' + perfil + '"' +
      (perfil !== active ? ' hidden' : '') + '>' +
      '<iframe title="' + titulo + '" src="' + url + '" loading="eager" ' +
      'referrerpolicy="no-referrer" sandbox="allow-scripts allow-same-origin allow-forms" ></iframe></div>';
    return '<section class="gl-ch-showroom' + (showroomExpandido ? ' gl-ch-showroom-expanded' : '') + '" aria-label="Prueba GESTLOK Chat">' +
      '<header class="gl-ch-showroom-header"><div><h2>Prueba GESTLOK Chat</h2>' +
      '<p>Demostración para presentar a comerciantes y comprobar funciones nuevas.</p></div>' +
      '<div class="gl-ch-showroom-actions"><button type="button" data-ch-showroom-expand class="gl-ch-showroom-expand" aria-pressed="' + showroomExpandido + '">' +
      (showroomExpandido ? 'Salir de pantalla completa' : 'Pantalla completa') + '</button>' +
      '<button type="button" data-ch-showroom-reset class="gl-ch-showroom-reset">Reiniciar demostración</button></div></header>' +
      '<p class="gl-ch-showroom-note" role="status"><strong>Datos ficticios · Modo seguro.</strong> Los pedidos, mensajes y cambios solo existen ' +
      'en esta prueba. No llegan a Supabase, a Mi Gusto ni a otras empresas. ' +
      'Usá Perfil de cliente para crear un pedido y Perfil de local para revisarlo y confirmarlo manualmente.</p>' +
      '<div class="gl-ch-showroom-tabs" role="tablist" aria-label="Elegir perfil de prueba">' +
      [['local', 'Perfil de local · Gerente'], ['cliente', 'Perfil de cliente']].map(([id, text]) =>
        '<button type="button" role="tab" data-ch-showroom="' + id + '" aria-selected="' +
        (id === active) + '" aria-controls="gl-ch-showroom-' + id + '"' +
        (id === active ? ' class="on"' : '') + '>' + text + '</button>').join('') + '</div>' +
      '<div class="gl-ch-showroom-stage">' +
      frame('local', '/chat/panel/?demo=1&showroom=1', 'GESTLOK Chat · Panel del gerente (demostración)') +
      frame('cliente', '/chat/?demo=1&showroom=1', 'GESTLOK Chat · Vista del cliente (demostración)') + '</div>' +
      '<p class="gl-ch-showroom-foot">El perfil de local incluye Pedidos, Soporte, Historial, Stock, Carta, Mensajes, Ajustes, Conversaciones y Clientes frecuentes. ' +
      'Los pedidos de esta prueba nunca se confirman automáticamente.</p></section>';
  }
  // La preferencia visual es del dispositivo; nunca modifica roles ni alcance.
  const navPrefKey = 'gestlok:creator-menu-collapsed:v1';
  let navCollapsed = false;
  try { navCollapsed = localStorage.getItem(navPrefKey) === 'yes'; } catch {}

  // HQ: private workspace shell. No agent runs or tenant data are simulated.
  const HQ_AGENTS = Object.freeze([
    ['desarrollo','Desarrollo','Producto GESTLOK Chat · mejoras y nuevas funciones','#dce9f8','<path d="m9 7-5 5 5 5m6-10 5 5-5 5m-2-12-2 14"/>'],
    ['calidad','Control de calidad','Calidad de la carta · agotados, precios y descripciones','#dcece7','<path d="m12 3 8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6zM8 12l3 3 5-6"/>'],
    ['testing','Testing','Pruebas del chat · recorridos y CI en verde','#e5eef0','<path d="M9 3h6m-5 0v7l-5 8a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-8V3M8 15h8"/>'],
    ['atencion','Atención al cliente','Mesa de pedidos · pedidos sin abrir, reclamos y conversaciones','#e3e9f3','<path d="M4 4h16v13H9l-5 4zM8 9h8m-8 4h5"/>'],
    ['marketing','Marketing','Promos y ventas · promos del día, reseñas y difusión del QR','#f3e9d8','<path d="M3 10h5l12-5v14l-12-5H3zM8 14l2 6h3"/>'],
    ['datos','Data Analytics','Métricas de los locales · conversión, ticket y tiempos','#e8e2f3','<path d="M4 4v16h16M8 16v-4m4 4V8m4 8V5"/>'],
    ['soporte','Servicio técnico','Guardia técnica de los locales · sitio, pruebas, Conteo y cierres','#e2e9ed','<path d="M12 22s8-4 8-12V5l-8-3-8 3v5c0 8 8 12 8 12zM8 12l3 3 5-6"/>'],
    ['difusion','Marketing GESTLOK Chat','Difusión de la micro app · dónde publicarla gratis y con qué texto','#f6e3ec','<path d="M4 12a8 8 0 1 0 16 0 8 8 0 1 0-16 0m0 0h16M12 4c2.5 2.5 2.5 13.5 0 16M12 4c-2.5 2.5-2.5 13.5 0 16"/>'],
    ['soporte_general','Soporte general','Altas de comercios, gerentes, mensajes de la web y suscripciones','#e4efe1','<path d="M4 13a8 8 0 0 1 16 0v4h-3v-5h3M4 12v5h3v-5H4m13 5c0 2-2 3-5 3"/>']
  ]);
  let hqAgent = 'desarrollo';
  const HQ_PEOPLE=Object.freeze({
    desarrollo:{name:'Nicolás',avatar:'Avatar humano · asistente IA',role:'Producto GESTLOK Chat',skills:'Mejoras y nuevas funciones del chat, siempre primero en Prueba.'},
    calidad:{name:'Camila',avatar:'Avatar humano · asistente IA',role:'Calidad de la carta',skills:'Productos agotados, precios, descripciones claras y criterios de aceptación.'},
    testing:{name:'Tomás',avatar:'Avatar humano · asistente IA',role:'Pruebas del chat',skills:'Recorridos de prueba en los dos locales, Cypress y CI en verde antes de publicar.'},
    atencion:{name:'Renata',avatar:'Avatar humano · asistente IA',role:'Mesa de pedidos · GESTLOK Chat',skills:'Pedidos sin abrir, reclamos y experiencia de compra. No accede a conversaciones ni envía mensajes.'},
    marketing:{name:'Martina',avatar:'Avatar humano · asistente IA',role:'Promos y ventas',skills:'Promos del día, venta sugerida, reseñas y difusión del QR. No publica ni compra publicidad.'},
    datos:{name:'Santiago',avatar:'Avatar humano · asistente IA',role:'Métricas de los locales',skills:'Conversión, ticket promedio, tiempos de confirmación y oportunidades por local.'},
    difusion:{name:'Valentina',avatar:'Avatar humano · asistente IA',role:'Marketing de GESTLOK Chat',skills:'Investiga dónde publicitar la micro app gratis (redes, directorios de software, prensa) y deja los textos listos. No publica ni compra publicidad.'},
    soporte_general:{name:'Lucas',avatar:'Avatar humano · asistente IA',role:'Soporte general de GESTLOK',skills:'Altas de comercios, gerentes pendientes, mensajes del formulario web, suscripciones y locales sin carta. Redacta respuestas; no envía mensajes ni aprueba altas.'},
    soporte:{name:'Facundo',avatar:'Avatar humano · asistente IA',role:'Guardia técnica de los locales',skills:'Control preventivo del sitio, pruebas, Conteo y cierres automáticos. Solo lectura; toda modificación requiere aprobación de la administradora.'},
    lider:{name:'Alex',avatar:'Avatar humano · asistente IA',role:'Directora de la oficina',skills:'Coordina al equipo, junta las ideas, prioriza y eleva informes. Solo propone: decide la administradora.'}
  });
  let hqRoom=false, hqMeetingRoom=false, hqMeetingRecipient='lider', hqChatDrafts={}, hqChatError='', hqChatBusy=false;
  const HQ_CHAT_PREFIX='HQ_CHAT_V1\n';
  function hqChatEntry(t){
    if(!String(t?.instruction||'').startsWith(HQ_CHAT_PREFIX))return null;
    try{const v=JSON.parse(t.instruction.slice(HQ_CHAT_PREFIX.length));return ['private','meeting'].includes(v.mode)&&typeof v.message==='string'&&v.message.trim()&&v.message.length<=1200&&HQ_PEOPLE[t.agent]?v:null;}catch{return null;}
  }
  const hqOperationalTasks=()=>hqTasks.filter(t=>!hqChatEntry(t));
  const hqChatMode=()=>hqRoom?'private':'meeting';
  const hqChatRecipient=()=>hqRoom?hqAgent:hqMeetingRecipient;
  const hqChatKey=()=>hqRoom?'private:'+hqAgent:'meeting';
  const hqEditing=()=>['gl-hq-task','gl-hq-scope','gl-hq-chat-text','gl-hq-chat-recipient'].includes(document.activeElement?.id);
  function hqChatRows(mode,recipient){
    return hqTasks.map(t=>({t,v:hqChatEntry(t),r:hqRuns.find(r=>r.task_id===t.id)})).filter(x=>x.v?.mode===mode&&(mode==='meeting'||x.t.agent===recipient)).sort((a,b)=>Date.parse(a.t.created_at)-Date.parse(b.t.created_at)).slice(-40);
  }
  const hqChatCanRun=recipient=>{
    const q=hqQuota();
    return hqAIReady===true&&!!q&&q.remaining>0&&(q.perAgent[recipient]||0)<hqAgentCap(recipient)&&(!q.tokens||q.tokens.used+5000<=q.tokens.limit);
  };
  function hqChatView(){
    const mode=hqChatMode(),recipient=hqChatRecipient(),person=HQ_PEOPLE[recipient],rows=hqChatRows(mode,recipient),locked=hqChatBusy||hqBusy||hqAIBusy;
    const ready=hqChatCanRun(recipient);
    const history=rows.map(({t,v,r})=>{
      const who=HQ_PEOPLE[t.agent]?.name||'Equipo';
      const state=r?.state==='review'?'Respuesta de IA registrada':r?.state==='working'?'Consultando IA…':r?.state==='error'?'No se pudo responder':t.status==='cancelada'?'Cancelado':'Pregunta guardada · sin ejecutar';
      return '<article style="display:grid;gap:5px;margin-bottom:12px"><div style="margin-left:12%;padding:10px 12px;background:#d9edf7;border-radius:12px 12px 3px 12px;overflow-wrap:anywhere;white-space:pre-wrap"><strong>Vos · para '+esc(who)+'</strong><br>'+esc(v.message)+'</div><div style="margin-right:10%;padding:10px 12px;background:#fff;border:1px solid #dce4eb;border-radius:12px 12px 12px 3px;overflow-wrap:anywhere;white-space:pre-wrap"><strong>'+esc(who)+'</strong><br>'+(r?.state==='review'&&r.result?esc(r.result):esc(state)+(r?.state==='error'&&r.result?' · '+esc(r.result):''))+
        (!r&&t.status==='pendiente'?'<div style="margin-top:6px"><button type="button" class="btn" data-hq-chat-retry="'+esc(t.id)+'" '+(locked||!hqChatCanRun(t.agent)?'disabled':'')+'>Pedir respuesta</button></div>':'')+'</div><small style="color:#63798b">'+esc(new Date(t.created_at).toLocaleString('es-AR',{timeZone:'America/Argentina/Buenos_Aires'}))+' · '+esc(state)+'</small></article>';
    }).join('');
    return '<section id="gl-hq-conversation" aria-label="'+(mode==='meeting'?'Reunión del equipo':'Chat privado')+'" style="margin:12px 0;border:1px solid #cbdce7;border-radius:16px;overflow:hidden;background:#f4f8fb"><header style="background:#153b54;color:white;padding:14px;display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px"><div><strong style="font-size:17px">'+(mode==='meeting'?'Sala de reuniones · Equipo HQ':'Conversación privada · '+esc(person.name))+'</strong><div style="font-size:12px;color:#d2e4f1">'+(mode==='meeting'?'Elegí quién toma la palabra. Cada respuesta usa una consulta real.':'Historial de esta sala · no se mezcla con otras conversaciones.')+'</div></div>'+(mode==='meeting'?'<button type="button" class="btn" data-hq-chat-end>Finalizar reunión</button>':'')+'</header><div style="padding:12px">'+
      (mode==='meeting'?'<label for="gl-hq-chat-recipient"><strong>¿A quién le hablás?</strong></label><select id="gl-hq-chat-recipient" style="display:block;width:100%;padding:10px;margin:6px 0 12px;border:1px solid #b7cbd9;border-radius:9px" '+(locked?'disabled':'')+'>'+Object.entries(HQ_PEOPLE).map(([id,x])=>'<option value="'+id+'" '+(recipient===id?'selected':'')+'>'+esc(x.name+' · '+x.role)+'</option>').join('')+'</select>':'')+
      '<div role="log" aria-label="Historial de la conversación" aria-live="polite" style="max-height:400px;overflow-y:auto;min-height:100px;padding:8px 0">'+(history||'<p style="color:#577188">Todavía no hay mensajes. Escribí tu primera pregunta para '+esc(person.name)+'.</p>')+'</div>'+
      '<form data-hq-chat-form style="display:grid;gap:8px"><label for="gl-hq-chat-text">Tu mensaje</label><textarea id="gl-hq-chat-text" maxlength="1200" rows="3" required style="width:100%;box-sizing:border-box;padding:12px;border:1px solid #b7cbd9;border-radius:12px;font:inherit;color:#10243a;background:#fff" placeholder="Preguntá, conversá o pedí una propuesta…">'+esc(hqChatDrafts[hqChatKey()]||'')+'</textarea><button class="btn primary" type="submit" '+(locked||!hqLoaded||!hqRunsLoaded?'disabled':'')+'>'+(hqChatBusy?'Procesando…':ready?'Enviar y conversar':'Guardar consulta')+'</button><p role="status" style="margin:0;font-size:13px;color:#425970">'+esc(hqChatError||(ready?'IA gratuita disponible · una consulta por respuesta.':'IA o cupo no disponible. Podés guardar tu consulta y pedir la respuesta cuando se libere.'))+'</p><small>No incluyas datos personales de clientes, claves ni códigos. Solo análisis: ningún asistente modifica GESTLOK.</small></form></div></section>';
  }
  function hqOpenConversation(mode,id){
    if(!hqAllowed())return;
    hqChatError='';
    if(mode==='private'&&hqArea(id)){hqAgent=id;hqRoom=true;hqMeetingRoom=false;}
    else{hqRoom=false;hqMeetingRoom=true;}
    api?.render();
    queueMicrotask(()=>{try{document.getElementById?.('gl-hq-conversation')?.scrollIntoView?.({block:'start',behavior:'smooth'});}catch{}});
  }
  async function hqChatSend(message,retryId){
    if(!hqAllowed()||(!hqRoom&&!hqMeetingRoom)||hqChatBusy||hqBusy||hqAIBusy||!hqLoaded||!hqRunsLoaded)return;
    const mode=hqChatMode(),key=hqChatKey(),recipient=hqChatRecipient(),raw=String(message||'').trim();
    const existing=retryId&&hqChatRows(mode,recipient).find(x=>x.t.id===retryId&&x.t.status==='pendiente'&&!x.r);
    if(retryId&&!existing)return;
    const agent=existing?existing.t.agent:recipient;
    if(!existing&&(!raw||raw.length>1200))return;
    if(!existing&&/(?:\b(?:sk-|gsk_|whsec_|eyJ)[A-Za-z0-9_-]{12,}|(?:contraseña|password|api[_ -]?key|token|secreto)\s*[=:]\s*\S{6,})/i.test(raw)){hqChatError='Quitá las claves o credenciales antes de enviar.';api?.render();return;}
    const ready=hqChatCanRun(agent);
    if(existing&&!ready)return;
    if(ready&&!window.confirm('¿Enviar esta consulta al motor gratuito de IA de HQ? Se usa una consulta. No incluyas datos privados ni secretos.'))return;
    const epoch=hqEpoch,alive=()=>epoch===hqEpoch&&hqAllowed();
    hqChatBusy=true;hqChatError='';api?.render();
    let taskId=existing?.t.id;
    try{
      const sb=window.GestLokSupabase;
      const refresh=async()=>{const [tasks,runs]=await Promise.all([sb.rpc('gestlok_hq_list_tasks'),sb.rpc('gestlok_hq_list_runs')]);if(!alive())return false;if(tasks.error||runs.error||!Array.isArray(tasks.data)||!Array.isArray(runs.data))throw Error('No se confirmó el historial');hqTasks=tasks.data;hqRuns=runs.data;hqLoaded=true;hqRunsLoaded=true;return true;};
      if(!taskId){
        const res=await sb.rpc('gestlok_hq_add_task',{p_agent:agent,p_instruction:HQ_CHAT_PREFIX+JSON.stringify({mode,message:raw})});
        if(res.error||typeof res.data!=='string')throw Error('No se confirmó el mensaje');
        taskId=res.data;if(!alive())return;hqChatDrafts[key]='';
      }
      if(!await refresh())return;
      if(!ready){hqChatError='Consulta guardada. Pedí respuesta cuando haya cupo.';return;}
      api?.render();
      const res=await sb.functions.invoke('gestlok-hq-agent',{body:{action:'chat',task_id:taskId}});
      if(!alive())return;
      if(!await refresh())return;
      if(res.error||res.data?.state!=='review'){hqChatError=res.data?.diagnostic||'No se confirmó la respuesta. Revisá el historial antes de volver a intentar.';return;}
      // The response is stored in the existing private ledger, never simulated.
      const saved=hqRuns.find(r=>r.task_id===taskId&&r.state==='review');
      if(!saved){hqChatError='La respuesta todavía no figura en el historial.';return;}
      const done=await sb.rpc('gestlok_hq_close_task',{p_id:taskId,p_status:'cerrada'});
      if(!alive())return;
      if(done.error||done.data!==true)hqChatError='Respuesta guardada; el cierre de la consulta sigue pendiente.';
      else await refresh();
    }catch{if(alive())hqChatError='No se confirmó la operación. Actualizá el historial antes de repetir.';}
    finally{if(epoch===hqEpoch){hqChatBusy=false;if(hqAllowed())api?.render();}}
  }
  function hqKnowledgeView(){return '<details style="margin:12px 0;padding:12px;background:#edf5f8;border:1px solid #c3dce5;border-radius:12px"><summary style="cursor:pointer;font-weight:800">Conocimiento compartido del equipo</summary><p>Todos los asistentes reciben la misma base de GESTLOK y el pulso de los locales habilitados. Contexto común: módulos y roles, GESTLOK Chat y WAI, circuito de pedidos y confirmación por gerente, Mi Gusto Munro y Don Torcuato, ambientes de Prueba/Testing, decisiones y reglas de seguridad. Las conversaciones privadas no se mezclan con la sala de reuniones. No se copian chats personales de ChatGPT, credenciales ni datos de clientes. Cada asistente diferencia decisiones de hechos verificados.</p></details>';}

  const HQ_LEADER=['lider','Dirección de IA','Coordina las nueve áreas, evalúa propuestas y solicita nuevas especialidades justificadas a la administradora.'];
  const hqArea=id=>id==='lider'?HQ_LEADER:HQ_AGENTS.find(a=>a[0]===id);
  let hqScope='GESTLOK · empresa y nuevas microapps';
  let hqAIReady=null, hqAIBusy=false, hqAIError='', hqRuns=[], hqRunsLoaded=false, hqRunsError='';
  let hqAIStatusAt=0,hqAIStatusBusy=false,hqAIStatusError='',hqAIConfigured=null;
  // Read-only provider status; never requests completion tokens or starts tasks.
  async function hqCheckConnection(force=false){
    if(!hqAllowed()||!hqLoaded||hqBusy||hqAIBusy||hqAIStatusBusy||document.visibilityState==='hidden')return;
    if(!force&&(Date.now()-hqAIStatusAt<(hqAIReady===true?300000:60000)||hqEditing()))return;
    const epoch=hqEpoch;hqAIStatusBusy=true;hqAIStatusAt=Date.now();
    const before=JSON.stringify([hqAIReady,hqAIConfigured,hqAIStatusError]);
    try{
      const sb=window.GestLokSupabase;if(!sb?.functions?.invoke)throw Error('Sin acceso al motor');
      const res=await sb.functions.invoke('gestlok-hq-agent',{body:{action:'status'}});
      if(epoch!==hqEpoch||!hqAllowed())return;
      if(res.error)throw Error('No se pudo consultar Groq desde HQ');
      hqAIConfigured=res.data?.configured===true;hqAIReady=hqAIConfigured&&res.data?.verified===true;
      hqAIStatusError=String(res.data?.diagnostic||(!hqAIConfigured?'Falta configurar la clave gratuita de Groq.':!hqAIReady?'Groq todavía no confirmó la conexión.':''));
    }catch{if(epoch===hqEpoch){hqAIReady=false;hqAIStatusError='No se pudo verificar la conexión con Groq. Volvé a comprobar.';}}
    finally{if(epoch===hqEpoch){hqAIStatusBusy=false;if(hqAllowed()&&(force||before!==JSON.stringify([hqAIReady,hqAIConfigured,hqAIStatusError]))&&!hqEditing())api?.render();}}
  }
  // Límites diarios para no salir nunca del plan gratuito de Groq (openai/gpt-oss-20b Free:
  // 1.000 solicitudes y 200.000 tokens por día). El servidor aplica los mismos topes y además cuenta tokens reales.
  const HQ_DAILY_LIMIT=30,HQ_AGENT_LIMIT=4,HQ_LEADER_LIMIT=8,HQ_TOKENS_LIMIT=150000;
  const hqAgentCap=id=>id==='lider'?HQ_LEADER_LIMIT:HQ_AGENT_LIMIT;
  function hqQuota(){
    if(!hqLoaded||!hqRunsLoaded)return null;
    const cutoff=Date.now()-86400000;
    const recent=hqRuns.filter(r=>Date.parse(r.created_at)>cutoff);
    const used=recent.reduce((n,r)=>n+(Number.isInteger(r.quota_units)?r.quota_units:hqTasks.find(t=>t.id===r.task_id)?.agent==='lider'?8:1),0);
    const perAgent={};for(const r of recent){const a=hqTasks.find(t=>t.id===r.task_id)?.agent;if(a)perAgent[a]=(perAgent[a]||0)+(Number.isInteger(r.quota_units)?r.quota_units:a==='lider'?8:1);}
    const caps=Object.fromEntries([...HQ_AGENTS.map(a=>a[0]),'lider'].map(id=>[id,hqAgentCap(id)]));
    return {limit:HQ_DAILY_LIMIT,perAgent,caps,tokens:hqPulse?.cupo?{used:Number(hqPulse.cupo.tokens_usados)||0,limit:Number(hqPulse.cupo.tokens_dia)||HQ_TOKENS_LIMIT}:null,remaining:Math.max(0,HQ_DAILY_LIMIT-used),next:recent.length?Math.min(...recent.map(r=>Date.parse(r.created_at)+86400000)):null};
  }
  let hqSupport=null,hqSupportAt=0,hqSupportBusy=false;
  async function hqReadSupport(){
    if(!hqAllowed()||!hqLoaded||hqSupportBusy||document.visibilityState==='hidden'||Date.now()-hqSupportAt<60000)return;
    const epoch=hqEpoch;hqSupportBusy=true;hqSupportAt=Date.now();
    try{const res=await window.GestLokSupabase.rpc('gestlok_hq_support_status');if(epoch!==hqEpoch||!hqAllowed())return;if(res.error||!Array.isArray(res.data?.checks))return;const changed=JSON.stringify(hqSupport)!==JSON.stringify(res.data);hqSupport=res.data;if(changed&&!hqEditing())api?.render();}
    catch{/* keep last observed data */}
    finally{if(epoch===hqEpoch)hqSupportBusy=false;}
  }
  function hqSupportView(){
    const latest=hqSupport?.checks?.[0],worker=hqSupport?.worker;
    const when=x=>x?new Date(x).toLocaleString('es-AR',{timeZone:'America/Argentina/Buenos_Aires'}):'Sin registro';
    return '<section aria-label="Servicio técnico preventivo de Facundo" style="padding:12px;border:1px solid #cbd8e2;border-radius:10px;margin:12px 0"><h3>Facundo · Servicio técnico preventivo</h3><p role="status">'+esc(latest?latest.conclusion:'Sin controles de servidor confirmados')+'</p><p>Último control: '+esc(when(latest?.checked_at))+' · Worker: '+esc(when(worker?.last_tick))+'</p>'+(worker?.paused_until&&Date.parse(worker.paused_until)>Date.now()?'<p>IA pausada hasta '+esc(when(worker.paused_until))+'</p>':'')+(latest?'<details><summary>Ver evidencia pública</summary><p style="white-space:pre-wrap;overflow-wrap:anywhere">'+esc(latest.detail)+'</p></details>':'')+'<p>Alcance: acceso público y GitHub. No acredita pruebas autenticadas de roles, locales, stock ni caja.</p></section>';
  }
  function hqTeamView(t){
    if(t.agent!=='lider'||t.status!=='pendiente'||hqRuns.some(r=>r.task_id===t.id))return '';
    const children=hqTasks.filter(q=>q.parent_task_id===t.id);
    const pending=children.filter(q=>q.status==='pendiente'&&!hqRuns.some(r=>r.task_id===q.id)).length;
    const ready=children.filter(q=>q.status!=='cancelada'&&hqRuns.some(r=>r.task_id===q.id&&r.state==='review')).length;
    const running=children.some(q=>hqRuns.some(r=>r.task_id===q.id&&r.state==='working'));
    const quota=hqQuota();
    return '<div style="padding:10px;border:1px solid #cbd8e2;border-radius:8px;margin:8px 0"><strong>Delegación de Alex</strong><p>'+esc(children.length?children.length+' sectores asignados · '+ready+' informes · '+pending+' sin iniciar':'Distribuí la misión en los nueve sectores sin consumir IA. Si corresponde, se reutilizan las tareas iniciales sin ejecutar.')+'</p><button type="button" class="btn primary" data-ch-hq-team="'+esc(t.id)+'" '+(hqAIBusy||hqBusy||running||t.auto_enabled||(children.length&&(!hqAIReady||quota?.remaining===0||(!pending&&!ready)))?'disabled':'')+'>'+(!children.length?'Distribuir misión':pending?'Continuar equipo':'Preparar informe de Alex')+'</button>'+((children.length>=7||(t.targeted&&children.length>0))&&typeof t.auto_enabled==='boolean'?'<p role="status">'+esc(t.auto_enabled?'Modo autónomo autorizado · continúa por servidor cuando haya cuota':'Modo autónomo desactivado')+'</p><button type="button" class="btn" data-ch-hq-auto="'+esc(t.id)+'" data-enabled="'+(!t.auto_enabled)+'" '+(hqBusy||hqAIBusy?'disabled':'')+'>'+(t.auto_enabled?'Pausar trabajo autónomo':'Autorizar trabajo autónomo')+'</button>':'')+'</div>';
  }
  const HQ_TEAM_GAP_MS=Number.isFinite(window.GestLokHqTeamGapMs)?window.GestLokHqTeamGapMs:45000;
  function hqLimitsView(q){
    if(!q)return '';
    const people=[...HQ_AGENTS.map(a=>a[0]),'lider'];
    return '<div aria-label="Consultas de hoy por empleado" style="display:flex;flex-wrap:wrap;gap:6px;margin:8px 0">'+people.map(id=>{const used=q.perAgent[id]||0,cap=q.caps[id];return '<span style="padding:4px 8px;border-radius:999px;font-size:12px;background:'+(used>=cap?'#fde7e5':'#eef4f9')+';color:'+(used>=cap?'#b42318':'#264257')+'">'+esc(HQ_PEOPLE[id].name)+' '+esc(used)+'/'+esc(cap)+'</span>';}).join('')+
      (q.tokens?'<span style="padding:4px 8px;border-radius:999px;font-size:12px;background:#eef4f9;color:#264257">Tokens hoy: '+esc(q.tokens.used.toLocaleString('es-AR'))+' / '+esc(q.tokens.limit.toLocaleString('es-AR'))+'</span>':'')+'</div>';
  }
  // Jornada diaria automática: el servidor arma la misión del día a las 08:00 y la avanza sola.
  let hqDailyBusy=false;
  function hqDailyView(){
    const j=hqPulse?.jornada;
    if(!j)return '<p role="status" style="padding:8px 10px;background:#f3f7fa;border-radius:8px">Jornada diaria automática: '+esc(hqPulseError?'no disponible todavía (falta activar el pulso).':'consultando…')+'</p>';
    const last=j.ultima?String(j.ultima).split('-').reverse().join('/'):'todavía no corrió';
    return '<div aria-label="Jornada diaria automática" style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:10px;background:#f3f7fa;border-radius:8px;margin:8px 0"><strong>Jornada diaria automática: '+(j.activa?'activa':'pausada')+'</strong><small style="flex:1 1 220px">Todos los días desde las 08:00 el equipo revisa GESTLOK Chat y los locales con el pulso del día y Alex arma un informe para tu aprobación. Última jornada: '+esc(last)+'. Solo análisis y propuestas.</small><button type="button" class="btn" data-ch-hq-daily data-enabled="'+(!j.activa)+'" '+(hqDailyBusy?'disabled':'')+'>'+(j.activa?'Pausar jornada diaria':'Activar jornada diaria')+'</button></div>';
  }
  async function hqSetDaily(enabled){
    if(!hqAllowed()||hqDailyBusy)return;
    if(!window.confirm(enabled?'¿Activar la jornada diaria? Desde las 08:00 el servidor usa Groq gratuito para que el equipo analice GESTLOK Chat y los locales. No modifica nada.':'¿Pausar la jornada diaria? Las tareas ya creadas se conservan.'))return;
    const epoch=hqEpoch;hqDailyBusy=true;api?.render();
    try{const res=await window.GestLokSupabase.rpc('gestlok_hq_set_daily',{p_enabled:enabled});if(res.error||res.data!==true)throw Error('sin confirmar');hqPulseAt=0;await hqReadPulse(true);}
    catch{if(epoch===hqEpoch)hqAIError='No se confirmó el cambio de la jornada diaria.';}
    finally{if(epoch===hqEpoch){hqDailyBusy=false;if(hqAllowed())api?.render();}}
  }
  async function hqTeam(id){
    if(!hqAllowed()||hqBusy||hqAIBusy||hqChatBusy||!hqOperationalTasks().some(t=>t.id===id&&t.agent==='lider'&&t.status==='pendiente')||hqRuns.some(r=>r.task_id===id))return;
    const initial=!hqTasks.some(t=>t.parent_task_id===id);
    if(hqTasks.some(t=>t.id===id&&t.auto_enabled))return;
    if(!initial&&(!hqAIReady||!window.confirm('¿Continuar las tareas pendientes del equipo con Groq gratuito? Se conserva cada resultado y se detiene al alcanzar la cuota o un error. No se modifica GESTLOK.')))return;
    const epoch=hqEpoch;hqAIBusy=true;hqAIError='';api?.render();
    const alive=()=>epoch===hqEpoch&&hqAllowed();
    try{
      const sb=window.GestLokSupabase;
      const refresh=async()=>{const [tasks,runs]=await Promise.all([sb.rpc('gestlok_hq_list_tasks'),sb.rpc('gestlok_hq_list_runs')]);if(!alive())throw Error('Sesión cerrada');if(tasks.error||runs.error||!Array.isArray(tasks.data)||!Array.isArray(runs.data))throw Error('No se pudo sincronizar');hqTasks=tasks.data;hqRuns=runs.data;hqLoaded=true;hqRunsLoaded=true;api?.render();};
      if(initial){
        if(!window.confirm('¿Distribuir esta misión a los nueve sectores? Las tareas iniciales pendientes compatibles se reutilizan. No se consulta IA todavía.'))return;
        const res=await sb.rpc('gestlok_hq_delegate_mission',{p_task:id,p_reuse_initial:true});if(res.error||res.data!==true)throw Error('No se confirmó la distribución');
        await refresh();return;
      }
      await refresh();
      for(let step=0;step<12&&alive();step++){
        const parent=hqTasks.find(t=>t.id===id);
        if(parent?.status!=='pendiente'||hqRuns.some(r=>r.task_id===id))break;
        const children=hqTasks.filter(t=>t.parent_task_id===id);
        if((!parent.targeted&&children.length<7)||!children.length||children.some(t=>hqRuns.some(r=>r.task_id===t.id&&r.state==='working')))break;
        if(hqQuota()?.remaining===0){hqAIError='Cuota interna agotada. Los resultados se conservaron; continuá cuando se renueve.';break;}
        const next=children.find(t=>t.status==='pendiente'&&!hqRuns.some(r=>r.task_id===t.id));
        if(!next&&!children.some(t=>t.status!=='cancelada'&&hqRuns.some(r=>r.task_id===t.id&&r.state==='review'))){hqAIError='No hay propuestas exitosas para Alex.';break;}
        const nextAgent=(next||parent)?.agent;
        if(nextAgent&&(hqQuota()?.perAgent?.[nextAgent]||0)+1>hqAgentCap(nextAgent)){hqAIError='Límite diario de '+(HQ_PEOPLE[nextAgent]?.name||'este empleado')+' alcanzado (plan gratuito). Las tareas siguen pendientes y continúan cuando se libere.';break;}
        if(step>0&&HQ_TEAM_GAP_MS>0){
          // Pausa entre sectores: el plan gratuito de Groq admite 8.000 tokens por minuto.
          hqAIError='Pausa breve entre sectores para respetar el límite gratuito de Groq…';api?.render();
          await new Promise(r=>setTimeout(r,HQ_TEAM_GAP_MS));
          if(!alive())return;
          hqAIError='';
        }
        const res=await sb.functions.invoke('gestlok-hq-agent',{body:{action:'run',task_id:next?.id||id}});
        if(!alive())return;
        await refresh();
        if(res.data?.state==='released'){hqAIError=String(res.data.diagnostic||'Groq pidió esperar. Las tareas siguen pendientes y no se gastó cupo.');break;}
        if(res.error||res.data?.state!=='review'){hqAIError='El equipo se detuvo por un error o límite. Consultá el resultado individual; las demás tareas se conservan.';break;}
        if(!next)break;
      }
    }catch{if(alive())hqAIError='No se confirmó la operación. Actualizá la bandeja antes de continuar.';}
    finally{if(epoch===hqEpoch){hqAIBusy=false;if(hqAllowed())api?.render();}}
  }
  async function hqAI(action,taskId){
    if(!hqAllowed()||hqAIBusy||hqBusy||hqChatBusy)return;
    if(action==='run'&&hqTasks.some(t=>t.id===taskId&&hqChatEntry(t)))return;
    if(action==='run' && (!hqAIReady||!hqTasks.some(t=>t.id===taskId&&t.status==='pendiente')||hqRuns.some(r=>r.task_id===taskId)))return;
    if(action==='run'){const q=hqQuota(),ag=hqTasks.find(t=>t.id===taskId)?.agent,cost=ag==='lider'&&!hqTasks.some(t=>t.parent_task_id===taskId)?8:1;
      if(q&&ag&&(q.perAgent[ag]||0)+cost>hqAgentCap(ag)){hqAIError='Límite diario de '+(HQ_PEOPLE[ag]?.name||'este empleado')+': '+hqAgentCap(ag)+' consultas por 24 horas (plan gratuito). La tarea sigue pendiente.';api?.render();return;}
      if(q&&q.tokens&&q.tokens.used+5000*cost>q.tokens.limit){hqAIError='Límite diario de tokens del plan gratuito alcanzado. La tarea sigue pendiente.';api?.render();return;}
      if(q&&q.remaining<cost){hqAIError='Cuota interna insuficiente: quedan '+q.remaining+' de '+HQ_DAILY_LIMIT+' consultas. No se inició la tarea.';api?.render();return;}}
    if(action==='run' && !window.confirm(hqTasks.find(t=>t.id===taskId)?.agent==='lider'?'¿Iniciar la reunión? Consume hasta 8 consultas de IA. No incluyas datos personales ni secretos.':'¿Enviar esta instrucción al proveedor de IA? No incluyas datos personales ni secretos. Usá únicamente una clave de Groq del plan gratuito. Si se agota la cuota, la ejecución se detiene.'))return;
    const epoch=hqEpoch;hqAIBusy=true;hqAIError='';api?.render();
    try{
      const sb=window.GestLokSupabase;
      if(!sb?.functions?.invoke)throw Error('Sin conexión');
      const res=await sb.functions.invoke('gestlok-hq-agent',{body:{action,task_id:taskId}});
      if(epoch!==hqEpoch||!hqAllowed())return;
      if(action==='status'){hqAIStatusAt=Date.now();hqAIConfigured=res.error?null:res.data?.configured===true;hqAIReady=res.error?false:hqAIConfigured&&res.data?.verified===true;hqAIStatusError=String(res.data?.diagnostic||(!hqAIConfigured?'No se confirmó la clave de Groq.':!hqAIReady?'Groq todavía no confirmó la conexión.':''));}
      if(res.error)hqAIError='No se pudo confirmar la conexión o ejecución. Consultá los resultados antes de repetir.';
      else if(action==='run'&&res.data?.state==='released')hqAIError=String(res.data.diagnostic||'Groq pidió esperar. La tarea sigue pendiente y no se gastó cupo.');
      else if(action==='run'&&res.data?.state==='error')hqAIError='La ejecución terminó con error. Consultá el motivo en la bandeja de tareas.';
      const runs=await sb.rpc('gestlok_hq_list_runs');
      if(epoch!==hqEpoch||!hqAllowed())return;
      if(runs.error||!Array.isArray(runs.data))throw Error('Sin resultados');
      hqRuns=runs.data;hqRunsLoaded=true;hqRunsError='';
    }catch{if(epoch===hqEpoch)hqAIError='No se pudo consultar el motor de IA o sus resultados.';}
    finally{if(epoch===hqEpoch){hqAIBusy=false;if(hqAllowed())api?.render();}}
  }
  function hqAIView(){
    const quota=hqQuota();
    return '<section aria-label="Motor de agentes" style="padding:12px;border:1px solid #dce3eb;border-radius:9px;margin-top:16px"><h3>Motor de agentes</h3><p>Ejecutá una tarea guardada y recibí un informe para revisar. No modifica código ni ejecuta pruebas o publicaciones. Proveedor previsto: Groq Free, sin alternativa paga. Límites diarios del plan gratuito: '+HQ_DAILY_LIMIT+' consultas para todo el equipo, '+HQ_AGENT_LIMIT+' por empleado (Alex '+HQ_LEADER_LIMIT+') y hasta '+HQ_TOKENS_LIMIT.toLocaleString('es-AR')+' tokens cada 24 horas (Groq permite 200.000). Cada sector y el informe final de Alex reservan una consulta. Si Groq pide esperar, la tarea sigue pendiente y no se gasta cupo.</p>'+hqLimitsView(quota)+hqDailyView()+(quota?'<p role="status"><strong>Cuota interna: '+esc(quota.remaining)+' de '+HQ_DAILY_LIMIT+' consultas disponibles.</strong> '+(quota.next!==null?'Próxima liberación: '+esc(new Date(quota.next).toLocaleString('es-AR',{timeZone:'America/Argentina/Buenos_Aires'}))+' (hora argentina).':'')+' Las ejecuciones fallidas también reservan cuota.</p>':'')+'<button type="button" class="btn" data-ch-hq-ai-status '+(hqAIBusy?'disabled':'')+'>Comprobar conexión y resultados</button><p role="status">'+esc(hqAIError||(hqAIBusy?'Consultando…':hqAIStatusError|| (hqAIReady===true?(hqRuns.some(r=>r.state==='review')?'Groq · conexión disponible · informes registrados':'Groq · conexión disponible (respuesta de IA aún no verificada)'):hqAIReady===false?'Conexión de IA no disponible':'Verificando conexión de IA automáticamente…')))+'</p></section>';
  }
  async function hqDecideHire(id,decision){
    if(!hqAllowed()||hqAIBusy||hqBusy||!['approved','rejected'].includes(decision)||!hqRuns.some(r=>r.id===id&&r.hire_request&&!r.hire_decision))return;
    if(!window.confirm(decision==='approved'?'¿Autorizar la incorporación propuesta? Se registrará tu aprobación; el nuevo agente todavía requiere configuración.':'¿Rechazar esta solicitud de incorporación?'))return;
    const epoch=hqEpoch;hqAIBusy=true;hqAIError='';api?.render();
    try{
      const sb=window.GestLokSupabase;
      const res=await sb.rpc('gestlok_hq_decide_hire',{p_run:id,p_decision:decision});
      if(res.error||res.data!==true)throw Error('Decisión no registrada');
      const runs=await sb.rpc('gestlok_hq_list_runs');
      if(epoch!==hqEpoch||!hqAllowed())return;
      if(runs.error||!Array.isArray(runs.data))throw Error('Sin resultados');
      hqRuns=runs.data;hqRunsLoaded=true;hqRunsError='';
    }catch{if(epoch===hqEpoch)hqAIError='No se confirmó el registro. Consultá los resultados antes de repetir.';}
    finally{if(epoch===hqEpoch){hqAIBusy=false;if(hqAllowed())api?.render();}}
  }
  function hqReportParts(raw){
    const s=String(raw||'').replace(/\r/g,'');
    const marker=/\n\s*PROPUESTAS (?:ORIGINALES DE LOS SECTORES|REGISTRADAS)\s*\n/i.exec(s);
    const brief=(marker?s.slice(0,marker.index):s).replace(/^INFORME DE DIRECCIÓN[^\n]*\n?/i,'').trim();
    const evidence=marker?s.slice(marker.index+marker[0].length).trim():'';
    const fields={};
    for(const line of brief.split('\n')){
      const m=/^(TÍTULO|TIPO|PRIORIDAD|SITUACIÓN|ACCIÓN):\s*(.+)$/u.exec(line.trim());
      if(m&&!fields[m[1]])fields[m[1]]=m[2].trim();
    }
    const valid=!!(fields['TÍTULO']&&fields['SITUACIÓN']&&fields['ACCIÓN']&&['DECISIÓN','INFORMATIVO'].includes(fields.TIPO)&&['ALTA','MEDIA','BAJA'].includes(fields.PRIORIDAD));
    const cut=(v,max)=>String(v||'').slice(0,max);
    return {valid,brief,evidence,title:cut(fields['TÍTULO'],90),type:fields.TIPO,priority:fields.PRIORIDAD,situation:cut(fields['SITUACIÓN'],240),action:cut(fields['ACCIÓN'],280)};
  }
  function hqReportCard(t,r){
    const p=hqReportParts(r.result);
    const decision=p.valid&&p.type==='DECISIÓN';
    const title=p.valid?p.title:'Informe anterior · '+String(t.instruction||'').slice(0,80);
    const label=p.valid?(decision?'Requiere tu decisión':'Informativo'):'Revisar detalle';
    const disabled=hqBusy||hqAIBusy?'disabled':'';
    const detail='<details style="margin-top:12px"><summary style="cursor:pointer">Ver informe completo y respaldo</summary><p style="white-space:pre-wrap;overflow-wrap:anywhere">'+esc(p.brief)+'</p>'+(p.evidence?'<details><summary>Informes de los empleados</summary><p style="white-space:pre-wrap;overflow-wrap:anywhere">'+esc(p.evidence)+'</p></details>':'')+'</details>';
    return '<article style="background:white;color:#173450;padding:14px;margin:10px 0;border:1px solid #dce3eb;border-radius:10px;overflow-wrap:anywhere"><small style="font-weight:650">'+esc(label)+(p.valid?' · Prioridad '+esc(p.priority.toLowerCase()):'')+'</small><h3 style="font-size:17px;margin:6px 0 10px">'+esc(title)+'</h3>'+
      (p.valid?'<p><strong>Qué pasa</strong><br>'+esc(p.situation)+'</p><p><strong>'+(decision?'Qué necesita tu aprobación':'Próximo paso')+'</strong><br>'+esc(p.action)+'</p>':'<p>Este informe se generó con el formato anterior. Abrí el detalle para revisar su contenido; no se inventará una decisión.</p>')+
      detail+hqTasks.filter(q=>q.parent_task_id===t.id).map(q=>{const run=hqRuns.find(x=>x.task_id===q.id&&x.state==='review');return run?hqEntregaView(q,run):'';}).join('')+
      '<p style="font-size:12px;color:#526477">Cerrar o aprobar registra tu revisión. No ejecuta cambios ni publicaciones.</p><div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="btn primary" data-ch-hq-close="'+esc(t.id)+'" data-status="cerrada" '+disabled+'>'+(decision?'Aprobar propuesta':'Marcar revisado')+'</button>'+(decision?' <button type="button" class="btn" data-ch-hq-close="'+esc(t.id)+'" data-status="cancelada" '+disabled+'>Rechazar propuesta</button>':'')+'</div></article>';
  }
  let hqPushMessage='',hqPushBusy=false;
  async function hqPushToggle(enable){
    if(serviciosPausados())return;
    if(!hqAllowed()||hqPushBusy)return;
    hqPushBusy=true;
    try{
      if(!('Notification'in window)||!('serviceWorker'in navigator)||!('PushManager'in window))throw Error('Este dispositivo no admite avisos push.');
      if(enable&&Notification.permission!=='granted'){
        const permission=await Notification.requestPermission();
        if(permission!=='granted')throw Error('No se concedió permiso de notificaciones.');
      }
      const sb=window.GestLokSupabase,cfg=window.SPM_CONFIG||{};
      const reg=await navigator.serviceWorker.getRegistration();
      if(!reg?.active)throw Error('Abrí GESTLOK instalado o actualizá la aplicación.');
      let sub=await reg.pushManager.getSubscription();
      if(enable&&!sub){
        const response=await fetch(cfg.url.replace(/\/$/,'')+'/functions/v1/gestlok-push?op=config',{headers:{apikey:cfg.key},cache:'no-store'});
        const key=await response.json();if(!response.ok||!key.publicKey)throw Error('El servicio de avisos no está disponible.');
        const raw=atob(key.publicKey.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-key.publicKey.length%4)%4));
        sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:Uint8Array.from(raw,c=>c.charCodeAt(0))});
      }
      if(!sub){hqPushMessage='Este dispositivo no está vinculado.';return;}
      const info=sub.toJSON();
      const args={p_endpoint:info.endpoint,p_enable:enable,...(enable?{p_auth:info.keys?.auth,p_p256dh:info.keys?.p256dh}:{})};
      const result=await sb.rpc('gestlok_hq_push_device',args);
      if(result.error||enable&&result.data!==true)throw Error('No se confirmó la vinculación.');
      if(!enable&&result.data===true)await sub.unsubscribe().catch(()=>{});
      hqPushMessage=enable?'Dispositivo vinculado a Alex. Los nuevos informes podrán generar avisos.':'Avisos de Alex desactivados en este dispositivo.';
    }catch(e){hqPushMessage=String(e?.message||'No se pudo configurar el aviso.').slice(0,160);}
    finally{hqPushBusy=false;if(hqAllowed())api?.render();}
  }
  window.GestLokHQPushLogout=async()=>{
    if(serviciosPausados())return;
    if(!hqAllowed())return;
    try{
      const reg=await navigator.serviceWorker?.getRegistration();
      const sub=await reg?.pushManager?.getSubscription();if(!sub)return;
      const r=await window.GestLokSupabase?.rpc('gestlok_hq_push_device',{p_endpoint:sub.endpoint,p_enable:false});
      if(!r?.error&&r?.data===true)await sub.unsubscribe();
    }catch{}
  };
  function hqPushView(){
    if(serviciosPausados())return '<p>Notificaciones push pausadas.</p>';
    return '<div style="margin:10px 0;padding:10px;border:1px solid #cbd8e2;border-radius:8px"><strong>Avisos de Alex en tu teléfono</strong><p style="font-size:13px">Desde el teléfono, activá las notificaciones. Solo se avisará que hay un informe nuevo; el detalle queda en tu oficina privada.</p><div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="btn" data-ch-hq-push="on" '+(hqPushBusy?'disabled':'')+'>Activar en este dispositivo</button><button type="button" class="btn" data-ch-hq-push="off" '+(hqPushBusy?'disabled':'')+'>Desactivar</button></div><p role="status">'+esc(hqPushMessage)+'</p></div>';
  }
  // Display persisted sector deliveries without attributing them to Alex or invoking an AI provider.
  function hqIncomingView(){
    if(!hqLoaded||!hqRunsLoaded)return '';
    const tasks=hqOperationalTasks().filter(t=>t.status!=='cancelada');
    const intake=tasks.filter(t=>t.agent!=='lider').map(t=>({t,r:hqRuns.find(r=>r.task_id===t.id&&(r.state==='review'||r.state==='error'))})).filter(x=>x.r&&(!x.t.parent_task_id||!hqRuns.some(r=>r.task_id===x.t.parent_task_id&&r.state==='review')));
    const open=tasks.filter(t=>t.agent==='lider'&&t.status==='pendiente'&&t.auto_enabled&&!hqRuns.some(r=>r.task_id===t.id&&r.state==='review'));
    const waiting=open.flatMap(t=>tasks.filter(q=>q.parent_task_id===t.id&&q.status==='pendiente'&&!hqRuns.some(r=>r.task_id===q.id&&r.state!=='working')));
    const quota=hqQuota(),latest=hqSupport?.checks?.[0];
    const status=open.length?(quota?.remaining===0?'Informe de Alex pendiente · cuota interna agotada. Los avisos recibidos siguen visibles.':waiting.length?'Informe de Alex pendiente · '+waiting.length+' sectores sin finalizar.':'Informe de Alex pendiente de evaluación.'):null;
    return '<section aria-label="Recepción automática de Dirección" style="margin:12px 0;padding:12px;background:white;border:1px solid #dce3eb;border-radius:8px"><h3>Recepción automática de Dirección</h3><p>Informes internos recibidos, pendientes de evaluación de Alex. Este registro no consume IA ni reemplaza su informe ejecutivo.</p>'+
      (status?'<p role="status">'+esc(status)+'</p>':'')+
      (latest?'<p><strong>Control técnico registrado:</strong> '+esc(latest.conclusion)+' · '+esc(new Date(latest.checked_at).toLocaleString('es-AR',{timeZone:'America/Argentina/Buenos_Aires'}))+'</p><p>Solo disponibilidad pública y GitHub; no certifica todos los roles ni sucursales.</p>':'')+
      (intake.length?intake.map(({t,r})=>'<details style="margin:8px 0;padding:8px;border:1px solid #dce3eb;border-radius:6px"><summary>'+esc((HQ_PEOPLE[t.agent]?.name||t.agent)+' · '+(r.state==='error'?'Error de ejecución':'Informe recibido · sin validar'))+'</summary><p>Contenido original del agente; las afirmaciones necesitan verificación. No es una conclusión de Alex.</p><p style="white-space:pre-wrap;overflow-wrap:anywhere">'+esc(r.result||'Sin detalle registrado')+'</p></details>').join(''):'<p>Sin entregas sectoriales pendientes de evaluación.</p>')+'</section>';
  }
  function hqExecutiveInbox(){
    const pending=hqOperationalTasks().filter(t=>t.agent==='lider'&&t.status==='pendiente').map(t=>({t,r:hqRuns.find(r=>r.task_id===t.id&&r.state==='review')})).filter(x=>x.r);
    const hires=hqRuns.filter(r=>r.state==='review'&&r.hire_request&&!r.hire_decision);
    return '<section aria-label="Bandeja ejecutiva de Alex" style="margin:14px 0;padding:14px;border:1px solid #cbd8e2;background:#f3f7fa;border-radius:12px"><header style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px"><strong>Dirección ejecutiva · Alex</strong><button type="button" class="btn" data-ch-hq-refresh '+(hqBusy||hqAIBusy?'disabled':'')+'>Actualizar bandeja</button></header>'+
      '<p role="status">'+esc(hqRunsError||(hqBusy?'Consultando informes…':!hqLoaded||!hqRunsLoaded?'Informes aún sin consultar':pending.length+' informes para revisar · '+hires.length+' incorporaciones para decidir'))+'</p>'+
      hqIncomingView()+hqPushView()+pending.sort((a,b)=>Number(hqReportParts(b.r.result).type==='DECISIÓN')-Number(hqReportParts(a.r.result).type==='DECISIÓN')||Number(hqReportParts(b.r.result).priority==='ALTA')-Number(hqReportParts(a.r.result).priority==='ALTA')).map(({t,r})=>hqReportCard(t,r)).join('')+
      (hires.length?'<p>Tenés solicitudes de incorporación para revisar en la sección inferior. Aprobar una propuesta no activa un agente.</p>':'')+'</section>';
  }
  function hqHiringView(){
    const requests=hqRuns.filter(r=>r.state==='review'&&r.hire_request);
    const fields=[['reason','Por qué hace falta'],['benefit','Beneficio esperado'],['cost','Costo estimado'],['permissions','Permisos mínimos'],['alternative','Alternativa sin incorporar']];
    return '<section aria-label="Solicitudes de incorporación" style="margin-top:16px;padding:12px;border:1px solid #cbd8e2;border-radius:10px"><h3>Solicitudes de incorporación</h3><p>Alex puede proponerte nuevas especialidades. Solo la administradora decide. Aprobar registra la autorización, no activa un agente ni concede permisos.</p>'+
    (requests.length?requests.map(r=>{const h=r.hire_request;return '<article style="margin:10px 0;padding:12px;background:#f3f7fa;border-radius:8px;overflow-wrap:anywhere"><strong>'+esc(h.name+' · '+h.specialty)+'</strong>'+fields.map(([key,label])=>'<p><strong>'+label+':</strong> '+esc(h[key]||'No especificado')+'</p>').join('')+
      '<p><strong>'+esc(r.hire_decision==='approved'?'Autorizada · pendiente de configuración':r.hire_decision==='rejected'?'Rechazada':'Pendiente de tu decisión')+'</strong></p>'+
      (!r.hire_decision?'<div style="display:flex;flex-wrap:wrap;gap:8px"><button type="button" class="btn primary" data-ch-hq-hire="'+esc(r.id)+'" data-decision="approved" '+(hqAIBusy?'disabled':'')+'>Autorizar incorporación</button><button type="button" class="btn" data-ch-hq-hire="'+esc(r.id)+'" data-decision="rejected" '+(hqAIBusy?'disabled':'')+'>Rechazar solicitud</button></div>':'')+'</article>';}).join(''):'<p>Sin solicitudes consultadas o registradas.</p>')+'</section>';
  }
  function hqEntregaView(t,r){
    if(r.state!=='review'||!r.result)return '';
    const piece=String(r.result).split(/\r?\n/).find(l=>/^PIEZA_HQ\|[^|]{1,60}\|[^|]{1,100}\|[^|]{1,35}$/.test(l));
    const id=esc(r.id);
    return '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">'+
      '<button type="button" class="btn" data-ch-hq-download="'+id+'">Descargar entrega</button>'+
      (piece&&['marketing','difusion'].includes(t.agent)?'<button type="button" class="btn primary" data-ch-hq-piece="'+id+'">Descargar imagen SVG</button>':'')+
      (t.agent==='desarrollo'?'<button type="button" class="btn" data-ch-hq-issue="'+id+'">Preparar tarea en GitHub</button>':'')+
      '</div>';
  }
  function hqDownloadArtifact(id,kind){
    if(!hqAllowed())return;
    const r=hqRuns.find(x=>x.id===id&&x.state==='review');
    const t=r&&hqTasks.find(x=>x.id===r.task_id);
    if(!t||!r.result)return;
    if(kind==='issue'){
      if(t.agent!=='desarrollo')return;
      const url='https://github.com/mgstock-app/mgstock-app.github.io/issues/new?title='+encodeURIComponent(('HQ · '+t.instruction).slice(0,120))+'&body='+encodeURIComponent(('Propuesta de Desarrollo para revisión humana. No autoriza cambios ni publicaciones.\n\n'+r.result).slice(0,1800));
      window.open(url,'_blank','noopener,noreferrer');return;
    }
    let data=String(r.result),mime='text/plain;charset=utf-8',ext='txt';
    if(kind==='piece'){
      if(!['marketing','difusion'].includes(t.agent))return;
      const line=data.split(/\r?\n/).find(l=>/^PIEZA_HQ\|[^|]{1,60}\|[^|]{1,100}\|[^|]{1,35}$/.test(l));
      if(!line)return;
      const [,title,subtitle,cta]=line.split('|');
      const xml=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
      const wrap=(s,max)=>{const out=[];let row='';for(const word of s.split(/\s+/).flatMap(w=>w.match(new RegExp('.{1,'+max+'}','gu'))||[])){if(row&&(row+' '+word).length>max){out.push(row);row='';}row+=(row?' ':'')+word;}if(row)out.push(row);return out;};
      const lines=(s,max,y,step,size,color,weight)=>wrap(s,max).map((l,i)=>'<text x="76" y="'+(y+i*step)+'" font-family="Arial,sans-serif" font-size="'+size+'" fill="'+color+'" font-weight="'+weight+'">'+xml(l)+'</text>').join('');
      data='<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1080" viewBox="0 0 1080 1080"><rect width="1080" height="1080" fill="#122C43"/><rect x="48" y="48" width="984" height="984" rx="28" fill="none" stroke="#708BA2" stroke-width="2"/><rect x="76" y="100" width="96" height="8" rx="4" fill="#A7C8E0"/>'+lines(title,22,270,83,70,'#FFFFFF',700)+lines(subtitle,34,620,50,40,'#DFEAF3',400)+'<rect x="76" y="874" width="928" height="100" rx="20" fill="#FFFFFF"/>'+lines(cta,36,936,38,38,'#122C43',700)+'</svg>';
      mime='image/svg+xml;charset=utf-8';ext='svg';
    }
    const href=URL.createObjectURL(new Blob([data],{type:mime}));const a=document.createElement('a');
    a.href=href;a.download='gestlok-hq-'+id.slice(0,8)+'.'+ext;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(href),1000);
  }
  function hqRunView(t){
    const r=hqRuns.find(r=>r.task_id===t.id);
    if(r)return '<div style="padding:10px;background:#f0f3f7;border-radius:8px;margin:8px 0"><strong>'+esc(({working:'Trabajando · consulta en curso',review:'Informe para revisar',error:'Error de ejecución'})[r.state]||'Estado desconocido')+'</strong>'+(r.result?'<details><summary>Ver informe completo</summary><p style="white-space:pre-wrap;overflow-wrap:anywhere">'+esc(r.result)+'</p></details>':'')+hqEntregaView(t,r)+'</div>';
    if(t.agent==='lider'&&t.status==='pendiente')return hqTeamView(t);
    const quota=hqQuota(),cost=t.agent==='lider'?8:1;
    if(t.status==='pendiente'&&quota&&quota.remaining<cost)return '<p role="status">Cuota insuficiente: esta tarea necesita '+cost+' consultas y quedan '+esc(quota.remaining)+'. La tarea sigue pendiente.</p>';
    return t.status==='pendiente'&&hqAIReady===true?'<button type="button" class="btn primary" data-ch-hq-ai-run="'+esc(t.id)+'" '+(hqAIBusy?'disabled':'')+'>'+(t.agent==='lider'?'Iniciar reunión de IA':'Ejecutar con IA')+'</button>':'';
  }
  let hqGithub = null, hqGithubBusy = false, hqGithubError = '';
  const hqTech=()=>['desarrollo','calidad','testing','soporte'].includes(hqAgent);
  async function hqCheckGithub(){
    if(!hqAllowed()||!hqTech()||hqGithubBusy)return;
    const epoch=hqEpoch;hqGithubBusy=true;hqGithubError='';hqGithub=null;api?.render();
    try{
      const response=await fetch('https://api.github.com/repos/mgstock-app/mgstock-app.github.io/actions/runs?per_page=15',{headers:{Accept:'application/vnd.github+json'},credentials:'omit',cache:'no-store'});
      if(!response.ok)throw Error('HTTP '+response.status);
      const d=await response.json();if(!Array.isArray(d.workflow_runs))throw Error('Respuesta inválida');
      if(epoch!==hqEpoch||!hqAllowed())return;
      hqGithub={checked:new Date().toISOString(),runs:d.workflow_runs.slice(0,10).map(x=>({id:Number(x.id),name:String(x.name||''),status:String(x.status||''),conclusion:String(x.conclusion||''),sha:String(x.head_sha||'').slice(0,7),branch:String(x.head_branch||''),event:String(x.event||'')}))};
    }catch{if(epoch===hqEpoch)hqGithubError='No se pudo consultar GitHub. Abrí Actions o intentá nuevamente.';}
    finally{if(epoch===hqEpoch){hqGithubBusy=false;if(hqAllowed())api?.render();}}
  }
  function hqGithubView(){
    if(!hqTech())return '';
    const labels={success:'Aprobado',failure:'Falló',cancelled:'Cancelado',skipped:'Omitido',in_progress:'En curso',queued:'En cola'};
    return '<section aria-label="Actividad real de GitHub" style="margin-top:16px;padding:12px;border:1px solid #dce3eb;border-radius:10px"><h3>Actividad real de GitHub</h3><p>Consulta de solo lectura. No ejecuta pruebas ni modifica el repositorio.</p><button type="button" class="btn" data-ch-hq-github '+(hqGithubBusy?'disabled':'')+'>'+(hqGithubBusy?'Consultando…':'Consultar ejecuciones')+'</button> <a href="https://github.com/mgstock-app/mgstock-app.github.io/actions" target="_blank" rel="noopener noreferrer">Abrir Actions</a><p role="status">'+esc(hqGithubError||(hqGithub?'Última consulta: '+new Date(hqGithub.checked).toLocaleString('es-AR') : 'Sin consultar'))+'</p>'+(hqGithub?hqGithub.runs.map(x=>'<article style="border-top:1px solid #dce3eb;padding:8px 0;overflow-wrap:anywhere"><a href="https://github.com/mgstock-app/mgstock-app.github.io/actions/runs/'+x.id+'" target="_blank" rel="noopener noreferrer">'+esc(x.name)+'</a> · <strong>'+esc(labels[x.conclusion||x.status]||x.conclusion||x.status)+'</strong><small style="display:block">'+esc(x.branch)+' · '+esc(x.sha)+' · '+esc(x.event)+'</small></article>').join(''):'')+'</section>';
  }
  let hqDraft = '', hqTasks = [], hqBusy = false, hqLoaded = false, hqAttempted = false, hqError = '', hqEpoch = 0;
  let hqSyncBusy=false,hqSyncError='';
  // HQ retirado: mantener el código histórico inerte, sin acceso ni llamadas de red.
  const hqAllowed=()=>false;
  function hqReset(){hqPushMessage='';hqSupport=null;hqSupportAt=0;hqSupportBusy=false;hqEpoch++;hqSyncBusy=false;hqSyncError='';hqDraft='';hqTasks=[];hqBusy=false;hqLoaded=false;hqAttempted=false;hqError='';hqGithub=null;hqGithubBusy=false;hqGithubError='';hqAIReady=null;hqAIBusy=false;hqAIError='';hqAIStatusAt=0;hqAIStatusBusy=false;hqAIStatusError='';hqAIConfigured=null;hqRuns=[];hqRunsLoaded=false;hqRunsError='';hqRoom=false;hqMeetingRoom=false;hqMeetingRecipient='lider';hqChatDrafts={};hqChatError='';hqChatBusy=false;hqOfficeMod?.reset?.();hqPulse=null;hqPulseAt=0;hqPulseBusy=false;hqPulseError='';hqCanalBusy=false;}
  // Read-only polling, scoped to the authenticated creator's visible HQ.
  // Deliberately runs during a model request to observe real server-side state.
  async function hqSync(){
    if(!hqAllowed()||!hqAttempted||hqBusy||hqChatBusy||hqSyncBusy||document.visibilityState==='hidden')return;
    const epoch=hqEpoch;hqSyncBusy=true;
    try{
      const sb=window.GestLokSupabase;if(!sb?.rpc)throw Error('sin conexión');
      const [tasks,runs]=await Promise.all([sb.rpc('gestlok_hq_list_tasks'),sb.rpc('gestlok_hq_list_runs')]);
      if(epoch!==hqEpoch||!hqAllowed()||hqBusy)return;
      if(tasks.error||runs.error||!Array.isArray(tasks.data)||!Array.isArray(runs.data))throw Error('sin resultados');
      const changed=!hqLoaded||!hqRunsLoaded||hqSyncError||JSON.stringify(tasks.data)!==JSON.stringify(hqTasks)||JSON.stringify(runs.data)!==JSON.stringify(hqRuns);
      // Do not interrupt active editing or overwrite a draft.
      if(changed&&hqEditing())return;
      hqTasks=tasks.data;hqRuns=runs.data;hqLoaded=true;hqRunsLoaded=true;hqSyncError='';hqRunsError='';
      if(changed)api?.render();
    }catch{if(epoch===hqEpoch&&hqAllowed()&&!hqSyncError){hqSyncError='Sincronización interrumpida. Se volverá a consultar.';if(!hqEditing())api?.render();}}
    finally{if(epoch===hqEpoch)hqSyncBusy=false;}
  }
  async function hqRequest(fn,args){
    if(!hqAllowed()||hqBusy||hqAIBusy||hqChatBusy)return;
    const epoch=hqEpoch; hqBusy=true;hqAttempted=true;hqError='';
    api?.render();
    try{
      const sb=window.GestLokSupabase;
      if(!sb?.rpc)throw Error('sin conexión');
      if(fn){
        const res=await sb.rpc(fn,args);
        if(res.error||!res.data)throw Error('No se confirmó el cambio');
        if(epoch!==hqEpoch||!hqAllowed())return;
        if(fn==='gestlok_hq_add_task')hqDraft='';
      }
      const res=await sb.rpc('gestlok_hq_list_tasks');
      if(res.error||!Array.isArray(res.data))throw Error('No se pudo consultar');
      if(epoch!==hqEpoch||!hqAllowed())return;
      hqTasks=res.data;hqLoaded=true;
      try{const runs=await sb.rpc('gestlok_hq_list_runs');if(epoch!==hqEpoch||!hqAllowed())return;if(runs.error||!Array.isArray(runs.data))throw Error('Sin resultados');hqRuns=runs.data;hqRunsLoaded=true;hqRunsError='';}catch{if(epoch===hqEpoch)hqRunsError='No se pudieron consultar los informes. Actualizá la bandeja.';}
    }catch{if(epoch===hqEpoch){hqError='No se pudo confirmar la operación. Actualizá la bandeja antes de volver a intentar.';}}
    finally{if(epoch===hqEpoch){hqBusy=false;if(hqAllowed())api?.render();}}
  }
  function hqTaskList(){
    if(!hqAllowed())return '';
    const renderTask=t=>'<article style="padding:12px;border:1px solid #dce3eb;border-radius:8px;margin:8px 0;overflow-wrap:anywhere"><strong>'+esc(hqArea(t.agent)?.[1]||'Área')+'</strong> · '+esc(t.status)+'<p style="white-space:pre-wrap">'+esc(t.instruction)+'</p><small>'+esc(dmy(t.created_at))+'</small>'+hqRunView(t)+
      (t.status==='pendiente'?'<div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="btn" data-ch-hq-close="'+esc(t.id)+'" data-status="cerrada" '+(hqBusy||(t.agent==='lider'&&!hqRuns.some(r=>r.task_id===t.id&&r.state==='review'))?'disabled':'')+'>'+(t.agent==='lider'?'Aprobar informe':'Marcar cerrada')+'</button><button type="button" class="btn" data-ch-hq-close="'+esc(t.id)+'" data-status="cancelada" '+(hqBusy?'disabled':'')+'>'+(t.agent==='lider'?'Descartar informe':'Cancelar tarea')+'</button></div>':'')+'</article>';
    return '<section aria-label="Bandeja privada de tareas" style="margin-top:20px"><h3>Bandeja de tareas</h3><button class="btn" type="button" data-ch-hq-refresh '+(hqBusy?'disabled':'')+'>Actualizar</button><p role="status">'+esc(hqError||(hqBusy?'Consultando…':!hqLoaded?'Bandeja sin consultar':'Sincronización automática cada 4 segundos · ejecución de servidor solo en misiones autorizadas'))+'</p>'+
      (hqLoaded?'<h4>Pendientes</h4>'+(hqOperationalTasks().filter(t=>t.status==='pendiente').map(renderTask).join('')||'<p>No hay tareas pendientes.</p>')+'<h4>Historial</h4>'+(hqOperationalTasks().filter(t=>t.status!=='pendiente').map(renderTask).join('')||'<p>No hay tareas cerradas.</p>'):'')+'</section>';
  }
  // HQ 3.0 · La Oficina: pixel art animado (gestlok-hq-office.mjs). Las animaciones son visuales;
  // los estados de ejecución salen solo de tareas reales y los comentarios, de datos reales.
  let hqPulse=null,hqPulseAt=0,hqPulseBusy=false,hqPulseError='';
  async function hqReadPulse(force=false){
    if(!hqAllowed()||hqPulseBusy||document.visibilityState==='hidden')return;
    if(!force&&Date.now()-hqPulseAt<60000)return;
    const epoch=hqEpoch;hqPulseBusy=true;hqPulseAt=Date.now();
    try{
      const res=await window.GestLokSupabase.rpc('gestlok_hq_pulso');
      if(epoch!==hqEpoch||!hqAllowed())return;
      if(res.error||!Array.isArray(res.data?.sucursales)){
        const msg=String(res.error?.message||'')+' '+String(res.error?.code||'');
        hqPulseError=/gestlok_hq_pulso|PGRST202|42883/i.test(msg)?'El pulso de los locales todavía no está activo: falta aplicar la migración gestlok_hq_pulso.':'No se pudo leer el pulso de los locales. Se vuelve a intentar en un minuto.';
      }else{const before=JSON.stringify(hqPulse?.jornada||null);hqPulse=res.data;hqPulseError='';if(before!==JSON.stringify(hqPulse.jornada||null)&&!hqEditing()){api?.render();return;}}
      hqOfficeSync();
    }catch{if(epoch===hqEpoch){hqPulseError='No se pudo leer el pulso de los locales.';hqOfficeSync();}}
    finally{if(epoch===hqEpoch)hqPulseBusy=false;}
  }
  let hqOfficeMod=null,hqOfficeLoading=false;
  const hqMeetingActive=()=>hqRunsLoaded&&hqRuns.some(r=>r.state==='working'&&hqOperationalTasks().some(t=>t.id===r.task_id&&t.agent==='lider'&&t.status==='pendiente'));
  function hqOfficeModel(){
    return {tasks:hqLoaded?hqOperationalTasks():[],runs:hqRunsLoaded?hqRuns.filter(r=>hqOperationalTasks().some(t=>t.id===r.task_id)):[],support:hqSupport,pulse:hqPulse,pulseError:hqPulseError,
      aiReady:hqAIReady,quota:hqQuota(),meeting:hqMeetingActive(),focus:hqRoom?hqAgent:null};
  }
  function hqFocusForm(){
    queueMicrotask(()=>{const f=document.getElementById?.('gl-hq-task');try{f?.scrollIntoView?.({block:'center',behavior:'smooth'});f?.focus?.({preventScroll:true});}catch{/* sin desplazamiento */}});
  }
  const hqOfficeHandlers=Object.freeze({
    onAssign:id=>{if(!hqAllowed()||!hqArea(id))return;if(hqAgent!==id)hqDraft='';hqAgent=id;api?.render();hqFocusForm();},
    onPrivate:id=>hqOpenConversation('private',id),
    onMeeting:()=>hqOpenConversation('meeting'),
    // La idea solo precarga el formulario: la creadora la revisa y decide si la guarda.
    onIdea:(id,text)=>{if(!hqAllowed()||!hqArea(id))return;hqAgent=id;hqRoom=false;hqMeetingRoom=false;hqDraft=String(text||'').slice(0,4000);api?.render();hqFocusForm();},
    onSelect:()=>{},
    // Mapa de difusión: la creadora marca dónde ya publicó GESTLOK Chat. No publica nada por ella.
    onCanal:(id,estado)=>{void hqSetCanal(id,estado);}
  });
  let hqCanalBusy=false;
  async function hqSetCanal(id,estado){
    if(!hqAllowed()||hqCanalBusy||!/^[a-z0-9-]{2,40}$/.test(String(id||''))||!['pendiente','publicado','descartado'].includes(estado))return;
    const epoch=hqEpoch;hqCanalBusy=true;
    try{
      const res=await window.GestLokSupabase.rpc('gestlok_hq_difusion_estado',{p_id:id,p_estado:estado});
      if(epoch!==hqEpoch||!hqAllowed())return;
      if(res.error||res.data!==true)hqPulseError='No se pudo guardar el estado del sitio de difusión. Probá de nuevo.';
      else{const c=(hqPulse?.difusion||[]).find(x=>x.id===id);if(c)c.estado=estado;}
    }catch{if(epoch===hqEpoch)hqPulseError='No se pudo guardar el estado del sitio de difusión.';}
    finally{if(epoch===hqEpoch){hqCanalBusy=false;hqPulseAt=0;hqOfficeSync();void hqReadPulse(true);}}
  }
  function hqOfficeSync(){
    if(!hqAllowed()||typeof document.querySelector!=='function')return;
    const slot=document.querySelector('[data-hq-office-slot]');
    if(!slot)return;
    if(hqOfficeMod){try{hqOfficeMod.attach(slot,hqOfficeModel(),hqOfficeHandlers);}catch{slot.textContent='No se pudo dibujar la oficina. El Centro de control sigue disponible.';}return;}
    if(hqOfficeLoading)return;
    hqOfficeLoading=true;
    import('./gestlok-hq-office.mjs?rev=hq-office-20261127-human-v1').then(mod=>{hqOfficeMod=mod;hqOfficeSync();})
      .catch(()=>{const s=document.querySelector('[data-hq-office-slot]');if(s)s.textContent='No se pudo cargar la oficina animada. El Centro de control sigue disponible.';})
      .finally(()=>{hqOfficeLoading=false;});
  }
  function hqView(){
    if(!premiumAdmin() || status!=='ready')return '';
    if(!hqAttempted&&!hqBusy)queueMicrotask(()=>{if(!hqAttempted&&hqAllowed())void hqRequest();});
    if(!hqPulseAt&&!hqPulseBusy)queueMicrotask(()=>{if(hqAllowed())void hqReadPulse(true);});
    const selected=hqArea(hqAgent)||HQ_AGENTS[0];
    const states=a=>{
      const runs=hqRunsLoaded?hqRuns.filter(r=>hqTasks.some(t=>t.id===r.task_id&&t.agent===a[0]&&t.status==='pendiente')):[];
      if(runs.some(r=>r.state==='working'))return ['En ejecución','#b7791f'];
      if(runs.some(r=>r.state==='review'&&hqTasks.some(t=>t.id===r.task_id&&t.status==='pendiente')))return ['Por revisar','#2765a8'];
      if(runs[0]?.state==='error')return ['Último: error','#ac4141'];
      if(hqLoaded&&hqTasks.some(t=>t.agent===a[0]&&t.status==='pendiente'&&!hqRuns.some(r=>r.task_id===t.id)))return ['Tarea pendiente · sin iniciar','#87621c'];
      if(hqAIReady===true)return ['Disponible · sin tarea en ejecución','#28765a'];
      return [hqAIReady===false?'Conexión de IA no disponible':'IA pendiente de verificación','#68798b'];
    };
    const meetingActive=hqMeetingActive();
    const anyWorking=hqRunsLoaded&&hqRuns.some(r=>r.state==='working'&&hqTasks.some(t=>t.id===r.task_id&&t.status==='pendiente'));
    const activityText=hqSyncError?hqSyncError:meetingActive?'Reunión de IA en ejecución':anyWorking?'Tareas en ejecución':!hqRunsLoaded?'Consultando actividad':'Sin tareas en ejecución · equipo disponible';
    const missionBoard='<div style="display:flex;flex-wrap:wrap;justify-content:space-between;gap:6px;padding:12px 14px;background:#112c43;color:#f3f8fc;border-radius:12px 12px 0 0"><strong>GESTLOK HQ · Centro de misiones</strong><small>'+esc(hqLoaded?hqOperationalTasks().filter(t=>t.status==='pendiente').length+' pendientes · '+(hqRunsLoaded?hqRuns.filter(r=>r.state==='working').length+' en ejecución':'consultando ejecuciones'):'Tareas sin consultar')+'</small></div>';
    queueMicrotask(hqOfficeSync);
    const slot='<div data-hq-office-slot data-hq-focus="'+esc(hqRoom?selected[0]:'')+'" data-hq-meeting="'+meetingActive+'" style="padding:10px;min-height:120px"><p role="status" style="margin:0;color:#425970">Abriendo la oficina…</p></div>';
    const personButton=a=>{const st=states(a),p=HQ_PEOPLE[a[0]],leader=a[0]==='lider';
      return '<button type="button" '+(leader?'data-ch-hq-leader':'data-ch-hq-agent="'+a[0]+'"')+' aria-pressed="'+(a[0]===selected[0])+'" aria-label="'+esc(p.name+' · '+(leader?'Directora de la oficina':a[1])+' · '+st[0])+'" style="display:flex;align-items:center;gap:6px;padding:6px 10px;border:1px solid '+(a[0]===selected[0]?'#1a5b83':'#cbd8e2')+';border-radius:999px;background:'+(a[0]===selected[0]?'#e9f6ff':'#fff')+';color:#173449;font-weight:700;font-size:12.5px;cursor:pointer"><span aria-hidden="true" style="width:8px;height:8px;border-radius:50%;background:'+st[1]+'"></span>'+esc(p.name)+'<small style="font-weight:500;color:#425970">'+esc(leader?'Dirección':a[1])+'</small></button>';};
    const roster='<div role="group" aria-label="Equipo de la oficina" style="display:flex;flex-wrap:wrap;gap:6px;padding:0 10px 10px">'+HQ_AGENTS.map(personButton).join('')+personButton(hqArea('lider'))+'</div>';
    const legend='<div style="display:flex;flex-wrap:wrap;gap:10px;padding:10px;background:#fff;border-top:1px solid #e3ebf2;font-size:11px;color:#425970"><span>● IA no verificada o no disponible</span><span style="color:#87621c">● Tarea pendiente · sin iniciar</span><span style="color:#28765a">● Disponible</span><span style="color:#b7791f">● En ejecución</span><span style="color:#2765a8">● Por revisar</span><span style="color:#ac4141">● Error</span></div>';
    const office='<div data-hq-scene-shell aria-label="Plano interactivo de la oficina" style="border:1px solid #cbd8e2;border-radius:12px;overflow:hidden;background:#f6f9fb">'+missionBoard+'<p role="status" style="padding:8px 12px;margin:0">'+esc(activityText)+'</p>'+slot+roster+legend+'</div>';
    const person=HQ_PEOPLE[selected[0]];
    const roomTasks=hqOperationalTasks().filter(t=>t.agent===selected[0]);
    const room='<section data-hq-scene-shell aria-label="Oficina privada del empleado" style="border:1px solid #cbd8e2;border-radius:12px;overflow:hidden;background:#f3f7fa">'+
      '<header style="padding:12px;background:#112c43;color:#fff"><strong>Oficina privada · '+esc(person.name)+'</strong><small style="display:block">'+esc(person.role)+'</small></header>'+slot+
      '<div style="padding:12px;background:#fff;border-top:1px solid #cbd8e2"><strong>'+esc(person.name)+' · '+esc(person.avatar)+'</strong><p>'+esc(person.skills)+'</p><small>'+esc(states(selected)[0])+'</small></div>'+
      (selected[0]==='soporte'?'<div style="padding:12px;background:#fff;border-top:1px solid #cbd8e2"><strong>Control preventivo · solo lectura</strong><p>Prioridad: todos los roles y los locales activos de GESTLOK Chat. Verificar accesos, stock, conteo, pagos, staff, historial y sincronización. Registrar evidencia y elevar a Alex; ninguna configuración o reparación automática.</p></div>':'')+
      '<div style="padding:12px;border-top:1px solid #cbd8e2"><strong>Proyectos del sector</strong><p>'+esc(hqLoaded?roomTasks.length+' registrados · '+roomTasks.filter(t=>t.status==='pendiente').length+' pendientes':'Sin consultar')+'</p>'+roomTasks.slice(0,5).map(t=>'<p style="overflow-wrap:anywhere;margin:6px 0">'+esc(t.status+' · '+t.instruction.slice(0,100))+'</p>').join('')+'</div></section>';
    const navigation='<div role="group" aria-label="Ambientes de GESTLOK HQ" style="display:flex;flex-wrap:wrap;gap:8px;margin:10px 0"><button type="button" class="btn" data-ch-hq-room="general" aria-pressed="'+!hqRoom+'">Oficina general</button><button type="button" class="btn" data-ch-hq-room="private" aria-pressed="'+hqRoom+'">Oficina privada de '+esc(person.name)+'</button></div>';
    return '<section class="gl-admin-card" aria-label="Oficina virtual GESTLOK HQ"><header><h2>GESTLOK HQ · La Oficina</h2><small>Privado · Dirección general</small></header>'+
      '<p>Tu equipo de asistentes con avatares humanos trabaja para GESTLOK y sus locales activos. Caminan, toman café, charlan, hacen reuniones y anotan ideas: eso es animación. Lo que dicen sale de datos reales de los locales o de informes de IA registrados; los estados de ejecución corresponden únicamente a tareas reales. Solo la administradora puede autorizar cambios de configuración, código, permisos, publicaciones o gastos.</p>'+
      navigation+(hqRoom?room:office)+(hqRoom||hqMeetingRoom?hqChatView():'<div style="display:flex;gap:8px;flex-wrap:wrap;margin:12px 0"><button type="button" class="btn primary" data-hq-chat-open="meeting">Conversar en reunión</button><button type="button" class="btn" data-hq-chat-open="private">Hablar en privado con '+esc(person.name)+'</button></div>')+hqKnowledgeView()+hqExecutiveInbox()+hqSupportView()+
      '<h3 style="margin-top:20px">Centro de control</h3>'+
      '<div aria-label="Ficha del empleado" style="margin-top:8px;padding:12px;border:1px solid #dce3eb;border-radius:9px"><strong>'+esc(person.name+' · '+selected[1])+'</strong><p>'+esc(person.role+' · '+selected[2])+'</p><button type="button" class="btn" data-ch-hq-room="private">Entrar a oficina privada</button><small>'+esc(states(selected)[0])+' · Dirección general · Creadora. Las tareas guardadas no se ejecutan automáticamente.</small></div>'+
      '<form data-ch-hq-form style="display:grid;gap:10px;margin-top:16px"><h3>Preparar tarea · '+esc(selected[1])+'</h3>'+(hqAgent==='lider'?'<label for="gl-hq-scope">Alcance de la reunión</label><select id="gl-hq-scope">'+['GESTLOK · empresa y nuevas microapps','GESTLOK Chat · producto general','GESTLOK Chat · local específico'].map(v=>'<option '+(hqScope===v?'selected':'')+'>'+esc(v)+'</option>').join('')+'</select><p>Los sectores propondrán ideas y el líder preparará un informe. Indicá el local y el contexto si corresponde. Sin cambios automáticos.</p>':'')+'<label for="gl-hq-task">Objetivo y detalles</label><textarea id="gl-hq-task" name="task" maxlength="4000" rows="5" required style="width:100%;box-sizing:border-box;padding:10px;border:1px solid #aab9cc;border-radius:8px;color:#17283b;background:white" placeholder="¿Qué necesitás que haga esta área?">'+esc(hqDraft)+'</textarea><button class="btn primary" type="submit" data-hq-action="save" '+(hqBusy?'disabled':'')+'>'+(hqAgent==='lider'?'Guardar reunión privada':'Guardar tarea privada')+'</button><button class="btn" type="submit" data-hq-action="copy">Copiar instrucción para delegar</button><p role="status" data-ch-hq-feedback></p></form>'+
      hqAIView()+hqHiringView()+hqGithubView()+hqTaskList()+'<p><a href="https://github.com/mgstock-app/mgstock-app.github.io/issues" target="_blank" rel="noopener noreferrer">Abrir tareas reales en GitHub</a></p></section>';
  }

  function view(p) {
    if (!data) return '<div class="gl-ch"><main class="gl-ch-main"><p role="status" class="gl-ch-loading">Preparando tu panel…</p></main></div>';
    const cur = validTab(tab) && (!['gestlok-chat','habilitacion','wai'].includes(tab)||premiumAdmin()) ? tab : 'inicio';
    void window.GestLokContactoWeb?.prefetch?.();
    resumeMolinoTool();
    const parts = p.parts || {};
    const premium=api?.isCreadora?.()&&String(api.S?.me?.email||'').trim().toLowerCase()===PREMIUM_ADMIN_EMAIL;
    const groupedNav=premium?adminNavigation(cur,p):null;
    const nav = premium?groupedNav.main:TABS.filter(t=>!['gestlok-chat','habilitacion','wai'].includes(t[0])||premium).map(t => '<button type="button" title="' + t[1] + '" aria-label="' + t[1] + '" data-ch-tab="' + t[0] + '"' + (t[0] === cur ? ' aria-current="page" class="on"' : '') + '>' + svg(t[2], 20) + '<span>' + t[1] + '</span>' +
      (t[0] === 'usuarios' && p.pending ? '<b>' + esc(p.pending) + '</b>' : '') +
      (t[0] === 'contacto' && window.GestLokContactoWeb?.unread?.() ? '<b>' + esc(window.GestLokContactoWeb.unread()) + '</b>' : '') + '</button>').join('');
    const d = today();
    let body;
    if (cur === 'inicio') body = home(p);
    else if (cur === 'empresas') body = '<div class="gl-ch-stack">' + (parts.companies || '') + (parts.prepare || '') + '</div>';
    else if (cur === 'usuarios') body = '<div class="gl-ch-stack">' + (premium?waiSupportView():'') + (parts.users || '') + '</div>';
    else if (cur === 'wai') body = '<div class="gl-ch-stack">'+waiCommercialView()+'</div>';
    else if (cur === 'locales') body = premium?premiumLocales(p):'<div class="gl-ch-stack">' + (window.GestLokOwnerAreas?.companyFolders?.() || parts.locales || '') + '</div>';
    else if (cur === 'gestlok-chat') body = '<div class="gl-ch-stack">'+linksChatView()+'</div>';
    else if (cur === 'habilitacion') body = '<div class="gl-ch-stack">'+premiumWAView()+chatAdminView()+'</div>';
    else if (cur === 'chat-prueba') body = chatShowroomView();
    else if (cur === 'resenas') body = '<div class="gl-ch-stack">' + (window.GestLokDemoMetrics?.view?.() || '') + '</div>';
    else if (cur === 'nfc') body = '<div class="gl-ch-stack">' + (window.GestLokNfcQr?.view?.() || '<section class="gl-admin-card"><p role="status">NFC y QR se está actualizando. Cerrá y volvé a abrir GESTLOK.</p></section>') + '</div>';
    else if (cur === 'contacto') body = '<div class="gl-ch-stack">' + (window.GestLokContactoWeb?.view?.() || '<section class="gl-admin-card"><p role="status">Mensajes web se está actualizando. Cerrá y volvé a abrir GESTLOK.</p></section>') + '</div>';
    else if (cur === 'herramientas') body = '<div class="gl-ch-stack">' + (premium?'':chatAdminView()) + dailySettingsView() + (parts.tools || '') + '</div>';
    else body = '<div class="gl-ch-stack">' + empleados(p) + '</div>';
    const title = cur === 'inicio' ? (premium?'Panel de administración':'¡Hola!') : (TABS.find(t => t[0] === cur) || [])[1];
    const sub = cur === 'inicio' ? 'Aquí podés gestionar todo el ecosistema de GESTLOK.' :
      cur === 'chat-prueba' ? 'Dos perfiles conectados, con datos exclusivamente de demostración.' :
      cur === 'gestlok-chat' ? 'Accedé a producción, Prueba y Testing.' :
      cur === 'habilitacion' ? 'Habilitación de GESTLOK Chat, números y configuración por local.' :
      cur === 'contacto' ? 'Mensajes del formulario de Contacto de gestlok.com.ar.' : 'Administración de GESTLOK';
    const initial = esc(String(api.S?.me?.email || 'A').trim().charAt(0).toUpperCase());
    return '<div class="gl-ch' + (premium ? ' gl-ch-premium' : '') + (navCollapsed ? ' gl-ch-collapsed' : '') + '">' +
      '<aside class="gl-ch-side" aria-label="Administración GESTLOK"><div class="gl-ch-logo"><img src="icons/gestlok-wordmark.svg" alt="GESTLOK" width="170" height="48"><small>CREADORA · ADMIN</small></div>' +
      '<button type="button" class="gl-ch-collapse" data-ch-collapse aria-controls="gl-ch-navigation" aria-expanded="' + (!navCollapsed) + '" title="' + (navCollapsed ? 'Expandir menú' : 'Contraer menú') + '" aria-label="' + (navCollapsed ? 'Expandir menú lateral' : 'Contraer menú lateral') + '">' + svg('<path d="M4 5h16v14H4zM9 5v14M13 9l-3 3 3 3"/>', 20) + '<span>' + (navCollapsed ? 'Expandir menú' : 'Contraer menú') + '</span></button>' +
      '<nav class="gl-ch-nav'+(premium?' gl-ch-group-nav':'')+'" id="gl-ch-navigation" aria-label="Secciones de administración">' + nav + '</nav>' +
      '<div class="gl-ch-me"><span class="gl-ch-av">' + initial + '</span><div><b>Creadora</b><small>' + esc(api.S?.me?.email || '') + '</small><em>ADMINISTRADORA</em></div></div>' +
      '<p class="gl-ch-quote">Gestión simple<br>para negocios reales</p></aside>' +
      '<main class="gl-ch-main"><header class="gl-ch-top"><div><h1>' + esc(title) + (cur === 'inicio' && !premium ? ' <span aria-hidden="true">👋</span>' : '') + '</h1><p>' + esc(sub) + '</p></div>' +
      '<div class="gl-ch-topr"><div class="gl-ch-date"><span>' + esc(d.date) + '</span><span>' + esc(d.time) + '</span></div>' +
      '<button type="button" class="gl-ch-bell" data-act="share" aria-label="Solicitudes pendientes: ' + num(p.pending) + '">' + svg('<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9z"/><path d="M10 21h4"/>', 22) + (p.pending ? '<b>' + esc(p.pending) + '</b>' : '') + '</button>' +
      '</div></header>' + (groupedNav?.tools||'') + body +
      '<footer class="gl-ch-foot">GESTLOK · Panel privado de la creadora · Accesos protegidos · Datos al ' + esc(dmy(data.generated_at)) + ' ' + esc(new Date(data.generated_at).toLocaleTimeString('es-AR', {hour: '2-digit', minute: '2-digit'})) + '</footer></main></div>';
  }
  function empleados(p) {
    const t = data.totals, e = data.employees_roles;
    return '<section class="gl-admin-card" aria-label="Administración de empleados"><header><h2>Administración de empleados</h2><small>Resumen general · Sin recibos ni sueldos</small></header>' +
      '<div class="gl-ch-bigstats"><div><b>' + num(t.employees) + '</b><small>Personas en Empleados</small></div><div><b>' + num(e.owner) + '</b><small>Titulares</small></div><div><b>' + num(e.manager) + '</b><small>Encargados</small></div><div><b>' + num(e.gestlok_gerentes) + '</b><small>Gerentes y editores con Horarios</small></div></div>' +
      '<p class="lead">Habilitar o deshabilitar el módulo por empresa se hace en «Empresas». Los recibos y planillas siguen protegidos por los permisos de cada empresa.</p>' +
      '<p><a class="btn primary" href="empleados/">Abrir Administración de empleados →</a></p></section>';
  }
  function goTab(v) {
    if (!validTab(v) || (['gestlok-chat','habilitacion','wai'].includes(v)&&!premiumAdmin())) return;
    if(v==='habilitacion'&&!premiumWABusy){premiumWhatsApp=null;premiumWATried=false;premiumWAError='';premiumWAProvider='sin_consultar';}
    hqReset();
    if(v!=='usuarios')waiReset();
    if(v!=='wai')waiCommercialReset();
    if(v === 'chat-prueba' && tab !== v) showroomExpandido = !!window.matchMedia?.('(max-width: 620px)')?.matches;
    else if(v !== 'chat-prueba') showroomExpandido = false;
    if(v==='locales'){void loadMicroapps(true);void loadLocalPlans();}
    if(v==='contacto')void window.GestLokContactoWeb?.refresh?.();
    if(v!=='habilitacion'){premiumWALink=null;premiumWAReady=false;premiumWAManualReady=false;premiumWATried=false;premiumWAProvider='sin_consultar';}
    tab = v; store.set(v);
    api?.render();
    try { window.scrollTo({top: 0}); } catch { /* sin scroll */ }
  }
  document.addEventListener('change',ev=>{
    if(!premiumAdmin()||tab!=='locales')return;
    const f=ev.target?.closest?.('[data-ch-local-plan]');
    if(!f||ev.target.name!=='plan')return;
    localPlanDraftSave(f);
    const fields=f.querySelector('[data-ch-local-premium]');if(fields)fields.hidden=f.elements.plan.value!=='premium';
  });
  document.addEventListener('input',ev=>{
    if(!premiumAdmin()||tab!=='locales')return;
    const f=ev.target?.closest?.('[data-ch-local-plan]');if(f&&ev.target.name==='numeros')localPlanDraftSave(f);
  });
  document.addEventListener('input',ev=>{if(hqAllowed()&&ev.target?.id==='gl-hq-chat-text')hqChatDrafts[hqChatKey()]=String(ev.target.value||'').slice(0,1200);if(hqAllowed()&&ev.target?.id==='gl-hq-task')hqDraft=String(ev.target.value||'').slice(0,4000);});
  document.addEventListener('submit',ev=>{
    if(ev.target?.matches?.('[data-wai-rubro-form]')){ev.preventDefault();waiRubroRegister(ev.target);return;}
    if(ev.target?.matches?.('[data-wai-owner-form]')){ev.preventDefault();waiOwnerRegister(ev.target);return;}
    if(ev.target?.matches?.('[data-wai-commercial-register]')){ev.preventDefault();waiCommercialRegister(ev.target);return;}
    if(ev.target?.matches?.('[data-hq-chat-form]')){ev.preventDefault();void hqChatSend(ev.target.querySelector('textarea')?.value);return;}
    if(ev.target?.matches?.('[data-ch-local-plan]')){ev.preventDefault();void saveLocalChatPlan(ev.target);return;}
    if(ev.target?.matches?.('[data-ch-hq-form]')){
      ev.preventDefault();if(!hqAllowed())return;
      const input=ev.target.querySelector('textarea');const feedback=ev.target.querySelector('[data-ch-hq-feedback]');
      hqDraft=String(input?.value||'').trim().slice(0,4000);if(!hqDraft)return;
      if(ev.submitter?.dataset?.hqAction!=='copy'){if(hqAgent==='lider')hqScope=ev.target.querySelector('#gl-hq-scope')?.value||hqScope;void hqRequest('gestlok_hq_add_task',{p_agent:hqAgent,p_instruction:hqAgent==='lider'?('Alcance: '+hqScope+'\nContexto y objetivo: '+hqDraft).slice(0,4000):hqDraft});return;}
      const agent=hqArea(hqAgent);const prompt='GESTLOK HQ · '+agent[1]+'\\nTarea: '+hqDraft+'\\nNo modificar producción ni datos de clientes sin autorización. Informar resultados y pruebas reales.';
      if(!window.navigator?.clipboard?.writeText){feedback.textContent='No se pudo acceder al portapapeles. Copiá el texto manualmente.';return;}
      window.navigator.clipboard.writeText(prompt).then(()=>{feedback.textContent='Instrucción copiada. Todavía no se ejecutó la tarea.';},()=>{feedback.textContent='No se pudo copiar. Copiá el texto manualmente.';});return;
    }
    if(!ev.target?.matches?.('[data-ch-create-business]'))return;
    ev.preventDefault();void crearEmpresa(ev.target);
  });
  document.addEventListener('click', ev => {
    const chatOpen=ev.target.closest?.('[data-hq-chat-open]');if(chatOpen){ev.preventDefault();hqOpenConversation(chatOpen.dataset.hqChatOpen,hqAgent);return;}
    const chatEnd=ev.target.closest?.('[data-hq-chat-end]');if(chatEnd){ev.preventDefault();if(hqAllowed()){hqMeetingRoom=false;api?.render();}return;}
    const retry=ev.target.closest?.('[data-hq-chat-retry]');if(retry){ev.preventDefault();void hqChatSend('',retry.dataset.hqChatRetry);return;}
    const artifact=ev.target.closest?.('[data-ch-hq-download],[data-ch-hq-piece],[data-ch-hq-issue]');if(artifact){ev.preventDefault();hqDownloadArtifact(artifact.dataset.chHqDownload||artifact.dataset.chHqPiece||artifact.dataset.chHqIssue,artifact.dataset.chHqPiece?'piece':artifact.dataset.chHqIssue?'issue':'text');return;}
    const hire=ev.target.closest?.('[data-ch-hq-hire]');if(hire){ev.preventDefault();void hqDecideHire(hire.dataset.chHqHire,hire.dataset.decision);return;}
    const hqAIStatus=ev.target.closest?.('[data-ch-hq-ai-status]');if(hqAIStatus){ev.preventDefault();if(!hqAIStatusBusy)void hqAI('status');return;}
    const auto=ev.target.closest?.('[data-ch-hq-auto]');if(auto){ev.preventDefault();if(hqAllowed()){const enabled=auto.dataset.enabled==='true';if(window.confirm(enabled?'¿Autorizar esta misión en modo autónomo? El servidor continúa con Groq gratuito aun si cerrás GESTLOK; no realiza modificaciones comerciales.':'¿Pausar las próximas tareas autónomas? Una consulta ya iniciada puede terminar.'))void hqRequest('gestlok_hq_set_auto',{p_task:auto.dataset.chHqAuto,p_enabled:enabled});}return;}
    const hqDaily=ev.target.closest?.('[data-ch-hq-daily]');if(hqDaily){ev.preventDefault();void hqSetDaily(hqDaily.dataset.enabled==='true');return;}
    const hqTeamButton=ev.target.closest?.('[data-ch-hq-team]');if(hqTeamButton){ev.preventDefault();void hqTeam(hqTeamButton.dataset.chHqTeam);return;}
    const hqAIRun=ev.target.closest?.('[data-ch-hq-ai-run]');if(hqAIRun){ev.preventDefault();void hqAI('run',hqAIRun.dataset.chHqAiRun);return;}
    const hqGit=ev.target.closest?.('[data-ch-hq-github]');if(hqGit){ev.preventDefault();void hqCheckGithub();return;}
    const hqPush=ev.target.closest?.('[data-ch-hq-push]');if(hqPush){ev.preventDefault();void hqPushToggle(hqPush.dataset.chHqPush==='on');return;}
    const hqRefresh=ev.target.closest?.('[data-ch-hq-refresh]');if(hqRefresh){ev.preventDefault();void hqRequest();return;}
    const hqClose=ev.target.closest?.('[data-ch-hq-close]');if(hqClose){ev.preventDefault();if(hqAllowed()&&['cerrada','cancelada'].includes(hqClose.dataset.status)&&!(hqTasks.some(t=>t.id===hqClose.dataset.chHqClose&&t.agent==='lider')&&hqClose.dataset.status==='cerrada'&&!hqRuns.some(r=>r.task_id===hqClose.dataset.chHqClose&&r.state==='review')))void hqRequest('gestlok_hq_close_task',{p_id:hqClose.dataset.chHqClose,p_status:hqClose.dataset.status});return;}
    const hqRoomLink=ev.target.closest?.('[data-ch-hq-room]');if(hqRoomLink){ev.preventDefault();if(hqAllowed()){hqRoom=hqRoomLink.dataset.chHqRoom==='private';hqMeetingRoom=false;api?.render();}return;}
    const leader=ev.target.closest?.('[data-ch-hq-leader]');if(leader){ev.preventDefault();if(hqAllowed()){if(hqAgent!=='lider')hqDraft='';hqAgent='lider';hqRoom=true;hqMeetingRoom=false;api?.render();}return;}
    const hq=ev.target.closest?.('[data-ch-hq-agent]');
    if(hq){ev.preventDefault();if(!hqAllowed()||!HQ_AGENTS.some(a=>a[0]===hq.dataset.chHqAgent))return;
      if(hqAgent!==hq.dataset.chHqAgent)hqDraft='';hqAgent=hq.dataset.chHqAgent;api?.render();return;}
    const localWA=ev.target.closest?.('[data-ch-local-wa]');if(localWA){ev.preventDefault();openLocalWhatsApp(localWA.dataset.chLocalWa);return;}
    const localRefresh=ev.target.closest?.('[data-ch-local-plans-refresh]');if(localRefresh){ev.preventDefault();if(tab==='locales')void loadLocalPlans();return;}
    const refreshApps=ev.target.closest?.('[data-ch-app-refresh]');
    if(refreshApps&&premiumAdmin()){ev.preventDefault();void loadMicroapps(true);return;}
    const appAdd=ev.target.closest?.('[data-ch-app-add]');
    if(appAdd&&premiumAdmin()){
      ev.preventDefault();const tenant=appAdd.dataset.chAppAdd;
      const select=document.querySelector('[data-ch-app-select="'+tenant+'"]');
      if(select?.value)void asignarMicroapp(tenant,select.value,true);return;
    }
    const appRemove=ev.target.closest?.('[data-ch-app-remove]');
    if(appRemove&&premiumAdmin()){
      ev.preventDefault();void asignarMicroapp(appRemove.dataset.chAppRemove,appRemove.dataset.app,false);return;
    }
    const collapse = ev.target.closest?.('[data-ch-collapse]');
    if (collapse && api?.isCreadora?.()) {
      ev.preventDefault();
      navCollapsed = !navCollapsed;
      try {localStorage.setItem(navPrefKey, navCollapsed ? 'yes' : 'no');} catch {}
      api.render();
      return;
    }
    const cobroBtn=ev.target.closest?.('[data-ch-cobro-link],[data-ch-cobro-req]');
    if(cobroBtn&&api?.isCreadora?.()){ev.preventDefault();void cobroAccion(cobroBtn);return;}
    const altaChat=ev.target.closest?.('[data-ch-chat-alta]');
    if(altaChat&&api?.isCreadora?.()){ev.preventDefault();void altaChatAction(altaChat.dataset.chChatAlta,altaChat.dataset.v==='si');return;}
    const commercial=ev.target.closest?.('[data-wai-commercial]');
    if(commercial){ev.preventDefault();waiCommercialAct(commercial);return;}
    const waiAction=ev.target.closest?.('[data-wai-support]');
    if(waiAction&&premiumAdmin()&&tab==='usuarios'){ev.preventDefault();void waiSupport(waiAction.dataset.waiSupport,waiAction.dataset.id||null);return;}
    if(ev.target.closest?.('[data-wai-hide-key]')&&premiumAdmin()){waiPrepared=null;api?.render?.();return;}
    const waLink=ev.target.closest?.('[data-ch-wa-link]');
    if(waLink&&premiumWAAllowed()&&tab==='habilitacion'){ev.preventDefault();void premiumWAConnect(waLink.dataset.chWaLink,'link');return;}
    const waVerify=ev.target.closest?.('[data-ch-wa-verify]');
    if(waVerify&&premiumWAAllowed()&&tab==='habilitacion'){ev.preventDefault();void premiumWAConnect(waVerify.dataset.chWaVerify,'verify');return;}
    const waPilot=ev.target.closest?.('[data-ch-wa-pilot]');
    if(waPilot&&premiumWAAllowed()&&tab==='habilitacion'){ev.preventDefault();void premiumWAPilot(waPilot.dataset.chWaPilot);return;}
    const waCancel=ev.target.closest?.('[data-ch-wa-cancel]');
    if(waCancel&&premiumWAAllowed()&&tab==='habilitacion'){ev.preventDefault();void premiumWAPilot(waCancel.dataset.chWaCancel,true);return;}
    const waRefresh=ev.target.closest?.('[data-ch-wa-refresh]');
    if(waRefresh&&premiumWAAllowed()&&tab==='habilitacion'){ev.preventDefault();void premiumWARequest();return;}
    const waState=ev.target.closest?.('[data-ch-wa-state]');
    if(waState&&premiumWAAllowed()&&tab==='habilitacion'&&!premiumWABusy){ev.preventDefault();const enable=waState.dataset.v==='si';if(window.confirm(enable?'¿Activar este número en GESTLOK WAI? No se inicia la automatización.':'¿Desactivar este número en GESTLOK WAI? Se conservan su vinculación y sus datos; no se permiten respuestas desde GESTLOK.'))void premiumWARequest({p_accion:'estado',p_id:waState.dataset.chWaState,p_habilitada:enable});return;}
    const chatOn=ev.target.closest?.('[data-ch-chat-on]');
    if(chatOn&&api?.isCreadora?.()){ev.preventDefault();void chatAdminAction(chatOn.dataset.chChatOn,null);return;}
    const chatEstado=ev.target.closest?.('[data-ch-chat-estado]');
    if(chatEstado&&api?.isCreadora?.()){ev.preventDefault();void chatAdminAction(chatEstado.dataset.chChatEstado,chatEstado.dataset.v==='si');return;}
    const dailyToggle=ev.target.closest?.('[data-ch-diario-visibility]');
    if(dailyToggle&&api?.isCreadora?.()){ev.preventDefault();void toggleDailyVisibility();return;}
    const refresh = ev.target.closest?.('[data-ch-coupons-refresh]');if(refresh && api?.isCreadora?.()){ev.preventDefault();loadCoupons();return;}
    const molino = ev.target.closest?.('[data-ch-molino]');
    if (molino && api?.isCreadora?.()) {
      ev.preventDefault(); void openMolinoTool(molino.dataset.chMolino); return;
    }
    const expandir = ev.target.closest?.('[data-ch-showroom-expand]');
    if (expandir && api?.isCreadora?.() && tab === 'chat-prueba') {
      ev.preventDefault();
      showroomExpandido = !showroomExpandido;
      document.querySelector('#hub .gl-ch-showroom')?.classList.toggle('gl-ch-showroom-expanded', showroomExpandido);
      expandir.setAttribute('aria-pressed', String(showroomExpandido));
      expandir.textContent = showroomExpandido ? 'Salir de pantalla completa' : 'Pantalla completa';
      return;
    }
    const perfil = ev.target.closest?.('[data-ch-showroom]');
    if (perfil && api?.isCreadora?.() && tab === 'chat-prueba') {
      ev.preventDefault();
      showroomPerfil = perfil.dataset.chShowroom === 'cliente' ? 'cliente' : 'local';
      document.querySelectorAll('.gl-ch-showroom [data-ch-showroom]').forEach(btn => {
        const on = btn.dataset.chShowroom === showroomPerfil;
        btn.setAttribute('aria-selected', String(on)); btn.classList.toggle('on',on);
      });
      document.querySelectorAll('.gl-ch-showroom [data-showroom-pane]').forEach(p =>
        {p.hidden=p.dataset.showroomPane!==showroomPerfil;});
      return;
    }
    const resetShowroom = ev.target.closest?.('[data-ch-showroom-reset]');
    if (resetShowroom && api?.isCreadora?.() && tab === 'chat-prueba') {
      ev.preventDefault();
      try { sessionStorage.removeItem('gestlok:chat-showroom:v1'); } catch {}
      // Solo llaves del chat ficticio «demo». No tocar sesiones, clientes
      // ni borradores de ningún local real.
      try {for(const t of ['token','cliente','datos','texto','menu'])
        localStorage.removeItem('gestlok-chat:'+t+':demo');} catch {}
      document.querySelectorAll('.gl-ch-showroom iframe').forEach(iframe => {
        try { iframe.contentWindow.location.reload(); } catch { iframe.src = iframe.getAttribute('src'); }
      });
      api.toast?.('Demostración reiniciada. No se alteraron datos reales.');
      return;
    }
    const b = ev.target.closest && ev.target.closest('[data-ch-tab]');
    if (b) { ev.preventDefault(); goTab(b.dataset.chTab); }
  });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && status === 'ready') {if(hqAllowed())void hqSync();else load();void refreshDaily(true);} });
  window.GestLokCreatorHome = Object.freeze({
    attach(ctx) { api = ctx; if(!premiumAdmin()){waiCommercialReset();waiReset();hqReset();hqAgent='desarrollo';premiumWhatsApp=null;premiumWATried=false;premiumWALocal='';premiumWADraft='';premiumWAError='';premiumWAProvider='sin_consultar';premiumWAConnections={};premiumWALink=null;premiumWAReady=false;premiumWAManualReady=false;localPlans=null;localPlansTried=false;localPlanDraft.clear();localPlanOpen.clear();} window.GestLokNfcQr?.attach?.(ctx); window.GestLokContactoWeb?.attach?.(ctx); const s = store.get(); tab = validTab(s) ? s : 'inicio'; if(s==='hq')store.set('inicio'); if(premiumAdmin()&&String(window.location?.search||'').includes('admin_locales=1')&&new URLSearchParams(window.location.search).get('admin_locales')==='1'){tab='locales';store.set(tab);const url=new URL(window.location.href);url.searchParams.delete('admin_locales');window.history.replaceState(window.history.state,'',url.href);} },
    mode, view, refresh: load, tab: () => tab, setTab: goTab,
    dailyVisible, refreshDaily, dailySettingsView
  });
})();


