/* Access administration: fictional accounts and stores only. */
const adminMock=`
window.links=[];window.accessCalls=[];window.accessAccounts=[];
const stores=[{tenant:'empresa-a',local_id:'munro',id:'s-munro',slug:'mi-gusto-munro',empresa:'Mi Gusto',nombre:'Munro',rubro:'gastronomia',activo:true,numeros:[]},{tenant:'empresa-a',local_id:'torcuato',id:'s-torcuato',slug:'mi-gusto-torcuato',empresa:'Mi Gusto',nombre:'Torcuato',rubro:'gastronomia',activo:true,numeros:[]}];
window.supabase={createClient(){return{auth:{getUser:async()=>({data:{user:{id:'ficticio'}}}),getSession:async()=>({data:{session:{user:{id:'ficticio'}}}}),onAuthStateChange(){}},
functions:{invoke:async(name,{body})=>{window.accessCalls.push(body);if(body.action==='create'){const account={user_id:'fake-user-'+body.local_id,username:body.username,tenant_id:body.tenant,local_id:body.local_id,plan:body.plan,enabled:true,email:body.email,numero:body.phone};window.accessAccounts.push(account);return {data:{ok:true,...account}};}return {data:{ok:true}};}},
rpc:async(n,a={})=>{
 if(n==='gestlok_chat_local_account_admin'){if(a.p_accion==='listar')return {data:window.accessAccounts};window.accessCalls.push(a);return {data:{ok:true}};}
 if(n==='gestlok_chat_wai_portal_inicio')return {data:{administradora:true,locales:[]}};
 if(n==='gestlok_chat_wai_pedidos_ajustes_local'){
  const s=stores.find(item=>item.id===a.p_sucursal);
  if(!s)return {error:{message:'Local inválido'}};
  window.textosPedido=window.textosPedido||{};
  if(a.p_accion==='guardar_url'){
   window.links=window.links.filter(x=>x.local_id!==s.local_id);
   if(a.p_valor)window.links.push({tenant:s.tenant,local_id:s.local_id,url:a.p_valor});
  }
  if(a.p_accion==='guardar_texto')window.textosPedido[s.id]=a.p_valor;
  if(a.p_accion==='restaurar_texto')delete window.textosPedido[s.id];
  const url=window.links.find(x=>x.local_id===s.local_id)?.url||'';
  return {data:{sucursal_id:s.id,url,enlace_activo:!!url,plantilla:window.textosPedido[s.id]||'Pedido del local: {{enlace}}',personalizado:!!window.textosPedido[s.id]}};
 }
 if(n==='gestlok_chat_wai_admin_comercial')return {data:stores};
 if(n==='gestlok_chat_wai_admin_enlace_pedidos'){if(a.p_accion==='guardar'){window.links=window.links.filter(x=>x.local_id!==a.p_local);if(a.p_url)window.links.push({tenant:a.p_tenant,local_id:a.p_local,url:a.p_url});}return {data:window.links};}if(n==='gestlok_chat_wai_admin_organizacion')return {data:[]};
 if(n==='gestlok_chat_wai_respaldo_panel')return {error:{message:'Could not find the function public.gestlok_chat_wai_respaldo_panel in the schema cache'}};
 return {data:[]};
}}}};
`;
describe('WAI · enlaces independientes y servicio gratuito',()=>{
 for(const width of [375,1280])it('guarda, reabre y limpia por local a '+width+'px',()=>{
  cy.viewport(width,900);
  cy.intercept({pathname:'/vendor/supabase.js'},{headers:{'content-type':'application/javascript'},body:adminMock});
  cy.visit('/wai/');
  cy.get('button[aria-label="Abrir empresa Mi Gusto"]').click();
  cy.get('button[aria-label="Abrir dueño Sin responsable asignado"]').click();
  for(const name of ['Munro','Torcuato']){
   cy.contains('article.wa-admin-local',name).within(()=>{
    cy.get('input[type=url]').type('https://example.com/'+name.toLowerCase());
    cy.contains('button','Guardar enlace').click();
    cy.contains('Enlace guardado exitosamente.').should('be.visible');
   });
  }
  cy.contains('button','Volver a dueños').click();
  cy.get('button[aria-label="Abrir dueño Sin responsable asignado"]').click();
  cy.contains('article.wa-admin-local','Munro').within(()=>{
   cy.get('input[type=url]').should('have.value','https://example.com/munro').clear();
   cy.contains('button','Guardar enlace').click();cy.contains('Enlace guardado exitosamente.').should('be.visible');
  });
  cy.contains('article.wa-admin-local','Torcuato').find('input[type=url]').should('have.value','https://example.com/torcuato');
  cy.contains('Cuota mensual').should('not.exist');
  cy.window().then(w=>{expect(w.links).to.deep.equal([{tenant:'empresa-a',local_id:'torcuato',url:'https://example.com/torcuato'}]);expect(w.document.documentElement.scrollWidth).to.be.at.most(w.innerWidth);});
 });
});

