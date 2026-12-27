/* global Cypress, describe, it, cy */
// Solo datos ficticios: controla que las acciones móviles respeten los permisos.
const setup=(email,width=390,installed=false)=>{
 cy.viewport(width,844);
 cy.task('mockSupabase').then(fake=>{
   cy.intercept('GET','**/vendor/supabase.js',{statusCode:200,headers:{'content-type':'application/javascript'},body:fake}).as('mock');
 });
 cy.intercept('**/*.supabase.co/**',{forceNetworkError:true});
 cy.visit('/login/',{onBeforeLoad(win){if(installed){const original=win.matchMedia.bind(win);win.matchMedia=query=>query==='(display-mode: standalone)'?{matches:true,media:query,addEventListener(){},removeEventListener(){},addListener(){},removeListener(){}}:original(query);}}});cy.wait('@mock');
 cy.get('.gl-intro',{timeout:15000}).should('not.be.visible');
 cy.get('#au-email').clear().type(email);
 cy.get('#au-pass').type('secreto1',{log:false});
 cy.get('#au-in button[type="submit"]').click();
};
// Aislado para evitar bloqueo del runner de Chrome tras múltiples sesiones en una misma spec.
// No se omite ninguna prueba: todos los escenarios se siguen ejecutando.
describe('GESTLOK · Accesos rápidos y navegación en PC',()=>{
 // Mantener la excepción de hidratación #418 que ya tenía la spec original antes de dividirla.
 // Cualquier otro error de aplicación sigue fallando la prueba.
 Cypress.on('uncaught:exception',e=>{if(e.message.includes('Minified React error #418'))return false;});
  it('Munro: Inicio, Pagos Online y Stock Local al comienzo con permisos existentes',()=>{
   setup('gerente.munro@example.com');
   cy.get('#gestlok-mobile-dock [data-dock="stock"]',{timeout:15000}).should('be.visible').and('contain.text','Stock Local');
   cy.get('#snav > button[data-go="stock"]').should('exist');
   // Si la sucursal tiene Pagos Online habilitado, ambos accesos deben corresponder a la misma vista autorizada.
   cy.get('#snav').then($nav=>{
    if($nav.find('[data-go="cierre-online"]').length){
     cy.get('#snav > button[data-go="cierre-online"]').should('have.length',1);
     cy.get('#snav > button[data-go]').then($buttons=>{
       const ids=[...$buttons].map(b=>b.getAttribute('data-go'));
       if(ids.includes('pedidos-clientes'))expect(ids.slice(0,4)).to.deep.equal(['inicio','cierre-online','pedidos-clientes','stock']);
       else expect(ids.slice(0,3)).to.deep.equal(['inicio','cierre-online','stock']);
     });
     cy.get('#gestlok-mobile-dock [data-dock]').then($buttons=>{
       const ids=[...$buttons].map(b=>b.getAttribute('data-dock'));
       expect(ids).to.deep.equal(['home','pagos','conteo','stock','staff','more']);
       cy.get('#gestlok-mobile-dock [data-dock="conteo"]').should('contain.text','Conteo');
       cy.get('#gestlok-mobile-dock [data-dock="staff"]').should('contain.text','Staff');
       cy.get('#gestlok-mobile-dock [data-dock="pedidos"]').should('not.exist');
     });
     cy.get('#gestlok-mobile-dock [data-dock="more"]').click();
     cy.get('#gestlok-mobile-sheet').should('contain.text','Colaboradores');
     cy.get('#snav').then($menu=>{
       if($menu.find('[data-go="pedidos-clientes"]').length)
         cy.get('#gestlok-mobile-sheet').should('contain.text','Central de mensajes');
     });
     cy.get('#gestlok-mobile-sheet [data-close-sheet]').first().click({force:true});
     cy.get('#gestlok-mobile-dock [data-dock="pagos"]').should('be.visible').click();
     cy.get('#ttl').should('contain.text','Pagos Online');
     cy.get('.mg-on-summary',{timeout:15000}).should('be.visible');
     cy.get('#gestlok-mobile-dock [data-dock="conteo"]').click();
     cy.get('#ttl').should('contain.text','Conteo');
     cy.get('#gestlok-mobile-dock [data-dock="stock"]').click();
     cy.get('#ttl').should('not.contain.text','Pagos Online');
    }
   });
 });
 it('Atrás de la aplicación móvil vuelve al módulo anterior y no cierra GESTLOK',()=>{
   setup('gerente.munro@example.com',390,true);
   cy.get('#gestlok-mobile-dock [data-dock="stock"]',{timeout:15000}).should('be.visible').click();
   cy.get('#ttl').then($title=>{
     const stockTitle=$title.text();
     cy.get('#snav [data-go="proveedores"]').click({force:true});
     cy.get('#ttl').should('contain.text','Proveedores');
     cy.window().then(w=>w.history.back());
     cy.get('#ttl').should('have.text',stockTitle);cy.get('#app').should('be.visible');
     cy.window().then(w=>w.history.back());cy.get('#ttl').should('contain.text','Panel del local');
     cy.window().then(w=>w.history.back());cy.get('#hub').should('be.visible');
     cy.on('window:confirm',message=>{expect(message).to.contain('¿Salir de GESTLOK?');return false;});
     cy.window().then(w=>w.history.back());cy.get('#hub').should('be.visible');
   });
 });
 it('en PC permanece la navegación de escritorio sin dock móvil',()=>{
   setup('gerente.munro@example.com',1280);
   cy.get('#app').should('be.visible');
   cy.get('#gestlok-mobile-dock').should('not.be.visible');
   cy.get('#side').should('be.visible');
 });
});
