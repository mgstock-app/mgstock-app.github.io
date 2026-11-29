/* Carta ficticia, sin mensajes externos ni conexión a WhatsApp. */
const mock = `
window.supabase={createClient(){return{auth:{
 getUser:async()=>({data:{user:{id:'usuario-ficticio'}}}),onAuthStateChange(){}
},rpc:async(name)=>({data:({
 gestlok_chat_wai_portal_inicio:{locales:[{id:'local-ficticio',slug:'qa-local',nombre:'Local de ensayo',empresa:'Empresa de ensayo',nivel:'configurar'}],piloto_disponible:true},
 gestlok_chat_wai_conexiones:[],gestlok_chat_wai_bandeja:{chats:[{id:'chat-ficticio',cliente:'Cliente ficticio',ciclo_activo:'ciclo-ficticio',mensajes:[
  {id:'foto',direccion:'salida',texto:'Carta',imagen_url:'/chat/carta-wai/empanadas-promos.jpg',estado:'incierto',fecha:new Date().toISOString()},
  {id:'menu',direccion:'salida',texto:'¿Qué te gustaría hacer ahora?',estado:'aceptado',fecha:new Date().toISOString(),interaccion:{pregunta:'¿Qué te gustaría hacer ahora?',opciones:[{id:'menu_mas',label:'Ver otras promociones / carta'},{id:'pedido',label:'Hacer un pedido'}]}}
 ],pedidos:[]}]}
})[name]})}}};
`;
describe('WAI · fotos sin salir del chat',()=>{
 for(const width of [375,1280])it('abre y cierra la foto dentro de WAI a '+width+'px',()=>{
  cy.viewport(width,850);
  cy.intercept({pathname:'/vendor/supabase.js'},{headers:{'content-type':'application/javascript'},body:mock});
  cy.visit('/wai/?local=qa-local');
  cy.contains('button','Cliente ficticio').click();
  cy.get('.wai-menu-photo').should('be.visible');
  cy.contains('Envío incierto').should('be.visible');
  cy.get('[aria-label="Ampliar foto de la carta"]').click();
  cy.get('dialog.wai-photo-viewer[open]').should('be.visible');
  cy.get('dialog.wai-photo-viewer img').should('have.prop','naturalWidth').and('be.greaterThan',0);
  cy.location('pathname').should('eq','/wai/');
  cy.get('[aria-label="Cerrar imagen"]').click();
  cy.get('dialog.wai-photo-viewer').should('not.exist');
  cy.contains('Ver otras promociones / carta').should('be.visible');
  cy.get('[aria-label="Ampliar foto de la carta"]').click();
  cy.get('dialog.wai-photo-viewer').should('exist');
  cy.get('dialog.wai-photo-viewer button').trigger('keydown',{key:'Escape',bubbles:true,cancelable:true});
  cy.get('dialog.wai-photo-viewer').should('not.exist');
 });
});
