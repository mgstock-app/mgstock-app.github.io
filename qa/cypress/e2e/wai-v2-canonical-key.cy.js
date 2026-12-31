/* Fictitious local and canonical contact; all RPCs mocked. */
describe('WAI conversation canonical key',()=>{
 it('opens AR thread, reports error, retries and refreshes only that thread',()=>{
  cy.intercept({pathname:'/chat/config.js'},{headers:{'content-type':'application/javascript'},body:"window.GESTLOK_CHAT_CONFIG={waiComercial:true,waiComercialBotonesNativos:true,url:'https://fake.supabase.co',key:'fake'}"});
  cy.intercept({pathname:'/vendor/supabase.js'},{headers:{'content-type':'application/javascript'},body:`window.calls=[];window.failThread=true;window.supabase={createClient:()=>({auth:{getUser:async()=>({data:{user:{id:'fake'}}})},rpc:async(name,args)=>{window.calls.push({name,args});if(name.endsWith('locales'))return{data:{administradora:false,locales:[{id:'00000000-0000-4000-8000-000000000001',slug:'mi-gusto-munro',nombre:'Munro ficticio',nivel:'gestionar',activo:true}]}};if(name.endsWith('bandeja'))return{data:{marca:'a'.repeat(64),senal:true,chats:[{clave:'AR:1100000000',telefono:'5491100000000',alias:'Cliente ficticio'}]}};if(name.endsWith('hilo'))return window.failThread?{error:{message:'error ficticio'}}:{data:{mensajes:[{texto:'Hola de ensayo',direccion:'entrada',estado:'recibido'}]}};return{data:null};}})};`});
  cy.visit('/chat/wai/comercial/?local=mi-gusto-munro');cy.contains('button','Cliente ficticio').click();cy.contains('button','Reintentar').should('be.visible');cy.contains('Cargando conversación…').should('not.exist');
  cy.window().then(w=>{w.failThread=false;expect(w.calls.filter(x=>x.name.endsWith('hilo'))).to.have.length(1);});
  cy.contains('button','Reintentar').click();cy.contains('Hola de ensayo').should('be.visible');cy.contains('button','Actualizar').click();cy.contains('Hola de ensayo').should('be.visible');
  cy.window().then(w=>{expect(w.calls.filter(x=>x.name.endsWith('bandeja'))).to.have.length(1);const hs=w.calls.filter(x=>x.name.endsWith('hilo'));expect(hs).to.have.length(3);expect(hs.every(x=>x.args.p_clave==='AR:1100000000')).to.equal(true);});
 });
});
