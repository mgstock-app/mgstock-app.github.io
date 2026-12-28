describe('WAI · Caja 1 vista visual sin funciones',()=>{
 const config='window.GESTLOK_CHAT_CONFIG={serviciosPausados:true,waiPiloto:null}';
 beforeEach(()=>{
  cy.intercept({pathname:'/chat/config.js'},{headers:{'content-type':'application/javascript'},body:config});
  cy.intercept({pathname:'/vendor/supabase.js'},{headers:{'content-type':'application/javascript'},body:'window.waiClientCreations=0;window.supabase={createClient(){window.waiClientCreations++;throw Error("No debe iniciar cliente");}};'});
  cy.intercept('https://*.supabase.co/**',()=>{throw Error('La Caja 1 no debe solicitar Supabase');});
 });
 for(const [w,h] of [[1280,800],[375,812]])it('muestra interfaz no operativa sin consultas a '+w+' px',()=>{
  cy.viewport(w,h);
  cy.clock(Date.now(),['Date','setTimeout','clearTimeout','setInterval','clearInterval']);
  cy.visit('/wai/?local=mi-gusto-munro&vista_visual=1');
  cy.get('[data-caja="1"]').should('be.visible');
  cy.contains('Caja 1 · Vista visual').should('be.visible');
  cy.contains('Sin datos reales').should('be.visible');
  cy.contains('GESTLOK WAI en pausa').should('not.exist');
  cy.get('.wai-visual-shell .inbox').should('be.visible');
  cy.get('.wai-visual-shell .chat').should('be.visible');
  cy.get('.wai-visual-shell button, .wai-visual-shell input, .wai-visual-shell textarea').each($el=>expect($el.prop('disabled')).to.equal(true));
  cy.get('.wai-install').should('not.exist');
  cy.contains('button','Publicidad').should('be.disabled');
  cy.contains('button','Aviso Retira').should('be.disabled');
  cy.tick(300000);
  cy.window().then(w=>expect(w.waiClientCreations).to.equal(0));
 });
});
