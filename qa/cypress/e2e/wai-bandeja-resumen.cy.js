/* WAI panel real, Supabase y WhatsApp completamente ficticios. Flag apagada por defecto. */
const mock = `
window.resumenCalls=[];
window.resumenChanged=false;
window.resumenError=false;
window.mockLite=true;
const rows=Array.from({length:30},(_,i)=>({id:'c'+i,linea:'linea',cliente:'+54911000000'+String(i).padStart(2,'0'),alias:i===28?'Cliente lejano':'Cliente '+i,ultimo:{texto:'Último '+i},sin_leer:i===1?2:0,atencion_pendiente:i===28,fecha:'2026-12-28',archivado:false,conexion_activa:true}));
rows.push({...rows[0],id:'a1',alias:'Archivado ficticio',visibilidad:'archivada'});
function detail(c){return {...c,puede_responder:true,puede_operar_pedido:true,vence_at:'2099-01-01',pedidos:[],mensajes:[{id:'m'+c.id,direccion:'entrada',texto:'Historial de '+c.alias,fecha:'2026-12-28T12:00:00Z',leido:true},...(window.resumenChanged&&c.id==='c0'?[{id:'nuevo',direccion:'entrada',texto:'Mensaje nuevo ficticio',fecha:'2026-12-28T12:01:00Z',leido:true}]:[])]}}
window.supabase={createClient(){return {auth:{getUser:async()=>({data:{user:{id:'usuario-ficticio'}}}),onAuthStateChange(){}},rpc:async(name,args)=>{
 window.resumenCalls.push([name,args]);
 if(name==='gestlok_chat_wai_portal_inicio')return{data:{locales:[{id:'local-ficticio',slug:'mi-gusto-munro',nombre:'Munro ficticio',empresa:'Empresa QA',nivel:'configurar'}],piloto_disponible:true}};
 if(name==='gestlok_chat_wai_conexiones')return{data:[{id:'linea',estado:'conectado',habilitada:true,reception_prueba:true,wa_verificada_at:'2026-12-28'}]};
 if(name==='gestlok_chat_wai_bandeja_resumen'){
  if(window.resumenError)return{error:{message:'Sin conexión'},status:503};
  const conexion=[{id:'linea',estado:'conectado',habilitada:true,recepcion_prueba:true,vigencia_ms:29000,wa_verificada_at:'2026-12-28'}];
  if(args.p_solo_senal)return{data:{conexion,solo_senal:true}};
  let all=rows.filter(c=>args.p_vista==='archivadas'?c.visibilidad==='archivada':!c.visibilidad&&(args.p_vista!=='sin_leer'||c.sin_leer>0)&&(args.p_vista!=='urgentes'||c.atencion_pendiente));
  if(args.p_busqueda)all=all.filter(c=>c.alias.toLowerCase().includes(args.p_busqueda.toLowerCase())||c.cliente.includes(args.p_busqueda));
  const p=args.p_cursor?25:0;const page=all.slice(p,p+25);
  const etag='etag-'+args.p_vista+'-'+args.p_busqueda+'-'+p+'-'+window.resumenChanged+'-'+args.p_hilo_activo;
  const cursor=all.length>p+25?{hilo:page.at(-1).id,fecha:'2026-12-28',prioridad:0}:null;
  const main={etag,snapshot:'2026-12-28',revision_orden:'hash',siguiente:cursor,conexion};
  if(args.p_etag===etag)return{data:{...main,sin_cambios:true}};
  return {data:{...main,sin_cambios:false,chats:page,total_vista:all.length,sin_leer_pagina:page.reduce((t,c)=>t+c.sin_leer,0),sin_leer_pagina_mas:false,archivadas:1,modo_ligero:window.mockLite,listado_pedidos_habilitado:!window.mockLite,urgencias:{reclamos:0,pedidos:0,humanos:1},incidencias:{total:0},seleccion:args.p_hilo_activo?{hilo:args.p_hilo_activo,ultimo_id:args.p_hilo_activo==='c0'&&window.resumenChanged?'nuevo':'m'+args.p_hilo_activo}:null}};
 }
 if(name==='gestlok_chat_wai_bandeja'){if(!args.p_accion)return{data:{chats:rows.map(detail),listado_pedidos_habilitado:true}};return{data:{chats:rows.filter(c=>c.id===args.p_piloto||c.cliente===args.p_texto).map(detail)}}}
 if(name==='gestlok_chat_wai_marcar_leidos')return{data:args.p_mensajes.length};
 return{data:null};
 }}}};
`;
const open=(width=1280)=>{
 cy.viewport(width,820);
 cy.intercept({pathname:'/vendor/supabase.js'},{headers:{'content-type':'application/javascript'},body:mock});
 cy.intercept({pathname:'/chat/config.js'},{headers:{'content-type':'application/javascript'},body:'window.GESTLOK_CHAT_CONFIG={serviciosPausados:false,waiBandejaResumen:true,url:"https://qa.example.invalid",key:"ficticia"};'});
 cy.visit('/wai/?local=mi-gusto-munro');
 cy.get('.chat-row',{timeout:12000}).should('have.length',25);
};
const calls=()=>cy.window().its('resumenCalls');
describe('WAI · bandeja resumida opt-in',()=>{
 it('observador visible combina señal y resumen; oculto no consulta ni abre QR',()=>{
  cy.clock(Date.now(),['Date','setTimeout','clearTimeout','setInterval','clearInterval']);
  open();
  calls().should(c=>expect(c.filter(([n])=>n==='gestlok_chat_wai_bandeja_resumen')).to.have.length(1));
  cy.tick(30500);
  calls().should(c=>expect(c.filter(([n])=>n==='gestlok_chat_wai_bandeja_resumen')).to.have.length(2));
  calls().should(c=>expect(c.filter(([n])=>n==='gestlok_chat_wai_conexiones')).to.have.length(0));
  cy.document().then(doc=>Object.defineProperty(doc,'hidden',{configurable:true,get:()=>true}));
  cy.tick(120000);
  calls().should(c=>expect(c.filter(([n])=>n==='gestlok_chat_wai_bandeja_resumen')).to.have.length(2));
  calls().should(c=>expect(c.filter(([n])=>n==='gestlok_chat_wai_conexiones')).to.have.length(0));
 });

 it('páginas, urgencia global, archivo y búsqueda global; nunca pide historial de todos',()=>{
  open();
  cy.contains('Página 1 · 25 de 30 conversaciones').should('be.visible');
  cy.contains('2 sin leer en esta página').should('be.visible');
  cy.contains('button','Listado de pedidos').should('not.be.visible');
  cy.contains('button','Página siguiente').click();
  cy.get('.chat-row').should('have.length',5);
  cy.contains('.chat-row','Cliente lejano').should('exist');
  cy.contains('button','Página anterior').click();
  cy.get('.chat-row').should('have.length',25);
  cy.contains('button','Ver urgentes').click();
  cy.get('.chat-row').should('have.length',1).and('contain','Cliente lejano');
  cy.contains('button','Archivadas (1)').click();
  cy.get('.chat-row').should('have.length',1).and('contain','Archivado ficticio');
  cy.contains('button','Volver a conversaciones').click();
  cy.contains('button','Sin leer').click();
  cy.get('.chat-row').should('have.length',1).and('contain','Cliente 1');
  cy.contains('button','Activas').click();
  cy.get('input[aria-label="Buscar conversación"]').type('lejano');
  cy.get('.chat-row').should('have.length',1).and('contain','Cliente lejano');
  cy.contains('button','Buscar también en mensajes').click();
  calls().should(c=>expect(c.some(([n,a])=>n==='gestlok_chat_wai_bandeja_resumen'&&a.p_buscar_mensajes===true)).to.equal(true));
  calls().should(c=>expect(c.filter(([n])=>n==='gestlok_chat_wai_bandeja'||n==='gestlok_chat_wai_conexiones')).to.have.length(0));
 });
 it('móvil corto: los filtros no tapan las conversaciones y se puede abrir un hilo',()=>{
  open(375);
  cy.get('.chat-list').then($list=>expect($list[0].getBoundingClientRect().height).to.be.at.least(70));
  cy.get('.chat-row').first().scrollIntoView().should('be.visible').click();
  cy.contains('.thread','Historial de Cliente 0').should('be.visible');
 });
 it('hilo seleccionado, refresco incremental y fallo sin fallback',()=>{
  open();
  cy.get('.chat-list').scrollTo('top');
  cy.contains('.chat-row','Cliente 0').scrollIntoView().should('be.visible').click();
  cy.contains('.thread','Historial de Cliente 0').should('be.visible');
  calls().should(c=>expect(c.filter(([n,a])=>n==='gestlok_chat_wai_bandeja'&&a.p_accion==='hilo')).to.have.length(1));
  cy.contains('button','Actualizar bandeja').click();
  cy.contains('Página 1 · 25 de 30 conversaciones').should('be.visible');
  cy.window().then(w=>w.resumenChanged=true);
  cy.contains('button','Actualizar bandeja').click();
  cy.contains('.thread','Mensaje nuevo ficticio').should('be.visible');
  calls().should(c=>expect(c.filter(([n,a])=>n==='gestlok_chat_wai_bandeja'&&a.p_accion==='hilo')).to.have.length(2));
  cy.window().then(w=>w.resumenError=true);
  cy.contains('button','Actualizar bandeja').click();
  cy.contains('No se pudo actualizar. Datos anteriores').should('be.visible');
  cy.get('.chat-row').should('have.length',25);
  calls().should(c=>expect(c.filter(([n,a])=>n==='gestlok_chat_wai_conexiones'||n==='gestlok_chat_wai_bandeja'&&!a.p_accion)).to.have.length(0));
 });
});
