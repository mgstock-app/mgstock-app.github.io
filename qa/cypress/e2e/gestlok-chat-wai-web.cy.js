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

describe('WAI Web · adjunto identificado sin IA',()=>{
 it('el cliente elige comprobante, y recibe acuse sin acreditar el pago',()=>{
  cy.viewport(390,844);
  const slug='mi-gusto-munro',calls=[];
  const sucursal={slug,nombre:'Munro',empresa:'Mi Gusto',modo_pedido:'enlace'};
  cy.intercept('POST','**/functions/v1/gestlok-chat',req=>{
   calls.push(req.body.accion);
   if(req.body.accion==='abrir')req.reply({ok:true,sucursal,catalogo:{categorias:[],productos:[]},carrito:[],mensajes:[],nuevos:[{texto:'Hola',botones:[]}],pedidos:[]});
   else if(req.body.accion==='adjuntar'){
    expect(req.body.tipo_adjunto).to.eq('comprobante');
    expect(req.body.mime).to.eq('image/jpeg');
    expect(req.body.imagen).to.be.a('string');
    expect(req.body.imagen.length).to.be.greaterThan(0);
    req.reply({ok:true,texto:'Comprobante enviado · pago pendiente de verificación',mensajes:[{texto:'Recibimos tu comprobante'}],soporte_pendiente:true});
   }else if(req.body.accion==='estado')req.reply({ok:true,soporte_pendiente:true,mensajes_local:[],pedidos:[]});
   else throw Error('Consulta inesperada: '+req.body.accion);
  }).as('adjuntoWeb');
  const image={contents:Cypress.Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAMAAAADCAIAAADZSiLoAAAAF0lEQVR4nGOskJNjYGBgYGBgYoABBAsAFIIAut4wxgoAAAAASUVORK5CYII=','base64'),fileName:'simulado.png',mimeType:'image/png'};
  cy.visit('/chat/?s='+slug);cy.wait('@adjuntoWeb');
  // The opening response must finish rendering before a forced file-input event.
  cy.get('#app').should('have.attr','aria-busy','false');
  cy.get('#btn-galeria').should('be.visible').and('not.be.disabled');
  cy.get('#foto-galeria').selectFile(image,{force:true});cy.contains('button','Comprobante de pago').should('be.visible');
  cy.window().then(w=>w.history.back());cy.get('#hoja').should('not.be.visible');cy.location('search').should('eq','?s='+slug);
  cy.then(()=>expect(calls).to.deep.eq(['abrir']));
  cy.get('#foto-galeria').selectFile(image,{force:true});cy.contains('button','Comprobante de pago').click();
  cy.wait('@adjuntoWeb');cy.contains('Comprobante enviado · pago pendiente de verificación').should('exist');
  cy.contains('Recibimos tu comprobante').should('exist');
 });
});

describe('WAI Web · bienvenida compartida editable solo en el modelo',()=>{
 for(const [local,editable] of [['munro',true],['torcuato',false]])it(local+' respeta permisos y no lee el editor antes de abrirlo',()=>{
  cy.viewport(390,900);
  const store={id:'local-ficticio-'+local,local_id:local,slug:'mi-gusto-'+local,nombre:local,empresa:'Empresa ficticia',nivel:'configurar',modo_pedido:'enlace'};
  const mock=`
  const store=${JSON.stringify(store)},editable=${editable};window.menuCalls=[];
  let inicio={pregunta:'Hola',opciones:[{id:'pedido',label:'Hacer un pedido'},{id:'humano',label:'Atención humana'}]},version=3;
  window.supabase={createClient(){return {auth:{getSession:async()=>({data:{session:{user:{id:'fake'}}}})},rpc:async(n,a={})=>{
   if(n==='gestlok_chat_panel_inicio')return {data:{habilitado:true,empresa:'Mi Gusto',sucursales:[store]}};
   if(n==='gestlok_chat_panel_conversaciones')return {data:[]};
   if(n==='gestlok_chat_panel_config')return {data:store};
   if(n==='gestlok_chat_panel_web_menu'){
    window.menuCalls.push(structuredClone(a));
    if(a.p_inicio){inicio=a.p_inicio;version++;}
    return {data:{sucursal_id:store.id,editable,franquicia:{modelo:editable,nombre:'Munro'},inicio,inicio_actual:inicio,inicio_default:inicio,paginas:[],version}};
   }
   return {data:[]};
  }}}};
  `;
  cy.intercept({pathname:'/vendor/supabase.js'},{headers:{'content-type':'application/javascript'},body:mock});
  cy.intercept({pathname:'/chat/access.js'},{headers:{'content-type':'application/javascript'},body:'window.GestlokLocalAccess={redirectManaged:async()=>false};'});
  cy.visit('/chat/panel/?local='+local+'&web=1');
  cy.contains('button','Configuración').click();cy.contains('button','Bot y mensajes').click();
  cy.window().its('menuCalls').should('have.length',0);
  cy.contains('button','Ver bienvenida y botones').click();
  cy.contains('label','Mensaje de bienvenida').find('input').should('have.value','Hola');
  if(editable){
   cy.contains('label','Mensaje de bienvenida').find('input').clear().type('¡Bienvenidos!');
   cy.on('window:confirm',msg=>{expect(msg).to.include('todas las sucursales');return true;});
   cy.contains('button','Guardar bienvenida y botones').click();
   cy.contains('Menú guardado correctamente.').should('be.visible');
   cy.window().its('menuCalls').should(xs=>{expect(xs).to.have.length(2);expect(xs[1]).to.deep.equal({p_sucursal:store.id,p_version:3,p_inicio:{pregunta:'¡Bienvenidos!',opciones:[{id:'pedido',label:'Hacer un pedido'},{id:'humano',label:'Atención humana'}]}});});
  }else{
   cy.contains('label','Mensaje de bienvenida').find('input').should('be.disabled');
   cy.contains('button','Guardar bienvenida y botones').should('not.exist');
   cy.window().its('menuCalls').should('have.length',1);
  }
 });
});
