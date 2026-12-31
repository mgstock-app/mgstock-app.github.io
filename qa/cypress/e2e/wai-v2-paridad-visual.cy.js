describe('WAI paridad visual sin sondeo adicional',()=>{
 const id='11111111-1111-4111-8111-111111111111',K='AR:1100000000';
 function prepare(pausedThread=false){
  cy.viewport(375,800);
  cy.intercept('/chat/config.js*',{headers:{'content-type':'application/javascript'},body:"window.GESTLOK_CHAT_CONFIG={url:'https://mock.supabase.co',key:'fake',waiComercial:true,waiComercialActivacion:false,waiComercialOrganizacion:false,waiComercialBotonesNativos:true};"});
  cy.intercept('/vendor/supabase.js',{headers:{'content-type':'application/javascript'},body:`
   window.calls=[];window.supabase={createClient:()=>({auth:{getUser:async()=>({data:{user:{id:'fixture'}}}),signOut:async()=>({})},rpc:async(n,a)=>{window.calls.push([n,a]);
    if(n==='gestlok_chat_wai_v2_locales')return{data:{locales:[{id:${JSON.stringify(id)},slug:'munro',nombre:'Munro',nivel:'configurar',activo:true,preparado:true}]}};
    if(n==='gestlok_chat_wai_v2_bandeja')return{data:{senal:true,pausado:false,marca:'a'.repeat(64),chats:[{clave:${JSON.stringify(K)},telefono:'5491100000000',manual:false,pendiente:true,actualizado_at:'2027-01-01T03:00:00Z'}]}};
    if(n==='gestlok_chat_wai_v2_hilo')return{data:${JSON.stringify(pausedThread)}?{pausado:true,mensajes:[]}:{manual:false,pendiente:true,publicidad_consentida:false,mensajes:[{direccion:'entrada',texto:'Hola',estado:'recibido'},{direccion:'salida',texto:'Respuesta',estado:'enviado'}]}};
    throw Error('Unexpected '+n);
   }})};`});
  cy.visit('/chat/wai/comercial/?local=munro');
 }
 it('pending/manual cues, honest delivery labels and mobile actions; cancel finalization sends nothing',()=>{
  prepare();cy.contains('.chat-row','Solicita atención humana').should('have.class','needs-human');cy.contains('Última actividad:').should('exist');
  cy.contains('.chat-row','+5491100000000').click();cy.contains('Enviado · entrega sin confirmar').should('exist');cy.get('.chat-head').contains('Solicita atención humana').should('exist');
  cy.contains('button','Aviso Retira').should('be.visible');cy.contains('button','Publicidad').should('be.disabled');cy.contains('button','Finalizar chat').scrollIntoView().should('be.visible');
  cy.on('window:confirm',()=>false);cy.contains('button','Finalizar chat').click();
  cy.window().then(w=>{expect(w.document.documentElement.scrollWidth).to.be.at.most(w.innerWidth);expect(w.calls.map(([n])=>n)).to.deep.equal(['gestlok_chat_wai_v2_locales','gestlok_chat_wai_v2_bandeja','gestlok_chat_wai_v2_hilo']);});
 });
 it('service becomes paused after list; thread fails closed, composer cannot send',()=>{
  prepare(true);cy.contains('.chat-row','+5491100000000').click();cy.contains('Servicio apagado. El historial se conserva.').should('be.visible');cy.get('.wai-visual-actions').should('not.be.visible');cy.get('.compose textarea').type('Mensaje de prueba');cy.get('.compose button').should('be.disabled');cy.window().then(w=>expect(w.calls.map(([n])=>n)).to.deep.equal(['gestlok_chat_wai_v2_locales','gestlok_chat_wai_v2_bandeja','gestlok_chat_wai_v2_hilo']));
 });
});