const localMock=adminMock.replace('window.links=[];',`window.links=[{tenant:'empresa-a',local_id:'munro',url:'https://example.com/munro-guardado'},{tenant:'empresa-a',local_id:'torcuato',url:'https://example.com/torcuato-guardado'}];`).replace("administradora:true,locales:[]","administradora:true,locales:stores.map(s=>({...s,nivel:'configurar'}))").replace("return {data:[]};",`if(n==='gestlok_chat_wai_atencion_config')return {data:{opciones:[]}};
 if(n==='gestlok_chat_wai_bandeja')return {data:{chats:[]}};
 return {data:[]};`);
describe('WAI · enlace en Ajustes → Bot → Asistente y pedidos',()=>{
 for(const width of [375,1280])for(const name of ['munro','torcuato'])it('recupera y permite editar '+name+' a '+width+'px',()=>{
  cy.viewport(width,900);
  cy.intercept({pathname:'/vendor/supabase.js'},{headers:{'content-type':'application/javascript'},body:localMock});
  cy.visit('/wai/?local=mi-gusto-'+name);
  cy.get('button[aria-label="Configuración del local"]').click();
  cy.contains('.wai-config-tabs button','Bot').click();
  cy.contains('.wai-subtabs button','Asistente y pedidos').click();
  cy.get('.wai-subtab-body .wa-admin-order-link').within(()=>{
   cy.get('input[type=url]').should('have.value','https://example.com/'+name+'-guardado').clear().type('https://example.com/'+name+'-nuevo');
   cy.contains('button','Guardar enlace').click();
  });
  cy.contains('.wai-subtab-body [role=status]','Guardado para este local.').should('be.visible');
  cy.contains('.wai-subtabs button','Bienvenida y menús').click();
  cy.contains('.wai-subtabs button','Asistente y pedidos').click();
  cy.get('.wai-subtab-body input[type=url]').should('have.value','https://example.com/'+name+'-nuevo');
  cy.window().then(w=>{
   const other=name==='munro'?'torcuato':'munro';
   expect(w.links.find(x=>x.local_id===other).url).to.equal('https://example.com/'+other+'-guardado');
  });
 });
});

// Un operador con permiso local no necesita acceso a la consola global.
it('configurador local: edita el mensaje de Torcuato sin mostrar ajustes de franquicia',()=>{
 cy.viewport(375,900);
 const managerMock=localMock.replace("administradora:true,locales:stores.map","administradora:false,locales:stores.map");
 cy.intercept({pathname:'/vendor/supabase.js'},{headers:{'content-type':'application/javascript'},body:managerMock});
 cy.visit('/wai/?local=mi-gusto-torcuato');
 cy.get('button[aria-label="Herramientas del local"]').click();
 cy.contains('.wai-config-tabs button','Bot').click();
 cy.get('.wai-subtabs button').should($tabs=>{
  expect([...$tabs].map(tab=>tab.textContent.trim())).to.deep.equal(['Asistente y pedidos','Respuestas automáticas']);
 });
 cy.contains('.wai-config-tabs button','Carta').should('not.exist');
 cy.get('.wa-admin-order-message').within(()=>{
  cy.get('textarea').clear().type('Mensaje propio de Torcuato: {{enlace}}',{parseSpecialCharSequences:false});
  cy.contains('button','Guardar mensaje').click();
 });
 cy.contains('Guardado para este local.').should('be.visible');
 cy.window().then(w=>{
  expect(w.textosPedido).to.deep.equal({'s-torcuato':'Mensaje propio de Torcuato: {{enlace}}'});
  expect(w.links.every(x=>x.url.endsWith('-guardado'))).to.eq(true);
 });
});
