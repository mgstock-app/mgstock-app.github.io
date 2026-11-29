/* Pedidos ficticios; nunca llama a Supabase ni a WhatsApp. */
const mock = `
window.mockChats=[];window.mockRows=[];window.mockOrderCalls=[];
window.supabase={createClient(){return{auth:{
 getUser:async()=>({data:{user:{id:'usuario-ficticio'}}}),onAuthStateChange(){}
},rpc:async(name,args)=>{
 if(name==='gestlok_chat_wai_pedido'){
  window.mockOrderCalls.push(args);
  const c=window.mockChats.find(c=>c.id===args.p_hilo);
  if(args.p_accion==='aceptar'){
   c.pedido_pendiente=false;
   c.pedidos=[{id:'order-'+c.id,ciclo_id:c.ciclo_activo,estado:'preparacion',modalidad:c.ficha.modalidad,ficha:c.ficha,creado_at:new Date().toISOString()}];
  }else if(args.p_accion==='listo'){
   const o=c.pedidos.find(o=>o.id===args.p_pedido);
   o.estado=o.modalidad==='retiro'?'listo':'en_camino';
   c.mensajes.push({direccion:'salida',evento:'pedido:'+o.id+':'+o.estado,estado:'pendiente'});
  }
  return {data:true};
 }
 return {data:({
 gestlok_chat_wai_portal_inicio:{locales:[{id:'local-ficticio',slug:'mi-gusto-munro',nombre:'Munro',empresa:'Empresa de ensayo',nivel:'configurar'}],piloto_disponible:true},
 gestlok_chat_wai_conexiones:window.mockRows,gestlok_chat_wai_bandeja:{chats:window.mockChats}
})[name]}}}}};`;
describe('WAI · pedidos y avisos en navegador',()=>{
 for(const width of [375,1280]){
  it('muestra pedido pendiente y un aviso por ciclo a '+width+'px',()=>{
   cy.viewport(width,800);
   cy.intercept({pathname:'/vendor/supabase.js'},{headers:{'content-type':'application/javascript'},body:mock});
   cy.visit('/wai/?local=mi-gusto-munro',{onBeforeLoad(win){
    win.localStorage.removeItem('gestlok-wai-order-alerts:mi-gusto-munro');
    win.waiNotices=[];
    class FakeNotification{
     static permission='granted';
     static async requestPermission(){return 'granted';}
     constructor(title,options){win.waiNotices.push({title,options});}
     close(){}
    }
    Object.defineProperty(win,'Notification',{configurable:true,value:FakeNotification});
   }});
   cy.contains('button','Activar avisos').click();
   cy.window().then(win=>{
    win.mockChats=[{id:'pedido1',cliente:'Cliente de ensayo',mensajes:[],ciclo_activo:'ciclo1',pedido_pendiente:true,modalidad_detectada:'retiro',ficha:{estado:'pendiente'},pedidos:[]}];
    win.document.dispatchEvent(new win.Event('visibilitychange'));
   });
   cy.get('.wai-order-notice',{timeout:12000}).should('be.visible').and('contain','1 pedido para confirmar');
   cy.window().its('waiNotices').should('have.length',1);
   cy.window().then(win=>{win.document.dispatchEvent(new win.Event('visibilitychange'));
    expect(win.document.documentElement.scrollWidth).to.be.at.most(win.innerWidth);});
   cy.contains('button','Ver pedido').click();
   cy.get('.wai-board-card.pending').should('contain','Cliente de ensayo');
   cy.window().its('waiNotices').should('have.length',1);
  });
 }

 for(const width of [375,1280]){
  it('gestiona comandas independientes, retiro y delivery a '+width+'px',()=>{
   cy.viewport(width,850);
   cy.intercept({pathname:'/vendor/supabase.js'},{headers:{'content-type':'application/javascript'},body:mock});
   cy.visit('/wai/?local=mi-gusto-munro');
   cy.window().then(win=>{
    const now=Date.now(),base={linea:'linea',puede_responder:true,puede_operar_pedido:true,vence_at:new Date(now+3600000).toISOString(),pedido_pendiente:true,mensajes:[],pedidos:[]};
    win.mockRows=[{id:'linea',estado:'conectado'}];
    win.mockChats=['retiro','delivery','retiro'].map((mode,i)=>({...base,id:'chat'+i,cliente:'+1202555018'+i,alias:'Cliente '+i,ciclo_activo:'ciclo'+i,pedido_solicitado_at:new Date(now+i*1000).toISOString(),mensajes:[],pedidos:[],ficha:{estado:'pendiente',nombre:'Cliente '+i,modalidad:mode,
     carrito:i===1?[{producto:'Pack 6 de ensayo',precio:30000,selecciones:[{grupo:'Sabores',valores:[{nombre:'Jamón y queso',cantidad:4},{nombre:'Carne suave',cantidad:2}]},{grupo:'Salsas',valores:[{nombre:'Cheddar',cantidad:2}]}],extras:[{nombre:'Salsa adicional de ajo',precio:1000}]},{producto:'Bebida',cantidad:1,precio:2000}]:[{producto:'Empanada',cantidad:2,precio:8000}],
     pago:i===1?'transferencia':'efectivo',...(i===1?{pago_nombre:'Transferencia bancaria'}:{}),subtotal:i===1?33000:8000,envio:i===1?1500:0,total:i===1?34500:8000,
     ...(i===1?{direccion:'Calle Ficticia 123',entrecalles:'Uno y Dos',demora:'35-40 min'}:{}),...(i===2?{programado_para:new Date(now+86400000).toISOString()}:{})}}));
    win.document.dispatchEvent(new win.Event('visibilitychange'));
   });
   cy.get('.wai-board-badge',{timeout:12000}).should('have.text','3');
   cy.contains('button','Listado de pedidos').click();
   cy.get('.wai-board-card.pending').should('have.length',3);
   const assertDetail=scope=>{
    cy.get(scope).contains('Cliente 1').closest('.wai-board-card').within(()=>{
     cy.contains('WhatsApp: +12025550181').should('be.visible');
     cy.contains('Pack 6 de ensayo').should('be.visible');
     cy.contains('4 × Jamón y queso · 2 × Carne suave').should('be.visible');
     cy.contains('2 × Cheddar').should('be.visible');
     cy.contains('Salsa adicional de ajo').should('be.visible');
     cy.contains('Bebida').should('be.visible');
     cy.contains('Pago: Transferencia bancaria').should('be.visible');
     cy.contains('Dirección: Calle Ficticia 123 · Entre Uno y Dos').should('be.visible');
     cy.contains('Demora: 35-40 min').should('be.visible');
     cy.contains('.wai-board-details > div','Subtotal:').should('contain','33.000');
     cy.contains('.wai-board-details > div','Envío:').should('contain','1.500');
     cy.get('.wai-board-total').should('contain','34.500');
     cy.contains('+12025550180').should('not.exist');
    });
   };
   assertDetail('.wai-board-card.pending');
   cy.get('.wai-board-card.pending').contains('Cliente 0').closest('.wai-board-card').within(()=>{
    cy.contains('WhatsApp: +12025550180').should('be.visible');
    cy.contains('Envío:').should('not.exist');
    cy.contains('Dirección:').should('not.exist');
   });
   cy.get('.wai-board-card.pending').contains('Disponible al abrir').should('be.disabled');
   cy.get('.wai-board-card.pending').contains('Cliente 0').closest('.wai-board-card').within(()=>cy.contains('button','Recibido y en preparación').click());
   cy.get('.wai-board-card.preparation').should('have.length',1).and('contain','Cliente 0');
   cy.get('.wai-board-badge').should('have.text','2');
   cy.get('.wai-board-card.preparation').contains('button','Listo para retirar').click();
   cy.get('.wai-board-card.ready').should('contain','Listo para retirar');
   cy.get('.wai-board-card.pending').contains('Cliente 1').closest('.wai-board-card').within(()=>cy.contains('button','Recibido y en preparación').click());
   assertDetail('.wai-board-card.preparation');
   cy.get('.wai-board-card.preparation').contains('button','Marcar en camino').click();
   cy.get('.wai-board-card.ready').should('have.length',2).and('contain','En camino');
   assertDetail('.wai-board-card.ready');
   cy.get('.wai-board-badge').should('have.text','1');
   cy.window().then(win=>{
    expect(win.mockOrderCalls.map(c=>[c.p_hilo,c.p_accion,c.p_pedido])).to.deep.equal([['chat0','aceptar',null],['chat0','listo','order-chat0'],['chat1','aceptar',null],['chat1','listo','order-chat1']]);
    expect(win.document.documentElement.scrollWidth).to.be.at.most(win.innerWidth);
   });
   cy.get('[aria-label="Modalidad"]').select('delivery');
   cy.get('.wai-board-card').should('have.length',1).and('contain','Cliente 1');
   cy.get('.wai-board-card').contains('button','Ver chat').click();
   cy.get('.chat-head').should('contain','Cliente 1');
  });
 }
});

