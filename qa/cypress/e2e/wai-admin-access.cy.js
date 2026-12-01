/* Access administration: fictional accounts and stores only. */
const adminMock=`
window.accessCalls=[];window.accessAccounts=[];
const stores=[{tenant:'empresa-a',local_id:'munro',id:'s-munro',slug:'mi-gusto-munro',empresa:'Mi Gusto',nombre:'Munro',rubro:'gastronomia',activo:true,numeros:[]},{tenant:'empresa-a',local_id:'torcuato',id:'s-torcuato',slug:'mi-gusto-torcuato',empresa:'Mi Gusto',nombre:'Torcuato',rubro:'gastronomia',activo:true,numeros:[]}];
window.supabase={createClient(){return{auth:{getUser:async()=>({data:{user:{id:'ficticio'}}}),getSession:async()=>({data:{session:{user:{id:'ficticio'}}}}),onAuthStateChange(){}},
functions:{invoke:async(name,{body})=>{window.accessCalls.push(body);if(body.action==='create'){const account={user_id:'fake-user-'+body.local_id,username:body.username,tenant_id:body.tenant,local_id:body.local_id,plan:body.plan,enabled:true,email:body.email,numero:body.phone};window.accessAccounts.push(account);return {data:{ok:true,...account}};}return {data:{ok:true}};}},
rpc:async(n,a={})=>{
 if(n==='gestlok_chat_local_account_admin'){if(a.p_accion==='listar')return {data:window.accessAccounts};window.accessCalls.push(a);return {data:{ok:true}};}
 if(n==='gestlok_chat_wai_portal_inicio')return {data:{administradora:true,locales:[]}};
 if(n==='gestlok_chat_wai_admin_comercial')return {data:stores};
 if(n==='gestlok_chat_wai_admin_organizacion'||n==='gestlok_chat_wai_admin_enlace_pedidos')return {data:[]};
 if(n==='gestlok_chat_wai_respaldo_panel')return {error:{message:'Could not find the function public.gestlok_chat_wai_respaldo_panel in the schema cache'}};
 return {data:[]};
}}}};
`;
describe('Administración WAI · accesos existentes',()=>{
 for(const width of [375,1280]){
  it('crea y cambia la contraseña de un local sin crear otra sucursal a '+width+'px',()=>{
   cy.viewport(width,850);
   cy.intercept({pathname:'/vendor/supabase.js'},{headers:{'content-type':'application/javascript'},body:adminMock});
   cy.visit('/wai/?accesos=1');
   cy.contains('button','Usuarios y contraseñas').should('have.attr','aria-pressed','true');
   cy.get('.wa-admin-access-card').should('have.length',2);
   cy.contains('.wa-admin-access-card','Munro').find('summary').click();
   cy.contains('.wa-admin-access-card','Munro').within(()=>{
    cy.contains('label','Usuario').find('input').type('munro-demo');
    cy.contains('label','Contraseña').find('input').should('have.attr','type','password').type('Solo-Prueba-123',{log:false});
    cy.get('button[aria-label="Mostrar contraseña"]').click();
    cy.contains('label','Contraseña').find('input').should('have.attr','type','text');
    cy.get('button[aria-label="Ocultar contraseña"]').click();
    cy.contains('label','Contraseña').find('input').should('have.attr','type','password');
    cy.contains('label','WhatsApp (opcional').find('input').should('not.have.attr','required');
    cy.contains('button','Crear usuario y contraseña').click();
   });
   cy.get('dialog.wai-confirm-dialog[open]').should('contain.text','¿Crear la cuenta para Munro?');
   cy.window().then(w=>expect(w.accessCalls).to.have.length(0));
   cy.contains('.wai-confirm-dialog button','Confirmar').click();
   cy.contains('.wa-admin-access-card','Munro').should('contain','Acceso habilitado').and('contain','munro-demo');
   cy.contains('.wa-admin-access-card','Munro').within(()=>{
    cy.contains('label','Nueva contraseña').find('input').should('have.attr','type','password').type('Nueva-Prueba-456',{log:false});
    cy.get('button[aria-label="Mostrar contraseña"]').click();
    cy.contains('label','Nueva contraseña').find('input').should('have.attr','type','text');
    cy.contains('button','Cambiar contraseña').click();
    cy.window().then(w=>expect(w.accessCalls).to.have.length(1));
    cy.contains('button','Confirmar cambio').click();
    cy.contains('Contraseña actualizada.').should('be.visible');
    cy.contains('label','Nueva contraseña').find('input').should('have.attr','type','password').and('have.value','');
   });
   cy.window().then(w=>{expect(w.accessCalls[0]).to.include({tenant:'empresa-a',local_id:'munro',phone:null});expect(w.accessCalls[1]).to.include({action:'reset_password',user_id:'fake-user-munro'});expect(w.document.documentElement.scrollWidth).to.be.at.most(w.innerWidth);});
   cy.contains('button','Ver todos los locales').click();
   cy.contains('.wa-admin-access-card','Munro').find('summary').should('contain','munro-demo');
   cy.get('input[aria-label="Buscar acceso"]').type('munro-demo');
   cy.get('.wa-admin-access-card').should('have.length',1);
   cy.get('input[aria-label="Buscar acceso"]').clear();
   cy.contains('.wa-admin-access-card','Torcuato').should('contain','Sin usuario').find('summary').click();
   cy.contains('.wa-admin-access-card','Torcuato').within(()=>{
    cy.contains('label','Usuario').find('input').type('torcuato-demo');
    cy.contains('label','Contraseña').find('input').type('Otra-Prueba-789',{log:false});
    cy.contains('button','Crear usuario y contraseña').click();
   });
   cy.get('dialog.wai-confirm-dialog[open]').should('contain.text','¿Crear la cuenta para Torcuato?');
   cy.window().then(w=>expect(w.accessCalls).to.have.length(2));
   cy.contains('.wai-confirm-dialog button','Confirmar').click();
   cy.contains('.wa-admin-access-card','Torcuato').should('contain','Acceso habilitado').and('contain','torcuato-demo');
   cy.window().then(w=>{expect(w.accessCalls[2]).to.include({action:'create',tenant:'empresa-a',local_id:'torcuato',phone:null});expect(w.accessAccounts).to.have.length(2);});
   cy.contains('button','Sincronización').click();
   cy.contains('Respaldo autónomo pendiente de publicación').should('be.visible');
   cy.contains('Acceso directo (.html)').should('not.exist');
  });
 }
});

