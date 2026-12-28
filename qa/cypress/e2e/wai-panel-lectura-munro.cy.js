/* Real browser + real vendored Supabase SDK; every backend request intercepted. */
describe('WAI Munro · panel diagnóstico de solo lectura',()=>{
 const route='/wai/panel-lectura/';
 const config={waiPanelLecturaMunro:true,waiPanelLecturaMunroDesde:new Date(Date.now()-1000).toISOString(),waiPanelLecturaMunroHasta:new Date(Date.now()+600000).toISOString(),url:'http://127.0.0.1:3100/mock-sb',key:'public-key-ficticia'};
 const user={id:'00000000-0000-0000-0000-000000000099',aud:'authenticated',role:'authenticated',email:'usuario@example.com',created_at:'2026-01-01T00:00:00Z',app_metadata:{provider:'email'},user_metadata:{}};
 const token=exp=>[btoa(JSON.stringify({alg:'HS256',typ:'JWT'})),btoa(JSON.stringify({sub:user.id,exp,role:'authenticated'})),'eA'].join('.');
 function configMock(enabled){
  cy.intercept('/chat/config.js',{headers:{'content-type':'application/javascript'},body:'window.GESTLOK_CHAT_CONFIG='+JSON.stringify({...config,waiPanelLecturaMunro:enabled})});
 }
 it('default cerrado: no backend incluso con local Munro',()=>{
  configMock(false);
  const calls=[];
  cy.intercept('**/mock-sb/**',req=>{calls.push(req.url);req.reply({statusCode:500,body:{error:'Prohibido en ensayo cerrado'}});});
  cy.visit(route+'?local=mi-gusto-munro');cy.contains('Panel de diagnóstico deshabilitado.');cy.then(()=>expect(calls).to.have.length(0));
 });
 it('sesión ficticia restaurada, permiso comprobado y cero red adicional en cinco minutos',()=>{
  configMock(true);const calls=[];
  cy.intercept('**/mock-sb/**',req=>{
    const path=new URL(req.url).pathname;calls.push(path);
    if(path.endsWith('/auth/v1/user')){req.reply({body:user});return;}
    if(path.endsWith('/rpc/gestlok_chat_wai_portal_inicio')){req.reply({body:{locales:[{id:'local-ficticio',slug:'mi-gusto-munro',nivel:'gestionar'}]}});return;}
    if(path.endsWith('/rpc/gestlok_chat_wai_historial_munro_lectura')){
      req.reply({body:Array.from({length:25},(_,i)=>({id:String(i),fecha:new Date(1700000000000-i*1000).toISOString(),cliente:'ficticio',direccion:'entrada',texto:'<img src=x> mensaje ficticio'}))});return;
    }
    req.reply({statusCode:500,body:{error:'RPC no autorizado por QA'}});
  });
  cy.clock(Date.now(),['setTimeout','clearTimeout','setInterval','clearInterval','Date']);
  cy.visit(route+'?local=mi-gusto-munro',{onBeforeLoad(win){
   const expires_at=Math.floor(Date.now()/1000)+3600;
   win.localStorage.setItem('sb-127-auth-token',JSON.stringify({user,access_token:token(expires_at),refresh_token:'refresh-ficticio',token_type:'bearer',expires_at,expires_in:3600}));
  }});
  cy.contains('Historial cargado.');cy.get('li').should('have.length',25);cy.get('li img').should('not.exist');
  let n=0;cy.then(()=>{
   expect(calls.filter(p=>p.endsWith('/auth/v1/user')).length).to.be.within(1,2);
   expect(calls.filter(p=>p.endsWith('/rpc/gestlok_chat_wai_portal_inicio'))).to.have.length(1);
   expect(calls.filter(p=>p.endsWith('/rpc/gestlok_chat_wai_historial_munro_lectura'))).to.have.length(1);
   expect(calls.every(p=>/auth\/v1\/user$|rpc\/gestlok_chat_wai_portal_inicio$|rpc\/gestlok_chat_wai_historial_munro_lectura$/.test(p))).to.equal(true);
   n=calls.length;
  });
  cy.tick(300000);
  cy.get('li').should('have.length',25);
  cy.then(()=>expect(calls.length).to.equal(n));
  cy.contains('button','Ver 25 mensajes anteriores').click();cy.get('li').should('have.length',50);
  cy.then(()=>expect(calls.length).to.equal(n+1));
  cy.tick(301000);cy.contains('Diagnóstico cerrado. WhatsApp continúa suspendido.').should('be.visible');cy.then(()=>expect(calls.length).to.equal(n+1));
 });
});
