/* GESTLOK Chat · panel / Central de mensajes (dueño, gerente y creadora).
 * Componente montable: página propia (/chat/panel/) o integrado en GESTLOK (Central de mensajes de cada local),
 * dentro de un shadow DOM para que sus estilos no se mezclen. Usa la misma sesión de GESTLOK.
 * Cada acción la autoriza la base: acá solo se muestra lo que el servidor devuelve según el nivel
 * (configurar, gestionar o ver). Nunca innerHTML con datos. Modo demostración sin red: ?demo=1.
 */
(function () {
  'use strict';
  const CFG = window.GESTLOK_CHAT_CONFIG || {
    url: 'https://vgsepaaewbctjsjcpeta.supabase.co',
    key: (window.SPM_CONFIG && window.SPM_CONFIG.key) || ''};
  const VERSION_CSS = '20261130qa1';
  const WAI_VERSION_CSS = '20261130qa1';
  const el = (tag, props = {}, ...hijos) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'class') n.className = v; else if (k === 'text') n.textContent = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else n.setAttribute(k, v === true ? '' : v);
    }
    for (const h of hijos.flat()) if (h !== null && h !== undefined && h !== false) n.append(h instanceof Node ? h : document.createTextNode(String(h)));
    return n;
  };
  // replaceChildren sin «null» sueltos (se ignoran los hijos vacíos).
  const poner = (nodo, ...hijos) => nodo.replaceChildren(...hijos.flat().filter(h => h !== null && h !== undefined && h !== false));
  const pesos = n => '$ ' + String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const hora = t => { try { return new Date(t).toLocaleString('es-AR', {day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit'}); } catch { return ''; } };
  const PAGOS = {efectivo: 'Efectivo', transferencia: 'Transferencia', mercado_pago: 'Mercado Pago', debito: 'Débito', credito: 'Crédito'};
  const ESTADOS = {pendiente: 'Pendiente de confirmación', confirmado: 'En preparación', terminado: 'Terminado', rechazado: 'Rechazado', cancelado: 'Cancelado por el cliente'};
  let motor = null; // plantillas de mensajes compartidas con el chat
  import('/chat/motor.js?v=20261227-wai-web-menu').then(m => { motor = m; }).catch(() => {});

  /**
   * Monta el panel en «destino».
   * @param {HTMLElement} destino
   * @param {{sb?:object, local?:string, embebido?:boolean, demo?:boolean, alCambiarPendientes?:Function}} op
   */
  function montar(destino, op = {}) {
  const DEMO = !!op.demo;
  const SHOWROOM = DEMO && window.GestLokChatShowroom?.enabled ? window.GestLokChatShowroom : null;
  const EMBED = !!op.embebido;
  const WEB = !DEMO&&!EMBED&&op.web===true;
  const LOCAL = String(op.local || '').toLowerCase();
  const WAI_SLUG = !DEMO && EMBED && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(op.waiSlug||'') ? op.waiSlug : '';
  const WAI_SECTION = WAI_SLUG && ['ajustes','mensajes','carta'].includes(op.waiSection) ? op.waiSection : '';
  const ADMIN_CONFIG = !DEMO && !EMBED && /^[0-9a-f-]{36}$/i.test(new URLSearchParams(location.search).get('configurar')||'') ? new URLSearchParams(location.search).get('configurar') : '';
  const raiz = EMBED ? (destino.shadowRoot || destino.attachShadow({mode: 'open'})) : destino;
  const GRUPOS_PANEL = [
    ...(WEB?[{id:'charlas',titulo:'Conversaciones',items:[['charlas','Conversaciones']]}]:[]),
    {id:'pedidos', titulo:'Pedidos', items:[['pedidos','Tarjetas de pedidos'],['whatsapp','WAI (WhatsApp)'],['reporte','Historial diario'],['stock','Stock'],['clientes','Clientes']]},
    {id:'ajustes', titulo:'Configuración', items:[['ajustes','Datos del local'],['carta','Carta y precios'],['mensajes','Bot y mensajes'],['excluidos','Números excluidos'],['cuenta','Mi cuenta']]},
    {id:'soporte', titulo:'Reclamos', items:[['soporte','Reclamos']]}
  ];
  const grupoDe = pestana => GRUPOS_PANEL.find(g=>g.items.some(([id])=>id===pestana));
  const marco = el('div', {class: 'panel' + (EMBED ? ' embebido' : ''), id: 'panel', 'aria-busy': 'true'},
    el('header', {class: 'tope'},
      el('a', {class: 'volver', href: DEMO ? '#' : '/',
        onclick: DEMO ? e => e.preventDefault() : undefined,
        'aria-label': DEMO ? 'Demostración de GESTLOK Chat' : 'Volver a GESTLOK', text: '‹'}),
      el('img', {class: 'tope-marca', src: '/chat/gestlok-monograma.svg', alt: '', width: 29, height: 32, 'aria-hidden': 'true'}),
      el('div', {class: 'tope-texto'}, el('h1', {text: WAI_SLUG ? 'Configuración WAI' : 'WAI Web'}), el('p', {id: 'empresa', text: 'Cargando…'})),
      (!EMBED&&!DEMO?el('button',{type:'button',class:'boton',id:'panel-logout',hidden:true,onclick:async()=>{await sb?.auth.signOut({scope:'local'});location.reload();},text:'Cerrar sesión'}):null),
      el('label', {class: 'oculto', for: 'sucursal', text: 'Sucursal'}), el('select', {id: 'sucursal', hidden: true})),
    el('div', {class:'navegacion-panel', id:'navegacion-panel', hidden:true},
      el('nav', {class:'pestanas', id:'pestanas', role:'tablist', 'aria-label':'Secciones principales'},
        GRUPOS_PANEL.map(({id, titulo}) => el('button',{role:'tab',type:'button','data-grupo':id,'aria-selected':String(id==='pedidos')},titulo,
          id==='pedidos' ? el('span',{class:'globo',id:'globo',hidden:true}) :
          id==='soporte' ? el('span',{class:'globo',id:'globo-soporte',hidden:true}) : null))),
      el('nav',{class:'subpestanas',id:'subpestanas','aria-label':'Herramientas de la sección'} ,
        GRUPOS_PANEL.flatMap(g=>g.items.map(([id,titulo])=>el('button',{type:'button','data-p':id,'aria-pressed':'false',text:titulo}))))),
    EMBED ? null : el('aside', {id:'comandas-resumen', class:'comandas-resumen sin-comandas', hidden:!DEMO, role:'status', 'aria-live':'polite'},
      el('strong',{text:'Comandas activas'}),
      el('span',{id:'comandas-pendientes',text:'Por confirmar: 0'}),
      el('span',{id:'comandas-preparacion',text:'En preparación: 0'}),
      el('button',{type:'button',class:'boton',id:'activar-sonido-panel',text:'Activar sonido',onclick:()=>habilitarSonidoPanel()})),
    el('main', {id: 'contenido', class: 'contenido', tabindex: '-1'}),
    el('div', {class: 'aviso', id: 'aviso', role: 'status', 'aria-live': 'polite', hidden: true}));
  raiz.replaceChildren(...[EMBED ? el('link', {rel: 'stylesheet', href: '/chat/panel/panel.css?v=' + (WAI_SLUG?WAI_VERSION_CSS:VERSION_CSS)}) : null, marco].filter(Boolean));
  const $ = id => raiz.querySelector('#' + id);
  const S = {sucursales: [], suc: null, pestana: WEB?'charlas':'pedidos', filtro: 'pendiente', sondeo: 0,
    pendientesVistos: null, reclamosVistos: null, reporteDias:30, ocupado: false};
  let timerComandas=0, ultimoAvisoComandas=0, avisablesAnteriores=null;
  let audioStandalone=null, sonidoStandalone=false;
  function sonarStandalone() {
    if(EMBED||document.hidden||!sonidoStandalone||audioStandalone?.state!=='running')return false;
    try{
      [0,.19,.38].forEach((delay,i)=>{
        const t=audioStandalone.currentTime+delay,o=audioStandalone.createOscillator(),g=audioStandalone.createGain();
        o.type='sine';o.frequency.value=i===1?1100:880;
        g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(.23,t+.04);
        g.gain.exponentialRampToValueAtTime(.0001,t+.17);
        o.connect(g);g.connect(audioStandalone.destination);
        o.onended=()=>{o.disconnect();g.disconnect();};o.start(t);o.stop(t+.18);
      });
      return true;
    }catch{return false;}
  }
  async function habilitarSonidoPanel() {
    const b=$('activar-sonido-panel');
    try{
      const C=window.AudioContext||window.webkitAudioContext;
      if(!C)throw new Error('Este navegador no admite sonido del chat.');
      audioStandalone ||= new C();
      await audioStandalone.resume();
      sonidoStandalone=audioStandalone.state==='running';
      if(!sonidoStandalone)throw new Error('El navegador bloqueó el sonido.');
      sonarStandalone();
      if(b)b.textContent='Sonido activado';
    }catch(e){sonidoStandalone=false;if(b)b.textContent='Reintentar sonido';aviso(e.message,true);}
  }
  function pintarComandas(s) {
    if(EMBED)return;
    const resumen=$('comandas-resumen');if(!resumen||!s)return;
    const pend=Math.max(0,Number(s.pendientes)||0),prep=Math.max(0,Number(s.en_preparacion)||0);
    const activas=pend+prep;
    resumen.classList.toggle('sin-comandas',activas===0);
    const titulo=resumen.querySelector('strong');
    if(titulo)titulo.textContent=activas?'Comandas activas':'Sin comandas activas';
    const p=$('comandas-pendientes'),c=$('comandas-preparacion');
    if(p.textContent!=='Por confirmar: '+pend)p.textContent='Por confirmar: '+pend;
    if(c.textContent!=='En preparación: '+prep)c.textContent='En preparación: '+prep;
    S.suc.pendientes=pend;S.suc.en_preparacion=prep;
  }
  async function revisarComandas() {
    if(ADMIN_CONFIG||EMBED||DEMO||WEB||document.hidden||!marco.isConnected||!S.suc)return;
    const sucursal=S.suc.id;
    try{
      const data=await rpc('panel_inicio');
      if(!S.suc||S.suc.id!==sucursal||!marco.isConnected)return;
      const suc=(data.sucursales||[]).find(s=>s.id===sucursal);
      if(!suc)return;
      pintarComandas(suc);
      const activas=Math.max(0,Number(suc.pendientes_avisables??suc.pendientes)||0);
      const preparando=Math.max(0,Number(suc.en_preparacion)||0);
      if(avisablesAnteriores!==null&&activas>avisablesAnteriores){
        ultimoAvisoComandas=Date.now();aviso('Llegó una comanda nueva por confirmar');sonarStandalone();
      }
      avisablesAnteriores=activas;
      if(!activas&&!preparando){ultimoAvisoComandas=0;return;}
      if(!ultimoAvisoComandas){ultimoAvisoComandas=Date.now();return;}
      const cada=activas?120000:300000;
      if(Date.now()-ultimoAvisoComandas>=cada){
        ultimoAvisoComandas=Date.now();
        aviso(activas?activas+' comanda(s) pendientes de confirmación':preparando+' comanda(s) en preparación');
        sonarStandalone();
      }
    }catch{/* conservar el último estado hasta recuperar la conexión */}
  }
  let sb = op.sb || null;
  if (!DEMO && !sb) {
    try { sb = window.supabase.createClient(CFG.url, CFG.key, {auth: {persistSession: true, autoRefreshToken: true, detectSessionInUrl: !EMBED}}); }
    catch { /* se informa abajo */ }
  }
  function avisarAnfitrion(pendientes) {
    try { op.alCambiarPendientes?.(S.suc?.local_id, pendientes); } catch { /* nada */ }
  }
  async function rpc(fn, args) {
    if (DEMO) return demoRpc(fn, args || {});
    let r;
    try { r = await sb.rpc('gestlok_chat_' + fn, args || {}); } catch { throw new Error('Sin conexión. Revisá internet y probá de nuevo.'); }
    if (r.error) {
      const m = r.error.message || '';
      if (r.error.code === '23514') {
        throw new Error('No se pudo guardar: revisá los medios de pago, el costo de envío y el pedido mínimo. Si quitaste un medio de pago, volvé a intentar.');
      }
      if (r.error.code === '42501') throw new Error(m.includes('permiso') ? m : 'No tenés permiso para esta acción.');
      if (['P0001', '22023', '40001', 'P0002'].includes(r.error.code)) throw new Error(m);
      throw new Error('No se pudo completar. Probá de nuevo.');
    }
    return r.data;
  }
  let avisoT = 0;
  function aviso(texto, error) {
    const a = $('aviso'); a.textContent = texto; a.className = 'aviso' + (error ? ' error' : ''); a.hidden = false;
    clearTimeout(avisoT); avisoT = setTimeout(() => { a.hidden = true; }, error ? 6000 : 3000);
  }
  const contenido = $('contenido');
  const nivel = () => S.suc?.nivel;
  const puede = min => min === 'ver' ? !!nivel() : min === 'gestionar' ? ['gestionar', 'configurar'].includes(nivel()) : nivel() === 'configurar';

  // ------------------------------------------------------------------------------------------- inicio
  function fijo(titulo, texto, enlace) {
    $('panel').setAttribute('aria-busy', 'false');
    contenido.replaceChildren(el('div', {class: 'vacio'}, el('h2', {text: titulo}), el('p', {text: texto}),
      enlace ? el('a', {class: 'boton principal', href: enlace[1], text: enlace[0]}) : null));
  }
  async function iniciar() {
    if (!DEMO && !sb) return fijo('No se pudo iniciar', 'Recargá la página.');
    if (!DEMO) {
      const {data} = await sb.auth.getSession();
      if (!data?.session) {
        if(!EMBED&&window.GestlokLocalAccess){
          $('empresa').textContent='Acceso de local';
          $('panel').setAttribute('aria-busy','false');
          contenido.replaceChildren(el('section',{class:'bloque'},el('h2',{text:'Ingresá a GESTLOK Chat'}),
            window.GestlokLocalAccess.loginForm(sb,{plan:'chat',onSignedIn:()=>location.reload()})));
          return;
        }
        return fijo('Entrá a GESTLOK', 'Iniciá sesión con tu usuario y contraseña.', ['Ir a GESTLOK', '/login/']);
      }
      if($('panel-logout'))$('panel-logout').hidden=false;
      if(!EMBED&&window.GestlokLocalAccess&&await window.GestlokLocalAccess.redirectManaged(sb,'chat'))return;
    }
    if (WAI_SLUG) {
      try {
        const r=await rpc('wai_portal_inicio',{p_slug:WAI_SLUG});
        const a=(r?.locales||[]).find(s=>s.slug===WAI_SLUG);
        if(!a||!['gestionar','configurar'].includes(a.nivel))throw Error('Tu cuenta no tiene acceso a este local.');
        if(r?.administradora!==true&&a.edicion_local!==true)throw Error('Configuración exclusiva de administración.');
        S.suc=a; S.sucursales=[a]; S.pestana=WAI_SECTION||'ajustes';
        $('empresa').textContent=[a.empresa,a.nombre].filter(Boolean).join(' · ');
        $('panel').setAttribute('aria-busy','false'); $('navegacion-panel').hidden=!!WAI_SECTION; if(WAI_SECTION)marco.querySelector('.tope').hidden=true; mostrar();return;
      }catch(e){return fijo('Sin acceso a la configuración',e.message);}
    }
    if (ADMIN_CONFIG) {
      try {
        const a=await rpc('panel_config',{p_sucursal:ADMIN_CONFIG});
        if(!a.administradora_chat)throw Error('Configuración administrativa exclusiva de la creadora.');
        S.suc={id:ADMIN_CONFIG,nivel:a.nivel,nombre:a.nombre,slug:a.slug}; S.pestana=new URLSearchParams(location.search).get('seccion')==='excluidos'?'excluidos':'ajustes';
        $('empresa').textContent=[a.empresa,a.nombre].filter(Boolean).join(' · ');
        $('panel').setAttribute('aria-busy','false'); $('comandas-resumen')?.remove();
        $('navegacion-panel').hidden=false; mostrar(); return;
      }catch(e){return fijo('Sin acceso a la configuración',e.message,['Ir a GESTLOK','/']);}
    }
    let r;
    try { r = await rpc('panel_inicio'); } catch (e) { return fijo('No pudimos abrir el panel', e.message); }
    if (!r.habilitado) return fijo('GESTLOK Chat no está activo', 'GESTLOK Chat no está habilitado para la empresa que tenés elegida en GESTLOK. Si tenés varias empresas, elegí la correcta en GESTLOK y volvé.', ['Ir a GESTLOK', '/']);
    if (!r.sucursales.length) return fijo('Sin sucursales para vos', 'Tu usuario no tiene sucursales con GESTLOK Chat. Pedile acceso al dueño.');
    S.sucursales = r.sucursales;
    if($('comandas-resumen'))$('comandas-resumen').hidden=false;
    $('empresa').textContent = r.empresa;
    const sel = $('sucursal');
    sel.replaceChildren(...r.sucursales.map(s => el('option', {value: s.id,
      text: s.nombre + ((s.pendientes || s.reclamos) ? ' (' + ((s.pendientes||0)+(s.reclamos||0)) + ')' : '')})));
    const sucursalPref = DEMO ? 'gestlok-chat-panel:sucursal-demo' : 'gestlok-chat-panel:sucursal';
    let guardada = null; try { guardada = localStorage.getItem(sucursalPref); } catch { /* sin almacenamiento */ }
    S.suc = (LOCAL && r.sucursales.find(s => s.local_id === LOCAL)) || r.sucursales.find(s => s.id === guardada) || r.sucursales[0];
    if (!DEMO&&LOCAL && S.suc.local_id !== LOCAL) return fijo('Sin acceso a esta sucursal', 'Tu usuario no tiene la Central de mensajes de este local.');
    sel.value = S.suc.id; sel.hidden = r.sucursales.length < 2 || ((EMBED||WEB) && !!LOCAL);
    sel.onchange = () => {
      S.suc = S.sucursales.find(s => s.id === sel.value); S.pendientesVistos = null;
      avisablesAnteriores=null;ultimoAvisoComandas=0;
      try { localStorage.setItem(sucursalPref, S.suc.id); } catch { /* nada */ }
      mostrar();pintarComandas(S.suc);void revisarComandas();
    };
    $('navegacion-panel').hidden = false;
    $('panel').setAttribute('aria-busy', 'false');
    mostrar();pintarComandas(S.suc);
    if(!EMBED&&!DEMO&&!WEB){
      clearInterval(timerComandas);
      timerComandas=setInterval(revisarComandas,15000);
    }
  }
  function seccionPermitida(pestana) {
    if (WAI_SECTION) return pestana===WAI_SECTION && (pestana!=='carta'||puede('configurar'));
    if (WAI_SLUG) return ['ajustes','carta','mensajes','excluidos'].includes(pestana)&&(pestana!=='excluidos'||puede('configurar'));
    if (ADMIN_CONFIG) return ['ajustes','carta','mensajes','excluidos'].includes(pestana)&&puede('configurar');
    if (pestana==='excluidos') return puede('configurar')&&!DEMO;
    if (pestana==='cuenta') return !DEMO&&puede('gestionar')&&!!window.GestlokLocalAccess;
    if (pestana==='whatsapp') return !WEB&&puede('gestionar')&&!DEMO;
    if (['charlas','soporte','clientes'].includes(pestana)) return puede('gestionar');
    if (['ajustes','mensajes'].includes(pestana)) return puede('ver');
    return !!grupoDe(pestana);
  }
  $('pestanas').addEventListener('click', e => {
    const b=e.target.closest('[data-grupo]'); if(!b)return;
    const g=GRUPOS_PANEL.find(g=>g.id===b.dataset.grupo);
    if(g && seccionPermitida(g.id)){S.pestana=g.id;mostrar();}
  });
  $('subpestanas').addEventListener('click',e=>{
    const b=e.target.closest('[data-p]');if(!b||!seccionPermitida(b.dataset.p))return;
    S.pestana=b.dataset.p;mostrar();
  });
  function mostrar() {
    if(!seccionPermitida(S.pestana)) S.pestana=ADMIN_CONFIG||WAI_SLUG?'ajustes':WEB&&puede('gestionar')?'charlas':'pedidos';
    const grupo=grupoDe(S.pestana);
    for(const b of $('pestanas').querySelectorAll('[data-grupo]')){
      b.hidden=!seccionPermitida(b.dataset.grupo);
      b.setAttribute('aria-selected',String(b.dataset.grupo===grupo?.id));
    }
    let visibles=0;
    for(const b of $('subpestanas').querySelectorAll('[data-p]')){
      b.hidden=grupoDe(b.dataset.p)?.id!==grupo?.id||!seccionPermitida(b.dataset.p);
      if(!b.hidden)visibles++;
      b.setAttribute('aria-pressed',String(b.dataset.p===S.pestana));
    }
    $('subpestanas').hidden=visibles<=1;
    clearTimeout(S.sondeo);
    const avisoSoporte = $('globo-soporte');
    if (avisoSoporte) { avisoSoporte.textContent = String(S.suc?.reclamos || 0);
      avisoSoporte.hidden = !(S.suc?.reclamos > 0); }
    ({pedidos: verPedidos, soporte: verSoporte, reporte:verReporte, stock: verStock, carta: verCarta,
      whatsapp:verWhatsApp, excluidos:verExcluidos,mensajes: verMensajes, ajustes: verAjustes, cuenta:verCuenta, charlas: verCharlas,clientes:verClientes})[S.pestana]();
  }

  function verCuenta(){
    const host=el('section',{class:'bloque gl-local-contact'});contenido.replaceChildren(host);
    void window.GestlokLocalAccess.renderContact(host,sb,S.suc.id);
  }
  // ------------------------------------------------------------------------------------------- pedidos
  function waiLocalView(sucursal,active){
    const box=el('section',{class:'bloque'},el('h2',{text:'Recuperar conexión de WhatsApp'}),el('p',{class:'nota',text:'Solo los números autorizados de esta sucursal. Intentá recuperar la sesión; si WhatsApp pide autorización, escaneá el QR desde el celular del local. No activa envíos.'}));
    const list=el('div'),status=el('p',{role:'status',class:'nota',text:'Consultando conexión…'}),refresh=el('button',{class:'boton',type:'button',text:'Actualizar señal'});
    box.append(status,refresh,list);
    const labels={pausado:'⚪ Pausado',sin_conector:'⚪ Conector pendiente de instalación',sin_senal:'🔴 Sin señal del conector',conectado:'🟢 Sesión conectada',reconectando:'🟡 Recuperando sesión',qr:'🟡 Escanear QR',qr_vencido:'🟡 QR vencido',desconectado:'🔴 Sesión desconectada'};
    let busy=false;
    async function load(accion='listar',id=null){
      if(!active()||busy)return;
      busy=true;refresh.disabled=true;
      list.querySelectorAll('button').forEach(b=>b.disabled=true);
      try{
        const rows=await rpc('wai_conexiones',{p_sucursal:sucursal,p_accion:accion,p_id:id});
        if(!active())return;
        if(!Array.isArray(rows))throw Error();
        status.textContent='Última consulta: '+new Date().toLocaleTimeString('es-AR')+' · conexión no equivale a IA activa.';
        poner(list,...(rows.length?rows.map(r=>{
          const card=el('article',{class:'wa-bandeja-card'},el('h3',{text:r.numero}),el('p',{text:labels[r.estado]||'Sin estado comprobado'}),el('small',{text:'Última señal: '+(r.senal_at?hora(r.senal_at):'Nunca')}));
          if(r.estado==='qr'&&typeof r.qr==='string'&&r.qr.length<=2048&&Date.parse(r.qr_vence)>Date.now()){
            try{const q=window.qrcode(0,'M');q.addData(r.qr);q.make();card.append(el('img',{src:q.createDataURL(5,4),alt:'QR privado de vinculación del local',width:'220',style:'max-width:100%;height:auto'}),el('p',{class:'nota',text:'Vence: '+new Date(r.qr_vence).toLocaleTimeString('es-AR')}));}catch{/* No QR ficticio */}
          }
          if(r.habilitada&&r.preparada&&['desconectado','qr','qr_vencido'].includes(r.estado)){
            for(const [a,label] of [['reconectar','Restablecer señal'],['qr','Generar nuevo QR']]){
              card.append(el('button',{type:'button',class:'boton',text:label,onclick:()=>void load(a,r.id)}));
            }
          }
          if(r.estado==='sin_senal'||r.estado==='sin_conector')card.append(el('p',{class:'nota',text:'Avisale a soporte GESTLOK. El conector necesita estar en línea.'}));
          return card;
        }):[el('p',{class:'nota',text:'No hay números WAI registrados en este local.'})]));
      }catch(e){if(active()){status.textContent=e.message||'No se pudo comprobar la conexión.';poner(list);}}
      finally{busy=false;if(active())refresh.disabled=false;}
    }
    refresh.onclick=()=>void load();
    // Se comparte el sondeo de la bandeja; no hay un intervalo que quede activo al cambiar de local.
    return {box,load:()=>{if(!document.hidden)void load();}};
  }
  async function verWhatsApp(){
    if(DEMO||!puede('gestionar'))return;
    const id=S.suc.id, box=el('section',{class:'bloque wa-bandeja'});
    const status=el('p',{class:'nota',role:'status',text:'Consultando autorización…'});
    const list=el('div',{class:'wa-bandeja-lista'});
    const refresh=el('button',{type:'button',class:'boton',text:'Actualizar'});
    box.append(el('h2',{text:'GESTLOK WAI · Bandeja de WhatsApp'}),el('a',{href:'/chat/wai/?local='+encodeURIComponent(S.suc.slug),class:'boton principal',text:'Abrir espacio WAI del local'}),el('p',{class:'nota',text:'El cliente escribe desde WhatsApp y el gerente responde desde GESTLOK Chat. Prueba controlada: solo el teléfono autorizado por la administradora y una respuesta por prueba. No se crean pedidos ni responde la IA.'}),status,refresh,list);
    contenido.replaceChildren(box);
    const active=()=>marco.isConnected&&box.isConnected&&S.suc?.id===id&&S.pestana==='whatsapp';
    const support=waiLocalView(id,active);box.prepend(support.box);
    let busy=false, sending=false, lastKey='', ready=false;
    const drafts=new Map(),locked=new Set();
    const labels={procesando:'Envío reservado · no repetir',aceptada:'Aceptado por WhatsApp · entrega aún no confirmada',bloqueada:'Envío bloqueado',error:'Proveedor rechazó el envío',incierta:'Resultado incierto · no repetir'};
    function draw(rows){
      list.replaceChildren(...(rows.length?rows.map(row=>{
        const card=el('article',{class:'wa-bandeja-card'},el('h3',{text:'Cliente '+row.cliente}),el('p',{class:'nota',text:'Número del comercio: '+row.numero+' · Vence '+new Date(row.vence_at).toLocaleTimeString('es-AR')}));
        if(!row.recibido_at){card.append(el('p',{class:'nota',text:'Esperando el mensaje del teléfono de prueba.'}));return card;}
        card.append(el('div',{class:'wa-bubble in'},el('small',{text:'Cliente · WhatsApp'}),el('p',{text:row.texto||''})));
        if(row.respuesta_estado){card.append(el('div',{class:'wa-bubble out'},el('small',{text:labels[row.estado]||labels[row.respuesta_estado]||'Respuesta'}),el('p',{text:row.respuesta||''})));return card;}
        if(row.estado){card.append(el('div',{class:'wa-bubble out'},el('small',{text:labels[row.estado]||'Respuesta'}),el('p',{text:row.respuesta||''})));return card;}
        const text=el('textarea',{rows:'3',maxlength:'1000',placeholder:'Escribí tu respuesta…','aria-label':'Respuesta de WhatsApp'});
        text.value=drafts.get(row.id)||'';text.oninput=()=>drafts.set(row.id,text.value);
        const button=el('button',{type:'button',class:'boton principal ancho',text:'Enviar por WhatsApp',disabled:!ready||!row.puede_responder||locked.has(row.id)});
        text.disabled=button.disabled;
        button.onclick=async()=>{
          if(sending||!active()||!ready||locked.has(row.id)||!text.value.trim())return;
          if(!confirm('¿Enviar esta única respuesta al teléfono de prueba por WhatsApp?'))return;
          sending=true;locked.add(row.id);button.disabled=true;text.disabled=true;status.textContent='Enviando una única respuesta…';
          try{
            const {data,error}=await sb.functions.invoke('gestlok-ycloud-inbox',{body:{action:'reply',sucursal:id,id:row.id,text:text.value.trim()}});
            if(error||!data?.status)throw Error('Resultado sin confirmar.');
            aviso(labels[data.status]||'Respuesta procesada',data.status!=='aceptada');
          }catch{aviso('No se pudo confirmar el resultado. No repitas el envío.',true);}
          finally{sending=false;lastKey='';if(active())void load();}
        };
        card.append(text,button);return card;
      }):[el('p',{class:'nota',text:'No hay pruebas vigentes. La administradora debe autorizar un número comprobado en Habilitación.'})]));
    }
    async function load(){
      if(!active()||busy||sending)return;
      busy=true;support.load();
      try{
        const r=await rpc('panel_whatsapp_bandeja',{p_sucursal:id});
        if(!active())return;
        if(!Array.isArray(r?.pilotos))throw Error('No se pudo consultar la bandeja.');
        const check=await sb.functions.invoke('gestlok-ycloud-inbox',{body:{action:'status',sucursal:id}});
        if(!active())return;
        ready=!check.error&&check.data?.ready===true;
        status.textContent=ready?'Canal de prueba disponible · una única respuesta manual.':'Vinculación oficial o canal de prueba pendiente. No se pueden enviar mensajes todavía.';
        const key=JSON.stringify([ready,r.pilotos,Array.from(locked)]);
        if(lastKey!==key){draw(r.pilotos);lastKey=key;}
      }catch(e){if(active()){ready=false;status.textContent='No se pudo comprobar la conexión y los permisos. Envíos bloqueados.';for(const b of list.querySelectorAll('button,textarea'))b.disabled=true;lastKey='';}}
      finally{busy=false;if(active()){clearTimeout(S.sondeo);S.sondeo=setTimeout(()=>{if(active()){if(document.hidden){S.sondeo=setTimeout(load,15000);}else void load();}},10000);}}
    }
    refresh.onclick=()=>void load();await load();
  }

  async function verPedidos() {
    const filtros = [['pendiente', 'Por confirmar'], ['confirmado', 'En preparación'], ['terminado', 'Terminados'], ['rechazado', 'Rechazados'], ['cancelado', 'Cancelados'], ['todos', 'Todos']];
    const cabeza = el('div', {class: 'filtros', role: 'toolbar', 'aria-label': 'Filtrar pedidos'}, filtros.map(([v, t]) =>
      el('button', {type: 'button', class: 'chip filtro-estado '+v, 'aria-pressed': String(S.filtro === v), text: t, onclick: () => { S.filtro = v; verPedidos(); }})));
    const lista = el('div', {class: 'tarjetas'}, el('p', {class: 'nota', text: 'Cargando pedidos…'}));
    contenido.replaceChildren(el('div',{class:'pedidos-titulo'},el('h2',{text:'Pedidos'}),el('p',{class:'nota',text:'Cada tarjeta indica el estado. Los pedidos nuevos requieren la confirmación del gerente.'})), cabeza, lista);
    await cargarPedidos(lista);
  }
  async function cargarPedidos(lista) {
    const sucursal = S.suc.id, filtro = S.filtro;
    let r;
    try { r = await rpc('panel_pedidos', {p_sucursal: S.suc.id, p_estado: S.filtro, p_limite: 60}); }
    catch (e) { lista.replaceChildren(el('p', {class: 'error', text: e.message})); return programar(lista); }
    if (S.suc.id !== sucursal || S.filtro !== filtro || !lista.isConnected) return;
    const pend = r.pedidos.filter(p => p.estado === 'pendiente').length;
    if (S.filtro === 'pendiente') {
      $('globo').textContent = String(pend); $('globo').hidden = !pend;
      if (!EMBED) document.title = (pend ? '(' + pend + ') ' : '') + 'WAI Web · Panel';
      avisarAnfitrion(pend);
      if (S.pendientesVistos !== null && pend > S.pendientesVistos) {
        aviso('Llegó un pedido nuevo');
        try { navigator.vibrate?.([120, 80, 120]); } catch { /* nada */ }
      }
      S.pendientesVistos = pend;
    }
    lista.replaceChildren(...(r.pedidos.length ? r.pedidos.map(tarjetaPedido)
      : [el('p', {class: 'nota', text: S.filtro === 'pendiente' ? 'No hay pedidos pendientes de confirmación.' : 'No hay pedidos para mostrar.'})]));
    programar(lista);
  }
  function programar(lista) {
    clearTimeout(S.sondeo);
    if (S.pestana !== 'pedidos') return;
    S.sondeo = setTimeout(() => {
      if (!marco.isConnected) return; // la sección ya no está en pantalla
      if (document.hidden || S.ocupado || lista.contains(marco.activeElement || document.activeElement)) return programar(lista);
      cargarPedidos(lista);
    }, 15000);
  }
  function tarjetaPedido(p) {
    const tel = String(p.cliente_telefono || '');
    const acciones = el('div', {class: 'acciones'});
    const programadoFuturo=p.estado==='pendiente' && p.programado_para &&
      new Date(p.programado_para).getTime()>Date.now();
    const esperaMin=p.estado==='pendiente' && !programadoFuturo
      ? Math.max(0,Math.floor((Date.now()-new Date(p.creado_at).getTime())/60000)) : 0;
    if (['pendiente', 'confirmado'].includes(p.estado) && puede('gestionar')) {
      const motivo = el('input', {type: 'text', maxlength: '300', placeholder: 'Motivo para el cliente (ej.: sin stock)', 'aria-label': 'Motivo del rechazo'});
      const caja = el('div', {class: 'rechazo', hidden: true}, motivo,
        el('button', {type: 'button', class: 'boton peligro', text: 'Rechazar pedido', onclick: () => decidir(p, 'rechazado', motivo.value)}));
      acciones.append(
        el('button', {type: 'button', class: 'boton principal',
          disabled:!!programadoFuturo,
          text: programadoFuturo?'Disponible al abrir el local':p.estado === 'pendiente' ? 'Confirmar y pasar a preparación' : p.entrega === 'envio' ? 'Pedido enviado' : 'Listo para retirar',
          onclick: () => decidir(p, p.estado === 'pendiente' ? 'confirmado' : 'terminado', '')}),
        el('button', {type: 'button', class: 'boton', text: 'Rechazar…', onclick: () => { caja.hidden = !caja.hidden; if (!caja.hidden) motivo.focus(); }}),
        caja);
    }
    if (p.conversacion_id && puede('gestionar')) {
      acciones.prepend(el('button',{type:'button',class:'boton',text:'Abrir chat del cliente',
        onclick:()=>abrirCharla({id:p.conversacion_id,creada_at:p.creado_at})}));
    }
    return el('article', {class: 'tarjeta ' + p.estado},
      el('header', {}, el('strong', {text: p.codigo}), el('span', {class: 'estado ' + p.estado, text: ESTADOS[p.estado] || p.estado}), el('small', {text: hora(p.creado_at)})),
      el('p', {class: 'cliente'}, el('b', {text: p.cliente_nombre}), ' · ',
        el('a', {href: 'tel:+' + (tel.length === 10 ? '54' + tel : tel), text: tel})),
      Number(p.cliente_pedidos)>=2
        ? el('p',{class:'nota-cliente',text:'Cliente frecuente · '+p.cliente_pedidos+' pedidos en esta sucursal'}) : null,
      esperaMin>=2 ? el('p',{class:'alerta-demora',role:'status',
        text:(esperaMin>=5?'ATENCIÓN PRIORITARIA':'PEDIDO SIN CONFIRMAR')+' · '+esperaMin+' minutos esperando revisión'}) : null,
      programadoFuturo?el('p',{class:'nota-cliente',text:'PEDIDO PROGRAMADO · Próxima apertura '+
        new Date(p.programado_para).toLocaleString('es-AR',{timeZone:'America/Argentina/Buenos_Aires',weekday:'long',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'})+
        '. El gerente debe confirmar al comenzar el turno.'}):null,
      el('p', {class: 'entrega', text: (p.entrega === 'envio' ? 'Envío a ' + p.direccion : 'Retira en el local') +
        ' · ' + (PAGOS[p.medio_pago] || p.medio_pago) + (p.horario ? ' · Para: ' + p.horario : '')}),
      el('ul', {class: 'items'}, (p.items || []).map(i => el('li', {},
        el('span', {text: i.cantidad + ' × ' + i.nombre + ((i.opciones || []).length ? ' (' + i.opciones.map(o => o.valores.join(', ')).join(' · ') + ')' : '') + (i.nota ? ' — ' + i.nota : '')}),
        el('span', {text: pesos(i.importe)})))),
      p.estado === 'terminado' ? el('p', {class:'nota-cliente', text: p.recibido_at
        ? 'CLIENTE CONFIRMÓ RECEPCIÓN · ' + new Date(p.recibido_at).toLocaleString('es-AR', {timeZone:'America/Argentina/Buenos_Aires',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'})
        : 'Esperando confirmación de recepción del cliente'}) : null,
      p.nota ? el('p', {class: 'nota-cliente', text: 'Aclaración: ' + p.nota}) : null,
      Number(p.descuento)>0 ? el('p',{class:'nota-cliente',text:'Descuento por pago en efectivo: −'+pesos(p.descuento)}) : null,
      el('p', {class: 'totales', text: (Number(p.envio) > 0 ? 'Envío ' + pesos(p.envio) + ' · ' : '') + 'Total ' + pesos(p.total)}),
      p.entrega==='envio' && p.medio_pago==='efectivo' && Number(p.efectivo_abona)>0
        ? el('p',{class:'nota-cliente',text:'Abonará con '+pesos(p.efectivo_abona)+' · Cambio a enviar: '+pesos(p.efectivo_cambio)}) : null,
      p.motivo && p.estado !== 'pendiente' ? el('p', {class: 'nota', text: 'Motivo: ' + p.motivo}) : null,
      acciones);
  }
  async function decidir(p, decision, motivo) {
    if (S.ocupado) return;
    if (decision === 'rechazado' && String(motivo || '').trim().length < 3) return aviso('Escribí el motivo para el cliente.', true);
    S.ocupado = true;
    try {
      await rpc('panel_decidir', {p_pedido: p.id, p_decision: decision, p_motivo: motivo || ''});
      aviso(decision === 'confirmado' ? 'Pedido ' + p.codigo + ' confirmado y enviado a preparación' : decision === 'terminado' ? 'Pedido ' + p.codigo + (p.entrega === 'envio' ? ' enviado' : ' listo para retirar') + ': el cliente ya recibió el aviso' : 'Pedido ' + p.codigo + ' rechazado');
      if (S.pendientesVistos) S.pendientesVistos -= 1;
    } catch (e) { aviso(e.message, true); }
    finally { S.ocupado = false; }
    verPedidos();
    if (!EMBED) void revisarComandas();
  }

  // ------------------------------------------------------------------------------------------- stock operativo, exclusivo del panel interno
  async function verStock() {
    contenido.replaceChildren(el('p', {class: 'nota', text: 'Cargando stock del chat…'}));
    const sucursalId = S.suc.id;
    let c, extras;
    try {
      [c, extras] = await Promise.all([
        rpc('panel_catalogo', {p_sucursal: sucursalId}),
        rpc('panel_stock_adicionales', {p_sucursal: sucursalId}),
      ]);
    } catch (e) { return contenido.replaceChildren(el('p', {class: 'error', text: e.message})); }
    if (S.suc.id !== sucursalId || S.pestana !== 'stock') return;
    const editable = puede('gestionar');
    const bloques = [];
    const encabezado = el('div', {class: 'stock-encabezado'},
      el('div', {}, el('h2', {text: 'Disponibilidad'}), el('p', {class: 'nota', text:
        'Control interno del local. Apagá productos o adicionales agotados; el cliente no ve estos interruptores.'})));
    const categorias = [...c.categorias].sort((a,b) => (a.orden||0)-(b.orden||0));
    if (c.productos.some(p => !p.categoria_id)) categorias.push({id: null, nombre: 'Otros'});
    for (const categoria of categorias) {
      const productos = c.productos.filter(p => (p.categoria_id||null) === categoria.id && p.activo);
      if (!productos.length) continue;
      bloques.push(crearGrupoStock(categoria.nombre, productos.map(p => ({id:p.id, nombre:p.nombre,
        precio:p.precio, disponible: p.disponible, tipo:'producto', categoria_id:categoria.id})),
        categoria.id, editable, sucursalId));
    }
    if (extras?.length) {
      const elementos = extras.map(o => ({id:o.grupo_id + ':' + o.valor_id, nombre:o.nombre,
        precio:o.extra_min, precio_max:o.extra_max, disponible:o.disponible,
        tipo:'adicional', grupo_id:o.grupo_id, valor_id:o.valor_id}));
      bloques.push(crearGrupoStock(categorias.some(k => /^adicionales$/i.test(k.nombre)) ? 'Extras opcionales' : 'Adicionales', elementos, null, editable, sucursalId));
    }
    contenido.replaceChildren(encabezado, ...(bloques.length ? bloques : [el('p', {class:'nota',text:'No hay productos activos para controlar.'})]));
  }

  function crearGrupoStock(titulo, items, categoriaId, editable, sucursalId) {
    const disponibles = items.filter(x => x.disponible).length;
    const bloque = el('section', {class: 'stock-bloque'});
    const desplegar = el('button', {type:'button',class:'stock-desplegar',
      'aria-expanded':'false','aria-label':'Mostrar productos de ' + titulo, text:titulo});
    const lista = el('div', {class: 'stock-lista', hidden:true});
    const cabecera = el('div', {class:'stock-cabecera' + (/empanadas?/i.test(titulo)?' empanadas':'')},
      desplegar, el('span',{class:'stock-conteo',text:disponibles + ' de ' + items.length + ' disponibles'}));
    bloque.append(cabecera, lista);
    desplegar.onclick = () => {
      lista.hidden = !lista.hidden;
      
      desplegar.setAttribute('aria-expanded', String(!lista.hidden));
    };
    function itemFila(i) {
      const precio = i.precio_max && i.precio_max !== i.precio
        ? ' · ' + pesos(i.precio) + '–' + pesos(i.precio_max) : ' · ' + pesos(i.precio);
      const estado = el('span', {class:'stock-estado ' + (i.disponible?'encendido':'apagado'),
        text:i.disponible?'Disponible':'Agotado'});
      const cambio = el('input', {type:'checkbox',checked:i.disponible,
        'aria-label': (i.disponible?'Apagar ':'Encender ') + i.nombre});
      cambio.onchange = async () => {
        const anterior = i.disponible;
        cambio.disabled = true;
        try {
          if (i.tipo === 'producto') {
            await rpc('panel_disponible', {p_producto:i.id,p_disponible:cambio.checked});
          } else {
            await rpc('panel_stock_adicional', {p_sucursal:sucursalId,p_grupo:i.grupo_id,p_valor:i.valor_id,
              p_disponible:cambio.checked});
          }
          i.disponible = cambio.checked;
          estado.className = 'stock-estado ' + (i.disponible?'encendido':'apagado');
          estado.textContent = i.disponible?'Disponible':'Agotado';
          cabecera.querySelector('.stock-conteo').textContent =
            items.filter(x=>x.disponible).length + ' de ' + items.length + ' disponibles';
          cambio.setAttribute('aria-label',(i.disponible?'Apagar ':'Encender ')+i.nombre);
          aviso(i.nombre + (i.disponible ? ' disponible' : ' agotado'));
        } catch(e) { cambio.checked=anterior; aviso(e.message,true); }
        finally { cambio.disabled = false; }
      };
      return el('div', {class:'stock-item'},
        el('span',{class:'stock-led ' + (i.disponible?'encendido':'apagado'),'aria-hidden':'true'}),
        el('div',{class:'stock-item-txt'}, el('strong',{text:i.nombre}),
          el('small',{text:precio.slice(3)})),estado,
        editable?el('label',{class:'stock-switch'},cambio,el('span',{class:'stock-slider','aria-hidden':'true'})):null);
    }
    lista.replaceChildren(...items.map(itemFila));
    if (editable && categoriaId) {
      const todosDisponibles = disponibles === items.length;
      const boton = el('button',{type:'button',class:'stock-grupo-accion',
        text:todosDisponibles?'Apagar categoría':'Encender categoría'});
      boton.onclick = async () => {
        boton.disabled = true;
        const encender = items.some(x=>!x.disponible);
        try {
          await rpc('panel_stock_categoria',{p_sucursal:sucursalId,p_categoria:categoriaId,p_disponible:encender});
          for(const i of items)i.disponible=encender;
          lista.querySelectorAll('.stock-item').forEach(fila => {
            fila.querySelector('.stock-led').className='stock-led ' + (encender?'encendido':'apagado');
            const estado=fila.querySelector('.stock-estado');
            estado.className='stock-estado ' + (encender?'encendido':'apagado');
            estado.textContent=encender?'Disponible':'Agotado';
            const control=fila.querySelector('input[type=checkbox]');
            if (control) { control.checked=encender;control.setAttribute('aria-label',
              (encender?'Apagar ':'Encender ')+fila.querySelector('strong').textContent); }
          });
          cabecera.querySelector('.stock-conteo').textContent=
            items.filter(x=>x.disponible).length + ' de ' + items.length + ' disponibles';
          boton.textContent=encender?'Apagar categoría':'Encender categoría';
          aviso(titulo+(encender?' habilitada':' agotada'));
        }catch(e){aviso(e.message,true);boton.disabled=false;}
      };
      lista.prepend(el('div',{class:'stock-acciones'},boton));
    }
    return bloque;
  }

  // ------------------------------------------------------------------------------------------- carta
  async function verCarta() {
    contenido.replaceChildren(el('p', {class: 'nota', text: 'Cargando la carta…'}));
    const sucCarta=S.suc.id;
    const vigente=()=>S.suc?.id===sucCarta&&S.pestana==='carta';
    let c;
    try { c = await rpc('panel_catalogo', {p_sucursal: sucCarta}); } catch (e) { if(vigente())contenido.replaceChildren(el('p', {class: 'error', text: e.message})); return; }
    if(!vigente())return;
    // Carta: dueño, administradora y gerente del local (lo valida la base).
    const config = puede('gestionar') && c.catalogo_editar!==false;
    const porCat = [...c.categorias, {id: null, nombre: 'Sin categoría'}].map(cat => ({cat, prods: c.productos.filter(p => (p.categoria_id || null) === cat.id)}))
      .filter(x => x.prods.length || (x.cat.id && config));
    poner(contenido,
      el('p', {class: 'nota', text: config ? (WAI_SLUG?'Editá los productos, categorías y promociones. Para precios de productos vinculados o fotografiados, usá Precios y carta. Para cambiar el nombre visible de un elemento vinculado, usá Menú.':'Editá productos, precios y categorías. Para marcar faltantes, el local puede usar Stock dentro de Pedidos.') : 'Carta en solo lectura.'}),
      config ? el('div', {class: 'fila-botones'},
        el('button', {type: 'button', class: 'boton principal', text: '+ Producto', onclick: () => editarProducto(null, c)}),
        el('button', {type: 'button', class: 'boton', text: '+ Categoría', onclick: () => editarCategoria(null)}),
        el('button', {type: 'button', class: 'boton', text: 'Importar carta (PDF, foto o texto)', onclick: () => importarCarta()})) : null,
      porCat.length ? el('div', {}, porCat.map(({cat, prods}) => el('section', {class: 'categoria'},
        el('h3', {}, cat.nombre, cat.id && cat.activa === false ? el('small', {text: ' · oculta'}) : null,
          config && cat.id ? el('button', {type: 'button', class: 'enlace', text: 'Editar', onclick: () => editarCategoria(cat)}) : null),
        prods.map(p => el('div', {class: 'producto' + (p.activo ? '' : ' inactivo')},
          el('div', {class: 'producto-texto'}, el('strong', {text: p.nombre}),
            el('small', {text: pesos(p.precio) + ((p.opciones || []).length ? ' · con opciones' : '') + (p.activo ? '' : ' · no figura en la carta')})),
          el('span', {class: !p.activo ? 'stock-inactivo' : p.disponible ? 'ok' : 'agotado', text: !p.activo ? 'Oculto' : p.disponible ? 'Disponible' : 'Agotado'}),
          config ? el('button', {type: 'button', class: 'enlace', text: 'Editar', onclick: () => editarProducto(p, c)}) : null)))))
        : el('div', {class: 'vacio'}, el('p', {text: 'Todavía no hay productos.'})));
  }

  // Importar carta: PDF, foto o texto pegado → propuesta revisable → se guarda con las mismas funciones de la carta
  // (la base valida permisos y datos). No borra nada; opcionalmente actualiza el precio de productos con el mismo nombre.
  async function importarCarta() {
    const sucId = S.suc.id;
    let mod;
    try { mod = await import('/chat/panel/importar-carta.js?v=20261123importar1'); }
    catch { return aviso('No se pudo abrir el importador. Revisá la conexión.', true); }
    const archivo = el('input', {type: 'file', accept: 'application/pdf,image/jpeg,image/png,image/webp', 'aria-label': 'Archivo de la carta'});
    const pegado = el('textarea', {rows: '5', maxlength: '40000', placeholder: 'Ej.:\nEMPANADAS\nCarne $ 1.900\nJamón y queso $ 1.700\nBEBIDAS\nAgua 500 ml $ 1.500'});
    const estado = el('p', {class: 'nota', role: 'status', 'aria-live': 'polite'});
    const propuesta = el('div', {});
    const leer = el('button', {type: 'button', class: 'boton principal', text: 'Leer carta'});
    const volver = el('button', {type: 'button', class: 'boton', text: 'Volver a la carta', onclick: () => verCarta()});
    leer.onclick = async () => {
      leer.disabled = true; propuesta.replaceChildren();
      try {
        let texto = pegado.value.trim();
        if (archivo.files?.[0]) texto = (await mod.leerArchivo(archivo.files[0], t => { estado.textContent = t; })) + (texto ? '\n' + texto : '');
        if (!texto) throw new Error('Elegí un archivo o pegá el texto de la carta.');
        const cats = mod.analizarCarta(texto);
        if (!cats.length) throw new Error('No encontramos productos con precio. Probá con otro archivo o pegá el texto (un producto por renglón, con su precio).');
        estado.textContent = '';
        mostrarPropuesta(mod, cats);
      } catch (e) { estado.textContent = ''; aviso(e.message, true); }
      finally { leer.disabled = false; }
    };
    const mostrarPropuesta = (mod, cats) => {
      const actualizar = el('input', {type: 'checkbox', checked: true});
      const otras = (S.sucursales || []).filter(x => x.id !== sucId && ['gestionar', 'configurar'].includes(x.nivel));
      const otrasChk = otras.map(x => { const i = el('input', {type: 'checkbox', value: x.id}); return el('label', {class: 'check'}, i, ' También en ' + x.nombre); });
      const cuenta = () => cats.reduce((n, c) => n + c.productos.filter(p => p.incluir !== false).length, 0);
      const resumen = el('p', {class: 'nota'});
      const pintarResumen = () => { resumen.textContent = cuenta() + ' producto(s) para guardar en ' + cats.filter(c => c.productos.some(p => p.incluir !== false)).length + ' categoría(s).'; };
      const bloques = cats.map(c => {
        const nomCat = el('input', {type: 'text', maxlength: '60', 'aria-label': 'Nombre de la categoría'}); nomCat.value = c.nombre;
        nomCat.oninput = () => { c.nombre = nomCat.value; };
        return el('fieldset', {class: 'grupo'}, el('legend', {text: 'Categoría'}), campo('Nombre de la categoría', nomCat),
          c.productos.map(p => {
            const inc = el('input', {type: 'checkbox', checked: true, 'aria-label': 'Incluir ' + p.nombre});
            inc.onchange = () => { p.incluir = inc.checked; pintarResumen(); };
            const n = el('input', {type: 'text', maxlength: '120', 'aria-label': 'Nombre'}); n.value = p.nombre; n.oninput = () => { p.nombre = n.value; };
            const pr = el('input', {type: 'number', min: '1', step: '1', inputmode: 'numeric', 'aria-label': 'Precio'}); pr.value = String(p.precio); pr.oninput = () => { p.precio = Number(pr.value); };
            const d = el('input', {type: 'text', maxlength: '300', 'aria-label': 'Descripción'}); d.value = p.descripcion || ''; d.oninput = () => { p.descripcion = d.value; };
            return el('div', {class: 'grupo'}, el('label', {class: 'check'}, inc, ' Incluir'), el('div', {class: 'dos'}, campo('Producto', n), campo('Precio', pr)), campo('Descripción (opcional)', d));
          }));
      });
      const guardar = el('button', {type: 'button', class: 'boton principal ancho', text: 'Guardar en la carta'});
      guardar.onclick = async () => {
        const elegidos = cats.map(c => ({nombre: String(c.nombre || '').trim() || 'General',
          productos: c.productos.filter(p => p.incluir !== false)})).filter(c => c.productos.length);
        for (const c of elegidos) for (const p of c.productos) {
          if (!String(p.nombre || '').trim() || !(Number(p.precio) > 0)) return aviso('Revisá «' + (p.nombre || 'sin nombre') + '»: falta el nombre o el precio.', true);
        }
        if (!elegidos.length) return aviso('No hay productos marcados para guardar.', true);
        const destinos = [sucId, ...otrasChk.map(l => l.querySelector('input')).filter(i => i.checked).map(i => i.value)];
        guardar.disabled = true;
        let creados = 0, actualizados = 0, omitidos = 0;
        try {
          for (const destino of destinos) {
            const cat = await rpc('panel_catalogo', {p_sucursal: destino});
            const porNombre = new Map((cat.productos || []).map(x => [mod.normalizar(x.nombre), x]));
            let orden = Math.max(0, ...(cat.categorias || []).map(k => Number(k.orden) || 0));
            for (const c of elegidos) {
              let catId = (cat.categorias || []).find(k => mod.normalizar(k.nombre) === mod.normalizar(c.nombre))?.id;
              if (!catId) {
                orden += 10;
                catId = (await rpc('panel_categoria_guardar', {p_sucursal: destino, p_id: null, p_nombre: c.nombre.slice(0, 60), p_orden: orden, p_activa: true})).id;
              }
              let ordenProd = 0;
              for (const p of c.productos) {
                ordenProd += 10;
                estado.textContent = 'Guardando ' + p.nombre + '…';
                const previo = porNombre.get(mod.normalizar(p.nombre));
                if (previo) {
                  if (!actualizar.checked || Number(previo.precio) === Number(p.precio)) { omitidos++; continue; }
                  // Se manda el producto completo para no perder opciones, disponibilidad ni reglas (las reglas no se tocan).
                  await rpc('panel_producto_guardar', {p_sucursal: destino, p_producto: {id: previo.id, nombre: previo.nombre,
                    descripcion: previo.descripcion || String(p.descripcion || '').trim(), precio: Number(p.precio), categoria_id: previo.categoria_id || null,
                    orden: Number(previo.orden) || 0, activo: previo.activo !== false, disponible: previo.disponible !== false, opciones: previo.opciones || []}});
                  actualizados++;
                } else {
                  await rpc('panel_producto_guardar', {p_sucursal: destino, p_producto: {nombre: p.nombre.trim().slice(0, 120),
                    descripcion: String(p.descripcion || '').trim().slice(0, 300), precio: Math.round(Number(p.precio) * 100) / 100,
                    categoria_id: catId, orden: ordenProd, activo: true, disponible: true, opciones: []}});
                  creados++;
                }
              }
            }
          }
          estado.textContent = '';
          aviso('Carta importada: ' + creados + ' nuevo(s), ' + actualizados + ' precio(s) actualizado(s)' + (omitidos ? ', ' + omitidos + ' sin cambios' : '') + '.');
          verCarta();
        } catch (e) {
          estado.textContent = '';
          aviso('Se guardaron ' + creados + ' nuevo(s) y ' + actualizados + ' actualizado(s) antes del error: ' + e.message, true);
          guardar.disabled = false;
        }
      };
      pintarResumen();
      propuesta.replaceChildren(el('h3', {text: 'Revisá la propuesta'}),
        el('p', {class: 'nota', text: 'Corregí nombres, precios y categorías, y destildá lo que no va. Las promos con variedades a elección y las opciones (tamaños, sabores) se completan después en cada producto.'}),
        ...bloques, el('label', {class: 'check'}, actualizar, ' Si un producto ya existe con el mismo nombre, actualizar su precio'),
        ...otrasChk, resumen, guardar);
    };
    contenido.replaceChildren(el('section', {class: 'bloque'}, el('h3', {text: 'Importar carta'}),
      el('p', {class: 'nota', text: 'Subí la carta en PDF o una foto, o pegá el texto. Se arma una propuesta con categorías, productos y precios que revisás antes de guardar. No se borra nada de la carta actual. El archivo se lee en este dispositivo.'}),
      campo('Archivo (PDF o foto)', archivo), campo('O pegá el texto de la carta', pegado),
      el('div', {class: 'fila-botones'}, leer, volver), estado), propuesta);
  }

  function editarCategoria(cat) {
    const nombre = el('input', {type: 'text', maxlength: '60', required: true}); nombre.value = cat?.nombre || '';
    const orden = el('input', {type: 'number', min: '0', max: '10000', inputmode: 'numeric'}); orden.value = String(cat?.orden ?? 0);
    const activa = el('input', {type: 'checkbox', checked: cat ? cat.activa : true});
    dialogo(cat ? 'Editar categoría' : 'Nueva categoría', [
      campo('Nombre', nombre), campo('Orden (menor primero)', orden), el('label', {class: 'check'}, activa, ' Se muestra en la carta')],
    async () => {
      await rpc('panel_categoria_guardar', {p_sucursal: S.suc.id, p_id: cat?.id || null, p_nombre: nombre.value.trim(), p_orden: Number(orden.value) || 0, p_activa: activa.checked});
      aviso('Categoría guardada'); verCarta();
    });
  }

  // Editor de opciones: cada grupo con valores «Nombre | extra».
  // Tipo «Promo: elegir N unidades» (cualquier rubro): el cliente reparte N entre las variedades y puede repetir.
  // Una variedad con el mismo nombre que un producto de la carta queda enlazada: si ese producto se agota, no se ofrece.
  function editorOpciones(opciones, c) {
    const caja = el('div', {class: 'opciones'});
    const norm = t => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();
    const productos = (c?.productos || []).filter(x => x.activo !== false);
    const grupos = (opciones || []).map(g => ({...g, texto: g.valores.map(v => v.nombre + (Number(v.extra) ? ' | ' + v.extra : '')).join('\n')}));
    const pintar = () => caja.replaceChildren(...grupos.map((g, i) => {
      const nombre = el('input', {type: 'text', maxlength: '60', placeholder: 'Ej.: Tamaño'}); nombre.value = g.nombre || '';
      nombre.oninput = () => { g.nombre = nombre.value; };
      const tipo = el('select', {}, el('option', {value: 'una', text: 'Elige una'}), el('option', {value: 'varias', text: 'Elige varias'}),
        el('option', {value: 'cantidad', text: 'Promo: elegir N unidades'}));
      tipo.value = g.tipo || 'una'; tipo.onchange = () => { g.tipo = tipo.value; pintar(); };
      const max = el('input', {type: 'number', min: '1', max: '30', inputmode: 'numeric'}); max.value = String(g.max || 2); max.oninput = () => { g.max = Number(max.value); };
      const total = el('input', {type: 'number', min: '1', max: '50', inputmode: 'numeric'}); total.value = String(g.total || 6); total.oninput = () => { g.total = Number(total.value); };
      // Carga de un toque las variedades de una categoría (por ejemplo, todas las empanadas).
      const desde = el('select', {'aria-label': 'Sumar variedades de una categoría'}, el('option', {value: '', text: 'Sumar variedades de una categoría…'}),
        (c?.categorias || []).map(k => el('option', {value: k.id, text: k.nombre})));
      desde.onchange = () => {
        const ya = new Set(String(g.texto || '').split('\n').map(norm).filter(Boolean));
        const nuevos = productos.filter(x => x.categoria_id === desde.value && !ya.has(norm(x.nombre))).map(x => x.nombre);
        g.texto = [String(g.texto || '').trim(), ...nuevos].filter(Boolean).join('\n'); desde.value = ''; pintar();
      };
      const obl = el('input', {type: 'checkbox', checked: !!g.obligatorio}); obl.onchange = () => { g.obligatorio = obl.checked; };
      const valores = el('textarea', {rows: '3', placeholder: 'Un valor por renglón. Con recargo: Grande | 2000'}); valores.value = g.texto || '';
      valores.oninput = () => { g.texto = valores.value; };
      return el('fieldset', {class: 'grupo'}, el('legend', {text: 'Opción ' + (i + 1)}),
        campo('Nombre', nombre), el('div', {class: 'dos'}, campo('Tipo', tipo), g.tipo === 'varias' ? campo('Máximo', max) : g.tipo === 'cantidad' ? campo('Unidades a elegir', total) : el('span')),
        g.tipo === 'cantidad' ? el('p', {class: 'nota', text: 'El cliente reparte las unidades entre estas variedades y puede repetir. Las que se llaman igual que un producto de la carta se ocultan solas cuando ese producto se agota.'})
          : el('label', {class: 'check'}, obl, ' Obligatoria'),
        campo('Valores', valores), g.tipo === 'cantidad' && (c?.categorias || []).length ? desde : null,
        el('button', {type: 'button', class: 'enlace peligro', text: 'Quitar opción', onclick: () => { grupos.splice(i, 1); pintar(); }}));
    }), el('button', {type: 'button', class: 'boton', text: '+ Agregar opción (tamaño, sabor, extras…)',
      onclick: () => { if (grupos.length < 8) { grupos.push({nombre: '', tipo: 'una', obligatorio: true, texto: ''}); pintar(); } }}));
    pintar();
    const slug = t => String(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 30) || 'x';
    caja.leer = () => grupos.map((g, i) => {
      const usados = new Set();
      const valores = String(g.texto || '').split('\n').map(l => l.trim()).filter(Boolean).map(l => {
        const [n, e] = l.split('|').map(x => x.trim());
        // Se conserva el código de antes (así no se pierden los «agotados» del gerente) y se enlaza con la carta por nombre.
        const previo = (g.valores || []).find(v => norm(v.nombre) === norm(n));
        let id = previo?.id || slug(n); while (usados.has(id)) id = (id + '_').slice(0, 30); usados.add(id);
        const prod = productos.find(x => norm(x.nombre) === norm(n));
        return {id, nombre: n.slice(0, 60), extra: Math.max(0, Number(String(e || '0').replace(/[^0-9.]/g, '')) || 0), ...(prod ? {producto_id: prod.id} : {})};
      });
      if (!String(g.nombre || '').trim() || !valores.length) throw new Error('Completá el nombre y los valores de la opción ' + (i + 1) + '.');
      if (valores.length > 40) throw new Error('La opción ' + (i + 1) + ' tiene más de 40 valores.');
      return {id: g.id || (slug(g.nombre) + '_' + i).slice(0, 30), nombre: g.nombre.trim().slice(0, 60), tipo: g.tipo || 'una',
        obligatorio: g.tipo === 'cantidad' ? true : !!g.obligatorio,
        ...(g.tipo === 'varias' ? {max: Math.min(30, Math.max(1, Math.round(Number(g.max) || 1)))} : {}),
        ...(g.tipo === 'cantidad' ? {total: Math.min(50, Math.max(1, Math.round(Number(g.total) || 1)))} : {}), valores};
    });
    return caja;
  }
  // Reglas del producto (cada local): día y horario de la promo, última semana del mes, exclusiva, solo efectivo,
  // precio final sin descuento y «para compartir». La base las vuelve a validar y controla el pedido.
  function editorReglas(previas) {
    const r = previas && typeof previas === 'object' && !Array.isArray(previas) ? previas : {};
    const c = r.cuando && typeof r.cuando === 'object' ? r.cuando : null;
    const programada = el('input', {type: 'checkbox', checked: !!c});
    const dia = el('select', {}, el('option', {value: '', text: 'Todos los días'}),
      ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'].map((d, i) => el('option', {value: String(i + 1), text: d})));
    dia.value = c?.dia_semana ? String(c.dia_semana) : '';
    const semana = el('select', {}, el('option', {value: 'todas', text: 'Todas las semanas'}), el('option', {value: 'ultima', text: 'Solo la última semana del mes'}));
    semana.value = c?.semana === 'ultima' ? 'ultima' : 'todas';
    const desde = el('input', {type: 'time'}); desde.value = /^\d{1,2}:\d{2}$/.test(c?.desde || '') ? c.desde.padStart(5, '0') : '';
    const hasta = el('input', {type: 'time'}); hasta.value = /^\d{1,2}:\d{2}$/.test(c?.hasta || '') ? c.hasta.padStart(5, '0') : '';
    const nombreP = el('input', {type: 'text', maxlength: '60', placeholder: 'Ej.: Promo del viernes'}); nombreP.value = r.nombre || '';
    const avisoP = el('input', {type: 'text', maxlength: '200', placeholder: 'Ej.: Hoy rige la promo del jueves'}); avisoP.value = r.aviso || '';
    const exclusiva = el('input', {type: 'checkbox', checked: r.exclusiva === true});
    const efectivo = el('input', {type: 'checkbox', checked: r.solo_efectivo === true});
    const final = el('input', {type: 'checkbox', checked: r.sin_descuento === true});
    const compartir = el('input', {type: 'checkbox', checked: r.compartir === true});
    const detalle = el('div', {class: 'grupo', hidden: !programada.checked},
      el('div', {class: 'dos'}, campo('Día', dia), campo('Semana', semana)),
      el('div', {class: 'dos'}, campo('Desde (opcional)', desde), campo('Hasta (opcional)', hasta)),
      campo('Nombre de la promo (opcional)', nombreP), campo('Aviso en el saludo (opcional)', avisoP),
      el('label', {class: 'check'}, exclusiva, ' Mientras rige, es lo único que se ofrece'),
      el('p', {class: 'nota', text: 'Fuera de ese día y horario no aparece en el chat y la base no la acepta. Hora de Argentina.'}));
    programada.addEventListener('change', () => { detalle.hidden = !programada.checked; });
    const caja = el('div', {class: 'opciones'},
      el('label', {class: 'check'}, programada, ' Solo algunos días u horarios'), detalle,
      el('label', {class: 'check'}, efectivo, ' Se paga solo en efectivo'),
      el('label', {class: 'check'}, final, ' Precio final (sin el descuento por efectivo del local)'),
      el('label', {class: 'check'}, compartir, ' Promo para compartir (no se ofrece por unidades sueltas)'));
    caja.leer = () => {
      const out = {};
      if (programada.checked) {
        if (desde.value && hasta.value && hasta.value <= desde.value) throw new Error('En la promo por horario, «Hasta» tiene que ser después de «Desde».');
        const cu = {};
        if (dia.value) cu.dia_semana = Number(dia.value);
        if (semana.value === 'ultima') cu.semana = 'ultima';
        if (desde.value) cu.desde = desde.value;
        if (hasta.value) cu.hasta = hasta.value;
        out.cuando = cu;
        if (nombreP.value.trim()) out.nombre = nombreP.value.trim();
        if (avisoP.value.trim()) out.aviso = avisoP.value.trim();
        if (exclusiva.checked) out.exclusiva = true;
      }
      if (efectivo.checked) out.solo_efectivo = true;
      if (final.checked) out.sin_descuento = true;
      if (compartir.checked) out.compartir = true;
      return out;
    };
    return caja;
  }
  function editarProducto(p, c) {
    const nombre = el('input', {type: 'text', maxlength: '120', required: true}); nombre.value = p?.nombre || '';
    const desc = el('input', {type: 'text', maxlength: '300'}); desc.value = p?.descripcion || '';
    const precio = el('input', {type: 'number', min: '1', step: '0.01', inputmode: 'decimal', required: true}); precio.value = p ? String(p.precio) : '';
    const cat = el('select', {}, el('option', {value: '', text: 'Sin categoría'}), c.categorias.map(k => el('option', {value: k.id, text: k.nombre})));
    cat.value = p?.categoria_id || '';
    const orden = el('input', {type: 'number', min: '0', max: '10000', inputmode: 'numeric'}); orden.value = String(p?.orden ?? 0);
    const activo = el('input', {type: 'checkbox', checked: p ? p.activo : true});
    const disp = el('input', {type: 'checkbox', checked: p ? p.disponible : true});
    const ops = editorOpciones(p?.opciones, c);
    const reglas = editorReglas(p?.reglas);
    dialogo(p ? 'Editar producto' : 'Nuevo producto', [campo('Nombre', nombre), campo('Descripción (opcional)', desc),
      el('div', {class: 'dos'}, campo('Precio', precio), campo('Orden', orden)), campo('Categoría', cat),
      el('label', {class: 'check'}, activo, ' Figura en la carta'), el('label', {class: 'check'}, disp, ' Hay hoy (disponible)'),
      el('h4', {text: 'Opciones'}), ops, el('h4', {text: 'Promo por día y horario'}), reglas],
    async () => {
      const opciones = ops.leer();
      const r = reglas.leer();
      await rpc('panel_producto_guardar', {p_sucursal: S.suc.id, p_producto: {id: p?.id, nombre: nombre.value.trim(), descripcion: desc.value.trim(),
        precio: Number(precio.value), categoria_id: cat.value || null, orden: Number(orden.value) || 0, activo: activo.checked, disponible: disp.checked, opciones, reglas: r}});
      aviso('Producto guardado'); verCarta();
    });
  }

  // ------------------------------------------------------------------------------------------- mensajes
  const MENSAJES = [
    ['terminado_retiro', 'Listo para retirar', 'Cuando marcás «Listo para retirar».'],
    ['terminado_envio', 'Pedido enviado', 'Cuando marcás «Pedido enviado».'],
    ['rechazado', 'Pedido rechazado', 'Se agrega el motivo que escribís al rechazar.'],
    ['pausado', 'Chat en pausa', 'Cuando el chat está cerrado.'],
    ['despedida', 'Despedida', 'Cuando el cliente agradece.'],
  ];
  async function verMensajes() {
    const sucMensajes=S.suc.id;
    const vigente=()=>S.suc?.id===sucMensajes&&S.pestana==='mensajes';
    contenido.replaceChildren(el('p', {class: 'nota', text: 'Cargando…'}));
    if (!motor) motor = await import('/chat/motor.js?v=20261227-wai-web-menu').catch(() => null);
    let a, cat = {categorias: []};
    try { a = await rpc('panel_config', {p_sucursal: sucMensajes}); } catch (e) { if(vigente())contenido.replaceChildren(el('p', {class: 'error', text: e.message})); return; }
    if(!vigente())return;
    if(WEB&&a.modo_pedido==='enlace'){
      contenido.replaceChildren(el('h2',{text:'Bot y mensajes de WAI Web'}),
        el('p',{class:'nota',text:'Las respuestas guiadas no necesitan IA paga. La bienvenida y los botones de la franquicia se comparten; las respuestas y fotos del local se editan por separado.'}),
        bloqueMenuWeb(a,sucMensajes),...([bloqueRespuestasWeb(a,sucMensajes,puede('gestionar'))].filter(Boolean)));
      return;
    }
    try { cat = await rpc('panel_catalogo', {p_sucursal: sucMensajes}); } catch { /* sin categorías: venta sugerida automática */ }
    if(!vigente())return;
    // Mensajes del asistente: dueño, administradora y gerente del local (lo valida la base).
    const editable = puede('gestionar');
    const ejemplo = {nombre: 'Ana', codigo: (a.prefijo || 'P') + '-0012', total: '$ 8.400', direccion: 'Av. Mitre 2200', local: a.direccion || ('el local de ' + a.nombre), motivo: 'nos quedamos sin stock'};
    const area = (valor, max, filas, ph) => { const t = el('textarea', {rows: String(filas), maxlength: String(max), placeholder: ph || '', disabled: !editable}); t.value = valor || ''; return t; };
    const activa = el('input', {type: 'checkbox', checked: a.ia_activa !== false, disabled: !editable});
    const nombre = el('input', {type: 'text', maxlength: '40', placeholder: 'Ej.: Sofi', disabled: !editable}); nombre.value = a.ia_nombre || '';
    const nombreLocal = String(a.nombre || '').toLowerCase().startsWith(String(a.empresa || '').toLowerCase()) ? a.nombre : [a.empresa, a.nombre].filter(Boolean).join(' ');
    const bienvenida = area(a.bienvenida, 500, 3, 'Le damos la bienvenida a ' + nombreLocal + '.');
    const instrucciones = area(a.ia_instrucciones, 2000, 5, 'Ej.: Tratá de vos. Ofrecé un complemento cuando pidan el producto principal. Si preguntan por algo especial, deciles que llamen al local.');
    const info = area(a.ia_info, 4000, 6, 'Ej.: Tiempo de preparación: 30 a 40 minutos. Hay opciones sin TACC: … Promos de la semana: … Formas de retiro y garantía: …');
    const campos = {};
    // Al terminar el pedido: link de reseñas de Google del local (opcional), invitación y cierre.
    const resenaUrl = el('input', {type: 'url', maxlength: '300', inputmode: 'url', placeholder: 'https://g.page/r/…/review', disabled: !editable});
    resenaUrl.value = a.mensajes?.resena_url || '';
    const resenaTexto = area(a.mensajes?.resena, 600, 2, motor?.MENSAJES_BASE?.resena || '');
    const cierreTexto = area(a.mensajes?.cierre, 600, 2, motor?.MENSAJES_BASE?.cierre || '');
    const sugerenciaTexto = area(a.mensajes?.sugerencia, 600, 2, motor?.MENSAJES_BASE?.sugerencia || '');
    // Venta sugerida para cualquier rubro: automático (postres y bebidas), categorías elegidas o nada.
    const confSug = String(a.mensajes?.sugerir_categorias || '').trim();
    const elegidasSug = new Set(confSug && confSug !== 'ninguna' ? confSug.split(',').map(x => x.trim()) : []);
    const modoSug = el('select', {disabled: !editable, 'aria-label': 'Qué ofrecer antes de finalizar'},
      el('option', {value: 'auto', text: 'Automático: postres y bebidas (gastronomía)'}),
      el('option', {value: 'elegir', text: 'Elegir categorías de mi carta'}),
      el('option', {value: 'ninguna', text: 'No ofrecer nada'}));
    modoSug.value = confSug === 'ninguna' ? 'ninguna' : elegidasSug.size ? 'elegir' : 'auto';
    const checksSug = (cat.categorias || []).filter(k => k.activa !== false).map(k => {
      const i = el('input', {type: 'checkbox', value: k.id, checked: elegidasSug.has(k.id), disabled: !editable});
      return el('label', {class: 'check'}, i, ' ' + k.nombre);
    });
    const cajaSug = el('div', {class: 'medios', hidden: modoSug.value !== 'elegir'}, checksSug.length ? checksSug
      : el('p', {class: 'nota', text: 'Todavía no hay categorías en la carta.'}));
    modoSug.addEventListener('change', () => { cajaSug.hidden = modoSug.value !== 'elegir'; });
    const vistaCierre = el('p', {class: 'vista-previa'});
    const pintarCierre = () => {
      const url = motor?.urlResena ? motor.urlResena(resenaUrl.value) : resenaUrl.value.trim();
      const r = (resenaTexto.value.trim() || motor?.MENSAJES_BASE?.resena || '');
      const c = (cierreTexto.value.trim() || motor?.MENSAJES_BASE?.cierre || '');
      vistaCierre.textContent = resenaUrl.value.trim() && !url ? 'El link tiene que ser de Google (g.page, maps.app.goo.gl o google.com) y empezar con https://'
        : 'Así lo ve el cliente después del aviso: ' + (url ? r + ' [Dejar mi reseña en Google] ' : '') + c;
    };
    for (const x of [resenaUrl, resenaTexto, cierreTexto]) x.addEventListener('input', pintarCierre);
    pintarCierre();
    const plantillas = MENSAJES.map(([k, titulo, ayuda]) => {
      const base = motor?.MENSAJES_BASE?.[k] || '';
      const t = area(a.mensajes?.[k], 600, 3, base);
      const vista = el('p', {class: 'vista-previa'});
      const pintar = () => { const txt = (t.value.trim() || base); vista.textContent = 'Así lo ve el cliente: ' + (motor ? motor.plantilla(txt, ejemplo) : txt); };
      t.addEventListener('input', pintar); pintar();
      campos[k] = t;
      return el('div', {class: 'plantilla'}, campo(titulo, t), el('small', {class: 'ayuda', text: ayuda}), vista,
        editable ? el('button', {type: 'button', class: 'enlace', text: 'Usar el texto sugerido', onclick: () => { t.value = ''; pintar(); }}) : null);
    });
    const form = el('form', {class: 'ajustes', onsubmit: async e => {
      e.preventDefault();
      const mensajes = {}; for (const [k, t] of Object.entries(campos)) if (t.value.trim()) mensajes[k] = t.value.trim();
      if (resenaUrl.value.trim() && motor?.urlResena && !motor.urlResena(resenaUrl.value)) return aviso('El link de reseñas tiene que ser de Google y empezar con https://', true);
      // Se mandan siempre (vacío = sin link / texto sugerido) para que la base sepa que se borraron.
      mensajes.resena_url = resenaUrl.value.trim(); mensajes.resena = resenaTexto.value.trim(); mensajes.cierre = cierreTexto.value.trim();
      mensajes.sugerencia = sugerenciaTexto.value.trim();
      if (modoSug.value === 'ninguna') mensajes.sugerir_categorias = 'ninguna';
      else if (modoSug.value === 'elegir') {
        const ids = checksSug.map(l => l.querySelector('input')).filter(i => i.checked).map(i => i.value).slice(0, 6);
        if (!ids.length) return aviso('Elegí al menos una categoría para ofrecer antes de finalizar (hasta 6).', true);
        mensajes.sugerir_categorias = ids.join(',');
      }
      try {
        await rpc('panel_config_guardar', {p_sucursal: sucMensajes, p_version: a.version, p_config: {
          ia_activa: activa.checked, ia_nombre: nombre.value.trim(), ia_instrucciones: instrucciones.value, ia_info: info.value,
          bienvenida: bienvenida.value, mensajes}});
        aviso('Mensajes guardados'); if(vigente())verMensajes();
      } catch (err) { aviso(err.message, true); }
    }},
    WAI_SLUG ? el('section', {class: 'bloque'}, el('h3', {text: 'Bienvenida y asistente'}),
      el('p', {class: 'nota', text: 'En GESTLOK WAI la bienvenida, los menús y sus botones se editan solo en Bot → Bienvenida y menús. El asistente de WhatsApp es el de Bot → Asistente y pedidos: responde sin IA paga, así que no genera costos por mensaje.'})) :
    el('section', {class: 'bloque'}, el('h3', {text: 'Asistente con inteligencia artificial'}),
      el('label', {class: 'check'}, activa, ' Responder con IA (si se apaga, responde el asistente guiado)'),
      campo('Nombre del asistente (opcional)', nombre),
      campo('Mensaje de bienvenida', bienvenida),
      el('small', {class: 'ayuda', text: 'El asistente saluda según la hora (Buenos días, Buenas tardes o Buenas noches), suma este texto y en el mismo mensaje le indica al cliente los botones de abajo («Hacer un pedido», promociones, horario, pagos y ayuda). No hace falta nombrar los botones acá. Con la IA activa, la IA escribe el saludo tomando este texto como base.'}),
      campo('Indicaciones para la IA: tono, qué ofrecer, qué evitar', instrucciones),
      campo('Información del local y preguntas frecuentes', info),
      el('p', {class: 'nota', text: 'La IA solo usa la carta, estos datos y los ajustes del local. No puede cambiar precios, confirmar ni terminar pedidos.'})),
    el('section', {class: 'bloque'}, el('h3', {text: 'Mensajes automáticos'}),
      el('p', {class: 'nota', text: 'Dejalo vacío para usar el texto sugerido. Podés usar: {nombre} {codigo} {total} {direccion} {local} {motivo}.'}),
      plantillas),
    el('section', {class: 'bloque'}, el('h3', {text: 'Antes de finalizar: venta sugerida'}),
      el('p', {class: 'nota', text: 'Cuando el cliente toca «Finalizar pedido», se le ofrece una sola vez algo de las categorías elegidas que todavía no lleve (solo productos disponibles, con su precio y un toque para agregar). Sirve para cualquier rubro: por ejemplo, accesorios en una ferretería o snacks en un pet shop.'}),
      campo('Qué ofrecer', modoSug), cajaSug,
      campo('Pregunta para ofrecerlo', sugerenciaTexto),
      el('small', {class: 'ayuda', text: 'Vacía: «¿desea agregar un postre o una bebida?» en automático, o «¿desea agregar algo más a su pedido?» con categorías elegidas.'})),
    el('section', {class: 'bloque'}, el('h3', {text: 'Al terminar el pedido: reseña y cierre'}),
      el('p', {class: 'nota', text: 'Después de «Listo para retirar» o «Pedido enviado», el cliente recibe la invitación con el botón a Google (solo si cargás el link de este local) y el mensaje de cierre.'}),
      campo('Link de reseñas de Google de este local (opcional)', resenaUrl),
      campo('Invitación a dejar la reseña', resenaTexto),
      campo('Mensaje de cierre', cierreTexto),
      vistaCierre),
    editable ? el('button', {type: 'submit', class: 'boton principal ancho', text: 'Guardar mensajes'})
      : el('p', {class: 'nota', text: 'Mensajes en solo lectura.'}));
    contenido.replaceChildren(form);
  }

  // ------------------------------------------------------------------------------------------- ajustes
  // Suscripción a GESTLOK Chat (solo dueño y administradora, y solo si la empresa tiene cobro).
  // El pago lo procesa Mercado Pago; acá se ve el estado y se abre el link de pago.
  const ESTADO_COBRO = {sin_suscripcion: 'Sin suscripción', pendiente: 'Esperando el pago en Mercado Pago', activa: 'Activa',
    en_mora: 'Pago rechazado', cancelada: 'Suscripción cancelada'};
  function bloqueSuscripcion() {
    const caja = el('section', {class: 'bloque suscripcion', hidden: true});
    if (DEMO) return caja;
    (async () => {
      let c;
      try { c = await rpc('panel_suscripcion', {p_sucursal: S.suc.id}); } catch { return; }
      if (!c?.requiere_cobro) return;
      const fecha = v => v ? new Date(v).toLocaleDateString('es-AR', {day: 'numeric', month: 'long', timeZone: 'America/Argentina/Buenos_Aires'}) : '';
      const email = el('input', {type: 'email', maxlength: '254', autocomplete: 'email', placeholder: 'Email de tu cuenta de Mercado Pago'});
      const estado = c.pausada ? 'Chat pausado por falta de pago' : (ESTADO_COBRO[c.estado] || c.estado);
      const pagar = async tipo => {
        boton.disabled = true; boton.textContent = 'Abriendo Mercado Pago…';
        try {
          const {data, error} = await sb.functions.invoke('gestlok-cobros', {body: {accion: 'link', tenant: c.tenant_id, tipo, email: email.value.trim() || null}});
          if (error || !data?.link) {
            let m = data?.error || '';
            try { m = m || (await error?.context?.json?.())?.error || ''; } catch { /* sin detalle */ }
            throw new Error(m || 'No se pudo abrir Mercado Pago. Probá de nuevo.');
          }
          location.href = data.link;
        } catch (e) { aviso(e.message, true); boton.disabled = false; boton.textContent = textoBoton; }
      };
      const textoBoton = c.estado === 'pendiente' ? 'Completar el pago en Mercado Pago' : 'Suscribirme con Mercado Pago';
      const boton = el('button', {type: 'button', class: 'boton principal', text: textoBoton, onclick: () => pagar('cuota')});
      caja.append(el('h3', {text: 'Tu suscripción a GESTLOK Chat'}),
        el('p', {class: 'nota', text: 'Estado: ' + estado + ' · ' + pesos(c.cuota) + ' por mes, débito automático con Mercado Pago.' +
          (Number(c.primer_mes) < Number(c.cuota) && c.estado !== 'activa' ? ' Promo de lanzamiento: el primer mes con ' + Number(c.descuento_primer_mes) + '% de descuento (' + pesos(c.primer_mes) + ').' : '') +
          (c.proximo_cobro && c.estado === 'activa' ? ' Próximo cobro: ' + fecha(c.proximo_cobro) + '.' : '')}),
        c.pausada ? el('p', {class: 'error', text: 'Tu chat está pausado porque no se pudo cobrar la cuota. Cuando Mercado Pago apruebe el pago se vuelve a encender solo.'}) :
          c.vence ? el('p', {class: 'nota', text: 'Tenés hasta el ' + fecha(c.vence) + ' para suscribirte. Si no, el chat se pausa solo.'}) : null,
        c.estado === 'activa' ? null : campo('Email de tu cuenta de Mercado Pago (si es distinto al de GESTLOK)', email),
        c.estado === 'activa' ? null : boton);
      caja.hidden = false;
    })();
    return caja;
  }
  // Gerentes del local: código privado para registrarse y aceptar o rechazar a quien lo usó (dueño y administradora).
  function bloqueGerentes() {
    const caja = el('section', {class: 'bloque gerentes'});
    if (DEMO) return null;
    const pintar = async (renovar = false) => {
      let g;
      try { g = await rpc('panel_gerentes', {p_sucursal: S.suc.id, p_renovar: renovar}); }
      catch (e) {
        if (/solo el dueño/i.test(e.message)) { caja.hidden = true; return; }
        caja.replaceChildren(el('h3', {text: 'Gerentes de este local'}), el('p', {class: 'error', text: e.message})); return; }
      const resolver = async (r, aceptar) => {
        if (!confirm(aceptar ? '¿Aceptar a ' + r.email + ' como gerente de ' + S.suc.nombre + '?' : '¿Rechazar a ' + r.email + '?')) return;
        try { await rpc('panel_gerente_resolver', {p_sucursal: S.suc.id, p_user: r.user_id, p_aceptar: aceptar});
          aviso(aceptar ? r.email + ' ya es gerente de este local.' : 'Solicitud rechazada.'); pintar(); }
        catch (e) { aviso(e.message, true); }
      };
      const lista = (g.pendientes || []).map(r => el('div', {class: 'fila-gerente'},
        el('span', {text: (r.nombre ? r.nombre + ' · ' : '') + r.email}),
        el('button', {type: 'button', class: 'boton principal', text: 'Aceptar', onclick: () => resolver(r, true)}),
        el('button', {type: 'button', class: 'boton', text: 'Rechazar', onclick: () => resolver(r, false)})));
      caja.replaceChildren(el('h3', {text: 'Gerentes de este local'}),
        el('p', {class: 'nota', text: 'Pasale este código privado a tu gerente: se registra en gestlok.com.ar → «Registrarme» → «Soy gerente de un local», y vos lo aceptás acá.'}),
        el('p', {class: 'codigo-local'}, el('b', {text: g.codigo}), ' ',
          el('button', {type: 'button', class: 'boton', text: 'Copiar', onclick: async () => {
            try { await navigator.clipboard.writeText(g.codigo); aviso('Código copiado.'); } catch { aviso('Código: ' + g.codigo); } }}),
          el('button', {type: 'button', class: 'boton', text: 'Cambiar código', onclick: () => {
            if (confirm('¿Cambiar el código? El anterior deja de servir para registrarse.')) pintar(true); }})),
        lista.length ? el('div', {class: 'lista-gerentes'}, el('p', {class: 'nota', text: 'Esperan tu aprobación:'}), ...lista)
          : el('p', {class: 'nota', text: 'No hay gerentes esperando aprobación.'}));
    };
    caja.append(el('h3', {text: 'Gerentes de este local'}), el('p', {class: 'nota', text: 'Cargando…'}));
    pintar();
    return caja;
  }
  function bloqueCartaVisual(a,editable){
    const id=S.suc.id, caja=el('section',{class:'bloque'},el('h3',{text:'Carta visual (opcional)'}),
      el('p',{class:'nota',text:'Activá esta opción para mostrar imágenes de tu carta y promociones. El menú interactivo para pedidos siempre sigue disponible. Usá únicamente imágenes destinadas al público.'}));
    if(DEMO){caja.append(el('p',{class:'nota',text:'Configuración disponible en el panel real de cada comercio.'}));return caja;}
    const estado=el('p',{class:'nota',role:'status',text:'Consultando carta visual…'});caja.append(estado);
    void (async()=>{
      try{
        const config=await rpc('panel_carta_visual',{p_sucursal:id});
        if(S.suc?.id!==id||S.pestana!=='ajustes'||!caja.isConnected)return;
        const enabled=el('input',{type:'checkbox',checked:config.enabled===true,disabled:!editable});
        caja.append(el('label',{class:'check'},enabled,' Mostrar carta con imágenes'));
        if(config.marca&&!config.hojas.length)caja.append(el('p',{class:'nota',text:'Se usa la carta de la marca si no cargás imágenes propias.'}));
        const rows=Array.from({length:8},(_,i)=>{
          const slot=i+1,h=config.hojas.find(x=>x.slot===slot)||{};
          const title=el('input',{type:'text',maxlength:80,placeholder:'Nombre de la sección',disabled:!editable});title.value=h.titulo||'';
          const promo=el('input',{type:'checkbox',checked:h.promo===true,disabled:!editable});
          const file=el('input',{type:'file',accept:'image/jpeg,image/png,image/webp',disabled:!editable});
          const quitar=el('input',{type:'checkbox',disabled:!editable||!h.path});
          const row=el('details',{},el('summary',{text:'Imagen '+slot+(h.titulo?' · '+h.titulo:'')}),campo('Título',title),el('label',{class:'check'},promo,' Es una promoción'),campo('Cargar o reemplazar imagen',file),
            h.path?el('label',{class:'check'},quitar,' Quitar de la carta'):null);
          caja.append(row);return {slot,h,title,promo,file,quitar};
        });
        const guardar=el('button',{type:'button',class:'boton principal ancho',text:'Guardar carta visual',disabled:!editable,onclick:async()=>{
          if(S.suc?.id!==id||S.pestana!=='ajustes'||!caja.isConnected||guardar.disabled)return;
          guardar.disabled=true;
          try{
            const hojas=[];
            for(const row of rows){
              if(row.quitar.checked)continue;
              let path=row.h.path;
              const title=row.title.value.trim(),file=row.file.files?.[0];
              if(!path&&!file)continue;
              if(!title)throw Error('Ingresá un título para cada imagen.');
              if(file){
                if(file.size>12000000||!['image/jpeg','image/png','image/webp'].includes(file.type))throw Error('Elegí una imagen JPG, PNG o WebP de hasta 12 MB.');
                let bitmap,localUrl;
                if(typeof createImageBitmap==='function')bitmap=await createImageBitmap(file);
                else{localUrl=URL.createObjectURL(file);bitmap=new Image();try{bitmap.src=localUrl;await bitmap.decode();}catch(e){URL.revokeObjectURL(localUrl);throw e;}}
                const scale=Math.min(1,2200/Math.max(bitmap.width,bitmap.height)),canvas=document.createElement('canvas');
                canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close?.();if(localUrl)URL.revokeObjectURL(localUrl);
                const blob=await new Promise(ok=>canvas.toBlob(ok,'image/webp',.82));
                if(!blob||blob.type!=='image/webp'||blob.size>1500000)throw Error('No pudimos preparar la imagen. Probá con una más liviana.');
                path=id+'/'+row.slot+'-'+crypto.randomUUID()+'.webp';
                const r=await sb.storage.from('gestlok-chat-carta-visual').upload(path,blob,{upsert:false,contentType:'image/webp',cacheControl:'0'});
                if(r.error)throw Error('No se pudo subir la imagen '+row.slot+'.');
              }
              hojas.push({slot:row.slot,titulo:title,promo:row.promo.checked,path});
            }
            if(enabled.checked&&!hojas.length&&!config.marca)throw Error('Cargá por lo menos una imagen antes de activar la carta.');
            if(S.suc?.id!==id||S.pestana!=='ajustes'||!caja.isConnected)throw Error('Cambiaste de local; no se publicó la carta.');
            await rpc('panel_carta_visual',{p_sucursal:id,p_enabled:enabled.checked,p_hojas:hojas,p_revision:config.revision});
            aviso('Carta visual guardada');if(S.suc?.id===id&&S.pestana==='ajustes')verAjustes();
          }catch(e){aviso(e.message,true);guardar.disabled=false;}
        }});
        caja.append(guardar);estado.textContent=config.enabled?'Carta visual activa.':'Carta visual desactivada.';
      }catch(e){estado.textContent='No se pudo consultar la carta visual. Probá actualizar.';}
    })();return caja;
  }
  // El editor usa la misma fuente de WAI, sin activar WhatsApp. Verifica
  // la sucursal antes y después de cada operación para no mezclar locales.
  function bloquePedidoWeb(a, id, editable) {
    if(WAI_SLUG||DEMO||a.modo_pedido!=='enlace')return null;
    const host=el('section',{class:'bloque'},el('h3',{text:'Pedidos desde WAI Web'}));
    const estado=el('p',{class:'nota',role:'status',text:'Cargando configuración del local…'});
    host.append(estado);
    const vigente=()=>S.suc?.id===id&&S.pestana==='ajustes'&&host.isConnected;
    const call=(accion,valor=null)=>rpc('wai_pedidos_ajustes_local',{p_sucursal:id,p_accion:accion,p_valor:valor});
    const cargar=async()=>{
      try{
        const d=await call('obtener');if(!vigente())return;
        if(d?.sucursal_id!==id)throw Error('No coincide el local.');
        const url=el('input',{type:'url',maxlength:900,disabled:!editable,placeholder:'https://…'});url.value=d.url||'';
        const texto=el('textarea',{rows:7,maxlength:850,disabled:!editable});texto.value=d.plantilla||'';
        let busy=false;const controles=[];
        const guardar=async(accion,valor)=>{
          if(!vigente()||!editable||busy)return;
          if(accion==='guardar_url'&&!valor&&d.url&&!confirm('¿Quitar el enlace de pedidos de este local?'))return;
          busy=true;controles.forEach(c=>c.disabled=true);
          try{
            const r=await call(accion,valor);if(!vigente())return;
            if(r?.sucursal_id!==id)throw Error('No se confirmó el guardado.');
            url.value=r.url||'';texto.value=r.plantilla||'';estado.textContent='Guardado para este local.';
          }catch(e){if(vigente())estado.textContent=e.message;}
          finally{busy=false;controles.forEach(c=>c.disabled=!editable);}
        };
        const boton=(texto,fn)=>{const b=el('button',{type:'button',class:'boton principal',text:texto,disabled:!editable,onclick:fn});controles.push(b);return b;};
        controles.push(url,texto);
        host.replaceChildren(el('h3',{text:'Pedidos desde WAI Web'}),
          el('p',{class:'nota',text:'Se comparte el enlace y mensaje con WAI de este local. No reactiva WhatsApp. El cliente realiza el pedido en la tienda.'}),
          campo('Enlace de pedidos',url),boton('Guardar enlace',()=>guardar('guardar_url',url.value.trim())),
          campo('Mensaje de pedidos (incluí {{enlace}} una vez)',texto),boton('Guardar mensaje',()=>guardar('guardar_texto',texto.value.trim())),estado);
        estado.textContent='Configuración de '+a.nombre+'.';
      }catch(e){if(vigente())estado.textContent=e.message||'No se pudo consultar la configuración.';}
    };
    // Se lee únicamente al abrir Ajustes; no hay intervalo ni suscripción.
    setTimeout(cargar,0);
    return host;
  }

  function bloquePublicidadWeb(a,id,editable){
    if(WAI_SLUG||DEMO||a.modo_pedido!=='enlace')return null;
    const host=el('section',{class:'bloque'}),estado=el('p',{class:'nota',role:'status',text:'Cargando publicidad…'});
    host.append(el('h3',{text:'Publicidad'}),estado);
    const vigente=()=>S.suc?.id===id&&S.pestana==='ajustes'&&host.isConnected;
    const call=(args={})=>rpc('wai_publicidad_config',{p_sucursal:id,...args});
    setTimeout(async()=>{
      try{
        const d=await call();if(!vigente()||d.sucursal_id!==id)return;
        const texto=el('textarea',{rows:4,maxlength:1000,disabled:!editable});texto.value=d.texto||'';
        const url=el('input',{type:'url',maxlength:1500,disabled:!editable});url.value=d.imagen_url||'';
        const foto=el('input',{type:'file',accept:'image/jpeg,image/png,image/webp',disabled:!editable});
        const btn=el('button',{type:'button',class:'boton principal',text:'Guardar publicidad',disabled:!editable});
        const subir=el('button',{type:'button',class:'boton',text:'Subir foto',disabled:!editable});
        const preview=el('div');
        const pintar=()=>{preview.replaceChildren();if(url.value&&url.value.includes('/gestlok-chat-cartas/'+id+'/'))preview.append(el('img',{src:url.value,alt:'Publicidad de este local',style:'max-width:100%;max-height:180px;object-fit:contain'}));};
        pintar();
        subir.onclick=async()=>{
          const f=foto.files?.[0];if(!f||f.size>2*1024*1024)return aviso('Elegí una foto JPG, PNG o WebP de hasta 2 MB.',true);
          const ext={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'}[f.type];if(!ext)return aviso('Formato no permitido.',true);
          const path=id+'/'+crypto.randomUUID()+'.'+ext;subir.disabled=btn.disabled=true;
          try{const {error}=await sb.storage.from('gestlok-chat-cartas').upload(path,f,{contentType:f.type,upsert:false});if(error)throw error;
            if(!vigente())return;url.value=sb.storage.from('gestlok-chat-cartas').getPublicUrl(path).data.publicUrl;pintar();estado.textContent='Foto subida. Guardá para confirmar la publicidad.';
          }catch(e){estado.textContent=e.message||'No se pudo subir la foto.';}finally{subir.disabled=btn.disabled=!editable;}
        };
        btn.onclick=async()=>{
          if(!vigente())return;
          btn.disabled=subir.disabled=true;
          try{const r=await call({p_accion:'guardar',p_texto:texto.value.trim(),p_imagen_url:url.value.trim(),p_modo:d.modo||'ambos'});
            if(!vigente()||r.sucursal_id!==id)throw Error('No se confirmó el guardado.');
            texto.value=r.texto||'';url.value=r.imagen_url||'';pintar();estado.textContent='Publicidad guardada para este local.';
          }catch(e){estado.textContent=e.message;}finally{btn.disabled=subir.disabled=!editable;}
        };
        host.replaceChildren(el('h3',{text:'Publicidad'}),el('p',{class:'nota',text:'Texto e imagen opcionales, compartidos con WAI de este local. Se envían manualmente, solo a conversaciones que aceptaron promociones.'}),
          campo('Texto',texto),campo('Imagen de este local (URL)',url),campo('Elegir foto',foto),subir,preview,btn,estado);
      }catch(e){if(vigente())estado.textContent=e.message;}
    },0);
    return host;
  }

  function bloqueRetiraWeb(a,id,editable){
    if(WAI_SLUG||DEMO||a.modo_pedido!=='enlace'||!editable)return null;
    const host=el('section',{class:'bloque'},el('h3',{text:'Aviso Retira'}));
    const estado=el('p',{class:'nota',role:'status',text:'Editá el mensaje manual de esta sucursal.'});
    const vigente=()=>S.suc?.id===id&&S.pestana==='ajustes'&&host.isConnected;
    const cargar=el('button',{type:'button',class:'boton',text:'Editar Aviso Retira',onclick:async()=>{
      cargar.disabled=true;
      try{const d=await rpc('panel_web_retira_config',{p_sucursal:id});if(!vigente()||d.sucursal_id!==id)return;
        const texto=el('textarea',{rows:5,maxlength:750});texto.value=d.plantilla||'';
        const guardar=el('button',{type:'button',class:'boton principal',text:'Guardar aviso',onclick:async()=>{
          guardar.disabled=true;try{const r=await rpc('panel_web_retira_config',{p_sucursal:id,p_texto:texto.value.trim()});if(vigente()&&r.sucursal_id===id){texto.value=r.plantilla;estado.textContent='Guardado para este local.';}}catch(e){estado.textContent=e.message;}finally{guardar.disabled=false;}
        }});
        host.replaceChildren(el('h3',{text:'Aviso Retira'}),campo('Mensaje manual',texto),el('p',{class:'nota',text:'Usá {{resena}} si querés incluir el enlace de reseñas de este local. Se omite si no existe.'}),guardar,estado);
      }catch(e){estado.textContent=e.message;}finally{cargar.disabled=false;}
    }});
    host.append(estado,cargar);return host;
  }

  // One explicit read on opening this editor; no WAI runtime or periodic polling.
  function bloqueMenuWeb(a,id){
    const host=el('section',{class:'bloque'},el('h3',{text:'Bienvenida y botones'}));
    const status=el('p',{class:'nota',role:'status',text:'Consultá la configuración compartida de tu local.'});
    const vigente=()=>S.suc?.id===id&&S.pestana==='mensajes'&&host.isConnected;
    const abrir=el('button',{type:'button',class:'boton',text:'Ver bienvenida y botones'});
    host.append(status,abrir);
    const call=(args={})=>rpc('panel_web_menu',{p_sucursal:id,...args});
    function pintar(d){
      if(!vigente()||d.sucursal_id!==id)return;
      const editable=d.editable===true,base=editable?(d.inicio&&typeof d.inicio==='object'?d.inicio:d.inicio_default||d.inicio_actual):d.inicio_actual;
      const menu=structuredClone(base||{pregunta:'',opciones:[]}),lista=el('div'),preview=el('div',{class:'vista-previa'});
      const pregunta=el('input',{type:'text',maxlength:120,disabled:!editable});pregunta.value=menu.pregunta||'';
      const acciones=[['catalogo','Ver carta'],['horario','Horarios y ubicación'],['pedido','Enlace para realizar un pedido'],['humano','Hablar con una persona'],
        ...(d.paginas||[]).map(x=>[x.id,'Foto: '+(x.label||x.titulo||x.id)]),['personalizada','Respuesta personalizada']];
      const custom=()=> 'resp_'+crypto.randomUUID().replaceAll('-','');
      const pintarPreview=()=>preview.replaceChildren(el('strong',{text:pregunta.value||'Bienvenida'}),...(menu.opciones||[]).map(o=>el('span',{class:'estado',text:o.label||'Sin nombre'})));
      pregunta.oninput=()=>pintarPreview();
      function dibujar(){
        lista.replaceChildren(...menu.opciones.map((o,i)=>{
          const label=el('input',{type:'text',maxlength:60,disabled:!editable});label.value=o.label||'';
          label.oninput=()=>{o.label=label.value;pintarPreview();};
          const sel=el('select',{disabled:!editable},...acciones.map(([k,v])=>el('option',{value:k,text:v})));
          const selected=/^resp_[a-f0-9]{32}$/.test(o.id)?'personalizada':o.id;
          if(!acciones.some(([k])=>k===selected))sel.append(el('option',{value:selected,text:'Acción actual: '+selected}));
          sel.value=selected;
          sel.onchange=()=>{o.id=sel.value==='personalizada'?custom():sel.value;delete o.respuesta;delete o.imagen_url;dibujar();};
          const respuesta=el('textarea',{rows:3,maxlength:1000,disabled:!editable});respuesta.value=o.respuesta||'';respuesta.oninput=()=>{o.respuesta=respuesta.value;};
          const foto=el('input',{type:'url',maxlength:900,disabled:!editable});foto.value=o.imagen_url||'';foto.oninput=()=>{if(foto.value.trim())o.imagen_url=foto.value.trim();else delete o.imagen_url;};
          const mover=(delta)=>{[menu.opciones[i],menu.opciones[i+delta]]=[menu.opciones[i+delta],menu.opciones[i]];dibujar();};
          return el('div',{class:'bloque'},campo('Nombre del botón',label),campo('Acción del botón',sel),
            selected==='personalizada'?el('div',{},campo('Respuesta',respuesta),campo('Foto alojada en GESTLOK (URL opcional)',foto)):null,
            editable?el('div',{class:'fila-botones'},
             el('button',{type:'button',class:'boton',text:'Subir',disabled:i===0,onclick:()=>mover(-1)}),
             el('button',{type:'button',class:'boton',text:'Bajar',disabled:i===menu.opciones.length-1,onclick:()=>mover(1)}),
             el('button',{type:'button',class:'boton',text:'Quitar',disabled:menu.opciones.length<=2,onclick:()=>{menu.opciones.splice(i,1);dibujar();}})):null);
        }),...(editable?[el('button',{type:'button',class:'boton',text:'+ Agregar botón',disabled:menu.opciones.length>=6,onclick:()=>{menu.opciones.push({id:custom(),label:'',respuesta:''});dibujar();}})]:[]));
        pintarPreview();
      }
      dibujar();let busy=false;
      const guardar=el('button',{type:'button',class:'boton principal',text:'Guardar bienvenida y botones',disabled:!editable,onclick:async()=>{
        if(!vigente()||busy||!editable)return;
        const opciones=menu.opciones.map(o=>({...o,label:String(o.label||'').trim()}));
        if(!pregunta.value.trim()||opciones.length<2||opciones.length>6||opciones.some(o=>!o.label||(/^resp_/.test(o.id)&&!String(o.respuesta||'').trim()&&!o.imagen_url))||new Set(opciones.map(o=>o.id)).size!==opciones.length||new Set(opciones.map(o=>o.label.toLowerCase())).size!==opciones.length){status.textContent='Completá entre 2 y 6 botones diferentes y sus respuestas.';return;}
        if(!opciones.some(o=>o.id==='pedido')){status.textContent='Conservá el botón para realizar un pedido.';return;}
        if(!confirm(d.franquicia?.modelo?'¿Guardar este menú para todas las sucursales de la franquicia? Mantienen sus enlaces y respuestas locales.':'¿Guardar el menú de este local?'))return;
        busy=true;guardar.disabled=true;lista.inert=true;pregunta.disabled=true;
        try{const r=await call({p_inicio:{pregunta:pregunta.value.trim(),opciones},p_version:d.version});if(vigente()&&r.sucursal_id===id){pintar(r);status.textContent='Menú guardado correctamente.';}}
        catch(e){if(vigente())status.textContent=e.message||'No se pudo guardar.';}
        finally{busy=false;guardar.disabled=false;lista.inert=false;pregunta.disabled=false;}
      }});
      host.replaceChildren(el('h3',{text:'Bienvenida y botones de WAI Web'}),el('p',{class:'nota',text:editable?(d.franquicia?.modelo?'Local modelo: guardar afecta a todas las sucursales de la franquicia.':'Administración de este local.'):'Configuración compartida'+(d.franquicia?.nombre?' desde '+d.franquicia.nombre:'')+'. Solo la administradora del modelo puede cambiarla.'}),
        campo('Mensaje de bienvenida',pregunta),lista,el('h4',{text:'Vista previa (no envía mensajes)'}),preview,editable?guardar:null,status);
      status.textContent='Versión '+d.version+' · '+(editable?'editable':'solo lectura')+'.';
    }
    abrir.onclick=async()=>{abrir.disabled=true;try{pintar(await call());}catch(e){if(vigente())status.textContent=e.message||'No se pudo consultar.';}finally{abrir.disabled=false;}};
    return host;
  }
  function bloqueRespuestasWeb(a,id,editable){
    if(WAI_SLUG||DEMO||a.modo_pedido!=='enlace'||!editable)return null;
    const host=el('section',{class:'bloque'},el('h3',{text:'Respuestas automáticas y fotos'}));
    const estado=el('p',{class:'nota',role:'status',text:'Abrí cada editor cuando necesites cambiar algo de este local.'});
    const cont=el('div');
    const vigente=()=>S.suc?.id===id&&['ajustes','mensajes'].includes(S.pestana)&&host.isConnected;
    const respuestas=el('button',{type:'button',class:'boton',text:'Editar respuestas automáticas',onclick:async()=>{
      respuestas.disabled=true;cont.replaceChildren();
      try{
        const d=await rpc('wai_respuestas_locales',{p_sucursal:id});if(!vigente()||d.sucursal_id!==id)return;
        const campos=[],permitidas=['elogio','ayuda','derivar','consulta','local_cerrado','consulta_abierto','consulta_cerrado','consulta_sin_horario','imagen_reclamo','imagen_comprobante','imagen_desconocida'];
        for(const [k,b] of Object.entries(d.catalogo||{})){
          if(!permitidas.includes(k))continue;const v=d.locales?.[k]||d.base?.[k]||b;
          const texto=el('textarea',{rows:3,maxlength:800});texto.value=v.texto||'';
          const habilitado=el('input',{type:'checkbox',checked:v.habilitado!==false});
          campos.push({k,original:v,texto,habilitado});
          cont.append(el('section',{class:'bloque'},campo(b.titulo,texto),el('label',{class:'check'},habilitado,' Activar respuesta'),el('small',{class:'nota',text:(b.variables||[]).map(x=>'{{'+x+'}}').join(' ')})));
        }
        const guardar=el('button',{type:'button',class:'boton principal',text:'Guardar respuestas',onclick:async()=>{
          if(!vigente())return;const cambios={};for(const x of campos)if(x.texto.value!==x.original.texto||x.habilitado.checked!==(x.original.habilitado!==false))cambios[x.k]={texto:x.texto.value,habilitado:x.habilitado.checked};
          if(!Object.keys(cambios).length)return aviso('Sin cambios.');
          guardar.disabled=true;try{const r=await rpc('wai_respuestas_locales',{p_sucursal:id,p_cambios:cambios,p_version:d.version});if(!vigente()||r.sucursal_id!==id)return;aviso('Respuestas guardadas para este local');cont.replaceChildren();}catch(e){aviso(e.message,true);}finally{guardar.disabled=false;}
        }});
        cont.append(guardar);
      }catch(e){estado.textContent=e.message;}finally{respuestas.disabled=false;}
    }});
    const fotos=el('button',{type:'button',class:'boton',text:'Editar fotos del local',onclick:async()=>{
      fotos.disabled=true;cont.replaceChildren();
      try{
        const rows=await rpc('wai_fotos_locales',{p_sucursal:id});if(!vigente())return;
        for(const p of rows||[]){
          const img=el('img',{src:p.imagen_url||undefined,alt:p.titulo,loading:'lazy',style:'max-width:100%;max-height:160px;object-fit:contain'});
          const input=el('input',{type:'file',accept:'image/jpeg,image/png,image/webp'});
          const guardar=el('button',{type:'button',class:'boton',text:'Actualizar foto',onclick:async()=>{
            const f=input.files?.[0],ext=f&&{'image/jpeg':'jpg','image/png':'png','image/webp':'webp'}[f.type];
            if(!f||!ext||f.size>2*1024*1024)return aviso('Elegí una imagen de hasta 2 MB.',true);
            const path=id+'/'+crypto.randomUUID()+'.'+ext;guardar.disabled=true;
            try{const {error}=await sb.storage.from('gestlok-chat-cartas').upload(path,f,{upsert:false,contentType:f.type});if(error)throw error;
              if(!vigente())return;const url=sb.storage.from('gestlok-chat-cartas').getPublicUrl(path).data.publicUrl;
              const actualizado=await rpc('wai_fotos_locales',{p_sucursal:id,p_clave:p.clave,p_version:p.version,p_url:url});
              const row=actualizado.find(x=>x.clave===p.clave);if(!row||!vigente())return;
              p.version=row.version;p.imagen_url=row.imagen_url;img.src=row.imagen_url;aviso('Foto actualizada para este local.');
            }catch(e){aviso(e.message,true);}finally{guardar.disabled=false;}
          }});
          cont.append(el('section',{class:'bloque'},el('h4',{text:p.titulo}),img,input,guardar));
        }
      }catch(e){estado.textContent=e.message;}finally{fotos.disabled=false;}
    }});
    host.append(estado,respuestas,fotos,cont);
    return host;
  }

  async function verAjustes() {
    contenido.replaceChildren(el('p', {class: 'nota', text: 'Cargando…'}));
    const sucAjustes=S.suc.id;
    let a;
    try { a = await rpc('panel_config', {p_sucursal: sucAjustes}); } catch (e) { if(S.suc.id===sucAjustes&&S.pestana==='ajustes')contenido.replaceChildren(el('p', {class: 'error', text: e.message})); return; }
    const editable = a.nivel === 'configurar';
    const webEnlace=!WAI_SLUG&&a.modo_pedido==='enlace';
    const adminNumero = a.administradora_chat === true || (WAI_SLUG && a.edicion_local === true);
    if(S.suc.id!==sucAjustes||S.pestana!=='ajustes')return;
    const enlace = 'https://gestlok.com.ar/chat/?s=' + encodeURIComponent(a.slug);
    const final = 'https://chat.gestlok.com.ar/' + a.slug;
    const qr = el('div', {class: 'qr', 'aria-label': 'Código QR del chat'});
    try { const q = window.qrcode(0, 'M'); q.addData(enlace); q.make(); qr.append(el('img', {alt: 'QR del chat', src: q.createDataURL(5, 2)})); } catch { /* sin QR */ }
    const f = {};
    const inp = (k, attrs) => { const i = el(attrs.tag || 'input', {...attrs, tag: undefined, disabled: !editable}); i.value = a[k] ?? ''; f[k] = i; return i; };
    const chk = (k, texto) => { const i = el('input', {type: 'checkbox', checked: !!a[k], disabled: !editable}); f[k] = i; return el('label', {class: 'check'}, i, ' ' + texto); };
    const diasNombres=['Lunes','Martes','Miércoles','Jueves','Viernes','Sábado','Domingo'];
    const dias=diasNombres.map((d,i)=>el('label',{class:'check'},el('input',{type:'checkbox',value:String(i+1),checked:(a.dias_apertura||[1,2,3,4,5,6,7]).includes(i+1),disabled:!editable}),' '+d));
    // Los inputs de hora no admiten 24:00; la base usa ese valor para el fin del día.
    const finTurnoVisible=fin=>fin==='24:00'?'00:00':fin;
    const finTurnoGuardado=fin=>fin==='00:00'?'24:00':fin;
    const turnos=Array.from({length:3},(_,i)=>{
      const inicio=el('input',{type:'time',disabled:!editable}),fin=el('input',{type:'time',disabled:!editable});
      inicio.value=a.turnos_chat?.[i]?.inicio||'';fin.value=finTurnoVisible(a.turnos_chat?.[i]?.fin||'');
      return {inicio,fin,vista:el('div',{class:'dos'},campo('Turno '+(i+1)+' · Desde',inicio),campo('Hasta',fin))};
    });
    const seleccionPagos=(k)=>Object.entries(PAGOS).map(([v,t])=>el('label',{class:'check'},el('input',{type:'checkbox',value:v,checked:(a[k]||a.medios_pago||[]).includes(v),disabled:!editable}),' '+t));
    const retiro=seleccionPagos('medios_pago_retiro'),envio=seleccionPagos('medios_pago_envio');
    const seleccion=ls=>ls.map(l=>l.querySelector('input')).filter(i=>i.checked).map(i=>i.value);
    // WAI's methods belong to this local and modality, not to the shared web Chat.
    const editarPagos=(modo,legacy)=>{
      const rows=(Array.isArray(a.wai_medios_pago?.[modo])?a.wai_medios_pago[modo]:
        Object.entries(PAGOS).map(([id,nombre])=>({id,nombre,activo:(a[legacy]||a.medios_pago||[]).includes(id)}))).map(v=>({...v}));
      const cont=el('div',{class:'wai-pagos-editor','data-modalidad':modo}),lista=el('div',{class:'wai-pagos-list'}),hint=el('small',{class:'nota',role:'status'});
      const tipo=el('select',{'aria-label':'Tipo de medio nuevo · '+modo,disabled:!editable});
      const agregar=el('button',{type:'button',class:'boton',text:'+ Agregar medio',disabled:!editable,onclick:()=>{
        if(rows.length>=20)return aviso('Podés guardar hasta 20 medios por modalidad.',true);
        const id=tipo.value==='custom'?'p_'+crypto.randomUUID().replaceAll('-','').slice(0,24):tipo.value;
        const row={id,nombre:PAGOS[id]||'',activo:rows.filter(v=>v.activo).length<5};rows.push(row);render();lista.lastElementChild?.querySelector('input[type="text"]')?.focus();
      }});
      function render(){
        const elegido=tipo.value;
        poner(tipo,el('option',{value:'custom',text:'Otro · nombre personalizado'}),Object.entries(PAGOS).filter(([id])=>!rows.some(v=>v.id===id)).map(([id,nombre])=>el('option',{value:id,text:nombre})));
        if([...tipo.options].some(o=>o.value===elegido))tipo.value=elegido;
        poner(lista,...rows.map((row,i)=>{
          const activo=el('input',{type:'checkbox',checked:row.activo,disabled:!editable,'aria-label':'Habilitar medio '+(i+1)+' · '+modo,onchange:()=>{
            if(activo.checked&&rows.filter(v=>v.activo).length>=5&&!row.activo){activo.checked=false;aviso('WhatsApp admite hasta 5 medios activos por modalidad.',true);return;}
            row.activo=activo.checked;actualizarHint();
          }});
          const nombre=el('input',{type:'text',maxlength:40,required:true,disabled:!editable,'aria-label':'Nombre del medio '+(i+1)+' · '+modo,placeholder:'Ej.: Tarjeta, QR, cheque…',oninput:()=>{row.nombre=nombre.value;}});
          nombre.value=row.nombre;
          const especial=row.id==='efectivo'?'Tipo: efectivo (conserva su configuración)':row.id==='transferencia'?'Tipo: transferencia (conserva el envío de datos)':'';
          return el('div',{class:'wai-pago-row'},activo,el('div',{class:'wai-pago-name'},nombre,especial?el('small',{class:'nota',text:especial}):null),
            editable?el('button',{type:'button',class:'boton wai-pago-quitar','aria-label':'Quitar medio '+(i+1)+' · '+modo,text:'Quitar',onclick:()=>{rows.splice(i,1);render();}}):null);
        }));
        if(!rows.length)lista.append(el('p',{class:'nota',text:'No hay medios agregados.'}));
        actualizarHint();
      }
      function actualizarHint(){hint.textContent=rows.filter(v=>v.activo).length+' de 5 medios activos · podés editar el nombre, marcar, quitar o agregar.';agregar.disabled=!editable||rows.length>=20;}
      cont.append(lista,editable?el('div',{class:'wai-pagos-add'},tipo,agregar):null,hint);render();
      return {vista:cont,value:()=>rows.map(v=>({id:v.id,nombre:v.nombre.trim(),activo:v.activo}))};
    };
    const waiRetiro=WAI_SLUG?editarPagos('retiro','medios_pago_retiro'):null;
    const waiEnvio=WAI_SLUG?editarPagos('delivery','medios_pago_envio'):null;
    const foto=el('input',{type:'file',accept:'image/jpeg,image/png,image/webp',disabled:!editable||DEMO});
    const fotoEstado=el('small',{class:'nota',text:'JPG, PNG o WebP · hasta 2 MB. Solo publicá imágenes de tu carta.'});
    const subirFoto=el('button',{type:'button',class:'boton',text:'Subir foto de la carta',disabled:!editable||DEMO,onclick:async()=>{
      if(!editable||DEMO||S.suc.id!==sucAjustes)return;
      const file=foto.files?.[0],ext={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'}[file?.type];
      if(!file||!ext||file.size>2097152)return aviso('Elegí una imagen JPG, PNG o WebP de hasta 2 MB.',true);
      subirFoto.disabled=true;
      try{
        const path=sucAjustes+'/'+crypto.randomUUID()+'.'+ext;
        const bucket=sb.storage.from('gestlok-chat-cartas');
        const {error}=await bucket.upload(path,file,{contentType:file.type,upsert:false});
        if(error)throw error;
        f.carta_imagen_url.value=bucket.getPublicUrl(path).data.publicUrl;
        fotoEstado.textContent='Foto cargada. Tocá Guardar ajustes para publicarla en esta carta.';
      }catch(e){aviso('No pudimos subir la foto. Probá con otra imagen.',true);}
      finally{subirFoto.disabled=false;}
    }});
    const form = el('form', {class: 'ajustes', onsubmit: async e => {
      e.preventDefault();
      if(!editable||S.suc.id!==sucAjustes)return;
      const diasElegidos=seleccion(dias).map(Number),horas=turnos.filter(t=>t.inicio.value||t.fin.value).map(t=>({inicio:t.inicio.value,fin:finTurnoGuardado(t.fin.value)}));
      if(!diasElegidos.length)return aviso('Elegí al menos un día de apertura.',true);
      if(horas.some(t=>!t.inicio||!t.fin))return aviso('Completá cada turno: «Desde» y «Hasta».',true);
      if(horas.some(t=>t.inicio>=t.fin))return aviso('En cada turno, «Hasta» debe ser posterior a «Desde». Usá 00:00 para el cierre a medianoche.',true);
      horas.sort((a,b)=>a.inicio.localeCompare(b.inicio));
      if(horas.some((t,i)=>i&&horas[i-1].fin>t.inicio))return aviso('Los turnos se superponen.',true);
      const pagosRetiro=seleccion(retiro),pagosEnvio=seleccion(envio);
      const elegidos=[...new Set([...pagosRetiro,...pagosEnvio])];
      const waiPagos=WAI_SLUG?{retiro:waiRetiro.value(),delivery:waiEnvio.value()}:null;
      if (!f.acepta_retiro.checked && !f.acepta_envio.checked) return aviso('Elegí retiro, envío o ambos.', true);
      if(waiPagos){
        const normalizar=v=>v.toLowerCase().replace(/[áéíóúü]/g,c=>'aeiouu'['áéíóúü'.indexOf(c)]).replace(/[^a-z0-9ñ]+/g,' ').trim();
        for(const [modo,ls] of Object.entries(waiPagos)){
          const activos=ls.filter(v=>v.activo).length;
          if(ls.some(v=>!normalizar(v.nombre))||new Set(ls.map(v=>normalizar(v.nombre))).size!==ls.length)return aviso('Ingresá nombres distintos para los medios de pago de '+modo+'.',true);
          if(activos>5)return aviso('WhatsApp admite hasta 5 medios activos por modalidad.',true);
          if(!activos&&(modo==='retiro'?f.acepta_retiro.checked:f.acepta_envio.checked))return aviso('Activá al menos un medio de pago para '+modo+'.',true);
        }
      }else if(!pagosRetiro.length||!pagosEnvio.length||!elegidos.length)return aviso('Seleccioná al menos un medio de pago por modalidad.',true);
      const costoEnvio = Number(f.envio_costo.value || 0);
      const pedidoMinimo = Number(f.pedido_minimo.value || 0);
      const pctEfectivo = Number(f.descuento_efectivo_pct.value || 0);
      if (!Number.isFinite(pctEfectivo) || pctEfectivo < 0 || pctEfectivo > 50)
        return aviso('El descuento por pago en efectivo debe estar entre 0 y 50 %.', true);
      if (!Number.isFinite(costoEnvio) || costoEnvio < 0 || costoEnvio >= 1000000)
        return aviso('El costo de envío debe estar entre $0 y $999.999.', true);
      if (!Number.isFinite(pedidoMinimo) || pedidoMinimo < 0 || pedidoMinimo >= 10000000)
        return aviso('El pedido mínimo debe estar entre $0 y $9.999.999.', true);
      try {
        await rpc('panel_config_guardar', {p_sucursal: sucAjustes, p_version: a.version, p_config: {
          activa: f.activa.checked, horario: horas.length ? (diasElegidos.length===7?'Todos los días':diasElegidos.map(d=>diasNombres[d-1]).join(', '))+' · '+horas.map(t=>t.inicio+' a '+finTurnoVisible(t.fin)).join(' y ') : f.horario.value, direccion: f.direccion.value,
          dias_apertura:diasElegidos, turnos_chat:horas,
          ...(waiPagos?{wai_medios_pago:waiPagos}:{medios_pago_retiro:pagosRetiro,medios_pago_envio:pagosEnvio,medios_pago:elegidos}),
          ...((WAI_SLUG||webEnlace)?{demora_retiro:f.demora_retiro.value,demora_envio:f.demora_envio.value}:{}),
          datos_transferencia:f.datos_transferencia.value, carta_texto:f.carta_texto.value,
          carta_imagen_url:f.carta_imagen_url.value.trim(), ubicacion_url:f.ubicacion_url.value.trim(), reservas_info:f.reservas_info.value,
          acepta_retiro: f.acepta_retiro.checked, acepta_envio: f.acepta_envio.checked, envio_costo: costoEnvio,
          envio_zona: f.envio_zona.value, pedido_minimo: pedidoMinimo,
          descuento_efectivo_pct: Math.round(pctEfectivo * 100) / 100,
          descuento_efectivo_entrega: f.descuento_efectivo_entrega.value,
          precio_efectivo_en_carta: f.precio_efectivo_en_carta.checked}});
        aviso('Ajustes guardados'); verAjustes();
      } catch (err) { aviso(err.message, true); }
    }},
    el('section', {class: 'bloque'}, el('h3', {text: 'Enlace para clientes'}),
      el('p', {class: 'enlace-publico'}, el('a', {href: enlace, target: '_blank', rel: 'noopener', text: enlace})),
      el('div', {class: 'fila-botones'}, el('button', {type: 'button', class: 'boton', text: 'Copiar enlace', onclick: async () => {
        try { await navigator.clipboard.writeText(enlace); aviso('Enlace copiado'); } catch { aviso('No se pudo copiar', true); } }})),
      qr, el('p', {class: 'nota', text: 'Cuando esté listo el subdominio, el enlace será ' + final + '.'})),
    el('section', {class: 'bloque'}, el('h3', {text: 'Estado'}), chk('activa', 'Chat abierto: los clientes pueden escribir y pedir')),
    el('section', {class: 'bloque'}, el('h3', {text: 'Lo que ve el cliente'}),
      campo('Horario que ve el cliente', inp('horario', {type: 'text', maxlength: '300', placeholder: 'Ej.: Todos los días de 11 a 15 y de 19 a 23'})),
      (f.horarioAyuda = el('small', {class: 'ayuda'})),
      campo('Dirección del local', inp('direccion', {type: 'text', maxlength: '200'})),
      campo('Ubicación · enlace de Maps',inp('ubicacion_url',{type:'url',maxlength:1500,placeholder:'https://maps.app.goo.gl/…'})),
      campo('Reservas · instrucciones del local',inp('reservas_info',{tag:'textarea',rows:3,maxlength:500,placeholder:'Si acepta reservas, indicá cómo solicitarlas. No se confirman automáticamente.'}))),
    el('section',{class:'bloque'},el('h3',{text:'Días y horarios de apertura'}),
      el('p',{class:'nota',text:'Elegí los días hábiles y hasta tres turnos diarios. Si dejás los turnos vacíos, el estado seguirá siendo manual. Los turnos deben terminar el mismo día. Para cerrar a medianoche, elegí 00:00 en Hasta.'}),
      el('div',{class:'medios'},dias),turnos.map(t=>t.vista)),
    el('section',{class:'bloque'},el('h3',{text:'Carta para clientes'}),
      el('p',{class:'nota',text:'La carta con precios y productos se edita en Carta. También podés mostrar un texto o una foto propia de esta sucursal.'}),
      campo('Carta en texto',inp('carta_texto',{tag:'textarea',rows:6,maxlength:6000})),
      campo('Foto de carta (URL HTTPS)',inp('carta_imagen_url',{type:'url',maxlength:1500,placeholder:'https://…/carta.jpg'})),
      campo('O subí tu foto',foto),subirFoto,fotoEstado,
      el('p',{class:'nota',text:'Para importar productos y precios desde una foto, usá Carta → Importar carta. La foto de referencia no cambia los precios del carrito.'})),

    el('section', {class: 'bloque'}, el('h3', {text: 'Entrega y pago'}), chk('acepta_retiro', 'Retiro en el local'), chk('acepta_envio', 'Envío a domicilio'),
      el('div', {class: 'dos'}, campo('Costo de envío', inp('envio_costo', {type: 'number', min: '0', step: '1', inputmode: 'numeric'})),
        campo('Pedido mínimo', inp('pedido_minimo', {type: 'number', min: '0', step: '1', inputmode: 'numeric'}))),
      campo('Zona de envío', inp('envio_zona', {type: 'text', maxlength: '300', placeholder: 'Ej.: barrios o localidades a los que llegás'})),
      (WAI_SLUG||webEnlace)?el('div',{class:'dos'},campo('Tiempo estimado de retiro',inp('demora_retiro',{type:'text',maxlength:80,placeholder:'Ej.: 15 a 20 minutos'})),campo('Tiempo estimado de delivery',inp('demora_envio',{type:'text',maxlength:80,placeholder:'Ej.: 35 a 45 minutos'}))):null,
      el('p', {class:'nota',text:'Configurá los medios de pago independientemente para retiro y delivery.'}),
      el('p',{class:'etiqueta',text:'Medios de pago · retiro'}),waiRetiro?waiRetiro.vista:el('div',{class:'medios'},retiro),
      el('p',{class:'etiqueta',text:'Medios de pago · delivery'}),waiEnvio?waiEnvio.vista:el('div',{class:'medios'},envio),
      campo('Alias / datos de transferencia',inp('datos_transferencia',{tag:'textarea',rows:3,maxlength:700,placeholder:'Alias, titular, CBU/CVU. Los datos se comparten cuando el gerente lo autoriza.'})),
      el('p',{class:'nota',text:'Los datos bancarios no se publican ni se confirman pagos automáticamente.'})),
    // Descuento por pagar en efectivo: lo define cada local (0 = sin descuento). No es una regla de la app.
    el('section', {class: 'bloque'}, el('h3', {text: 'Descuento por pago en efectivo'}),
      el('div', {class: 'dos'}, campo('Descuento (%)', inp('descuento_efectivo_pct', {type: 'number', min: '0', max: '50', step: '0.5', inputmode: 'decimal'})),
        campo('Vale para', (() => { const sel = el('select', {disabled: !editable},
          [['envio', 'Pedidos con envío'], ['retiro', 'Pedidos para retirar'], ['ambas', 'Envío y retiro']].map(([v, t]) =>
            el('option', {value: v, text: t})));
          sel.value = a.descuento_efectivo_entrega || 'envio'; f.descuento_efectivo_entrega = sel; return sel; })())),
      chk('precio_efectivo_en_carta', 'Mostrar en la carta el precio de las promos pagando en efectivo'),
      el('p', {class: 'nota', text: 'Con 0 % no se aplica ningún descuento. Las promos marcadas «sin descuento» nunca lo llevan.'})),
    editable ? el('button', {type: 'submit', class: 'boton principal ancho', text: 'Guardar ajustes'})
      : el('p', {class: 'nota', text: 'Los ajustes del local los cambia el dueño, gerente autorizado o la administradora.'}));
    // Link de reseñas de Google: lo cambian el dueño, el gerente del local y la administradora (por ejemplo, si el
    // local se muda). Es el mismo dato de Mensajes → «Al terminar el pedido»; se manda la configuración de mensajes
    // completa para no borrar las otras plantillas.
    const puedeResena = puede('gestionar');
    const linkResena = el('input', {type: 'url', maxlength: '300', inputmode: 'url', placeholder: 'https://g.page/r/…/review', disabled: !puedeResena});
    linkResena.value = a.mensajes?.resena_url || '';
    const resenaForm = el('form', {class: 'ajustes', onsubmit: async e => {
      e.preventDefault();
      const url = linkResena.value.trim();
      if (url && motor?.urlResena && !motor.urlResena(url)) return aviso('El link de reseñas tiene que ser de Google (g.page, maps.app.goo.gl o google.com) y empezar con https://', true);
      const mensajes = {};
      for (const [k, v] of Object.entries(a.mensajes || {})) if (typeof v === 'string' && v.trim()) mensajes[k] = v;
      mensajes.resena_url = url;
      try {
        await rpc('panel_config_guardar', {p_sucursal: sucAjustes, p_version: a.version, p_config: {mensajes}});
        aviso(url ? 'Link de reseñas guardado' : 'Link de reseñas quitado'); verAjustes();
      } catch (err) { aviso(err.message, true); }
    }},
    el('section', {class: 'bloque'}, el('h3', {text: 'Reseñas de Google'}),
      el('p', {class: 'nota', text: 'Cuando el pedido está listo o enviado, el cliente recibe el botón «Dejar mi reseña en Google» con este link. Si el local se muda o cambia de ficha en Google, cambialo acá.'}),
      campo('Link de reseñas de Google de este local', linkResena),
      el('small', {class: 'ayuda', text: 'En Google Maps, en la ficha del local: «Pedir reseñas» o «Compartir perfil» → copiar el link. Vacío = no se invita a reseñar.'}),
      puedeResena ? el('button', {type: 'submit', class: 'boton ancho', text: 'Guardar link de reseñas'})
        : el('p', {class: 'nota', text: 'Solo el dueño, el gerente del local o la administradora pueden cambiarlo.'})));
    // Cómo llegan los clientes al chat: respuesta automática de WhatsApp Business y cartel con QR.
    const textoWhatsApp = 'Hola, gracias por comunicarse con ' + [a.empresa, a.nombre].filter(Boolean).join(' ') +
      '. Para hacer su pedido más rápido, ingrese aquí: ' + enlace +
      ' — vea la carta con precios, arme su pedido y le avisamos cuando esté listo.';
    const cajaTexto = el('textarea', {rows: '4', readonly: true, 'aria-label': 'Texto para WhatsApp Business'}); cajaTexto.value = textoWhatsApp;
    const imprimirCartel = () => {
      let img = '';
      try { const q = window.qrcode(0, 'M'); q.addData(enlace); q.make(); img = q.createDataURL(12, 4); } catch { /* sin QR */ }
      if (!img) return aviso('No se pudo generar el QR en este dispositivo.', true);
      const w = window.open('', '_blank');
      if (!w) return aviso('Permití las ventanas emergentes para imprimir el cartel.', true);
      const esc = t => String(t || '').replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
      w.document.write('<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Cartel QR · ' + esc(a.nombre) + '</title>' +
        '<style>@page{size:A4;margin:14mm}body{margin:0;font-family:Arial,Helvetica,sans-serif;color:#12345a;text-align:center}' +
        '.c{border:3px solid #12345a;border-radius:18px;padding:28px 20px;max-width:560px;margin:0 auto}' +
        'h1{font-size:34px;margin:0 0 6px}h2{font-size:22px;font-weight:600;margin:0 0 18px;color:#2a5a86}' +
        'img{width:320px;height:320px;image-rendering:pixelated}p{font-size:20px;margin:16px 0 4px}small{display:block;font-size:13px;color:#536b80;word-break:break-all}' +
        '.pie{margin-top:18px;font-size:12px;color:#8193a5}</style></head><body><div class="c">' +
        '<h1>' + esc([a.empresa, a.nombre].filter(Boolean).join(' · ')) + '</h1><h2>Hacé tu pedido desde el celular</h2>' +
        '<img alt="QR del chat de pedidos" src="' + img + '">' +
        '<p>Escaneá el código, mirá la carta con precios y armá tu pedido.</p><small>' + esc(enlace) + '</small>' +
        '<div class="pie">GESTLOK Chat</div></div></body></html>');
      w.document.close();
      // Sin <script> dentro del cartel: la impresión la pide esta página (compatible con la política de seguridad).
      setTimeout(() => { try { w.focus(); w.print(); } catch { /* el usuario puede imprimir con Ctrl+P */ } }, 400);
    };
    const llevar = el('section', {class: 'bloque'}, el('h3', {text: 'Cómo llegan tus clientes al chat'}),
      el('p', {class: 'nota', text: 'Pegá este texto en WhatsApp Business → Herramientas para la empresa → «Mensaje de bienvenida» y «Mensaje de ausencia». Así, cada cliente que escribe recibe el link del chat automáticamente.'}),
      campo('Texto para WhatsApp Business', cajaTexto),
      el('div', {class: 'fila-botones'},
        el('button', {type: 'button', class: 'boton', text: 'Copiar texto para WhatsApp', onclick: async () => {
          try { await navigator.clipboard.writeText(textoWhatsApp); aviso('Texto copiado'); } catch { cajaTexto.select(); aviso('Seleccionalo y copialo', true); } }}),
        el('button', {type: 'button', class: 'boton', text: 'Imprimir cartel con QR', onclick: imprimirCartel})),
      el('p', {class: 'nota', text: 'El cartel sirve para el mostrador, la vidriera, las bolsas y los volantes. Imprimilo en A4 o guardalo como PDF.'}));
    // Contacto externo por sucursal. No sincroniza pedidos ni mensajes con WhatsApp.
    const numeroWhatsApp = el('input', {type:'tel', inputmode:'tel', maxlength:'24',
      placeholder:'Ej.: 5491100000000', disabled:!adminNumero});
    numeroWhatsApp.value = a.whatsapp_local || '';
    const contactoWhatsApp = el('form', {class:'ajustes', onsubmit:async e=>{
      e.preventDefault();
      if(!adminNumero)return;
      const telefono = numeroWhatsApp.value.replace(/\D/g,'');
      if (telefono && !/^[1-9][0-9]{7,14}$/.test(telefono))
        return aviso('Ingresá un número internacional válido, por ejemplo 5491171446654.',true);
      try {
        await rpc('panel_whatsapp_guardar', {p_sucursal:sucAjustes,p_whatsapp:telefono,p_version:a.version});
        aviso('WhatsApp del local guardado');verAjustes();
      } catch(err) {aviso(err.message,true);}
    }},
    el('section', {class:'bloque'},
      el('h3', {text:'WhatsApp del local'}),
      el('p', {class:'nota',text:'Solo aparece el ícono en el chat público. Abre el WhatsApp de esta sucursal, sin enviar pedidos ni conectar mensajes externos.'}),
      campo('Número con código de país, sin + ni espacios',numeroWhatsApp),
      adminNumero ? el('button',{type:'submit',class:'boton ancho',text:'Guardar WhatsApp'})
        : el('p',{class:'nota',text:'Solo la administradora de GESTLOK puede cargar o cambiar este número. Pedile la habilitación.'})));
    // Canal de atención opcional por sucursal. Solicitud != conexión.
    const canalId=S.suc.id;
    const canalEstado=el('p',{class:'nota',role:'status','aria-live':'polite',text:'Consultando estado de vinculación…'});
    const canalPedir=el('button',{type:'button',class:'boton principal ancho',text:'Solicitar vinculación de WhatsApp',disabled:true});
    const canalCancelar=el('button',{type:'button',class:'boton ancho',text:'Cancelar solicitud',disabled:true,hidden:true});
    const canalWhatsApp=el('section',{class:'bloque'},
      el('h3',{text:'Canales de atención'}),
      el('p',{text:'WAI Web · '+(a.activa?'Activo':'Pausado')}),
      el('h4',{text:'GESTLOK WAI · conexión oficial con WhatsApp Business'}),
      el('p',{text:a.whatsapp_local?'Número de contacto: +'+a.whatsapp_local:'Guardá primero el número del local.'}),
      canalEstado,el('p',{class:'nota',text:'Las solicitudes no conectan el número. La persona titular debe autorizar la vinculación oficial de Meta. Hasta verificarla, no se leen ni envían mensajes.'}),
      el('p',{class:'nota',text:'Respuestas automáticas: desactivadas. Confirmación de pedidos: manual. Sin envíos de pago autorizados.'}),
      editable&&!DEMO?el('div',{class:'fila-botones'},canalPedir,canalCancelar):el('p',{class:'nota',text:DEMO?'Demostración: no se solicitan conexiones reales.':'Solo el dueño o la administradora gestionan la solicitud.'}));
    const canalVigente=()=>S.suc?.id===canalId&&S.pestana==='ajustes';
    const canalMostrar=r=>{
      if(!canalVigente())return;
      const pendiente=r?.estado==='pendiente';
      canalEstado.textContent=pendiente?(r.numero_actual===false?'Número modificado · cancelá la solicitud anterior y creá otra.':'Solicitud registrada · falta autorización de Meta.'):
        'No vinculado · sin acceso a los mensajes de WhatsApp.';
      canalPedir.hidden=!r?.puede_solicitar;
      canalPedir.disabled=!r?.puede_solicitar||!editable||DEMO||pendiente||!a.whatsapp_local;
      canalCancelar.hidden=!pendiente||!r?.puede_solicitar;canalCancelar.disabled=!r?.puede_solicitar||!editable||DEMO||!pendiente;
    };
    const canalAccion=async accion=>{
      if(!editable||DEMO||!canalVigente())return;
      canalPedir.disabled=true;canalCancelar.disabled=true;
      try{const r=await rpc('panel_whatsapp_solicitud',{p_sucursal:canalId,p_accion:accion});canalMostrar(r);}
      catch(e){if(canalVigente()){canalEstado.textContent='No se confirmó el cambio. Volvé a abrir Ajustes.';aviso(e.message,true);}}
    };
    canalPedir.addEventListener('click',()=>canalAccion('solicitar'));
    canalCancelar.addEventListener('click',()=>canalAccion('cancelar'));
    if(DEMO){canalEstado.textContent='Demostración · no vinculado.';}
    else if(!ADMIN_CONFIG&&!WAI_SLUG&&!webEnlace) void rpc('panel_whatsapp_solicitud',{p_sucursal:canalId}).then(canalMostrar).catch(()=>{if(canalVigente())canalEstado.textContent='No pudimos consultar el estado. No se puede solicitar una conexión todavía.';});
    // Campañas únicamente con consentimiento del cliente. Avisos de estado siempre separados.
    const pushCampanas=el('section',{class:'bloque'},
      el('h3',{text:'Notificaciones a clientes'}),
      el('p',{class:'nota',text:'Los clientes pueden permitir avisos de sus pedidos. Las promociones son opcionales y se envían solamente a quienes también aceptaron recibirlas.'}));
    const pushEstado=el('p',{class:'nota',role:'status','aria-live':'polite',text:'Consultando…'});
    const activo=el('input',{type:'checkbox',disabled:!editable});
    const textoPromo=el('textarea',{rows:'3',maxlength:'150',
      placeholder:'Ej.: Hoy 2 empanadas + 1 salsa a precio especial.',disabled:!editable});
    const enviarPromo=el('button',{type:'button',class:'boton',text:'Enviar promoción a suscriptores',
      disabled:!editable,onclick:async()=>{
        const mensaje=textoPromo.value.trim();
        if(mensaje.length<10)return aviso('Escribí una promoción de al menos 10 caracteres.',true);
        if(!window.confirm('¿Enviar esta promoción a los clientes que aceptaron notificaciones de esta sucursal?'))return;
        try{
          await rpc('panel_push_promociones',{p_sucursal:S.suc.id,p_mensaje:mensaje});
          textoPromo.value='';aviso('Promoción programada para suscriptores.');
        }catch(e){aviso(e.message,true);}
      }});
    activo.addEventListener('change',async()=>{
      try{
        const r=await rpc('panel_push_promociones',{p_sucursal:S.suc.id,p_enabled:activo.checked});
        activo.checked=r.enabled===true;textoPromo.disabled=!editable||!activo.checked;
        enviarPromo.disabled=!editable||!activo.checked;
        pushEstado.textContent=activo.checked?'Promociones habilitadas para esta sucursal.':'Promociones deshabilitadas.';
        aviso('Preferencia guardada');
      }catch(e){activo.checked=!activo.checked;aviso(e.message,true);}
    });
    pushCampanas.append(
      el('label',{class:'check'},activo,' Permitir campañas de promociones'),
      pushEstado,el('label',{class:'campo'},el('span',{text:'Mensaje promocional'}),textoPromo),
      enviarPromo,
      el('p',{class:'nota',text:'Máximo una campaña cada 24 horas. No se envía nada a clientes sin permiso explícito.'}));
    const suscripcion = editable && !ADMIN_CONFIG && !WAI_SLUG ? bloqueSuscripcion() : null;
    const gerentes = editable && !ADMIN_CONFIG && !WAI_SLUG ? bloqueGerentes() : null;
    // QA B1/U3: con turnos cargados, el horario que ve el cliente sale solo de los turnos (una sola fuente).
    const textoTurnos=()=>{const d=seleccion(dias).map(Number),h=turnos.filter(t=>t.inicio.value&&t.fin.value).map(t=>({inicio:t.inicio.value,fin:t.fin.value})).sort((x,y)=>x.inicio.localeCompare(y.inicio));
      return h.length&&d.length?(d.length===7?'Todos los días':d.map(n=>diasNombres[n-1]).join(', '))+' · '+h.map(t=>t.inicio+' a '+t.fin).join(' y '):'';};
    const libre={valor:f.horario.value};
    const syncHorario=()=>{const t=textoTurnos();
      if(t){if(!f.horario.readOnly)libre.valor=f.horario.value;f.horario.value=t;f.horario.readOnly=true;f.horarioAyuda.textContent='Se arma solo con los días y turnos de abajo. Es el mismo horario que usa el bot para decir si está abierto.';}
      else{if(f.horario.readOnly)f.horario.value=libre.valor;f.horario.readOnly=false;f.horarioAyuda.textContent='Solo se usa si no cargás turnos. Con turnos, se reemplaza por ellos.';}};
    for(const t of turnos){t.inicio.addEventListener('input',syncHorario);t.fin.addEventListener('input',syncHorario);}
    for(const l of dias)l.querySelector('input').addEventListener('change',syncHorario);
    syncHorario();
    contenido.replaceChildren(...[suscripcion, form, bloquePedidoWeb(a,sucAjustes,editable), bloquePublicidadWeb(a,sucAjustes,editable), bloqueRetiraWeb(a,sucAjustes,editable), bloqueRespuestasWeb(a,sucAjustes,editable), WAI_SLUG?null:bloqueCartaVisual(a,editable), gerentes, resenaForm, WAI_SLUG?null:llevar, WAI_SLUG?null:contactoWhatsApp, ADMIN_CONFIG||WAI_SLUG||webEnlace?null:canalWhatsApp, ADMIN_CONFIG||WAI_SLUG||webEnlace?null:pushCampanas].filter(Boolean));
    if(ADMIN_CONFIG||WAI_SLUG||webEnlace)return;
    try{
      const p=await rpc('panel_push_promociones',{p_sucursal:S.suc.id});
      if(S.pestana!=='ajustes')return;
      activo.checked=p.enabled===true;
      pushEstado.textContent=activo.checked?'Promociones habilitadas.':'Promociones deshabilitadas.';
      textoPromo.disabled=!editable||!activo.checked;
      enviarPromo.disabled=!editable||!activo.checked;
    }catch(e){pushEstado.textContent='No pudimos cargar los permisos promocionales.';activo.disabled=true;}

  }

  // ------------------------------------------------------------------------------------------- historial diario de demanda por sucursal
  // Agenda privada por sucursal. No se altera la sesión de WhatsApp ni se activa el canal.
  const numeroInternacional = v => String(v || '').trim().replace(/[\s()-]/g,'');
  const claveExclusion = v => numeroInternacional(v).replace(/^\+54(?:9)?([0-9]{10})$/,'AR:$1');
  async function verExcluidos() {
    if (!puede('configurar')) return;
    const id = S.suc.id;
    const numero = el('input',{id:'excluidos-numero',type:'tel',inputmode:'tel',autocomplete:'off',maxlength:40,required:true,placeholder:'+5491100000000'});
    const nombre = el('input',{id:'excluidos-nombre',type:'text',autocomplete:'off',maxlength:60,placeholder:'Dueña, gerente, proveedor…'});
    const agregar = el('button',{class:'boton principal',type:'submit',text:'Agregar a exclusiones',disabled:true});
    const estado = el('p',{role:'status','aria-live':'polite',class:'nota',text:'Cargando números…'});
    const lista = el('div',{id:'excluidos-lista',class:'excluidos-lista'});
    const form = el('form',{class:'excluidos-form',onsubmit:e=>{
      e.preventDefault();
      const n=numeroInternacional(numero.value);
      if(!/^\+[1-9]\d{7,14}$/.test(n)||(n.startsWith('+54')&&!/^\+54(9)?\d{10}$/.test(n))){estado.textContent='Ingresá el número internacional completo. Argentina: +549 y 10 dígitos para celulares, o +54 y 10 dígitos para líneas fijas.';return;}
      void trabajar('agregar',n,nombre.value.trim());
    }},campo('Número de WhatsApp (con código de país)',numero),el('p',{class:'nota',text:'Ejemplo: +5491100000000. No uses 0 ni 15 de la marcación local.'}),campo('Referencia (opcional)',nombre),agregar);
    const caja = el('section',{class:'bloque excluidos-panel'},el('h2',{text:'Números excluidos · '+S.suc.nombre}),
      el('p',{class:'nota',text:'El asistente no procesa ni responde mensajes de estos números por WhatsApp. Podés conversar normalmente desde WhatsApp: no se bloquea el contacto. La lista es privada de esta sucursal y no activa el canal.'}),
      DEMO?el('p',{class:'nota',text:'Demostración: usá números ficticios. Los cambios no se guardan en el servidor.'}):null,
      form,estado,lista);
    poner(contenido,caja);
    const vigente=()=>caja.isConnected&&S.suc?.id===id&&S.pestana==='excluidos'&&puede('configurar');
    let ocupado=false,cargado=false;
    function bloquear(){
      form.querySelectorAll('input,button').forEach(n=>{n.disabled=ocupado||!cargado;});
      lista.querySelectorAll('button').forEach(n=>{n.disabled=ocupado;});
      caja.setAttribute('aria-busy',String(ocupado));
    }
    function pintar(numeros){
      poner(lista,...(numeros.length?numeros.map(item=>el('div',{class:'excluidos-fila'},
        el('div',{},el('strong',{text:item.nombre||'Sin referencia'}),el('span',{text:item.numero})),
        el('button',{class:'boton',type:'button',text:'Quitar','aria-label':'Quitar '+item.numero,onclick:()=>{
          if(vigente()&&!ocupado&&confirm('¿Quitar este número de las exclusiones? El asistente podrá volver a responderle cuando WhatsApp esté activo.'))void trabajar('quitar',item.numero);
        }}))):[el('p',{class:'nota',text:'No hay números excluidos en esta sucursal.'})]));
    }
    async function trabajar(accion,n=null,ref=null){
      if(ocupado||!vigente())return;
      ocupado=true;bloquear();estado.textContent=accion==='ver'?'Cargando números…':'Guardando…';
      try{
        const r=await rpc('panel_whatsapp_excluidos',{p_sucursal:id,p_accion:accion,p_numero:n,p_nombre:ref});
        if(!vigente())return;
        if(!Array.isArray(r?.numeros))throw Error('No se pudo verificar la lista. Probá de nuevo.');
        cargado=true;pintar(r.numeros);
        estado.textContent=accion==='agregar'?(r.cambio?'Número excluido correctamente.':'Ese número ya estaba excluido.'):
          accion==='quitar'?(r.cambio?'Número quitado de las exclusiones.':'Ese número ya no estaba excluido.'):'Lista actualizada.';
        if(accion==='agregar'){numero.value='';nombre.value='';}
      }catch(err){
        if(!vigente())return;
        estado.textContent=err.message;
        if(accion==='ver')poner(lista,el('button',{class:'boton',type:'button',text:'Reintentar',onclick:()=>void trabajar('ver')}));
      }finally{ocupado=false;if(vigente())bloquear();}
    }
    await trabajar('ver');
  }

  async function verReporte() {
    const id=S.suc.id,dias=S.reporteDias;
    contenido.replaceChildren(
      el('h2',{text:'Historial diario · Pedidos por GESTLOK Chat'}),
      el('p',{class:'nota',text:'Pedidos registrados en el sistema, agrupados por día y tipo de entrega. Los cancelados y rechazados se informan por separado.'}),
      el('div',{class:'filtros'},[7,30,90].map(n=>el('button',{type:'button',class:'chip',
        'aria-pressed':String(n===S.reporteDias),text:'Últimos '+n+' días',onclick:()=>{S.reporteDias=n;verReporte();}}))),
      el('p',{class:'nota',text:'Consultando registros…'}));
    let registros;
    try {registros=await rpc('panel_reporte_diario',{p_sucursal:id,p_dias:dias});}
    catch(e){contenido.append(el('p',{class:'error',text:e.message}));return;}
    if(S.pestana!=='reporte'||S.suc.id!==id||S.reporteDias!==dias)return;
    // La base calcula por sucursal y excluye pedidos de prueba; sólo lo ve personal habilitado.
    // Si aún no se publicó la migración, el historial diario sigue funcionando.
    let metricas=null;
    try { metricas=await rpc('panel_metricas',{p_sucursal:id,p_dias:dias}); } catch { /* sin métricas */ }
    if(S.pestana!=='reporte'||S.suc.id!==id||S.reporteDias!==dias)return;
    const acum=(k)=>registros.reduce((s,r)=>s+Number(r[k]||0),0);
    const resumen=el('div',{class:'reporte-resumen'},
      ...[['Pedidos recibidos','total'],['Retiro','retiro'],['Delivery','delivery'],
        ['Programados','programados']].map(([titulo,key])=>el('div',{class:'reporte-cifra'},
          el('small',{text:titulo}),el('strong',{text:String(acum(key))}))));
    const indicadores=metricas?el('section',{class:'reporte-indicadores','aria-label':'Indicadores del local'},
      el('h3',{text:'Indicadores del período'}),
      el('div',{class:'reporte-resumen'},
        ...[
          ['Pedidos aceptados',String(metricas.pedidos_aceptados||0)],
          ['Importe de pedidos aceptados',pesos(metricas.monto_aceptados)],
          ['Tiempo medio hasta confirmar',metricas.tiempo_confirmacion_min == null?'Sin datos':metricas.tiempo_confirmacion_min+' min'],
          ['Clientes frecuentes',String(metricas.clientes_frecuentes||0)]
        ].map(([titulo,valor])=>el('div',{class:'reporte-cifra'},el('small',{text:titulo}),el('strong',{text:valor})))),
      el('p',{class:'nota',text:'Importe estimado de pedidos aceptados, no dinero cobrado en caja.'}),
      el('h3',{text:'Productos más pedidos'}),
      Array.isArray(metricas.productos_top)&&metricas.productos_top.length
        ? el('ol',{class:'reporte-top'},metricas.productos_top.map(p=>
          el('li',{},el('span',{text:p.nombre}),el('strong',{text:p.unidades+' uds.'}))))
        : el('p',{class:'nota',text:'Aún no hay productos en pedidos aceptados.'})) : null;
    // Resumen por mes y ahorro estimado frente a una app de delivery con comisión. El % lo elige quien mira el panel
    // (queda guardado en este navegador); es una estimación, no dinero cobrado.
    const claveCom='gestlok-chat-comision:'+id;
    let comision=25;
    try{const g=Number(localStorage.getItem(claveCom));if(g>0&&g<=60)comision=g;}catch{/* sin almacenamiento */}
    const meses=new Map();
    for(const r of registros){
      const m=String(r.fecha).slice(0,7);
      const x=meses.get(m)||{pedidos:0,aceptados:0,importe:0};
      x.pedidos+=Number(r.total||0);x.aceptados+=Number(r.confirmados||0)+Number(r.terminados||0);
      x.importe+=Number(r.importe_confirmado||0);meses.set(m,x);
    }
    const inputCom=el('input',{type:'number',min:'1',max:'60',step:'1',inputmode:'numeric','aria-label':'Comisión de la app de delivery (%)'});
    inputCom.value=String(comision);
    const tablaMeses=el('div',{class:'tarjetas'});
    const pintarMeses=()=>{
      const pct=Math.min(60,Math.max(1,Number(inputCom.value)||25));
      tablaMeses.replaceChildren(...[...meses.entries()].filter(([,x])=>x.pedidos>0).map(([m,x])=>el('article',{class:'tarjeta'},
        el('header',{},el('strong',{text:new Date(m+'-15T12:00:00').toLocaleDateString('es-AR',{month:'long',year:'numeric'})}),
          el('span',{class:'estado',text:x.pedidos+' pedido'+(x.pedidos===1?'':'s')})),
        el('p',{class:'nota-cliente',text:'Aceptados: '+x.aceptados+' · Importe: '+pesos(x.importe)+
          ' · Ticket promedio: '+(x.aceptados?pesos(Math.round(x.importe/x.aceptados)):'—')}),
        el('p',{class:'nota-cliente'},el('strong',{text:'Ahorro estimado en comisiones: '+pesos(Math.round(x.importe*pct/100))})))));
      if(!tablaMeses.children.length)tablaMeses.append(el('p',{class:'nota',text:'Sin pedidos en el período.'}));
    };
    inputCom.addEventListener('input',()=>{pintarMeses();try{localStorage.setItem(claveCom,String(Number(inputCom.value)||25));}catch{/* sin almacenamiento */}});
    pintarMeses();
    const porMes=el('section',{class:'reporte-indicadores','aria-label':'Resumen por mes'},
      el('h3',{text:'Resumen por mes'}),
      el('p',{class:'nota',text:'Lo que entró por GESTLOK Chat y lo que habría costado en comisiones en una app de delivery. Para ver varios meses elegí «Últimos 90 días».'}),
      campo('Comisión de la app de delivery para comparar (%)',inputCom),tablaMeses,
      el('p',{class:'nota',text:'Estimación sobre el importe de los pedidos aceptados. GESTLOK Chat no cobra comisión por pedido.'}));
    const entradas=registros.filter(r=>Number(r.total)>0);
    const fechas=entradas.length?entradas.map(r=>el('article',{class:'reporte-dia'},
      el('header',{},el('strong',{text:new Date(String(r.fecha)+'T12:00:00').toLocaleDateString('es-AR',
       {weekday:'long',day:'2-digit',month:'2-digit',year:'numeric'})}),
       el('span',{class:'estado',text:r.total+' pedido'+(r.total===1?'':'s')})),
      el('div',{class:'reporte-detalle'},
        el('span',{text:'Retiro: '+r.retiro}),
        el('span',{text:'Delivery: '+r.delivery}),
        el('span',{text:'Programados: '+r.programados}),
        el('span',{text:'Por confirmar: '+r.pendientes}),
        el('span',{text:'En preparación: '+r.confirmados}),
        el('span',{text:'Terminados: '+r.terminados}),
        el('span',{text:'Cancelados: '+r.cancelados}),
        el('span',{text:'Rechazados: '+r.rechazados})))) :
      [el('p',{class:'nota',text:'No se registraron pedidos en el período seleccionado.'})];
    const botones=contenido.querySelector('.filtros');
    contenido.replaceChildren(
      el('h2',{text:'Historial diario · Pedidos por GESTLOK Chat'}),
      el('p',{class:'nota',text:'Registros reales de '+S.suc.nombre+'. No incluye consultas sin pedido.'}),
      botones,resumen,porMes,...(indicadores?[indicadores]:[]),...fechas);
  }

  // ------------------------------------------------------------------------------------------- soporte humano y reclamos
  async function verSoporte() {
    const sucId = S.suc.id;
    contenido.replaceChildren(el('h2', {text:'Soporte al cliente'}),
      el('p', {class:'nota',text:'Los reclamos llegan desde el chat público. El gerente responde al cliente en la misma conversación.'}),
      el('p',{class:'nota',text:'Cargando reclamos…'}));
    let reclamos;
    try { reclamos = await rpc('panel_soporte',{p_sucursal:sucId}); }
    catch(e){return contenido.replaceChildren(el('p',{class:'error',text:e.message}));}
    if (S.pestana !== 'soporte' || S.suc.id !== sucId) return;
    S.suc.reclamos = reclamos.filter(r=>r.estado==='pendiente').length;
    const badge = $('globo-soporte');
    if (badge) { badge.hidden = !S.suc.reclamos; badge.textContent = String(S.suc.reclamos); }
    contenido.replaceChildren(
      el('h2',{text:'Soporte al cliente'}),
      el('p',{class:'nota',text:'Reclamos pendientes e historial de casos cerrados de esta sucursal.'}),
      ...(reclamos.length ? reclamos.map(r => el('article',{class:'soporte-reclamo'},
        el('header',{},el('strong',{text:({demora:'Demora',faltante:'Producto faltante',otro:'Otro reclamo',consulta:'Consulta para el gerente'})[r.tipo]||'Reclamo'}),
          r.pedido ? el('span',{class:'estado',text:'Pedido '+r.pedido}) : null),
        el('p',{text:r.detalle}),
        r.historial_expirado ? el('small',{text:'El chat cumplió 24 horas. Este reclamo sigue guardado.'}) : null,
        el('small',{text:hora(r.creado_at)+(r.estado==='respondido' ? (r.respondido_at?' · Resuelto':' · Archivado') : r.respondido_at?' · Respondido, pendiente de cierre':' · Esperando respuesta')}),
        ...(r.evidencia_paths||[]).slice(0,10).map((path,i)=>el('button',{
          type:'button',class:'boton',text:'Ver foto adjunta '+(i+1),onclick:async()=>{
            if(DEMO)return aviso('La foto solo está disponible en el panel real.');
            const {data,error}=await sb.storage.from('gestlok-chat-adjuntos').createSignedUrl(path,300);
            if(error||!data?.signedUrl)return aviso('No se pudo abrir la foto.',true);
            window.open(data.signedUrl,'_blank','noopener,noreferrer');
          }})),
        el('div',{class:'acciones'},
          r.estado==='pendiente' && !r.historial_expirado ? el('button',{type:'button',class:'boton principal',text:'Responder reclamo',
            onclick:()=>abrirCharla({id:r.conversacion_id,creada_at:r.creado_at,
              detalle:r.detalle,historial_expirado:r.historial_expirado},r.id)}) : null,
          r.estado==='pendiente' && r.historial_expirado ? el('button',{type:'button',class:'boton',text:'Archivar reclamo',onclick:async()=>{
            if(!confirm('¿Archivar este reclamo? Se conservarán el detalle y las fotos en el historial del gerente.'))return;
            try{await rpc('panel_archivar_reclamo',{p_reclamo:r.id});aviso('Reclamo archivado');verSoporte();}
            catch(e){aviso(e.message,true);}
          }}) : null,
          r.estado==='pendiente' && r.respondido_at ? el('button',{type:'button',class:'boton',text:'Cerrar reclamo',onclick:async()=>{
            try{
              await rpc('panel_cerrar_reclamo',{p_reclamo:r.id});
              aviso('Reclamo cerrado');
              verSoporte();
            }catch(e){aviso(e.message,true);}
          }}) : null))) :
        [el('p',{class:'nota',text:'No hay reclamos registrados.'})]));
    clearTimeout(S.sondeo);
    S.sondeo=setTimeout(()=>{if(S.pestana==='soporte'&&!document.hidden)verSoporte();},15000);
  }

  // ------------------------------------------------------------------------------------------- conversaciones
  async function verCharlas() {
    const id=S.suc.id;
    contenido.replaceChildren(el('p', {class: 'nota', text: 'Cargando…'}));
    let r;
    try { r = await rpc('panel_conversaciones', {p_sucursal: id, p_limite: 40}); } catch (e) { if(S.suc?.id===id&&S.pestana==='charlas') return contenido.replaceChildren(el('p', {class: 'error', text: e.message}));return; }
    if(S.suc?.id!==id||S.pestana!=='charlas')return;
    contenido.replaceChildren(el('div',{class:'fila-botones'},el('h2',{text:'Conversaciones'}),el('button',{type:'button',class:'boton',text:'Actualizar',onclick:()=>verCharlas()})),el('p', {class: 'nota', text: 'Mensajes y comprobantes por sucursal. El gerente puede responder y cerrar manualmente la conversación.'}),
      r.length ? el('div', {class: 'tarjetas'}, r.map(c => el('button', {type: 'button', class: 'charla', onclick: () => abrirCharla(c)},
        el('span', {class: 'charla-cab'}, el('strong', {text: hora(c.ultima_at)}),
          c.cerrada_at ? el('span',{class:'estado',text:'Cerrada'}) : null,
          c.pedido ? el('span', {class: 'estado', text: c.pedido}) : null),
        el('span', {class: 'charla-ult', text: c.ultimo || ''})))) : el('p', {class: 'nota', text: 'Todavía no hay conversaciones.'}));
  }
  async function abrirCharla(c, reclamoId = null) {
    let mensajes, estado;
    try {
      [mensajes,estado]=await Promise.all([
        rpc('panel_conversacion',{p_conversacion:c.id}),
        rpc('panel_estado_conversacion',{p_conversacion:c.id})]);
    } catch(e) {return aviso(e.message,true);}
    const localId=S.suc.id;
    let accionesWeb=null;
    if(!DEMO&&!WAI_SLUG&&puede('gestionar')){
      try{accionesWeb=await rpc('panel_web_acciones',{p_conversacion:c.id});}catch{/* mantené el panel de mensajes existente */}
      if(S.suc?.id!==localId)return;
    }
    const hilo=el('div',{class:'hilo'});
    const pintarMensajes=async (lista) => {
      const nodos=await Promise.all(lista.map(async m=>{
        const item=el('p',{class:'msj '+m.rol,text:m.texto});
        if (m.adjunto?.path && !DEMO) {
          const {data,error}=await sb.storage.from('gestlok-chat-adjuntos').createSignedUrl(m.adjunto.path,300);
          if (!error && data?.signedUrl) item.append(el('a',{href:data.signedUrl,target:'_blank',rel:'noopener noreferrer'},
            el('img',{src:data.signedUrl,alt:'Foto o comprobante del cliente',loading:'lazy'})));
        }
        return item;
      }));
      hilo.replaceChildren(...nodos);
      hilo.scrollTop=hilo.scrollHeight;
    };
    await pintarMensajes(mensajes);
    const respuesta=el('textarea',{rows:3,maxlength:1000,placeholder:'Escribí tu respuesta al cliente',
      'aria-label':'Respuesta al cliente',class:'soporte-texto'});
    const deshabilitado=Boolean(estado.cerrada);
    const botonTransferencia=el('button',{type:'button',class:'boton',text:'Enviar datos para transferencia',
      disabled:deshabilitado || !estado.puede_enviar_transferencia,onclick:async()=>{
        botonTransferencia.disabled=true;
        try {
          await rpc('panel_enviar_transferencia',{p_conversacion:c.id});
          await pintarMensajes(await rpc('panel_conversacion',{p_conversacion:c.id}));
          aviso('Datos de transferencia enviados por este chat');
        } catch(e){aviso(e.message,true);}
        finally{botonTransferencia.disabled=deshabilitado || !estado.puede_enviar_transferencia;}
      }});
    const webAcciones=el('div',{class:'acciones'});
    const pintarWebAcciones=()=>{
      if(!accionesWeb?.habilitado)return;
      const b=el('button',{type:'button',class:'boton',text:accionesWeb.publicidad_enviada?'Publicidad enviada ✓':'Publicidad',disabled:!accionesWeb.puede_publicidad||deshabilitado});
      const r=el('button',{type:'button',class:'boton',text:accionesWeb.retira_enviado?'Aviso Retira enviado ✓':'Aviso Retira',disabled:!accionesWeb.puede_retira||deshabilitado});
      const sub=el('small',{class:'nota',text:!accionesWeb.publicidad_configurada?'Configurá Publicidad en Ajustes.':!accionesWeb.consentimiento?'El cliente debe aceptar recibir promociones en este chat.':'Envío manual por WAI Web; sin WhatsApp ni push.'});
      let enviando=false;
      const enviarManual=async accion=>{
        if(enviando||S.suc?.id!==localId||!modal?.open)return;
        const preview=accion==='retira'?accionesWeb.retira_texto:[accionesWeb.publicidad_texto,accionesWeb.publicidad_imagen?'[Imagen de la publicidad]':''].filter(Boolean).join('\n');
        if(!confirm('¿Enviar este mensaje por WAI Web?\n\n'+preview))return;
        enviando=true;b.disabled=r.disabled=true;
        try{
          accionesWeb=await rpc('panel_web_acciones',{p_conversacion:c.id,p_accion:accion,p_version:accion==='publicidad'?accionesWeb.publicidad_version:null});
          if(S.suc?.id!==localId||!modal.open)return;
          await pintarMensajes(await rpc('panel_conversacion',{p_conversacion:c.id}));
          aviso('Mensaje guardado en la conversación web.');
        }catch(e){aviso(e.message,true);}
        finally{enviando=false;pintarWebAcciones();}
      };
      b.onclick=()=>enviarManual('publicidad');r.onclick=()=>enviarManual('retira');webAcciones.replaceChildren(b,r,sub);
    };
    pintarWebAcciones();
    let modal;
    const botonCerrar=el('button',{type:'button',class:'boton',text:'Cerrar conversación',disabled:deshabilitado,
      onclick:async()=>{
        if (!confirm('¿Cerrar esta conversación? El cliente podrá iniciar una nueva.')) return;
        botonCerrar.disabled=true;
        try {
          await rpc('panel_cerrar_conversacion',{p_conversacion:c.id});
          modal.close();
          aviso('Conversación finalizada');
          if (S.pestana==='soporte') verSoporte(); else if(S.pestana==='charlas') verCharlas();
        } catch(e){botonCerrar.disabled=false;aviso(e.message,true);}
      }});
    modal=dialogo('Conversación · '+hora(c.creada_at),[
      reclamoId ? el('p',{class:'nota',text:'Reclamo: '+String(c.detalle||'')}) : null,
      c.historial_expirado ? el('p',{class:'nota',text:'El historial anterior ya se limpió a las 24 horas. Se conserva el reclamo.'}) : null,
      deshabilitado ? el('p',{class:'nota',text:'Conversación finalizada por el gerente.'}) : null,
      hilo,
      WEB?el('button',{type:'button',class:'boton',text:'Actualizar mensajes',onclick:async()=>{try{await pintarMensajes(await rpc('panel_conversacion',{p_conversacion:c.id}));if(accionesWeb?.habilitado){accionesWeb=await rpc('panel_web_acciones',{p_conversacion:c.id});pintarWebAcciones();}}catch(e){aviso(e.message,true);}}}):null,
      puede('gestionar') && !deshabilitado ? campo('Responder por este chat',respuesta) : null,
      puede('gestionar') ? el('div',{class:'acciones'},botonTransferencia,botonCerrar) : null,
      accionesWeb?.habilitado?webAcciones:null
    ].filter(Boolean),puede('gestionar') && !deshabilitado ? async()=>{
      if (respuesta.value.trim().length<2) throw Error('Escribí una respuesta para el cliente.');
      await rpc('panel_responder',{p_conversacion:c.id,p_texto:respuesta.value.trim(),p_reclamo:reclamoId});
      aviso('Respuesta enviada al cliente por GESTLOK Chat');
      if(S.pestana==='soporte') await verSoporte(); else if(S.pestana==='charlas') await verCharlas();
    }:null,'Enviar mensaje');
  }

  // Clientes de ESTA sucursal (todos los que pidieron; frecuentes = 2 o más). Solo personal autorizado; no hay
  // búsquedas públicas por teléfono.
  async function verClientes() {
    contenido.replaceChildren(el('p',{class:'nota',text:'Cargando clientes…'}));
    let clientes;
    try {clientes=await rpc('panel_clientes',{p_sucursal:S.suc.id,p_limite:200});}
    catch(e){contenido.replaceChildren(el('p',{class:'error',text:e.message}));return;}
    if (!Array.isArray(clientes) || !clientes.length) {
      contenido.replaceChildren(el('p',{class:'nota',text:'Todavía no hay clientes con pedidos en esta sucursal.'}));
      return;
    }
    const buscar=el('input',{type:'search',placeholder:'Buscar por nombre o teléfono',maxlength:'60','aria-label':'Buscar cliente'});
    const soloFrecuentes=el('input',{type:'checkbox'});
    const lista=el('div',{class:'tarjetas'});
    const resumen=el('p',{class:'nota'});
    const norm=t=>String(t||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
    const pintar=()=>{
      const q=norm(buscar.value.trim()),qn=buscar.value.replace(/\D/g,'');
      const vis=clientes.filter(c=>(!soloFrecuentes.checked||Number(c.pedidos)>=2)&&
        (!q||norm(c.nombre).includes(q)||(qn&&String(c.telefono||'').includes(qn))));
      resumen.textContent=clientes.length+' cliente'+(clientes.length===1?'':'s')+' · '+
        clientes.filter(c=>Number(c.pedidos)>=2).length+' frecuente(s) (2 o más pedidos)'+(vis.length!==clientes.length?' · mostrando '+vis.length:'');
      lista.replaceChildren(...vis.map(c=>el('article',{class:'tarjeta'},
        el('header',{},el('strong',{text:c.nombre||'Sin nombre'}),
          el('span',{class:'estado',text:c.pedidos+' pedido'+(Number(c.pedidos)===1?'':'s')+(Number(c.pedidos)>=2?' · frecuente':'')})),
        el('p',{class:'cliente'},el('a',{href:'tel:+'+String(c.telefono||''),text:String(c.telefono||'')})),
        el('p',{class:'nota-cliente',text:'Último pedido: '+hora(c.ultimo_at)+(c.gastado!=null?' · Total pedido: '+pesos(c.gastado):'')}),
        c.direccion ? el('p',{class:'nota-cliente',text:'Última dirección de delivery: '+c.direccion}) : null)));
    };
    buscar.addEventListener('input',pintar);soloFrecuentes.addEventListener('change',pintar);
    contenido.replaceChildren(
      el('p',{class:'nota',text:'Clientes que hicieron pedidos por el chat en esta sucursal. Datos internos, visibles solo para el personal autorizado. «Total pedido» suma los pedidos aceptados.'}),
      campo('Buscar cliente',buscar),el('label',{class:'check'},soloFrecuentes,' Solo frecuentes (2 o más pedidos)'),resumen,lista);
    pintar();
  }

  // ------------------------------------------------------------------------------------------- utilidades
  function campo(texto, control) { return el('label', {class: 'campo'}, el('span', {text: texto}), control); }
  function dialogo(titulo, cuerpo, guardar, textoGuardar = 'Guardar') {
    const d = el('dialog', {class: 'dialogo', 'aria-label': titulo});
    const error = el('p', {class: 'error', role: 'alert', hidden: true});
    const form = el('form', {method: 'dialog', onsubmit: async e => {
      if (!guardar) return;
      e.preventDefault();
      const b = form.querySelector('[type=submit]'); b.disabled = true; error.hidden = true;
      try { await guardar(); d.close(); } catch (err) { error.textContent = err.message; error.hidden = false; }
      finally { b.disabled = false; }
    }}, el('header', {}, el('h2', {text: titulo}), el('button', {type: 'button', class: 'cerrar', 'aria-label': 'Cerrar', text: '×', onclick: () => d.close()})),
    el('div', {class: 'dialogo-cuerpo'}, cuerpo), error,
    guardar ? el('footer', {}, el('button', {type: 'button', class: 'boton', text: 'Cancelar', onclick: () => d.close()}),
      el('button', {type: 'submit', class: 'boton principal', text: textoGuardar})) : null);
    d.append(form); marco.append(d);
    d.addEventListener('close', () => d.remove());
    d.showModal();
    return d;
  }
  const alVolver = () => { if (!marco.isConnected || document.hidden || !S.suc) return;
    if(S.pestana === 'pedidos') verPedidos(); else if(S.pestana === 'soporte') verSoporte(); else if(WEB&&S.pestana==='charlas')verCharlas();
    if(!EMBED)void revisarComandas(); };
  document.addEventListener('visibilitychange', alVolver);
  // Los dos iframes del showroom comparten sessionStorage en la misma pestaña.
  // Refrescar sin navegar ni consultar la base cuando el cliente arma un pedido.
  const alCambioShowroom = e => {
    if(!SHOWROOM || e.key!==SHOWROOM.key || !S.suc || !marco.isConnected)return;
    if(S.pestana==='pedidos')void verPedidos();
    else if(S.pestana==='charlas')void verCharlas();
  };
  if(SHOWROOM)window.addEventListener('storage',alCambioShowroom);

  // ------------------------------------------------------------------------------------------- demostración
  const D = {
    nivel: 'configurar',
    reclamos:[{id:'r1',conversacion_id:'v1',tipo:'demora',detalle:'Mi pedido está tardando mucho',
      creado_at:new Date().toISOString(),pedido:'MM-0007',estado:'pendiente'}],
    respuestas:[],
    suc: [{id: 's1', nombre: 'Munro', slug: 'demo', activa: true, nivel: 'configurar', pendientes: 1, reclamos:1}, {id: 's2', nombre: 'Don Torcuato', slug: 'demo-2', activa: false, nivel: 'configurar', pendientes: 0}],
    cats: [{id: 'c1', nombre: 'Empanadas', orden: 1, activa: true}, {id: 'c2', nombre: 'Pizzas', orden: 2, activa: true}],
    adicionales: [{grupo_id:'gratinado',valor_id:'gratinar',nombre:'Gratinada adicional',
      extra_min:900,extra_max:900,disponible:true}],
    prods: [{id: 'p1', categoria_id: 'c1', nombre: 'Empanada de carne', descripcion: '', precio: 1200, activo: true, disponible: true, orden: 0, opciones: []},
      {id: 'p2', categoria_id: 'c1', nombre: 'Empanada de humita', descripcion: '', precio: 1200, activo: true, disponible: false, orden: 0, opciones: []},
      {id: 'p3', categoria_id: 'c2', nombre: 'Pizza muzzarella', descripcion: '', precio: 7500, activo: true, disponible: true, orden: 0, opciones: [
        {id: 'tam_0', nombre: 'Tamaño', tipo: 'una', obligatorio: true, valores: [{id: 'chica', nombre: 'Chica', extra: 0}, {id: 'grande', nombre: 'Grande', extra: 3000}]}]}],
    pedidos: [{id: 'x1', conversacion_id: 'v1', codigo: 'MM-0007', estado: 'pendiente', motivo: '', cliente_nombre: 'Ana Pérez', cliente_telefono: '1155551234', entrega: 'envio',
      direccion: 'Av. Mitre 2200, 3° B', horario: '21:30', medio_pago: 'transferencia', nota: 'Tocar timbre B', subtotal: 13900, envio: 800, total: 14700,
      creado_at: new Date().toISOString(), items: [{cantidad: 6, nombre: 'Empanada de carne', opciones: [], nota: '', importe: 7200},
        {cantidad: 1, nombre: 'Pizza muzzarella', opciones: [{grupo: 'Tamaño', valores: ['Chica']}], nota: 'bien cocida', importe: 7500}]},
      {id: 'x2', codigo: 'MM-0006', estado: 'terminado', motivo: '', cliente_nombre: 'Beto', cliente_telefono: '1144443333', entrega: 'retiro', direccion: '',
        horario: '', medio_pago: 'efectivo', nota: '', subtotal: 3600, envio: 0, total: 3600, creado_at: new Date(Date.now() - 3600e3).toISOString(),
        items: [{cantidad: 3, nombre: 'Empanada de carne', opciones: [], nota: '', importe: 3600}]}],
    config: {slug: 'demo', nombre: 'Munro', empresa: 'Comercio de demostración', bienvenida: '', horario: 'Todos los días de 11 a 23', direccion: 'Av. Mitre 100',
      acepta_retiro: true, acepta_envio: true, envio_costo: 800, envio_zona: 'Munro y Florida', pedido_minimo: 3000, medios_pago: ['efectivo', 'transferencia'],
      descuento_efectivo_pct: 0, descuento_efectivo_entrega: 'envio', precio_efectivo_en_carta: false,
      activa: true, prefijo: 'MM', version: 3, mensajes: {}, ia_activa: true, ia_nombre: 'Sofi', ia_instrucciones: '', ia_info: ''},
  };
  const SHOWROOM_SUCURSAL = SHOWROOM && ({
    'mi-gusto-munro': 'Munro',
    'mi-gusto-torcuato': 'Don Torcuato',
  })[new URLSearchParams(location.search).get('s')];
  if (SHOWROOM) {
    // Mostrar a futuros comercios un local completamente ficticio. Nunca
    // incrustar la identidad ni los datos bancarios de una tienda real.
    D.suc[0].nombre=SHOWROOM_SUCURSAL || 'Sucursal Centro';
    D.suc[0].slug='demo';
    D.suc[0].local_id='demo';
    D.suc.splice(1);
    Object.assign(D.config,{slug:'demo',nombre:D.suc[0].nombre,empresa:SHOWROOM_SUCURSAL ? 'Mi Gusto · DEMOSTRACIÓN' : 'Comercio de demostración',
      direccion:'Calle Ejemplo 123',envio_zona:'Zona de demostración',prefijo:'DEMO'});
    D.pedidos[0].codigo='DEMO-0007';
    D.pedidos[0].cliente_nombre='Cliente de ejemplo';
    D.pedidos[0].cliente_telefono='1100000000';
    D.pedidos[0].direccion='Calle Ejemplo 456';
    D.pedidos[1].codigo='DEMO-0006';
    D.pedidos[1].cliente_nombre='Otro cliente de ejemplo';
    D.pedidos[1].cliente_telefono='1100000001';
    D.reclamos[0].pedido='DEMO-0007';
  }
  async function demoRpc(fn, a) {
    await new Promise(r => setTimeout(r, 120));
    switch (fn) {
      case 'panel_inicio': return {habilitado: true, empresa: SHOWROOM_SUCURSAL ? 'Mi Gusto · DEMOSTRACIÓN' : 'Comercio de demostración',
        sucursales: SHOWROOM ? [{...D.suc[0],local_id:'demo'}] :
          D.suc.map(s => ({...s, local_id: s.id === 's1' ? 'munro' : 'torcuato'}))};
      case 'panel_pedidos': {
        const compartido=SHOWROOM?.read().order;
        return {nivel:D.nivel,pedidos:[...(compartido?[compartido]:[]),...D.pedidos]
          .filter(p=>a.p_estado==='todos'||p.estado===a.p_estado)};
      }
      case 'panel_decidir': {
        if(SHOWROOM?.read().order?.id===a.p_pedido) {
          if(!SHOWROOM.decide(a.p_pedido,a.p_decision,a.p_motivo))throw new Error('Este pedido ya fue resuelto');
          return {ok:true};
        }
        const p = D.pedidos.find(x => x.id === a.p_pedido); if (!((p.estado === 'pendiente' && ['confirmado','rechazado'].includes(a.p_decision)) || (p.estado === 'confirmado' && ['terminado','rechazado'].includes(a.p_decision)))) throw new Error('Este pedido ya fue resuelto'); p.estado = a.p_decision; p.motivo = a.p_motivo; return {ok: true}; }
      case 'panel_catalogo': return {categorias: D.cats, productos: D.prods, nivel: D.nivel};
      case 'panel_disponible': D.prods.find(p => p.id === a.p_producto).disponible = a.p_disponible; return {ok: true};
      case 'panel_stock_categoria':
        D.prods.filter(p=>p.categoria_id===a.p_categoria&&p.activo).forEach(p=>{p.disponible=a.p_disponible;});
        return {ok:true};
      case 'panel_stock_adicionales': return D.adicionales;
      case 'panel_stock_adicional':
        D.adicionales.find(o=>o.grupo_id===a.p_grupo&&o.valor_id===a.p_valor).disponible=a.p_disponible;
        return {ok:true};
      case 'panel_producto_guardar': { const x = a.p_producto; if (x.id) Object.assign(D.prods.find(p => p.id === x.id), x); else D.prods.push({...x, id: 'n' + Date.now()}); return {ok: true}; }
      case 'panel_categoria_guardar': if (a.p_id) Object.assign(D.cats.find(c => c.id === a.p_id), {nombre: a.p_nombre, orden: a.p_orden, activa: a.p_activa}); else D.cats.push({id: 'k' + Date.now(), nombre: a.p_nombre, orden: a.p_orden, activa: a.p_activa}); return {ok: true};
      case 'panel_config': return {...D.config, nivel: D.nivel};
      case 'panel_config_guardar': Object.assign(D.config, a.p_config, {version: D.config.version + 1}); return {ok: true};
      case 'panel_push_promociones': {
        if(a.p_enabled!==undefined)D.config.cliente_push_promos_activo=!!a.p_enabled;
        return {ok:true,enabled:!!D.config.cliente_push_promos_activo};
      }
      case 'panel_whatsapp_guardar': D.config.whatsapp_local = a.p_whatsapp || ''; D.config.version += 1; return {ok:true};
      case 'panel_clientes': return SHOWROOM
        ? [{nombre:'Cliente frecuente (demo)',telefono:'1100000002',pedidos:3,
            ultimo_at:new Date().toISOString(),direccion:'Calle Ejemplo 123'}]
        : [{nombre:'María (demo)',telefono:'1155551234',pedidos:3,ultimo_at:new Date().toISOString(),direccion:'Mitre 300'}];
      case 'panel_conversaciones': {
        const sh=SHOWROOM?.read(),ultimo=sh?.messages.at(-1);
        return [...(sh?.messages.length?[{id:'showroom-conversacion',creada_at:new Date().toISOString(),
          ultima_at:new Date().toISOString(),mensajes:sh.messages.length,ultimo:ultimo?.texto||'',
          pedido:sh.order?sh.order.codigo+' · '+sh.order.estado:'',cerrada_at:null}]:[]),
          {id:'v1',creada_at:new Date().toISOString(),ultima_at:new Date().toISOString(),mensajes:6,
            ultimo:'¡Listo! Enviamos tu pedido MM-0007 al local.',pedido:'MM-0007 · pendiente',
            cerrada_at:D.cerrada?new Date().toISOString():null}];
      }
      case 'panel_estado_conversacion': return {cerrada:a.p_conversacion==='showroom-conversacion'?false:!!D.cerrada,
        puede_enviar_transferencia:true};
      case 'panel_enviar_transferencia':
        if(D.cerrada)throw Error('La conversación ya está cerrada');
        D.respuestas.push(SHOWROOM
          ? 'Datos ficticios para demostración: Alias comercio.demo · No transferir.'
          : 'Le envio los datos para transferir!\\nAlias: migustomunro\\nTitular: Gisela Alejandra Oppenheimer\\nCuando pueda necesitamos que nos envie el comprobante por este medio! Muchas gracias');
        return {ok:true};
      case 'panel_cerrar_conversacion':
        D.cerrada=true;D.respuestas.push('La conversación fue finalizada por el local. Puede iniciar una nueva consulta cuando lo necesite.');
        D.reclamos.forEach(r=>{r.estado='respondido';});
        return {ok:true,cerrada:true};
      case 'panel_conversacion': if(SHOWROOM&&a.p_conversacion==='showroom-conversacion')
        return SHOWROOM.read().messages;
        return [
        {rol:'asistente',texto:'¡Hola! ¿Qué te gustaría pedir hoy?'},
        {rol:'cliente',texto:'Mi pedido está tardando mucho'},
        {rol:'asistente',texto:'Avisé al gerente. Te responderá por este mismo chat.'},
        ...D.respuestas.map(texto=>({rol:'local',texto}))];
      case 'panel_soporte': return D.reclamos.filter(r=>r.estado==='pendiente');
      case 'panel_metricas': return {pedidos_recibidos:2,pedidos_aceptados:1,
        monto_aceptados:3600,tiempo_confirmacion_min:4,clientes_frecuentes:1,
        productos_top:[{nombre:'Empanada de carne',unidades:3}]};
      case 'panel_reporte_diario': return Array.from({length:a.p_dias||30},(_,i)=>({
        fecha:new Date(Date.now()-i*86400000).toISOString().slice(0,10),total:i?0:2,
        retiro:i?0:1,delivery:i?0:1,programados:i?0:1,pendientes:i?0:1,
        confirmados:0,terminados:i?0:1,rechazados:0,cancelados:0,importe_confirmado:i?0:3600}));
      case 'panel_responder': {
        if (String(a.p_texto||'').trim().length < 2) throw new Error('Escribí una respuesta.');
        if(SHOWROOM&&a.p_conversacion==='showroom-conversacion') {
          SHOWROOM.add('local',a.p_texto);
          return {ok:true};
        }
        D.respuestas.push(a.p_texto);
        if (a.p_reclamo) {
          const r=D.reclamos.find(x=>x.id===a.p_reclamo);
          if(!r || r.estado!=='pendiente')throw new Error('Reclamo cerrado');
          r.respondido_at=new Date().toISOString();
        }
        D.suc[0].reclamos=D.reclamos.filter(x=>x.estado==='pendiente').length;
        return {ok:true};
      }
      case 'panel_cerrar_reclamo': {
        const r=D.reclamos.find(x=>x.id===a.p_reclamo);
        if (!r?.respondido_at) throw new Error('Primero respondé al cliente');
        r.estado='respondido';
        D.suc[0].reclamos=D.reclamos.filter(x=>x.estado==='pendiente').length;
        return {ok:true};
      }
      default: throw new Error('Demostración: ' + fn);
    }
  }

  iniciar();
  return {
    marco,
    refrescar: () => { if (S.suc && S.pestana === 'pedidos') verPedidos(); },
    destruir: () => { clearTimeout(S.sondeo); clearInterval(timerComandas);
      document.removeEventListener('visibilitychange', alVolver);
      if(SHOWROOM)window.removeEventListener('storage',alCambioShowroom);
      raiz.replaceChildren(); },
  };
  }

  window.GestLokChatPanel = Object.freeze({montar});
  // Página propia: <script src="panel.js" data-montar="id-del-contenedor">
  const script = document.currentScript;
  if (script && script.dataset.montar) {
    const Q = new URLSearchParams(location.search);
    montar(document.getElementById(script.dataset.montar), {demo: Q.get('demo') === '1', local: Q.get('local') || '',web:Q.get('web')==='1'});
  }
})();


