/* Simulación aislada: no usa Supabase, no escanea un QR real ni envía mensajes. */
const mock = `
window.inboxReads=0;
window.connectionReads=0;
window.linkState='qr';
window.failConnection=false;
window.delayConnection=false;
window.supabase={createClient(){return{
 auth:{getUser:async()=>({data:{user:{id:'usuario-ficticio'}}}),onAuthStateChange(){}},
 rpc:async(name,args)=>{
  if(name==='gestlok_chat_wai_portal_inicio')return {data:{locales:[{id:'local-ficticio',slug:'local-ficticio',nombre:'Local ficticio',empresa:'Ensayo',nivel:'configurar'}],piloto_disponible:true}};
  if(name==='gestlok_chat_wai_riesgo')return {data:{aceptado:true,aceptado_at:new Date().toISOString()}};
  if(name==='gestlok_chat_wai_conexiones'){
   if(args.p_sucursal!=='local-ficticio'||args.p_accion)throw Error('Solo lectura del local de ensayo');
   window.connectionReads++;
   if(window.failConnection)return {error:{message:'control no disponible'}};
   const snapshot={data:[{id:'linea-ficticia',numero:'+5491100000001',habilitada:true,preparada:true,recepcion_prueba:true,estado:window.linkState,
    qr:window.linkState==='qr'?'qr-ficticio-no-es-whatsapp':null,qr_vence:new Date(Date.now()+40000).toISOString(),wa_verificada_at:window.linkState==='conectado'?new Date().toISOString():null}]};
   if(window.delayConnection)return new Promise(resolve=>{window.finishDelayedConnection=()=>resolve(snapshot);});
   return snapshot;
  }
  if(name==='gestlok_chat_wai_bandeja'){window.inboxReads++;return new Promise(resolve=>{window.failInbox=()=>resolve({error:{message:'bandeja no disponible'}});});}
  return {data:null};
 }
}}};`;

describe('WAI · vinculación rápida e independiente de la bandeja',()=>{
 it('muestra el QR y confirma sin recargar ni esperar pedidos; no confunde errores de bandeja con desconexión',()=>{
  cy.viewport(375,850);
  cy.intercept({pathname:'/vendor/supabase.js'},{headers:{'content-type':'application/javascript'},body:mock});
  cy.visit('/wai/?local=local-ficticio&vincular=1');
  cy.get('img[alt="QR privado de WhatsApp"]').should('be.visible');
  cy.window().then(win=>{expect(win.inboxReads).to.eq(1);win.linkState='verificando';});
  cy.contains('Esperá la confirmación automática sin volver a escanear.',{timeout:2500}).should('be.visible');
  cy.window().then(win=>{expect(win.inboxReads).to.eq(1);win.linkState='conectado';});
  cy.contains('Tu local ya está habilitado para recibir mensajes.',{timeout:2500}).should('be.visible').and('have.class','wai-health-ok');
  cy.get('img[alt="QR privado de WhatsApp"]').should('not.exist');
  cy.window().then(win=>{expect(win.inboxReads).to.eq(1);expect(win.connectionReads).to.be.greaterThan(1);win.failInbox();});
  cy.get('.notice').should('contain','No se pudo actualizar la bandeja');
  cy.contains('Tu local ya está habilitado para recibir mensajes.').should('be.visible');
  cy.window().then(win=>{win.failConnection=true;});
  cy.contains('No pudimos comprobar la vinculación.',{timeout:2500}).should('be.visible');
  cy.contains('Tu local ya está habilitado para recibir mensajes.').should('not.exist');
  cy.window().then(win=>{win.failConnection=false;});
  cy.contains('Tu local ya está habilitado para recibir mensajes.',{timeout:2500}).should('be.visible');
 });
 it('actualiza la conexión desde Listado de pedidos aunque una lectura previa esté pendiente',()=>{
  cy.viewport(1280,850);
  // El listado solo se habilita tras la primera lectura autorizada. Las lecturas posteriores quedan pendientes.
  const boardMock=mock.replace("if(name==='gestlok_chat_wai_bandeja'){window.inboxReads++;return", "if(name==='gestlok_chat_wai_bandeja'){window.inboxReads++;if(window.inboxReads===1)return {data:{chats:[],listado_pedidos_habilitado:true}};return");
  cy.intercept({pathname:'/vendor/supabase.js'},{headers:{'content-type':'application/javascript'},body:boardMock});
  cy.visit('/wai/?local=local-ficticio');
  cy.get('.notice').should('contain','WhatsApp sin señal verificada');
  cy.contains('button','Listado de pedidos').should('be.visible').click();
  cy.window().its('inboxReads',{timeout:8000}).should('eq',2);
  cy.get('.notice [data-refresh-wai-connection]').should('be.visible');
  cy.window().then(win=>{win.delayConnection=true;});
  cy.window().its('finishDelayedConnection',{timeout:3000}).should('be.a','function');
  cy.window().then(win=>{win.delayConnection=false;win.linkState='conectado';});
  cy.get('.notice [data-refresh-wai-connection]').click();
  cy.get('.notice').should('contain','señal de WhatsApp comprobada').and('contain','Estado consultado');
  cy.window().then(win=>{win.finishDelayedConnection();expect(win.inboxReads).to.eq(2);});
  cy.get('.notice').should('contain','señal de WhatsApp comprobada');
  cy.get('button[aria-label="Vincular WhatsApp"]').click();
  cy.get('.connection-grid [data-refresh-wai-connection]').should('be.visible').click();
  cy.contains('Tu local ya está habilitado para recibir mensajes.').should('be.visible');
  cy.get('img[alt="QR privado de WhatsApp"]').should('not.exist');
 });
});
