/* Carta ficticia; nunca llama a Supabase, Storage ni WhatsApp. */
const mock = `
window.mockCalls=[];
const now=()=>new Date().toISOString();
const url=k=>'https://example.supabase.co/storage/v1/object/public/gestlok-chat-cartas/local-ficticio/'+k+'.jpg';
window.mockCarta={
 categorias:[{nombre:'Empanadas',activa:true},{nombre:'Pizzas',activa:true},{nombre:'Postres',activa:true},{nombre:'Sin vender',activa:false}],
 productos:[{nombre:'Carne',categoria:'Empanadas'},{nombre:'Muzzarella',categoria:'Pizzas'},{nombre:'Flan',categoria:'Postres'}],
 paginas:[
  {clave:'p_emp',titulo:'Empanadas',imagen_url:url('emp'),orden:10,activa:true,categorias:['Empanadas'],productos_nombres:[],detalle_clave:null,detalle_grupo:null,version:'v1'},
  {clave:'p_pos',titulo:'Postres',imagen_url:url('pos'),orden:20,activa:false,categorias:['Postres'],productos_nombres:[],detalle_clave:null,detalle_grupo:null,version:'v1'},
  {clave:'p_promo',titulo:'Promos del día',imagen_url:url('promo'),orden:30,activa:true,categorias:['Empanadas','Pizzas'],productos_nombres:['Carne'],detalle_clave:null,detalle_grupo:null,version:'v1'}
 ]};
window.supabase={createClient(){return{auth:{
 getUser:async()=>({data:{user:{id:'usuario-ficticio'}}}),onAuthStateChange(){}
},storage:{from(){return{upload:async(path)=>{window.mockUpload=path;return {error:null};},getPublicUrl:path=>({data:{publicUrl:'https://example.supabase.co/storage/v1/object/public/gestlok-chat-cartas/'+path}})};}},
rpc:async(name,args)=>{
 if(name==='gestlok_chat_wai_carta_editor'){
  const c=args.p_cambio;
  if(c){
   window.mockCalls.push(c);
   const actives=window.mockCarta.paginas.filter(p=>p.activa&&p.clave!==c.clave).length;
   if(c.activa&&actives>=(window.mockMaxActivos||6))return {error:{message:'Máximo 6 botones visuales activos; archivá uno para habilitar otro'}};
   const prev=window.mockCarta.paginas.find(p=>p.clave===c.clave);
   if(c.clave&&(!prev||prev.version!==c.version))return {error:{message:'La opción cambió. Actualizá el editor antes de guardar.'}};
   const row={...c,clave:c.clave||'p_'+window.mockCalls.length,version:'v'+(window.mockCalls.length+1)};
   window.mockCarta.paginas=window.mockCarta.paginas.filter(p=>p.clave!==row.clave).concat(row);
  }
  return {data:JSON.parse(JSON.stringify(window.mockCarta))};
 }
 return {data:({
  gestlok_chat_wai_portal_inicio:{administradora:true,locales:[{id:'local-ficticio',slug:'mi-gusto-munro',nombre:'Munro',empresa:'Empresa de ensayo',nivel:'configurar'}],piloto_disponible:true},
  gestlok_chat_wai_conexiones:[{id:'linea',estado:'conectado'}],gestlok_chat_wai_bandeja:{chats:[]}
 })[name]};
}}}};`;
const openPhotos = width => {
  cy.viewport(width, 900);
  cy.intercept({pathname:'/vendor/supabase.js'},{headers:{'content-type':'application/javascript'},body:mock});
  cy.visit('/wai/?local=mi-gusto-munro');
  cy.contains('button','Ajustes',{timeout:12000}).click();
  cy.contains('.wai-config-tabs button','Carta').click();cy.contains('.wai-subtabs button','Fotos de la carta').click();
  cy.get('.wai-category-photos',{timeout:12000}).should('be.visible');
};
const card = name => cy.contains('.wai-category-photo strong',name).parent();
for (const width of [375, 1280]) {
  describe('WAI · fotos por categoría a '+width+'px', () => {
    it('agrega, quita y vuelve a enviar fotos solo de este local', () => {
      openPhotos(width);
      cy.get('.wai-category-photo').should('have.length',3).and('not.contain','Sin vender');
      card('Empanadas').should('contain','Se envía por WhatsApp').find('img').should('have.attr','src').and('contain','emp.jpg');
      card('Pizzas').should('contain','Sin foto');
      card('Postres').should('contain','Guardada, no se envía');
      card('Pizzas').contains('button','Agregar foto').click();
      card('Pizzas').find('input[type=file]').selectFile({contents:Cypress.Buffer.from([0xff,0xd8,0xff,0xd9]),fileName:'pizzas.jpg',mimeType:'image/jpeg'});
      card('Pizzas').contains('button','Subir foto').click();
      card('Pizzas').should('contain','Foto lista');
      card('Pizzas').contains('button','Guardar foto').click();
      cy.get('.wai-category-photos').should('contain','Foto de «Pizzas» guardada para Munro');
      card('Pizzas').should('contain','Se envía por WhatsApp');
      card('Empanadas').contains('button','Quitar del WhatsApp').click();
      card('Empanadas').should('contain','Guardada, no se envía');
      card('Postres').contains('button','Volver a enviar').click();
      card('Postres').should('contain','Se envía por WhatsApp');
      cy.window().then(win => {
        const calls = win.mockCalls.map(c => [c.titulo, c.activa, c.categorias.join(','), c.productos_nombres.length]);
        expect(calls).to.deep.equal([['Pizzas',true,'Pizzas',0],['Empanadas',false,'Empanadas',0],['Postres',true,'Postres',0]]);
        expect(win.mockCalls[0].imagen_url).to.match(/gestlok-chat-cartas\/local-ficticio\/.+\.jpg$/);
        expect(win.mockCalls[1].imagen_url).to.contain('emp.jpg');
        expect(win.document.documentElement.scrollWidth).to.be.at.most(win.innerWidth);
      });
      // El botón de promos con productos elegidos no se toca.
      cy.window().its('mockCarta.paginas').then(p => expect(p.find(x => x.clave === 'p_promo').activa).to.equal(true));
    });
    it('respeta el máximo de botones activos con un aviso claro', () => {
      openPhotos(width);
      cy.window().then(win => { win.mockMaxActivos = 2; });
      card('Postres').contains('button','Volver a enviar').click();
      cy.get('.wai-category-photos').should('contain','Máximo 6 botones visuales activos');
      card('Postres').should('contain','Guardada, no se envía');
    });
  });
}
