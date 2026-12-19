/* global cy, describe, it, expect */
const sampleLocal = 'local-ficticio';
const mock = `
window.waiQA = {calls: [], reads: 0, chats: [
 {id:'chat-finalizar', cliente:'Cliente de prueba uno', linea:'linea', ciclo_activo:'ciclo1', mensajes:[], pedidos:[],
  puede_responder:true, vence_at:new Date(Date.now()+3600000).toISOString(), alerta_sync:'voto_incierto', alerta_sync_at:new Date().toISOString()},
 {id:'chat-descartar', cliente:'Cliente de prueba dos', linea:'linea', ciclo_activo:'ciclo2', mensajes:[], pedidos:[],
  pedido_pendiente:true, modalidad_detectada:'retiro', ficha:{estado:'pendiente'}}
]};
window.supabase={createClient(){return{
 auth:{getUser:async()=>({data:{user:new URLSearchParams(location.search).has('sinSesion')?null:{id:'simulado'}}}),onAuthStateChange(){}},
 rpc:async(name,args)=>{
  if(name==='gestlok_chat_wai_bandeja'){
   if(args.p_accion==='responder')return {error:{message:'Resultado incierto'}};
   window.waiQA.reads++;
   return {data:{chats:structuredClone(window.waiQA.chats)}};
  }
  if(name==='gestlok_chat_wai_atencion_accion'){
   window.waiQA.calls.push(args);
   const chat=window.waiQA.chats.find(c=>c.id===args.p_hilo);
   if(args.p_accion==='finalizar'){chat.cerrado_at=new Date().toISOString();chat.ciclo_activo=null;}
   if(args.p_accion==='descartar_pedido'){chat.pedido_pendiente=false;chat.ficha=null;}
   return {data:true};
  }
  return {data:({
   gestlok_chat_wai_portal_inicio:{locales:[{id:'local-ficticio',slug:'local-ficticio',nombre:'Local ficticio',empresa:'Ensayo',nivel:'configurar',edicion_local:true}],piloto_disponible:true},
   gestlok_chat_wai_conexiones:[{id:'linea',habilitada:true,estado:'conectado'}],
   gestlok_chat_wai_autogestion:{config:{},paginas:[]}
  })[name]};
 }
}}};`;

function visitPanel(query = '') {
 cy.intercept({pathname:'/vendor/supabase.js'},{headers:{'content-type':'application/javascript'},body:mock});
 cy.visit('/wai/?local='+sampleLocal+query,{onBeforeLoad(win){
  cy.stub(win,'confirm').throws(new Error('Se abrió un cuadro nativo'));
 }});
}

describe('GESTLOK WAI · pendientes de QA',()=>{
 it('asocia las dos etiquetas del formulario de ingreso a sus campos',()=>{
  visitPanel('&sinSesion=1');
  for(const [label,autocomplete] of [['Usuario','username'],['Contraseña','current-password']]){
   cy.contains('label',label).click();
   cy.focused().should('have.attr','autocomplete',autocomplete);
   cy.focused().then(([input])=>expect(input.labels[0].textContent).to.eq(label));
  }
 });

 for(const width of [390,1280]){
  it('anuncia el título del cajón y alinea el editor con sus pestañas a '+width+' px',()=>{
   cy.viewport(width,850);
   visitPanel();
   cy.get('button[aria-label="Configuración del local"]').click();
   cy.get('.drawer[aria-labelledby="wai-drawer-title"]').should('be.visible');
   cy.get('#wai-drawer-title').should('have.text','Configuración del local');
   cy.get('.wai-subtab-body .wai-tab-pad h2').should('contain.text','Editor del bot')
    .then(([$title])=>{
     const doc=$title.ownerDocument;
     const left=el=>el.getBoundingClientRect().left;
     expect(left($title)-left(doc.querySelector('.drawer'))).to.be.greaterThan(0);
     expect(left($title)).to.be.closeTo(left(doc.querySelector('.wai-config-tabs button')),1);
     expect(left($title)).to.be.closeTo(left(doc.querySelector('.wai-subtabs button')),1);
    });
   cy.get('.drawer button[aria-label="Cerrar"]').click();
   cy.focused().should('have.attr','aria-label','Configuración del local');
   cy.get('button[aria-label="Vincular WhatsApp"]').click();
   cy.get('#wai-drawer-title').should('have.text','Vinculación de WhatsApp');
  });
 }

 it('conserva el nodo de los avisos cuando vuelve a consultar los mismos datos',()=>{
  visitPanel();
  const checkStable=text=>{
   cy.get('.notice').should('contain.text',text).then(([notice])=>{
    const content=notice.firstChild;
    const win=notice.ownerDocument.defaultView;
    const reads=win.waiQA.reads;
    win.document.dispatchEvent(new win.Event('visibilitychange'));
    cy.wrap(win.waiQA).its('reads').should('be.greaterThan',reads);
    cy.get('.notice').should(([current])=>expect(current.firstChild).to.eq(content));
   });
  };
  checkStable('Incidencia de sincronización');
  cy.get('.notice').should('contain.text','WhatsApp conectado');
  cy.get('[data-review-wai-sync]').click();
  cy.contains('.chat-row','Cliente de prueba uno').should('have.attr','aria-current','true');
  cy.get('.compose textarea').type('Respuesta simulada');
  cy.get('.compose').submit();
  checkStable('Verificando una respuesta incierta');
 });

 it('cancela o confirma Finalizar chat y Descartar pedido desde el panel',()=>{
  visitPanel();
  const calls=()=>cy.window().its('waiQA.calls');
  function openAction(client, label){
   cy.contains('.chat-row',client).click();
   cy.get('.wai-order-menu > .wai-manage').click();
   cy.contains('.wai-order-menu button',label).click();
   cy.get('dialog.wai-confirm-dialog[open]').should('be.visible');
   cy.focused().should('have.text','Cancelar');
  }
  openAction('Cliente de prueba uno','Finalizar chat');
  cy.contains('.wai-confirm-dialog button','Cancelar').click();
  calls().should('have.length',0);
  cy.get('.wai-confirm-dialog').should('not.exist');
  cy.focused().should('have.text','Finalizar chat');
  cy.contains('.wai-order-menu button','Finalizar chat').click();
  cy.contains('.wai-confirm-dialog button','Finalizar chat').click();
  calls().its('0').should('include',{p_sucursal:sampleLocal,p_accion:'finalizar',p_hilo:'chat-finalizar'});
  cy.get('.wai-order-menu[open]').should('not.exist');
  openAction('Cliente de prueba dos','Descartar pedido pendiente');
  cy.contains('.wai-confirm-dialog button','Descartar pedido').click();
  calls().should('have.length',2).its('1').should('include',{p_sucursal:sampleLocal,p_accion:'descartar_pedido',p_hilo:'chat-descartar'});
 });

 it('oculta la campana para un local inexistente y para una URL sin local',()=>{
  cy.intercept('POST','**/functions/v1/gestlok-chat',{statusCode:404,body:{ok:false}}).as('inexistente');
  cy.visit('/chat/?s=local-que-no-existe');
  cy.wait('@inexistente');
  cy.get('#titulo').should('have.text','GESTLOK Chat');
  cy.contains('h2','Chat no encontrado').should('be.visible');
  cy.get('#btn-notificaciones').should('not.be.visible');
  cy.visit('/chat/');
  cy.contains('h2','Chat no encontrado').should('be.visible');
  cy.get('#btn-notificaciones').should('not.be.visible');
 });
});
