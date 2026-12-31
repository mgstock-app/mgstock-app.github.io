/* Fictitious chats; all RPCs mocked. */
const fixture=`window.calls=[];window.jobs=new Map();window.loseNext=false;window.holdNext=false;window.releaseSend=null;
window.supabase={createClient:()=>({auth:{getUser:async()=>({data:{user:{id:'fake'}}})},rpc:async(name,args)=>{
 window.calls.push({name,args});
 if(name.endsWith('locales'))return{data:{administradora:false,locales:[{id:'00000000-0000-4000-8000-000000000001',slug:'mi-gusto-munro',nombre:'Munro ficticio',nivel:'gestionar',activo:true}]}};
 if(name.endsWith('bandeja'))return{data:{marca:'a'.repeat(64),senal:true,chats:[{clave:'AR:1100000000',telefono:'5491100000000',alias:'Cliente ficticio A'},{clave:'AR:1100000001',telefono:'5491100000001',alias:'Cliente ficticio B'}]}};
 if(name.endsWith('hilo'))return{data:{mensajes:[{texto:'Hilo '+args.p_clave,direccion:'entrada',estado:'recibido'}]}};
 if(name.endsWith('enviar_texto')){
  const old=window.jobs.get(args.p_evento);if(!old)window.jobs.set(args.p_evento,args);
  if(window.holdNext){window.holdNext=false;await new Promise(r=>window.releaseSend=r);}
  if(window.loseNext){window.loseNext=false;return{error:{message:'respuesta perdida'}};}
  return{data:{ok:true,duplicado:!!old,clave:args.p_clave}};
 }
 return{data:null};
}})};`;
const open=()=>{
 cy.viewport(1280,820);cy.on('window:confirm',()=>true);
 cy.intercept({pathname:'/chat/config.js'},{headers:{'content-type':'application/javascript'},body:"window.GESTLOK_CHAT_CONFIG={waiComercial:true,url:'https://fake.supabase.co',key:'fake'}"});
 cy.intercept({pathname:'/vendor/supabase.js'},{headers:{'content-type':'application/javascript'},body:fixture});
 cy.visit('/chat/wai/comercial/?local=mi-gusto-munro');
};
const chat=n=>{cy.contains('button','Cliente ficticio '+n).click();cy.contains('Hilo AR:110000000'+(n==='A'?'0':'1')).should('be.visible');};
const text=()=>cy.get('textarea[aria-label="Escribí un mensaje"]'),send=()=>cy.get('.compose button');
describe('WAI v2 · borradores y reintento seguro',()=>{
 it('cruce de contactos y respuesta perdida conservan el mismo mensaje/evento',()=>{
  open();chat('A');text().type('borrador A');chat('B');text().should('have.value','').type('borrador B');chat('A');text().should('have.value','borrador A');
  cy.window().then(w=>w.loseNext=true);send().click();send().should('contain','Reintentar mismo mensaje');text().should('have.prop','readOnly',true);
  cy.contains('No se confirmó el registro. Revisá el historial').should('be.visible');
  chat('B');text().should('have.value','borrador B').and('have.prop','readOnly',false);chat('A');text().should('have.value','borrador A');send().should('contain','Reintentar mismo mensaje').click();
  text().should('have.value','');chat('B');text().should('have.value','borrador B');
  cy.window().then(w=>{const sends=w.calls.filter(x=>x.name.endsWith('enviar_texto'));expect(sends).to.have.length(2);expect(sends[0].args).to.deep.equal(sends[1].args);expect(sends[0].args.p_clave).to.equal('AR:1100000000');expect(w.jobs.size).to.equal(1);});
 });
 it('respuesta tardía de A no limpia B ni vuelve a abrir A',()=>{
  open();chat('A');text().type('mensaje A');cy.window().then(w=>w.holdNext=true);send().click();
  cy.window().its('releaseSend').should('be.a','function');chat('B');text().type('mensaje B');
  cy.window().then(w=>w.releaseSend());send().should('not.be.disabled');text().should('have.value','mensaje B');cy.contains('Hilo AR:1100000001').should('be.visible');
  chat('A');text().should('have.value','');cy.window().then(w=>expect(w.jobs.size).to.equal(1));
 });
});
