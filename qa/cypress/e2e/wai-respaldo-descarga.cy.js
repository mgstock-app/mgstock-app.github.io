/* Panel de respaldo con datos ficticios; nunca llama a Supabase, GitHub ni WhatsApp. */
const mock = admin => `
window.mockCalls=[];window.mockRespaldo={habilitado:!!window.mockHabilitado,android_habilitado:false,equipos:[],administradora:${admin}};
window.supabase={createClient(){return{auth:{
 getUser:async()=>({data:{user:{id:'usuario-ficticio'}}}),onAuthStateChange(){}
},rpc:async(name,args)=>{
 if(name==='gestlok_chat_wai_respaldo_panel'){
  if(window.mockSinRespaldo)return {error:{message:'Could not find the function public.gestlok_chat_wai_respaldo_panel in the schema cache'}};
  window.mockCalls.push(args.p_accion);
  if(args.p_accion==='habilitar')window.mockRespaldo.habilitado=true;
  if(args.p_accion==='codigo')return {data:{codigo:'a'.repeat(64)}};
  return {data:JSON.parse(JSON.stringify(window.mockRespaldo))};
 }
 return {data:({
  gestlok_chat_wai_portal_inicio:{administradora:${admin},locales:[{id:'local-ficticio',slug:'mi-gusto-munro',nombre:'Munro',empresa:'Empresa de ensayo',nivel:'configurar'}],piloto_disponible:true},
  gestlok_chat_wai_conexiones:[{id:'linea',estado:'conectado'}],gestlok_chat_wai_bandeja:{chats:[]}
 })[name]};
}}}};`;
const openSync = (path, admin, onBeforeLoad) => {
  cy.intercept({pathname:'/vendor/supabase.js'},{headers:{'content-type':'application/javascript'},body:mock(admin)});
  cy.visit(path+'?local=mi-gusto-munro',{onBeforeLoad});
  cy.get(admin?'button[aria-label="Configuración del local"]':'button[aria-label="Herramientas del local"]',{timeout:12000}).click();
  cy.contains('button','Sincronización y descarga').click();
};
describe('WAI · descarga del respaldo (#676)', () => {
  it('Prueba: descarga directa del instalador de ensayo y confirmación dentro del panel', () => {
    cy.viewport(1280, 900);
    openSync('/chat/wai/prueba/', true, win => cy.stub(win, 'confirm').as('nativeConfirm').returns(true));
    cy.contains('a','Windows · ensayo (.exe)').should('have.attr','href','https://github.com/mgstock-app/mgstock-app.github.io/releases/download/wai-local-ensayo/GESTLOK-WAI-ENSAYO-Windows.exe');
    cy.contains('a','Android · ensayo (.apk)').should('have.attr','href','https://github.com/mgstock-app/mgstock-app.github.io/releases/download/wai-local-ensayo/GESTLOK-WAI-ENSAYO-Android.apk');
    cy.get('a[href*="/actions/"]').should('not.exist');
    cy.contains('.wai-download-card','No es el instalador del respaldo');
    cy.contains('a','Acceso directo (.html)');
  });
  it('Producción sin respaldo publicado: sin enlaces rotos ni instaladores', () => {
    cy.viewport(375, 820);
    openSync('/wai/', false, win => { win.mockSinRespaldo = true; });
    cy.contains('Respaldo autónomo pendiente de publicación').should('be.visible');
    cy.get('a[href*="releases/download"]').should('not.exist');
    cy.get('a[href*="/actions/"]').should('not.exist');
    cy.contains('a','Acceso directo (.html)');
    cy.window().then(win => expect(win.document.documentElement.scrollWidth).to.be.at.most(win.innerWidth));
  });
  it('Producción: código autoriza automáticamente y el panel confirma sin gestión administrativa', () => {
    cy.viewport(375, 820);
    openSync('/wai/', false, win => { win.mockHabilitado = true; });
    cy.contains('button','Código para PC Windows').click();
    cy.get('input[aria-label="Código de vinculación"]').should('have.value','P-'+'a'.repeat(64));
    cy.window().then(win => { win.mockRespaldo.equipos = [{id:'pc-ficticia',nombre:'PC Munro',empresa:'Empresa ficticia',local:'Munro',tipo:'windows',aprobado:true,revocado:false,preparado:true,senal_at:new Date().toISOString(),atendiendo:false}]; });
    cy.contains('¡Equipo vinculado y autorizado automáticamente!',{timeout:10000}).should('be.visible');
    cy.contains('Equipo autorizado').should('be.visible');
    cy.get('input[aria-label="Código de vinculación"]').should('not.exist');
    cy.contains('button','Código para PC Windows').should('not.exist');
    cy.contains('button','Aprobar equipo').should('not.exist');
    cy.window().its('mockCalls').should('not.include','aprobar');
  });
  it('Prueba (portal de administración): habilitar pide confirmación en la página, no con confirm()', () => {
    cy.viewport(1280, 900);
    cy.intercept({pathname:'/vendor/supabase.js'},{headers:{'content-type':'application/javascript'},body:mock(true)});
    cy.visit('/chat/wai/prueba/',{onBeforeLoad(win){cy.stub(win,'confirm').as('nativeConfirm').returns(true);}});
    cy.contains('button','Habilitar respaldo local',{timeout:12000}).click();
    cy.get('.wai-inline-confirm').should('contain','¿Habilitar respaldo local');
    cy.get('@nativeConfirm').should('not.have.been.called');
    cy.contains('.wai-inline-confirm button','Sí, habilitar').click();
    cy.window().its('mockCalls').should('include','habilitar');
    cy.contains('button','Deshabilitar respaldo local').should('be.visible');
  });
});
