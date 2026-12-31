describe('WAI organizado: accesos manuales sin sondeo',()=>{
 const S='11111111-1111-4111-8111-111111111111',K='AR:1100000000';
 function setup({active=true,consent=true,role='configurar'}={}){
  cy.viewport(390,844);
  cy.intercept('/chat/config.js*',{headers:{'content-type':'application/javascript'},body:"window.GESTLOK_CHAT_CONFIG={url:'https://mock.supabase.co',key:'fake',waiComercial:true,waiComercialActivacion:false,waiComercialOrganizacion:true,waiComercialBotonesNativos:true};"});
  cy.intercept('/vendor/supabase.js',{headers:{'content-type':'application/javascript'},body:`
   window.calls=[];let sent=false;const branch=${JSON.stringify(S)},key=${JSON.stringify(K)},active=${JSON.stringify(active)},consent=${JSON.stringify(consent)};
   window.supabase={createClient:()=>({auth:{getUser:async()=>({data:{user:{id:'fixture'}}}),signOut:async()=>({})},rpc:async(n,a)=>{window.calls.push([n,a]);
    if(n==='gestlok_chat_wai_v2_locales')return{data:{locales:[{id:branch,slug:'munro',nombre:'Munro',nivel:${JSON.stringify(role)},activo:active,preparado:true}]}};
    if(n==='gestlok_chat_wai_v2_bandeja_organizada')return{data:{senal:active,pausado:!active,archivo:false,marca:'a'.repeat(64),chats:[{clave:key,telefono:'5491100000000',manual:false,pendiente:false,no_leido:false,archivado:false,actualizado_at:'2027-01-01T03:00:00Z'}]}};
    if(n==='gestlok_chat_wai_v2_hilo_organizado')return{data:{clave:key,senal:active,pausado:!active,no_leido:false,manual:false,pendiente:false,publicidad_consentida:consent,accesos:{resena:true,canal:!sent,transferencia:true},mensajes:[]}};
    if(n==='gestlok_chat_wai_v2_enviar_acceso'){sent=true;return{data:{ok:true,clave:key}};}
    throw Error('Unexpected '+n);
   }})};`});
  cy.visit('/chat/wai/comercial/?local=munro');
 }
 it('active: only selected autorizado action, one scoped send and one explicit hilo refresh',()=>{
  setup();cy.contains('.chat-row','+5491100000000').click();cy.contains('button','Enviar reseña').should('be.visible');cy.contains('button','Enviar datos de transferencia').should('exist');cy.contains('button','Enviar canal').scrollIntoView().click();cy.contains('button','Enviar canal').should('not.exist');
  cy.window().then(w=>{expect(w.calls.map(([n])=>n)).to.deep.equal(['gestlok_chat_wai_v2_locales','gestlok_chat_wai_v2_bandeja_organizada','gestlok_chat_wai_v2_hilo_organizado','gestlok_chat_wai_v2_enviar_acceso','gestlok_chat_wai_v2_hilo_organizado']);const args=w.calls[3][1];expect(args).to.include({p_sucursal:S,p_clave:K,p_accion:'canal',p_confirma:true});expect(args.p_evento).to.match(/^[a-f0-9]{64}$/);});
 });
 it('OFF: first page explicit only, no poll in five minutes, history with disabled accesses',()=>{
  cy.clock();setup({active:false});cy.contains('.chat-row','+5491100000000').should('exist');cy.tick(300000);cy.window().then(w=>expect(w.calls.map(([n])=>n)).to.deep.equal(['gestlok_chat_wai_v2_locales','gestlok_chat_wai_v2_bandeja_organizada']));
  cy.contains('.chat-row','+5491100000000').click();cy.contains('button','Enviar reseña').should('be.disabled');cy.contains('button','Enviar canal').should('be.disabled');cy.contains('button','Enviar datos de transferencia').should('be.disabled');cy.tick(300000);cy.window().then(w=>expect(w.calls.map(([n])=>n)).to.deep.equal(['gestlok_chat_wai_v2_locales','gestlok_chat_wai_v2_bandeja_organizada','gestlok_chat_wai_v2_hilo_organizado']));
 });
 it('without consent channel hidden; cancel review no send',()=>{
  setup({consent:false});cy.contains('.chat-row','+5491100000000').click();cy.contains('button','Enviar canal').should('not.exist');cy.on('window:confirm',()=>false);cy.contains('button','Enviar reseña').scrollIntoView().click();cy.window().then(w=>expect(w.calls.map(([n])=>n)).to.deep.equal(['gestlok_chat_wai_v2_locales','gestlok_chat_wai_v2_bandeja_organizada','gestlok_chat_wai_v2_hilo_organizado']));
 });
 it('reader has no manual access controls',()=>{setup({role:'ver',active:false});cy.contains('.chat-row','+5491100000000').click();cy.contains('Todavía no hay mensajes').should('exist');cy.contains('button','Enviar reseña').should('not.exist');cy.contains('button','Enviar canal').should('not.exist');cy.contains('button','Enviar datos de transferencia').should('not.exist');cy.window().then(w=>expect(w.calls.map(([n])=>n)).to.deep.equal(['gestlok_chat_wai_v2_locales','gestlok_chat_wai_v2_bandeja_organizada','gestlok_chat_wai_v2_hilo_organizado']));});
});
