/* global describe, it, cy, expect */
describe('WAI Web · enlaces independientes y cero consultas en reposo',()=>{
  for(const [slug,tienda] of [['mi-gusto-munro','Mi-Gusto-Munro'],['mi-gusto-torcuato','Mi-Gusto-Don-Torcuato']]){
    it(slug+' envía enlace, no comanda, y sin sondeo o push en reposo',()=>{
      cy.viewport(390,844);cy.clock();const calls=[];
      const link='https://tepido.com.ar/pedir?a='+tienda+'&qr=X';
      const sucursal={slug,nombre:tienda,empresa:'Mi Gusto',modo_pedido:'enlace',pedido_externo:{url:link,texto:'Pedido:\n'+link},atencion:{habilitado:true,abierto:true}};
      cy.intercept('POST','**/functions/v1/gestlok-chat',req=>{
        calls.push(req.body);
        expect(req.body.slug).to.eq(slug);
        if(req.body.accion==='abrir')req.reply({ok:true,sucursal,catalogo:{categorias:[],productos:[]},carrito:[],mensajes:[],nuevos:[{texto:'Hola',botones:[{id:'pedido_externo',texto:'Hacer un pedido'},{id:'web_carta',texto:'Ver carta con fotos'}]}],pedidos:[],publicidad_permitida:false});
        else if(req.body.accion==='mensaje'){expect(req.body.entrada.boton).to.eq('pedido_externo');req.reply({ok:true,mensajes:[{tipo:'enlace_pedido',texto:'Pedido:\n'+link,enlace_pedido:link}],carrito:[],pedido:null});}
        else throw Error('Consulta inesperada: '+req.body.accion);
      }).as('web');
      cy.visit('/chat/?s='+slug);
      cy.wait('@web');
      cy.get('#app').should('have.attr','aria-busy','false');
      cy.contains('button','Hacer un pedido').click();
      cy.wait('@web');
      cy.get('.burbuja.asistente a').should('have.attr','href',link);
      cy.get('#hoja').should('not.be.visible');
      cy.get('#btn-notificaciones').should('not.be.visible');
      cy.tick(60000);cy.then(()=>expect(calls.map(c=>c.accion)).to.deep.eq(['abrir','mensaje']));
    });
  }
});

describe('WAI Web · foto dentro del chat y volver en Android',()=>{
 it('muestra y cierra la foto con el historial sin salir del chat',()=>{
  cy.viewport(390,844);
  const foto='https://gestlok.com.ar/chat/carta-wai/empanadas-promos.jpg';
  cy.intercept('GET',foto,{statusCode:200,headers:{'content-type':'image/svg+xml'},body:'<svg xmlns="http://www.w3.org/2000/svg" width="200" height="300"><rect width="200" height="300" fill="#722"/></svg>'});
  const sucursal={slug:'mi-gusto-munro',nombre:'Munro',empresa:'Mi Gusto',modo_pedido:'enlace',fotos_web:[{id:'carta_empanadas_promos',label:'Promociones',url:foto}]};
  cy.intercept('POST','**/functions/v1/gestlok-chat',req=>{
   if(req.body.accion==='abrir')req.reply({ok:true,sucursal,catalogo:{categorias:[],productos:[]},carrito:[],mensajes:[],nuevos:[{texto:'Hola',botones:[{id:'web_foto:carta_empanadas_promos',texto:'Promociones'}]}],pedidos:[]});
   else if(req.body.accion==='mensaje')req.reply({ok:true,mensajes:[{tipo:'foto_web',texto:'Promociones\n'+foto,foto}],carrito:[]});
   else throw Error('Consulta inesperada');
  }).as('webfoto');
  cy.visit('/chat/?s=mi-gusto-munro');cy.wait('@webfoto');
  cy.contains('button','Promociones').click();cy.wait('@webfoto');
  cy.get('.burbuja.asistente a img').click();
  cy.get('#hoja').should('be.visible');cy.get('#hoja-cuerpo img').should('have.attr','src',foto);
  cy.window().then(w=>w.history.back());
  cy.get('#hoja').should('not.be.visible');
  cy.location('search').should('eq','?s=mi-gusto-munro');
  cy.get('.burbuja.asistente a img').should('exist').click();cy.get('#hoja-cerrar').click();
  cy.get('#hoja').should('not.be.visible');
  cy.location('search').should('eq','?s=mi-gusto-munro');
 });
});
