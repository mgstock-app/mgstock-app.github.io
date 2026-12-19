/* Disponibilidad WAI — todo es ficticio, no se llama a datos ni a números reales. */
const setup = (admin=false) => `
window.catalogData={administradora:${admin},gestionado:true,categorias:[
 {id:'emp',nombre:'Empanadas',color:'naranja',orden:50,productos:[
 {id:'cp',nombre:'CP - Carne Picante',nota:'',disponible:true,vinculado:true,orden:10},{id:'cs',nombre:'CS - Carne Suave',nota:'',disponible:true,vinculado:true,orden:20}]},
 {id:'beb',nombre:'Bebidas',color:'rojo',orden:80,productos:[{id:'coca',nombre:'Coca Cola 354cc',nota:'',disponible:false,vinculado:true,orden:10}]}]};
window.menuCalls=[];window.priceCalls=[];window.uploads=[];
window.supabase={createClient(){return{auth:{getUser:async()=>({data:{user:{id:'ficticio'}}}),getSession:async()=>({data:{session:{user:{id:'ficticio'}}}}),onAuthStateChange(){}},storage:{from(){return{upload:async(path,blob)=>{window.uploads.push({path,type:blob.type});return {error:null};},getPublicUrl:path=>({data:{publicUrl:'https://example.invalid/'+path}})}}},rpc:async(n,a)=>{
 if(n==='gestlok_chat_wai_precios'){
  window.priceCalls.push(a);
  if(a.p_accion==='preparar')return {data:{version:'v1',fotos:[{sucursal:'local-ficticio',clave:'promos',titulo:'Promos',productos:[{nombre:'CP - Carne Picante',precio:a.p_datos.precio}]}]}};
  return {data:{precios:[{id:'cp',nombre:'CP - Carne Picante',categoria:'Empanadas',precio:a.p_datos?.precio||4900},{id:'especial',tipo:'producto',nombre:'Producto especial',categoria:'Otros',precio:1000}]}};
 }
 if(n==='gestlok_chat_wai_respaldo_panel')return {error:{message:'No disponible'}};
 if(n==='gestlok_chat_wai_menu_ajustes'){
 window.menuCalls.push(a);
 if(a.p_accion==='stock'){for(const c of catalogData.categorias)for(const p of c.productos)if(p.id===a.p_datos.id)p.disponible=a.p_datos.disponible;}
 if(a.p_accion==='stock_categoria'){catalogData.categorias.find(c=>c.id===a.p_datos.categoria_id).productos.forEach(p=>p.disponible=a.p_datos.disponible);}
 return {data:catalogData};
 }
 return {data:({gestlok_chat_wai_portal_inicio:{administradora:${admin},locales:[{id:'local-ficticio',slug:'mi-gusto-munro',nombre:'Munro',empresa:'Empresa ficticia',nivel:'${admin?'configurar':'gestionar'}'}],piloto_disponible:true},gestlok_chat_wai_conexiones:[],gestlok_chat_wai_bandeja:{chats:[]},gestlok_chat_panel_config:{nivel:'configurar',slug:'mi-gusto-munro',nombre:'Munro',empresa:'Empresa ficticia',medios_pago:[],mensajes:{},dias_apertura:[1,2,3,4,5,6,7]},gestlok_chat_panel_catalogo:{categorias:[],productos:[]}})[n]};
}}}};
`;
function openMenu(admin=false){
 cy.intercept({pathname:'/vendor/supabase.js'},{headers:{'content-type':'application/javascript'},body:setup(admin)});
 cy.visit('/wai/?local=mi-gusto-munro');
 cy.get(admin?'button[aria-label="Configuración del local"]':'button[aria-label="Herramientas del local"]').click();
 if(admin){cy.contains('.wai-config-tabs button','Carta').click();cy.contains('.wai-subtabs button','Disponibilidad').click();}else cy.contains('button','Menú').click();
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
   // QA B3: siempre confirma con la cantidad real antes de apagar.
   cy.contains('.menu-category','Empanadas').within(()=>{cy.contains('.menu-confirm-text','¿Apagar los 2 productos de Empanadas?').should('be.visible');cy.contains('button','Sí, apagar').click();});
   cy.contains('.menu-category','Empanadas').find('.menu-dot.off').should('have.length',2);
   cy.contains('.menu-category','Empanadas').within(()=>cy.contains('button','Encender todo').click());
   cy.contains('.menu-category','Empanadas').within(()=>cy.contains('button','Sí, encender').click());
   cy.contains('.menu-category','Empanadas').find('.menu-dot.on').should('have.length',2);
   // Con una búsqueda activa, la acción masiva solo toca lo que se ve.
   cy.get('[aria-label="Buscar en Menú"]').type('Picante');
   cy.contains('.menu-category','Empanadas').within(()=>{cy.contains('.menu-count','2/2 · viendo 1');cy.contains('button','Apagar todo').should('not.exist');cy.contains('button','Apagar este').click();});
   cy.contains('.menu-category','Empanadas').within(()=>{cy.contains('.menu-confirm-text','¿Apagar el producto que estás viendo de Empanadas?');cy.contains('button','Sí, apagar').click();});
   cy.get('[aria-label="Buscar en Menú"]').clear();
   cy.contains('.menu-product','CP - Carne Picante').find('.menu-dot.off').should('exist');
   cy.contains('.menu-product','CS - Carne Suave').find('.menu-dot.on').should('exist');
   cy.contains('.menu-product','CP - Carne Picante').within(()=>cy.contains('button','Encender').click());
   cy.contains('.menu-product','CP - Carne Picante').find('.menu-dot.on').should('exist');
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
 it('usuario sin edición (#698): Herramientas con Menú, excluidos y descarga separada',()=>{
  cy.viewport(375,850);openMenu();
  cy.contains('button','Configuración del local').should('not.exist');
  for(const label of ['Local','Bot','Carta','Estadísticas','Precios y carta','Datos del local','Bot y mensajes','Atención WAI','Botones y respuestas','Editor del bot','Personalizar asistente'])cy.contains('.wai-config-tabs button',label).should('not.exist');
  cy.contains('.wai-config-tabs button','Números excluidos').should('be.visible');
  cy.contains('button','Sincronización').click();
  cy.contains('a','Descargar acceso web (.html)').should('be.visible').and('have.attr','download','GESTLOK-WAI-mi-gusto-munro.html');
  cy.contains('a','Descargar acceso web (.html)').invoke('attr','href').then(href=>{expect(decodeURIComponent(href)).to.contain('https://gestlok.com.ar/wai/');expect(decodeURIComponent(href)).not.to.contain('centralKey');});
  cy.contains('No pudimos consultar el estado del respaldo.').should('be.visible');
  cy.contains('button','Reintentar').should('be.visible');
  cy.contains('button','Menú').click();cy.get('.menu-category').should('have.length',2);
 });
 it('administradora: una sola configuración y ninguna pestaña queda en blanco',()=>{
  cy.viewport(375,850);openMenu(true);
  cy.get('.wai-config-tabs button').should('have.length.at.least',6);
  cy.contains('.wai-config-tabs button','Local').click();
  cy.get('.wai-config-tabs').next().children().first().shadow().find('#navegacion-panel').should('have.attr','hidden');
  cy.contains('.wai-config-tabs button','Bot').click();cy.contains('.wai-subtabs button','Reseña y textos').click();
  cy.get('.wai-subtab-body').children().first().shadow().find('#navegacion-panel').should('have.attr','hidden');
  // Regresión 28/11: tras «Datos del local» (ahora «Local») las demás secciones quedaban en blanco.
  for(const [tab,sub] of [['Bot','Asistente y pedidos'],['Bot','Bienvenida y menús'],['Carta','Fotos de la carta'],['Números excluidos',null]]){
   cy.contains('.wai-config-tabs button','Local').click();
   cy.contains('.wai-config-tabs button',tab).click();
   if(sub)cy.contains('.wai-subtabs button',sub).click();
   (sub?cy.get('.wai-subtab-body').children().first():cy.get('.wai-config-tabs').next().children().first()).should($host=>{expect($host[0].shadowRoot,tab).to.equal(null);expect($host[0].textContent.trim().length,tab).to.be.greaterThan(0);});
  }
 });
 it('creadora: prepara todas las fotos antes de guardar el precio de empresa',()=>{
  cy.viewport(1280,850);openMenu(true);
  cy.contains('.wai-subtabs button','Precios').click();
  cy.contains('.menu-product','CP - Carne Picante').within(()=>cy.contains('button','Editar precio').click());
  cy.get('[aria-label="Nuevo precio"]').clear().type('5900');
  cy.get('[aria-label="Aplicar precio"]').select('empresa');
  cy.contains('button','Guardar precio').click();
  cy.contains('Precio guardado para toda la empresa y 1 foto actualizada.').should('be.visible');
  cy.window().then(win=>{
   expect(win.uploads).to.have.length(1);expect(win.uploads[0].type).to.eq('image/jpeg');
   const save=win.priceCalls.find(x=>x.p_accion==='guardar');
   expect(save.p_datos).to.include({precio:5900,alcance:'empresa',version:'v1'});
   expect(save.p_datos.fotos).to.have.length(1);
  });
 });
 it('también edita productos de catálogos normales con el mismo alcance',()=>{
  openMenu(true);cy.contains('.wai-subtabs button','Precios').click();
  cy.contains('.menu-product','Producto especial').within(()=>cy.contains('button','Editar precio').click());
  cy.get('[aria-label="Nuevo precio"]').clear().type('1100');
  cy.get('[aria-label="Aplicar precio"]').select('local');cy.contains('button','Guardar precio').click();
  cy.contains('Precio guardado para este local').should('be.visible');
  cy.window().then(win=>expect(win.priceCalls.find(x=>x.p_accion==='guardar').p_datos).to.include({id:'especial',tipo:'producto',precio:1100,alcance:'local'}));
 });
 it('muestra las fotos de la carta de la empresa y permite ampliarlas sin afectar los pedidos',()=>{
  cy.viewport(375,850);
  const paginas=[{id:'carta_pizzas',label:'Pizzas Family',url:'https://gestlok.com.ar/chat/carta-wai/pizzas-family.jpg'},{id:'carta_empanadas',label:'Empanadas y promociones',url:'https://gestlok.com.ar/chat/carta-wai/empanadas-promos.jpg'}];
  cy.intercept('GET','https://gestlok.com.ar/chat/carta-wai/*',{body:'<svg xmlns="http://www.w3.org/2000/svg" width="120" height="160"><rect width="120" height="160" fill="#fff"/></svg>',headers:{'content-type':'image/svg+xml'}});
  cy.intercept('POST','**/rest/v1/rpc/gestlok_chat_wai_menu',{statusCode:200,headers:{'access-control-allow-origin':'*'},body:{ok:true,local:'Mi Gusto - Prueba',paginas,productos:[{id:'p',nombre:'Empanada',precio:100,categoria:'Empanadas',grupos:[]}]}});
  cy.visit('/chat/wai/menu/#29000000-0000-4000-8000-000000000015');
  cy.contains('h2','Carta con imágenes').should('be.visible');
  cy.get('.photo-card img').should('have.length',2).first().should('have.attr','src',paginas[0].url);
  cy.get('button[aria-label="Ver imagen: Pizzas Family"]').click();
  cy.get('#modal').should('be.visible').find('img').should('have.attr','src',paginas[0].url);
  cy.get('#close').click();
  cy.get('[aria-label="Agregar Empanada"]').should('not.be.disabled').click();
  cy.get('#bar').should('be.visible');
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

