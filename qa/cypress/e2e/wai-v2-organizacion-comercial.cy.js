describe('WAI v2 organización integrada al panel comercial',()=>{
 const S='00000000-0000-4000-8000-000000000001',K='AR:1100000000';
 function prepare({enabled=true,role='gestionar'}={}){
  cy.viewport(375,800);
  cy.intercept('/chat/config.js*',{headers:{'content-type':'application/javascript'},body:"window.GESTLOK_CHAT_CONFIG={url:'https://mock.invalid',key:'fake',waiComercial:true,waiComercialActivacion:false,waiComercialOrganizacion:"+enabled+"};"});
  cy.intercept('/vendor/supabase.js',{headers:{'content-type':'application/javascript'},body:`
   window.calls=[];let row={clave:${JSON.stringify(K)},telefono:'5491100000000',alias:null,pendiente:true,no_leido:true,archivado:false,manual:false,actualizado_at:'2026-12-31T00:00:00Z'};
   const messages=Array.from({length:50},(_,i)=>({id:String(i+1),direccion:'entrada',texto:'Mensaje '+(i+1),estado:'recibido',creado_at:'2026-12-31T00:00:00Z'}));
   window.supabase={createClient:()=>({auth:{getUser:async()=>({data:{user:{id:'fake'}}}),signOut:async()=>({})},rpc:async(name,a)=>{
    window.calls.push([name,a]);
    if(name==='gestlok_chat_wai_v2_locales')return {data:{locales:[{id:${JSON.stringify(S)},slug:'mi-gusto-munro',nombre:'Munro',nivel:${JSON.stringify(role)},activo:false,preparado:true}]}};
    if(name==='gestlok_chat_wai_v2_bandeja_organizada')return {data:{pausado:true,senal:false,archivo:a.p_archivadas,marca:'a'.repeat(64),chats:row.archivado===a.p_archivadas?[row]:[]}};
    if(name==='gestlok_chat_wai_v2_hilo_organizado')return {data:{pausado:true,senal:false,no_leido:row.no_leido,mensajes:a.p_antes?[{id:'0',direccion:'entrada',texto:'Mensaje anterior',estado:'recibido',creado_at:'2026-12-30T00:00:00Z'}]:messages}};
    if(name==='gestlok_chat_wai_v2_contacto_organizar'){switch(a.p_accion){case 'leer':row.no_leido=false;break;case 'alias':row.alias=a.p_alias;break;case 'archivar':row.archivado=true;break;case 'restaurar':row.archivado=false;break;case 'atender':row.pendiente=false;break;}return {data:{ok:true,...row}};}
    throw Error('Unexpected '+name);
   }})};
  `});
  cy.visit('/chat/wai/comercial/?local=mi-gusto-munro');
 }
 it('OFF: historial, alias, archive and restore use only organized scoped RPCs',()=>{
  prepare();cy.contains('button','+5491100000000').click();cy.contains('Mensaje 50').should('exist');
  cy.contains('button','Enviar',{matchCase:true}).should('be.disabled');
  cy.contains('button','Ver mensajes anteriores').click();cy.contains('Mensaje anterior').should('exist');
  cy.contains('button','Asignar alias').click();cy.get('[aria-label="Alias del contacto"]').type('Cliente de ensayo');cy.contains('button','Guardar alias').click();cy.contains('strong','Cliente de ensayo').should('exist');
  cy.contains('button','Marcar atendido').click();cy.contains('button','Marcar atendido').should('not.exist');
  cy.contains('button','Archivar conversación').click();cy.contains('Seleccioná una conversación').should('exist');
  cy.contains('button','Archivadas').click();cy.contains('button','Cliente de ensayo').click();cy.contains('button','Desarchivar conversación').click();
  cy.window().then(w=>{expect(w.calls.filter(([n])=>n==='gestlok_chat_wai_v2_bandeja_organizada')).to.have.length(2);expect(w.calls.filter(([n])=>n==='gestlok_chat_wai_v2_hilo_organizado')).to.have.length(3);expect(w.calls.filter(([n])=>n==='gestlok_chat_wai_v2_contacto_organizar').map(([,a])=>a.p_accion)).to.deep.equal(['leer','alias','atender','archivar','restaurar']);expect(w.calls.every(([n,a])=>n==='gestlok_chat_wai_v2_locales'||a.p_sucursal===S)).to.equal(true);expect(w.document.documentElement.scrollWidth).to.be.at.most(w.innerWidth);});
 });
 it('OFF + flag absent/false retains old panel: zero inbox queries',()=>{
  prepare({enabled:false});cy.contains('El servicio está apagado.').should('exist');cy.contains('button','Archivadas').should('not.exist');cy.window().then(w=>expect(w.calls.map(([n])=>n)).to.deep.equal(['gestlok_chat_wai_v2_locales']));
 });
 it('OFF viewer reads without marking or managing',()=>{
  prepare({role:'ver'});cy.contains('button','+5491100000000').click();cy.contains('Mensaje 50').should('exist');cy.contains('button','Asignar alias').should('not.exist');cy.window().then(w=>expect(w.calls.map(([n])=>n)).to.deep.equal(['gestlok_chat_wai_v2_locales','gestlok_chat_wai_v2_bandeja_organizada','gestlok_chat_wai_v2_hilo_organizado']));
 });
});
