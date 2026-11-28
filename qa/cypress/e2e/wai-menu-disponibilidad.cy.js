/* Disponibilidad WAI — todo es ficticio, no se llama a datos ni a números reales. */
const setup = (admin=false) => `
window.catalogData={administradora:${admin},gestionado:true,categorias:[
 {id:'emp',nombre:'Empanadas',color:'naranja',orden:50,productos:[
 {id:'cp',nombre:'CP - Carne Picante',nota:'',disponible:true,vinculado:true,orden:10},{id:'cs',nombre:'CS - Carne Suave',nota:'',disponible:true,vinculado:true,orden:20}]},
 {id:'beb',nombre:'Bebidas',color:'rojo',orden:80,productos:[{id:'coca',nombre:'Coca Cola 354cc',nota:'',disponible:false,vinculado:true,orden:10}]}]};
window.menuCalls=[];
window.supabase={createClient(){return{auth:{getUser:async()=>({data:{user:{id:'ficticio'}}}),onAuthStateChange(){}},rpc:async(n,a)=>{
 if(n==='gestlok_chat_wai_menu_ajustes'){
 window.menuCalls.push(a);
 if(a.p_accion==='stock'){for(const c of catalogData.categorias)for(const p of c.productos)if(p.id===a.p_datos.id)p.disponible=a.p_datos.disponible;}
 if(a.p_accion==='stock_categoria'){catalogData.categorias.find(c=>c.id===a.p_datos.categoria_id).productos.forEach(p=>p.disponible=a.p_datos.disponible);}
 return {data:catalogData};
 }
 return {data:({gestlok_chat_wai_portal_inicio:{locales:[{id:'local-ficticio',slug:'mi-gusto-munro',nombre:'Munro',empresa:'Empresa ficticia',nivel:'configurar'}],piloto_disponible:true},gestlok_chat_wai_conexiones:[],gestlok_chat_wai_bandeja:{chats:[]}})[n]};
}}}};
`;
function openMenu(admin=false){
 cy.intercept({pathname:'/vendor/supabase.js'},{headers:{'content-type':'application/javascript'},body:setup(admin)});
 cy.visit('/wai/?local=mi-gusto-munro');
 cy.get('[aria-label="Configuración del local"]').click();
 cy.contains('button','Menú').click();
 cy.get('.menu-category').should('have.length',2);
}
describe('WAI · Menú y disponibilidad',()=>{
 for(const width of [375,1280]){
  it('enciende y apaga sin editar el catálogo a '+width+'px',()=>{
   cy.viewport(width,850);openMenu();
   cy.contains('button','+ Categoría').should('not.exist');
   cy.contains('button','Editar categoría').should('not.exist');
   cy.contains('.menu-product','CP - Carne Picante').within(()=>cy.contains('button','Apagar').click());
   cy.contains('.menu-product','CP - Carne Picante').within(()=>cy.contains('button','Encender').should('be.visible'));
   cy.contains('.menu-category','Empanadas').within(()=>cy.contains('button','Apagar todo').click());
   cy.contains('.menu-category','Empanadas').find('.menu-dot.off').should('have.length',2);
   cy.contains('.menu-category','Empanadas').within(()=>cy.contains('button','Encender todo').click());
   cy.contains('.menu-category','Empanadas').find('.menu-dot.on').should('have.length',2);
   cy.get('[aria-label="Buscar en Menú"]').type('Coca Cola');
   cy.get('.menu-product').should('have.length',1).and('contain','Coca Cola');
   cy.window().then(win=>{expect(win.menuCalls.every(c=>c.p_sucursal==='local-ficticio')).to.eq(true);expect(win.document.documentElement.scrollWidth).to.be.at.most(win.innerWidth);});
  });
 }
 it('muestra edición de la empresa únicamente a la administradora',()=>{
  openMenu(true);cy.contains('button','+ Categoría').click();
  cy.get('.menu-edit-form').within(()=>{cy.contains('h3','Agregar categoría').should('be.visible');cy.get('[aria-label="Nombre"]').should('exist');cy.get('[aria-label="Color"]').should('exist');});
  cy.contains('button','Cancelar').click();
  cy.contains('.menu-product','CP - Carne Picante').within(()=>cy.contains('button','Editar').click());
  cy.get('.menu-edit-form').within(()=>cy.get('[aria-label="Nombre"]').should('have.value','CP - Carne Picante'));
 });
 it('el menú del cliente conserva los agotados visibles y no seleccionables, incluidos los sabores',()=>{
  cy.viewport(375,850);
  cy.intercept('POST','**/rest/v1/rpc/gestlok_chat_wai_menu',{statusCode:200,headers:{'access-control-allow-origin':'*'},body:{ok:true,local:'Local de prueba',productos:[
   {id:'cp',nombre:'Carne Picante',precio:100,categoria:'Empanadas',disponible:false,habilitado:false,motivo:'Sin stock',grupos:[]},
   {id:'pack',nombre:'Pack 6',precio:600,categoria:'Promos',disponible:true,habilitado:true,grupos:[{id:'empanadas',nombre:'Empanadas',tipo:'cantidad',total:1,valores:[{id:'cp',nombre:'Carne Picante',extra:0,disponible:false},{id:'v',nombre:'Verdura',extra:0,disponible:true}]}]}
  ]}});
  cy.visit('/chat/wai/menu/#29000000-0000-4000-8000-000000000015');
  cy.contains('.card','Carne Picante').should('be.visible').and('contain','Sin stock').find('[aria-label="Agregar Carne Picante"]').should('be.disabled');
  cy.get('[aria-label="Agregar Pack 6"]').click();
  cy.get('#modal').within(()=>{cy.get('[aria-label="Agregar Carne Picante"]').should('be.disabled');cy.get('[aria-label="Agregar Verdura"]').should('not.be.disabled').click();cy.contains('button','Agregar al pedido').should('not.be.disabled');});
 });
});
