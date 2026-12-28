/* Diagnóstico real de navegador con backend simulado: jamás Supabase ni WhatsApp reales. */
const mock=`
window.diagCalls=[];window.diagDenied=false;window.diagCap=false;window.diagExpiry=false;
window.supabase={createClient(_url,_key,options){window.diagOptions=options;return {auth:{stopAutoRefresh(){}},rpc:async(name,args)=>{
 window.diagCalls.push([name,args]);
 if(window.diagDenied)return{error:{message:'No autorizado'}};
 return {data:{ok:true,senal:'pausada_ficticia',etag:'a'.repeat(32),sin_cambios:!!args.p_etag,filas:args.p_etag?0:25,metadata_bytes:args.p_etag?450:27488,consulta_ms:35,restantes_sesion:window.diagCap?0:32-window.diagCalls.length,restantes_ventana:96-window.diagCalls.length,vence_en_ms:window.diagExpiry?5000:600000}}
 }}}};
`;
const setup=()=>{
 cy.intercept({pathname:'/vendor/supabase.js'},{headers:{'content-type':'application/javascript'},body:mock});
 cy.intercept({pathname:'/chat/config.js'},{headers:{'content-type':'application/javascript'},body:'window.GESTLOK_CHAT_CONFIG={url:"https://qa.example.invalid",key:"fake"}'});
};
const route='/wai/diagnostico-resumen/?v=00000000-0000-4000-8000-000000000777';
describe('WAI · diagnóstico de consumo sin WhatsApp',()=>{
 it('sin consulta al entrar, inicio manual, 60/30s y oculto sin RPC ni activación',()=>{
  cy.clock(Date.now(),['Date','setTimeout','clearTimeout']);setup();cy.visit(route);
  cy.window().its('diagCalls').should('have.length',0);
  cy.get('#start').click();cy.get('#calls').should('have.text','1');
  cy.window().its('diagOptions.auth.autoRefreshToken').should('equal',false);
  cy.tick(60000);cy.get('#calls').should('have.text','2');
  cy.get('#cadence').select('30000');cy.tick(30000);cy.get('#calls').should('have.text','3');
  cy.document().then(doc=>{Object.defineProperty(doc,'hidden',{configurable:true,get:()=>true});doc.dispatchEvent(new doc.defaultView.Event('visibilitychange'));});
  cy.tick(120000);cy.get('#calls').should('have.text','3');cy.get('#status').should('contain','oculta');
  cy.window().then(win=>{expect(win.diagCalls).to.have.length(3);expect(win.diagCalls.every(([n,a])=>n==='gestlok_chat_wai_diagnostico_resumen'&&a.p_ventana&&a.p_sesion&&!('p_sucursal' in a))).to.equal(true);});
  cy.get('#stop').click({force:true});cy.tick(180000);cy.window().its('diagCalls').should('have.length',3);
 });
 it('server cap y vencimiento cortan sin un RPC extra',()=>{
  cy.clock(Date.now(),['Date','setTimeout','clearTimeout']);setup();cy.visit(route);
  cy.window().then(w=>w.diagCap=true);cy.get('#start').click();
  cy.get('#status').should('contain','finalizado por límite');cy.get('#stop').should('be.disabled');
  cy.tick(180000);cy.window().its('diagCalls').should('have.length',1);
  cy.visit(route);cy.window().then(w=>w.diagExpiry=true);cy.get('#start').click();cy.get('#calls').should('have.text','1');
  cy.tick(6000);cy.get('#status').should('contain','Ventana finalizada');
  cy.tick(180000);cy.window().its('diagCalls').should('have.length',1);
 });
 it('sin identificador no consulta; denegación detiene sin reintento',()=>{
  cy.clock(Date.now(),['Date','setTimeout','clearTimeout']);setup();cy.visit('/wai/diagnostico-resumen/');
  cy.get('#start').should('be.disabled');cy.window().its('diagCalls').should('have.length',0);
  cy.visit(route);cy.window().then(w=>w.diagDenied=true);
  cy.get('#start').click();cy.get('#status').should('contain','Se detuvo sin reintentar.');
  cy.tick(300000);cy.window().its('diagCalls').should('have.length',1);
 });
});
