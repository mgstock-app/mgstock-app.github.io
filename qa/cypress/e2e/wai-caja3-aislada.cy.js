describe('WAI Caja 3: ajustes aislados sin conexión',()=>{
 const id='00000000-0000-0000-0000-000000000001';
 const mock=`
 window.waiCalls=[];
 window.supabase={createClient(){return {auth:{getUser:async()=>({data:{user:{id:'ficticio'}}}),onAuthStateChange(){}},rpc:async(name,args)=>{
  window.waiCalls.push({name,args});
  if(name==='gestlok_chat_wai_panel_ajustes_estado')return {data:{sucursal_id:'${id}',restante_ms:600000}};
  if(name!=='gestlok_chat_wai_panel_ajustes_munro')return {error:{message:'No autorizado'},status:403};
  if(args.p_seccion==='publicidad')return {data:{sucursal_id:'${id}',texto:args.p_texto||'Texto ficticio',imagen_url:'https://example.invalid/imagen.png',modo:'ambos',configurado:true,version:'v'}};
  if(args.p_seccion==='canal')return {data:{sucursal_id:'${id}',url:'https://whatsapp.com/channel/TEST',plantilla:'Canal {{enlace}}',configurado:true}};
  return {data:{sucursal_id:'${id}',pedido:'https://example.invalid/pedido',web:'https://example.invalid/web'}};
 }}}};
 `;
 beforeEach(()=>{
  cy.intercept({pathname:'/chat/config.js'},{headers:{'content-type':'application/javascript'},body:'window.GESTLOK_CHAT_CONFIG={waiPanelLecturaMunro:true,serviciosPausados:true,waiPiloto:null}'});
  cy.intercept({pathname:'/vendor/supabase.js'},{headers:{'content-type':'application/javascript'},body:mock});
  cy.intercept('https://example.invalid/**',()=>{throw Error('No descargar imágenes o navegar');});
 });
 it('una autorización; una lectura por acción; sin fotos, sincronización ni sondeo',()=>{
  cy.viewport(375,812);cy.clock(Date.now(),['Date','setTimeout','clearTimeout','setInterval','clearInterval']);
  cy.visit('/wai/?local=mi-gusto-munro&diagnostico=1&caja=3');
  cy.contains('Caja 3 · Ajustes manuales').should('be.visible');
  cy.window().then(w=>expect(w.waiCalls.map(x=>x.name)).to.deep.equal(['gestlok_chat_wai_panel_ajustes_estado']));
  cy.contains('button','Publicidad').click();cy.contains('Imagen guardada. Se conserva sin descargarla.').should('be.visible');
  cy.get('input[type="file"]').should('not.exist');
  cy.get('[aria-label="Texto publicitario"]').clear().type('Nuevo texto ficticio');
  cy.contains('button','Guardar publicidad').click();cy.contains('Publicidad guardada con éxito').should('be.visible');
  cy.contains('button','Canal').click();cy.contains('Enlace del canal configurado.').should('be.visible');
  cy.contains('button','Enlaces').click();cy.get('input[readonly]').should('have.length',2);
  cy.window().then(w=>{
   expect(w.waiCalls.map(x=>x.name)).to.deep.equal(['gestlok_chat_wai_panel_ajustes_estado',...Array(4).fill('gestlok_chat_wai_panel_ajustes_munro')]);
   expect(w.waiCalls.slice(1).map(x=>x.args.p_accion)).to.deep.equal(['obtener','guardar','obtener','obtener']);
   expect(w.waiCalls[2].args).not.to.have.property('p_imagen_url');
  });
  cy.tick(300000);cy.window().then(w=>expect(w.waiCalls).to.have.length(5));
  cy.tick(301000);cy.contains('Diagnóstico WAI cerrado').should('be.visible');cy.window().then(w=>expect(w.waiCalls).to.have.length(5));
 });
});
