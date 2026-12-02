/* Mock completo: no usa Supabase real, no vincula números ni teléfonos. */
const mock = `
window.androidEnabled=false;
window.backupCalls=[];
window.supabase={createClient(){return{auth:{getUser:async()=>({data:{user:{id:'ficticio'}}}),onAuthStateChange(){}},
 rpc:async(name,args)=>{window.backupCalls.push({name,args});
  if(name==='gestlok_chat_wai_respaldo_panel'){
   if(args.p_accion==='codigo_android')return{data:{codigo:'a'.repeat(64),tipo:'android'}};
   if(args.p_accion==='codigo')return{data:{codigo:'b'.repeat(64),tipo:'windows'}};
   return{data:{habilitado:true,android_habilitado:window.androidEnabled,equipos:[],administradora:false}};
  }
  return{data:({gestlok_chat_wai_portal_inicio:{locales:[{id:'local-ficticio',slug:'mi-gusto-munro',nombre:'Munro',empresa:'Empresa de ensayo',nivel:'configurar'}],piloto_disponible:true},gestlok_chat_wai_conexiones:[],gestlok_chat_wai_bandeja:{chats:[]}})[name]};
 }
}}};`;
describe('WAI · respaldo de Windows y Android y gestión iOS',()=>{
 it('respeta el apagado inicial de Android, vinculación Windows sin código manual, Android y acceso iPhone',()=>{
  cy.viewport(375,850);
  cy.intercept({pathname:'/vendor/supabase.js'},{headers:{'content-type':'application/javascript'},body:mock});
  cy.visit('/wai/?local=mi-gusto-munro');
  cy.get('button[aria-label="Herramientas del local"]').click();
  cy.contains('button','Sincronización y descarga').click();
  cy.contains('iPhone / iPad · App de gestión').should('be.visible');
  cy.contains('iOS no permite un servidor continuo').should('be.visible');
  cy.contains('La PC se autoriza automáticamente, sin copiar códigos.').should('be.visible');
  cy.contains('El motor inicia al ingresar a Windows').should('be.visible');
  cy.contains('button','Código para PC Windows').should('not.exist');
  cy.contains('button','Código para Android').should('not.exist');
  cy.window().then(win=>{win.androidEnabled=true;});
  cy.contains('button','Actualizar equipos').click();
  cy.contains('a','Descargar GESTLOK WAI para Android').should('have.attr','href').and('include','GESTLOK-WAI-Android.apk');
  cy.contains('button','Código para Android').click();
  cy.get('[aria-label="Código de vinculación"]').should('have.value','AP-'+'a'.repeat(64));
  cy.window().then(win=>{const call=win.backupCalls.find(c=>c.args?.p_accion==='codigo_android');expect(call.args.p_sucursal).to.eq('local-ficticio');});
  cy.contains('button','Código para PC Windows').should('not.exist');
  cy.window().then(win=>{expect(win.backupCalls.some(c=>c.args?.p_accion==='codigo')).to.eq(false);});
 });
});
