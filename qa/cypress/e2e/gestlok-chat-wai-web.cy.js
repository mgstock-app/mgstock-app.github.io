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
