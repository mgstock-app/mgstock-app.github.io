/* Normal operator UI with mocked auth + calls, never real WhatsApp. */
const mock=`
window.waiCalls=[];
window.supabase={createClient(){return {auth:{getUser:async()=>({data:{user:{id:'ficticio'}}}),onAuthStateChange(){}},rpc:async(name,args)=>{
 window.waiCalls.push({name,args});
 if(name==='gestlok_chat_wai_panel_lectura_estado'&&window.waiReadDenied)return {error:{message:'Sin permiso'},status:403};
 const outputs={
 gestlok_chat_wai_panel_lectura_estado:{sucursal_id:'00000000-0000-0000-0000-000000000001',restante_ms:600000},
 gestlok_chat_wai_portal_inicio:{locales:[{id:'munro-ficticio',slug:'mi-gusto-munro',nombre:'Munro',empresa:'Ensayo',nivel:'configurar'}],piloto_disponible:new URLSearchParams(window.location.search).get('diagnostico')!=='1'},
 gestlok_chat_wai_conexiones:[{id:'linea',estado:window.waiDisabled?'conectado':'desconectado',habilitada:!window.waiDisabled}],
 gestlok_chat_wai_bandeja:{chats:[{id:'chat',cliente:'Cliente ficticio',mensajes:[{id:'img',direccion:'entrada',texto:'Adjunto',estado:'recibido',leido:true,adjunto_estado:'imagen',fecha:'2026-01-01T12:00:00Z'}],pedidos:[]}]},
 gestlok_chat_wai_historial_munro_lectura:[{id:'msg',hilo:'hilo-ficticio',cliente:'Cliente ficticio',direccion:'entrada',texto:'Texto de diagnóstico',fecha:'2026-01-01T12:00:00Z'}],
 gestlok_chat_wai_adjunto_imagen:{mime:'image/png',base64:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jZ8sAAAAASUVORK5CYII='}
 };
 return {data:outputs[name]??null};
}}}};
`;
describe('WAI · panel normal ahorro y diagnóstico',()=>{
 beforeEach(()=>{
  cy.intercept({pathname:'/vendor/supabase.js'},{headers:{'content-type':'application/javascript'},body:mock});
 });
 it('private photo never downloads before explicit click, reused when opening chat again',()=>{
  cy.visit('/wai/?local=mi-gusto-munro');
  cy.contains('button','Cliente ficticio').click();
  cy.contains('button','Ver imagen recibida').should('be.visible');
  cy.window().then(w=>expect(w.waiCalls.filter(x=>x.name.endsWith('wai_adjunto_imagen'))).to.have.length(0));
  cy.contains('button','Ver imagen recibida').click();
  cy.get('dialog.wai-photo-viewer[open]').should('be.visible');
  cy.get('[aria-label="Cerrar imagen"]').click();
  cy.contains('button','Cliente ficticio').click();
  cy.get('[aria-label="Ampliar imagen recibida"]').click();
  cy.get('dialog.wai-photo-viewer[open]').should('be.visible');
  cy.window().then(w=>expect(w.waiCalls.filter(x=>x.name.endsWith('wai_adjunto_imagen'))).to.have.length(1));
 });
 it('deshabilitada conserva herramientas manuales y no vuelve a consultar/enrolar por cinco minutos',()=>{
  cy.clock(Date.now(),['Date','setTimeout','clearTimeout','setInterval','clearInterval']);
  cy.visit('/wai/?local=mi-gusto-munro',{onBeforeLoad(win){win.waiDisabled=true;}});
  cy.contains('Sin línea habilitada. Sin sincronización ni sondeo automático.').should('be.visible');
  cy.get('[aria-label="Herramientas del local"]').should('be.visible');
  let initial=0;
  cy.window().then(w=>{initial=w.waiCalls.length;expect(w.waiCalls.filter(x=>x.name.endsWith('wai_conexiones'))).to.have.length(1);expect(w.waiCalls.some(x=>x.name.endsWith('wai_bandeja')||x.name.endsWith('wai_respaldo_panel'))).to.equal(false);});
  cy.tick(300000);cy.window().then(w=>expect(w.waiCalls).to.have.length(initial));
 });
 it('normal shell diagnostic: only server gate + read-only history; no connection, writes or polling at 5 min',()=>{
  cy.intercept({pathname:'/chat/config.js'},{headers:{'content-type':'application/javascript'},body:'window.GESTLOK_CHAT_CONFIG='+JSON.stringify({waiPanelLecturaMunro:true,serviciosPausados:true,waiPiloto:null})});
  cy.clock(Date.now(),['Date','setTimeout','clearTimeout','setInterval','clearInterval']);
  cy.visit('/wai/?local=mi-gusto-munro&diagnostico=1');
  cy.contains('button','Cliente ficticio').click();cy.contains('Texto de diagnóstico').should('be.visible');
  cy.get('[aria-label="Vincular WhatsApp"]').should('not.be.visible');
  cy.get('[aria-label="Escribí un mensaje"]').should('not.be.visible');
  cy.window().then(w=>expect(w.waiCalls.map(x=>x.name)).to.deep.equal(['gestlok_chat_wai_panel_lectura_estado','gestlok_chat_wai_historial_munro_lectura']));
  cy.tick(300000);
  cy.window().then(w=>expect(w.waiCalls).to.have.length(2));
  cy.contains('button','Actualizar historial').click();
  cy.window().then(w=>expect(w.waiCalls.map(x=>x.name)).to.deep.equal(['gestlok_chat_wai_panel_lectura_estado','gestlok_chat_wai_historial_munro_lectura','gestlok_chat_wai_historial_munro_lectura']));
  cy.tick(301000);cy.contains('Diagnóstico WAI cerrado').should('be.visible');cy.window().then(w=>expect(w.waiCalls).to.have.length(3));
 });
 it('server denies closed window: one gate request, no history or retry',()=>{
  cy.intercept({pathname:'/chat/config.js'},{headers:{'content-type':'application/javascript'},body:'window.GESTLOK_CHAT_CONFIG={waiPanelLecturaMunro:true,serviciosPausados:true,waiPiloto:null}'});
  cy.clock(Date.now(),['Date','setTimeout','clearTimeout','setInterval','clearInterval']);
  cy.visit('/wai/?local=mi-gusto-munro&diagnostico=1',{onBeforeLoad(win){win.waiReadDenied=true;}});
  cy.contains('Diagnóstico WAI cerrado').should('be.visible');
  cy.tick(300000);
  cy.window().then(w=>expect(w.waiCalls.map(x=>x.name)).to.deep.equal(['gestlok_chat_wai_panel_lectura_estado']));
 });
 it('Canal and Publicidad are loaded only when choosing a chat; no periodic config reads',()=>{
  cy.clock(Date.now(),['Date','setTimeout','clearTimeout','setInterval','clearInterval']);
  cy.visit('/wai/?local=mi-gusto-munro');
  cy.contains('button','Cliente ficticio').should('be.visible');
  const settings=w=>w.waiCalls.filter(x=>x.name.endsWith('wai_canal_config')||x.name.endsWith('wai_publicidad_config'));
  cy.window().then(w=>expect(settings(w)).to.have.length(0));
  cy.tick(300000);
  cy.window().then(w=>expect(settings(w)).to.have.length(0));
  cy.contains('button','Cliente ficticio').click();
  cy.window().then(w=>expect(settings(w).map(x=>x.name)).to.deep.equal(['gestlok_chat_wai_canal_config','gestlok_chat_wai_publicidad_config']));
  cy.tick(300000);
  cy.window().then(w=>expect(settings(w)).to.have.length(2));
 });
});
