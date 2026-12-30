/* Fictional operator, original WAI shell on v2 data only. */
const mock=`
window.waiCalls=[];
window.supabase={createClient(){return{auth:{getUser:async()=>({data:{user:{id:'fixture'}}}),signOut:async()=>{}},rpc:async(name,args)=>{window.waiCalls.push({name,args});if(name.endsWith('locales'))return{data:{administradora:false,locales:[{id:'00000000-0000-4000-8000-000000000001',slug:'local-demo',nombre:'Mi Gusto · Don Torcuato',nivel:'configurar',activo:true,preparado:true,equipo:'00000000-0000-4000-8000-000000000002'}]}};if(name.endsWith('bandeja'))return{data:{marca:'a'.repeat(64),senal:true,chats:[{clave:'12025550199',telefono:'12025550199',alias:'Cliente de ejemplo',pendiente:false}]}};if(name.endsWith('enviar_menu'))return{data:{ok:true,duplicado:false}};if(name.endsWith('hilo'))return{data:{mensajes:[{direccion:'entrada',texto:'Carta por favor',estado:'recibido'},{direccion:'salida',texto:'Carta y precios',estado:'enviado'}],publicidad_version:'00000000-0000-4000-8000-000000000010',publicidad_consentida:true}};throw Error('RPC inesperada '+name)}}}};
`;
describe('WAI panel original y acceso por local',()=>{
 for(const width of [375,1280])it('recupera shell, lista y chat sin mostrar instalador a '+width+'px',()=>{
  cy.viewport(width,850);
  cy.intercept({pathname:'/vendor/supabase.js'},{headers:{'content-type':'application/javascript'},body:mock});
  cy.intercept({pathname:'/chat/config.js'},{headers:{'content-type':'application/javascript'},body:"window.GESTLOK_CHAT_CONFIG={waiComercial:true,waiComercialMenuWhatsapp:true,url:'https://fixture.invalid',key:'fake'};"});
  cy.visit('/chat/wai/comercial/?local=local-demo');
  cy.get('.shell.wai-commercial-shell .topbar .brand').should('contain','GESTLOK').and('contain','Don Torcuato');
  cy.get('.workspace .inbox .chat-list .chat-row').should('have.length',1);
  cy.contains('Descargar instalador').should('not.exist');cy.contains('Mis locales').should('not.exist');
  cy.window().then(w=>expect(w.waiCalls.map(x=>x.name)).to.deep.equal(['gestlok_chat_wai_v2_locales','gestlok_chat_wai_v2_bandeja']));
  cy.get('input[aria-label="Buscar conversaciones cargadas"]').type('no-existe');
  cy.get('.chat-row').should('not.exist');cy.get('input[aria-label="Buscar conversaciones cargadas"]').clear();cy.get('.chat-row').click();
  cy.get('.chat-head').should('contain','Cliente de ejemplo');cy.get('.thread .bubble').should('have.length',2);cy.get('.compose textarea').should('be.visible');
  cy.contains('.wai-visual-actions button','Enviar menú').should('not.exist');cy.contains('.wai-visual-actions button','Aviso Retira').should('be.visible');cy.contains('.wai-visual-actions button','Publicidad').should('be.visible');
  cy.window().then(w=>{expect(w.document.documentElement.scrollWidth).to.be.at.most(w.innerWidth);expect(w.waiCalls.map(x=>x.name)).to.deep.equal(['gestlok_chat_wai_v2_locales','gestlok_chat_wai_v2_bandeja','gestlok_chat_wai_v2_hilo']);});
  cy.screenshot('wai-original-v2-'+width);
  if(width===375){cy.get('button[aria-label="Volver a chats"]').click();cy.get('.inbox').should('be.visible');}
 });
});

describe('WAI enviar menú dirigido, opt-in independiente',()=>{
 it('no consulta en reposo y sólo envía al chat seleccionado con confirmación',()=>{
  cy.viewport(1280,850);
  cy.intercept({pathname:'/vendor/supabase.js'},{headers:{'content-type':'application/javascript'},body:mock});
  cy.intercept({pathname:'/chat/config.js'},{headers:{'content-type':'application/javascript'},body:"window.GESTLOK_CHAT_CONFIG={waiComercial:true,waiComercialMenuWhatsapp:true,waiComercialBotonesNativos:true,url:'https://fixture.invalid',key:'fake'};"});
  cy.visit('/chat/wai/comercial/?local=local-demo');
  cy.get('.chat-row').click();
  cy.contains('.wai-visual-actions button','Enviar menú').should('be.enabled');
  let allow=false;cy.on('window:confirm',s=>{expect(s).to.contain('atención automática para este chat');return allow});
  cy.contains('.wai-visual-actions button','Enviar menú').click();
  cy.window().then(w=>expect(w.waiCalls.filter(x=>x.name.endsWith('enviar_menu'))).to.have.length(0));
  cy.then(()=>{allow=true});
  cy.contains('.wai-visual-actions button','Enviar menú').click();
  cy.window().should(w=>{const calls=w.waiCalls.filter(x=>x.name.endsWith('enviar_menu'));expect(calls).to.have.length(1);expect(calls[0].args).to.include({p_sucursal:'00000000-0000-4000-8000-000000000001',p_clave:'12025550199',p_confirma:true});expect(calls[0].args.p_evento).to.match(/^[a-f0-9]{64}$/);});
 });
});
