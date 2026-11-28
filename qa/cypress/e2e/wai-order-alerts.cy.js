/* Pedidos ficticios; nunca llama a Supabase ni a WhatsApp. */
const mock = `
window.mockChats=[];
window.supabase={createClient(){return{auth:{
 getUser:async()=>({data:{user:{id:'usuario-ficticio'}}}),onAuthStateChange(){}
},rpc:async(name)=>({data:({
 gestlok_chat_wai_portal_inicio:{locales:[{id:'local-ficticio',slug:'mi-gusto-munro',nombre:'Munro',empresa:'Empresa de ensayo',nivel:'configurar'}],piloto_disponible:true},
 gestlok_chat_wai_conexiones:[],gestlok_chat_wai_bandeja:{chats:window.mockChats}
})[name]})}}};`;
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
   cy.get('.wai-order-info').should('contain','Pedido para confirmar');
   cy.window().its('waiNotices').should('have.length',1);
  });
 }
});
