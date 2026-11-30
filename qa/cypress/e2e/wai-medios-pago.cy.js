/* WAI payment editor — synthetic config and transport, never real clients. */
const mock = `
const base={nivel:'configurar',version:1,nombre:'Local ficticio',empresa:'Empresa ficticia',activa:true,acepta_retiro:true,acepta_envio:true,medios_pago:['efectivo','transferencia','debito'],medios_pago_retiro:['efectivo','transferencia','debito'],medios_pago_envio:['efectivo'],dias_apertura:[1,2,3,4,5,6,7],turnos_chat:[],mensajes:{},envio_costo:0,pedido_minimo:0,descuento_efectivo_pct:10,descuento_efectivo_entrega:'ambas',datos_transferencia:'Alias ficticio'};
window.payConfigs={'local-uno':{...base,slug:'local-uno'},'local-dos':{...base,slug:'local-dos'}};window.payCalls=[];
const current=()=>new URLSearchParams(location.search).get('local')||'local-uno';
window.supabase={createClient(){return {auth:{getUser:async()=>({data:{user:{id:'owner'}}}),getSession:async()=>({data:{session:{user:{id:'owner'}}}}),onAuthStateChange(){}},rpc:async(n,a)=>{
 const id=a?.p_sucursal||current();
 if(n==='gestlok_chat_panel_config')return {data:structuredClone(window.payConfigs[id])};
 if(n==='gestlok_chat_panel_config_guardar'){window.payCalls.push(structuredClone(a));Object.assign(window.payConfigs[id],a.p_config,{version:a.p_version+1});return {data:{ok:true,version:a.p_version+1}};}
 return {data:({gestlok_chat_wai_portal_inicio:{administradora:false,locales:[{id:current(),slug:current(),nombre:'Local ficticio',empresa:'Empresa ficticia',nivel:'configurar',edicion_local:true}],piloto_disponible:true},gestlok_chat_wai_conexiones:[],gestlok_chat_wai_bandeja:{chats:[]},gestlok_chat_panel_catalogo:{categorias:[],productos:[]}})[n]};
}}}};
`;
describe('WAI · medios de pago por local y modalidad',()=>{
 for(const width of [375,1280])it('agrega, renombra, quita, guarda y vuelve a abrir a '+width+'px',()=>{
  cy.viewport(width,850);
  cy.intercept({pathname:'/vendor/supabase.js'},{headers:{'content-type':'application/javascript'},body:mock});
  cy.visit('/wai/?local=local-uno');
  cy.get('button[aria-label="Configuración del local"]').click();
  cy.contains('button','Datos del local').click();
  const editor=modo=>cy.get('.wai-pagos-editor[data-modalidad="'+modo+'"]',{includeShadowDom:true});
  editor('retiro').find('input[aria-label="Nombre del medio 1 · retiro"]').clear().type('Contado');
  editor('retiro').find('button[aria-label="Quitar medio 4 · retiro"]').click();
  editor('retiro').contains('button','+ Agregar medio').click();
  editor('retiro').find('input[type="text"]').last().type('Tarjeta regalo');
  editor('delivery').find('input[aria-label="Nombre del medio 1 · delivery"]').should('have.value','Efectivo');
  // A 375 px la barra de pestañas queda fija arriba: el botón se centra en pantalla (como al desplazarse a mano) y se toca ahí.
  cy.contains('button','Guardar ajustes',{includeShadowDom:true}).then($b=>$b[0].scrollIntoView({block:'center'}));
  cy.contains('button','Guardar ajustes',{includeShadowDom:true}).should('be.visible').click({scrollBehavior:false});
  cy.window().its('payCalls').should('have.length',1).then(calls=>{
   const c=calls[0];expect(c.p_sucursal).to.eq('local-uno');expect(c.p_config).not.to.have.property('medios_pago');
   expect(c.p_config.wai_medios_pago.retiro).to.deep.include({id:'efectivo',nombre:'Contado',activo:true});
   expect(c.p_config.wai_medios_pago.retiro.map(x=>x.id)).not.to.include('debito');
   expect(c.p_config.wai_medios_pago.retiro.find(x=>x.nombre==='Tarjeta regalo')).to.include({activo:true});
   expect(c.p_config.datos_transferencia).to.eq('Alias ficticio');expect(c.p_config.descuento_efectivo_pct).to.eq(10);
  });
  cy.contains('button','Atención WAI').click();cy.contains('button','Datos del local').click();
  editor('retiro').find('input[aria-label="Nombre del medio 1 · retiro"]').should('have.value','Contado');
  editor('retiro').find('input[type="text"]').last().should('have.value','Tarjeta regalo');
  cy.window().then(win=>{expect(win.payConfigs['local-dos'].wai_medios_pago).to.eq(undefined);expect(win.document.documentElement.scrollWidth).to.be.at.most(win.innerWidth);});
 });
});
