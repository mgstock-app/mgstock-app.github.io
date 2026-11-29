const mock=`
const brand='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',draft='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb',newTenant='cccccccc-cccc-4ccc-accc-cccccccccccc';
const stores=['Munro','Torcuato'].map((nombre,i)=>({tenant:brand,local_id:'l'+i,id:'s'+i,slug:'mi-gusto-'+nombre.toLowerCase(),empresa:'Mi Gusto',nombre,rubro:'gastronomia',activo:true,numeros:[]}));
const duenos=[{id:'f',nombre:'Federico'},{id:'g',nombre:'Gisela'},{id:'m',nombre:'Martín'}];
const org=stores.map(r=>({tenant:r.tenant,local_id:r.local_id,duenos,responsable_id:'g',responsable:'Gisela',rubro:'gastronomia',plantilla:true}));
const directory=[{tenant:brand,root:brand,nombre:'Mi Gusto'}];window.companyCalls=[];
window.supabase={createClient(){return{auth:{getUser:async()=>({data:{user:{id:'fake'}}}),getSession:async()=>({data:{session:{user:{id:'fake'}}}}),onAuthStateChange(){}},
 functions:{invoke:async(_, {body})=>{
  window.companyCalls.push({...body,password:undefined});
  const r={tenant:newTenant,local_id:'nuevo',id:'n',slug:'mi-gusto-prueba',empresa:'Mi Gusto',nombre:body.local_name,rubro:'gastronomia',activo:true,numeros:[]};
  stores.push(r);org.push({tenant:newTenant,local_id:r.local_id,duenos:[{id:'n',nombre:body.owner_name}],responsable_id:'n',responsable:body.owner_name,rubro:'gastronomia'});
  directory.push({tenant:newTenant,root:brand,nombre:'Mi Gusto'});return {data:{ok:true,company_id:body.company_id}};
 }},
 rpc:async(n,a={})=>{
  if(n==='gestlok_chat_wai_portal_inicio')return{data:{administradora:true,locales:[]}};
  if(n==='gestlok_chat_wai_admin_comercial')return{data:stores};
  if(n==='gestlok_chat_wai_admin_organizacion')return{data:org};
  if(n==='gestlok_chat_wai_admin_empresas'){if(a.p_accion==='crear'){window.companyCalls.push(a);directory.push({tenant:draft,root:draft,nombre:a.p_nombre,rubro:a.p_rubro,nueva:true});return{data:{ok:true,company_id:draft}};}return{data:directory};}
  return{data:[]};
 }
}}};
`;
describe('WAI: empresas, dueños y altas por local',()=>{
 for(const width of [375,1280])it('agrupa a los tres dueños, crea local y empresa a '+width+'px',()=>{
  cy.viewport(width,850);
  cy.intercept({pathname:'/vendor/supabase.js'},{headers:{'content-type':'application/javascript'},body:mock});
  cy.visit('/wai/');
  cy.contains('button','+ Agregar empresa').should('be.visible');
  cy.get('[aria-label="Abrir empresa Mi Gusto"]').click();
  cy.get('.wa-admin-owner').should('have.length',1).and('contain','Gisela').and('contain','Federico').and('contain','Martín');
  cy.get('.wa-admin-owner').click();
  cy.get('.wa-admin-local-grid .wa-admin-local').should('have.length',2).and('contain','Munro').and('contain','Torcuato');
  cy.contains('button','+ Agregar local').click();
  cy.get('dialog[open]').within(()=>{
   cy.contains('label','Nombre del dueño').find('input').type('Dueña demo');
   cy.contains('label','Nombre del local').find('input').type('Sucursal demo');
   cy.contains('label','WhatsApp del local (opcional)').find('input').should('not.have.attr','required');
   if(width===1280)cy.contains('label','WhatsApp del local').find('input').type('+12025550109');
   cy.contains('label','Usuario').find('input').type('sucursal-demo');
   cy.contains('label','Contraseña').find('input').should('have.attr','type','password').type('Prueba-No-Real-123',{log:false});
   cy.get('button[aria-label="Mostrar contraseña"]').click();
   cy.contains('label','Contraseña').find('input').should('have.attr','type','text');
   cy.get('button[aria-label="Ocultar contraseña"]').click();
   cy.contains('label','Contraseña').find('input').should('have.attr','type','password');
   cy.contains('button','Crear local y acceso').click();
  });
  cy.contains('Local y acceso creados.').should('be.visible');
  cy.get('.wa-admin-owner').should('have.length',2);
  cy.contains('button','Volver a empresas').click();
  cy.get('.wa-admin-company').should('have.length',1).and('contain','3 local(es)');
  cy.contains('button','+ Agregar empresa').click();
  cy.get('dialog[open]').within(()=>{
   cy.contains('label','Nombre de la empresa').find('input').type('Empresa demo');
   cy.contains('label','Rubro').find('select').select('cafeteria');
   cy.contains('button','Crear empresa').click();
  });
  cy.contains('Empresa creada.').should('be.visible');
  cy.contains('button','+ Agregar local').should('be.visible');
  cy.contains('Todavía no hay locales.').should('be.visible');
  cy.window().then(w=>{
   expect(w.companyCalls[0]).to.include({action:'create_company_local',company_id:'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',owner_name:'Dueña demo',username:'sucursal-demo',phone:width===1280?'+12025550109':null});
   expect(w.companyCalls[1]).to.include({p_accion:'crear',p_nombre:'Empresa demo',p_rubro:'cafeteria'});
   expect(w.document.documentElement.scrollWidth).to.be.at.most(w.innerWidth);
  });
 });
});
