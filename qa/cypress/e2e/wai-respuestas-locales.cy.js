/* Local response editor: fictional account, catalog and RPCs. */
const supabaseMock=`
const store={id:'s-munro',slug:'mi-gusto-munro',nombre:'Munro',empresa:'Empresa ficticia',nivel:'configurar'};
const catalogo={elogio:{grupo:'Atención',titulo:'Comentario positivo',detalle:'Agradece un elogio.',texto:'Predeterminado',habilitado:true,variables:[],requeridas:[]}};
const base={elogio:{texto:'Base de la franquicia',habilitado:true}};
let version=0,locales={};
window.cambios=[];
window.supabase={createClient(){return{
 auth:{getUser:async()=>({data:{user:{id:'ficticio'}}}),getSession:async()=>({data:{session:{user:{id:'ficticio'}}}}),onAuthStateChange(){}},
 rpc:async(n,a={})=>{
  if(n==='gestlok_chat_wai_respuestas_locales'){
   if(a.p_cambios){
    window.cambios.push(a);
    if(a.p_version!==String(version))return {error:{message:'Versión obsoleta'},status:409};
    for(const [k,v] of Object.entries(a.p_cambios)){if(v===null)delete locales[k];else locales[k]=v;}
    version++;
   }
   return {data:{sucursal_id:store.id,catalogo,base,locales:structuredClone(locales),version:String(version)}};
  }
  return {data:({gestlok_chat_wai_portal_inicio:{administradora:false,locales:[store],piloto_disponible:true},gestlok_chat_wai_conexiones:[],gestlok_chat_wai_bandeja:{chats:[]},gestlok_chat_wai_pedidos_ajustes_local:{url:'',plantilla:'{{enlace}}'},gestlok_chat_panel_config:{...store,medios_pago:[],mensajes:{},dias_apertura:[1,2,3,4,5,6,7]},gestlok_chat_panel_catalogo:{categorias:[],productos:[]}})[n]};
 }
}}};
`;
describe('WAI · Respuestas automáticas del propio local',()=>{
 for(const width of [375,1280])it('edita y restaura sin acceder al editor modelo a '+width+'px',()=>{
  cy.viewport(width,900);
  cy.intercept({pathname:'/vendor/supabase.js'},{headers:{'content-type':'application/javascript'},body:supabaseMock});
  cy.visit('/wai/?local=mi-gusto-munro');
  cy.get('button[aria-label="Herramientas del local"]').click();
  cy.contains('.wai-config-tabs button','Bot').click();
  cy.contains('.wai-subtabs button','Respuestas base y reseña').should('not.exist');
  cy.contains('.wai-subtabs button','Respuestas automáticas').click();
  cy.get('textarea[aria-label="Comentario positivo"]').should('have.value','Base de la franquicia').clear().type('Gracias desde Munro');
  cy.contains('button','Guardar respuestas').click();
  cy.get('textarea[aria-label="Comentario positivo"]').should('have.value','Gracias desde Munro');
  cy.window().its('cambios').should('have.length',1);
  cy.contains('button','Volver al texto base').click();
  cy.contains('button','Guardar respuestas').click();
  cy.get('textarea[aria-label="Comentario positivo"]').should('have.value','Base de la franquicia');
  cy.window().its('cambios').should(xs=>{
   expect(xs).to.deep.equal([
    {p_sucursal:'s-munro',p_cambios:{elogio:{texto:'Gracias desde Munro',habilitado:true}},p_version:'0'},
    {p_sucursal:'s-munro',p_cambios:{elogio:null},p_version:'1'}
   ]);
  });
 });
});
