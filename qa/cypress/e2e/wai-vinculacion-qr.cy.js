/* Simulación aislada: no usa Supabase, no escanea un QR real ni envía mensajes. */
const mock = `
window.inboxReads=0;
window.connectionReads=0;
window.linkState='qr';
window.failConnection=false;
window.supabase={createClient(){return{
 auth:{getUser:async()=>({data:{user:{id:'usuario-ficticio'}}}),onAuthStateChange(){}},
 rpc:async(name,args)=>{
  if(name==='gestlok_chat_wai_portal_inicio')return {data:{locales:[{id:'local-ficticio',slug:'local-ficticio',nombre:'Local ficticio',empresa:'Ensayo',nivel:'configurar'}],piloto_disponible:true}};
  if(name==='gestlok_chat_wai_riesgo')return {data:{aceptado:true,aceptado_at:new Date().toISOString()}};
  if(name==='gestlok_chat_wai_conexiones'){
   if(args.p_sucursal!=='local-ficticio'||args.p_accion)throw Error('Solo lectura del local de ensayo');
   window.connectionReads++;
   if(window.failConnection)return {error:{message:'control no disponible'}};
   return {data:[{id:'linea-ficticia',numero:'+5491100000001',habilitada:true,preparada:true,recepcion_prueba:true,estado:window.linkState,
    qr:window.linkState==='qr'?'qr-ficticio-no-es-whatsapp':null,qr_vence:new Date(Date.now()+40000).toISOString(),wa_verificada_at:window.linkState==='conectado'?new Date().toISOString():null}]};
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
});
