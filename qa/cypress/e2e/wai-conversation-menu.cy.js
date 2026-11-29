/* Conversaciones ficticias; nunca llama a Supabase ni a WhatsApp. */
const mock = `
window.mockCalls=[];
const base={linea:'linea',puede_responder:true,puede_operar_pedido:true,conexion_activa:true,mensajes:[],pedidos:[]};
window.mockChats=[
 {...base,id:'c1',cliente:'+5491100000001',alias:'Cliente libre',mensajes:[{id:'m1',direccion:'entrada',texto:'Hola',leido:true}]},
 {...base,id:'c2',cliente:'+5491100000002',alias:'Cliente con pedido',pedidos:[{id:'o2',estado:'preparacion',modalidad:'retiro'}]},
 {...base,id:'c3',cliente:'+5491100000003',alias:'Cliente archivado',visibilidad:'archivada'}
];
window.supabase={createClient(){return{auth:{
 getUser:async()=>({data:{user:{id:'usuario-ficticio'}}}),onAuthStateChange(){}
},rpc:async(name,args)=>{
 if(name==='gestlok_chat_wai_conversacion'){
  window.mockCalls.push([args.p_hilo,args.p_accion]);
  const c=window.mockChats.find(c=>c.id===args.p_hilo);
  if(!c)return {error:{message:'Conversación no disponible'}};
  if(args.p_accion!=='restaurar'&&c.pedidos.some(o=>o.estado!=='entregado'))return {error:{message:'Finalizá el pedido o resolvé el reclamo antes de ocultar la conversación'}};
  c.visibilidad=args.p_accion==='restaurar'?null:args.p_accion==='archivar'?'archivada':'eliminada';
  return {data:true};
 }
 return {data:({
  gestlok_chat_wai_portal_inicio:{locales:[{id:'local-ficticio',slug:'mi-gusto-munro',nombre:'Munro',empresa:'Empresa de ensayo',nivel:'configurar'}],piloto_disponible:true},
  gestlok_chat_wai_conexiones:[{id:'linea',estado:'conectado'}],gestlok_chat_wai_bandeja:{chats:window.mockChats}
 })[name]};
}}}};`;
const open = width => {
  cy.viewport(width, 820);
  cy.intercept({pathname:'/vendor/supabase.js'},{headers:{'content-type':'application/javascript'},body:mock});
  cy.visit('/wai/?local=mi-gusto-munro');
  cy.get('.chat-row',{timeout:12000}).should('have.length',2);
};
const row = name => cy.contains('.chat-row',name);
describe('WAI · menú contextual de conversaciones',()=>{
  it('PC: clic derecho archiva, desarchiva y elimina con confirmación propia',()=>{
    open(1280);
    row('Cliente libre').rightclick();
    cy.get('dialog.wai-context-menu').should('be.visible').and('contain','Cliente libre');
    cy.contains('dialog.wai-context-menu button','Archivar conversación').click();
    cy.get('dialog.wai-context-menu').should('not.exist');
    cy.get('.chat-row').should('have.length',1).and('not.contain','Cliente libre');
    cy.contains('button','Archivadas (2)').click();
    cy.get('.chat-row').should('have.length',2).and('contain','Cliente libre').and('contain','Cliente archivado');
    row('Cliente libre').rightclick();
    cy.contains('dialog.wai-context-menu button','Desarchivar conversación').click();
    cy.contains('button','Volver a conversaciones').click();
    row('Cliente libre').rightclick();
    cy.contains('dialog.wai-context-menu button','Eliminar conversación').click();
    cy.get('dialog.wai-context-menu').should('contain','No se borra nada del WhatsApp del cliente');
    cy.contains('dialog.wai-context-menu button','Cancelar').click();
    cy.get('.chat-row').should('contain','Cliente libre');
    row('Cliente libre').rightclick();
    cy.contains('dialog.wai-context-menu button','Eliminar conversación').click();
    cy.contains('dialog.wai-context-menu button','Sí, eliminar de la bandeja').click();
    cy.get('.chat-row').should('have.length',1).and('not.contain','Cliente libre');
    cy.window().then(win=>{
      expect(win.mockCalls).to.deep.equal([['c1','archivar'],['c1','restaurar'],['c1','eliminar']]);
      // Un mensaje nuevo del cliente la vuelve a mostrar (la base quita la marca).
      win.mockChats.find(c=>c.id==='c1').visibilidad=null;
      win.document.dispatchEvent(new win.Event('visibilitychange'));
    });
    cy.get('.chat-row',{timeout:12000}).should('contain','Cliente libre');
  });
  it('PC: con pedido en curso no se puede archivar ni eliminar; el teclado abre el menú',()=>{
    open(1280);
    row('Cliente con pedido').focus().trigger('keydown',{key:'ContextMenu'});
    cy.get('dialog.wai-context-menu').should('contain','Tiene un pedido o reclamo en curso');
    cy.contains('dialog.wai-context-menu button','Archivar conversación').should('be.disabled');
    cy.contains('dialog.wai-context-menu button','Eliminar conversación').should('be.disabled');
    // Escape (evento «cancel» del diálogo) cierra sin cambios.
    cy.get('dialog.wai-context-menu').then($d=>$d[0].dispatchEvent(new $d[0].ownerDocument.defaultView.Event('cancel',{cancelable:true})));
    cy.get('dialog.wai-context-menu').should('not.exist');
    cy.window().its('mockCalls').should('have.length',0);
  });
  it('Celular: pulsación prolongada abre el menú; deslizar lo cancela; tocar abre el chat',()=>{
    open(375);
    row('Cliente libre').trigger('pointerdown',{pointerType:'touch',clientX:60,clientY:200});
    row('Cliente libre').trigger('pointermove',{pointerType:'touch',clientX:60,clientY:240});
    cy.wait(700);
    cy.get('dialog.wai-context-menu').should('not.exist');
    row('Cliente libre').trigger('pointerup',{pointerType:'touch'});
    row('Cliente libre').trigger('pointerdown',{pointerType:'touch',clientX:60,clientY:200});
    cy.wait(700);
    cy.get('dialog.wai-context-menu').should('be.visible');
    // Android también dispara «contextmenu»: sigue habiendo un solo menú.
    row('Cliente libre').trigger('contextmenu',{force:true});
    cy.get('dialog.wai-context-menu').should('have.length',1);
    cy.contains('dialog.wai-context-menu button','Cancelar').click();
    cy.get('dialog.wai-context-menu').should('not.exist');
    cy.window().then(win=>expect(win.document.documentElement.scrollWidth).to.be.at.most(win.innerWidth));
    row('Cliente libre').click();
    cy.get('.chat-head').should('contain','Cliente libre');
  });
});
