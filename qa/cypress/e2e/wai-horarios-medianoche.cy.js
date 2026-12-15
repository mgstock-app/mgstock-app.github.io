/* WAI schedule editor — synthetic config and transport, never real clients. */
const mock = `
const base={nivel:'configurar',version:1,nombre:'Local ficticio',empresa:'Empresa ficticia',activa:true,acepta_retiro:true,acepta_envio:true,medios_pago:['efectivo','transferencia','debito'],medios_pago_retiro:['efectivo','transferencia','debito'],medios_pago_envio:['efectivo'],dias_apertura:[1,2,3,4,5,6,7],turnos_chat:[],mensajes:{},envio_costo:0,pedido_minimo:0,descuento_efectivo_pct:10,descuento_efectivo_entrega:'ambas',datos_transferencia:'Alias ficticio'};
window.payConfigs={'local-uno':{...base,slug:'local-uno',turnos_chat:[{inicio:'11:00',fin:'16:00'},{inicio:'18:00',fin:'24:00'}]},'local-dos':{...base,slug:'local-dos',turnos_chat:[{inicio:'11:00',fin:'14:45'},{inicio:'19:00',fin:'23:15'}]}};window.payCalls=[];
const current=()=>new URLSearchParams(location.search).get('local')||'local-uno';
window.supabase={createClient(){return {auth:{getUser:async()=>({data:{user:{id:'owner'}}}),getSession:async()=>({data:{session:{user:{id:'owner'}}}}),onAuthStateChange(){}},rpc:async(n,a)=>{
 const id=a?.p_sucursal||current();
 if(n==='gestlok_chat_panel_config')return {data:structuredClone(window.payConfigs[id])};
 if(n==='gestlok_chat_panel_config_guardar'){window.payCalls.push(structuredClone(a));Object.assign(window.payConfigs[id],a.p_config,{version:a.p_version+1});return {data:{ok:true,version:a.p_version+1}};}
 return {data:({gestlok_chat_wai_portal_inicio:{administradora:false,locales:[{id:current(),slug:current(),nombre:'Local ficticio',empresa:'Empresa ficticia',nivel:'configurar',edicion_local:true}],piloto_disponible:true},gestlok_chat_wai_conexiones:[],gestlok_chat_wai_bandeja:{chats:[]},gestlok_chat_panel_catalogo:{categorias:[],productos:[]}})[n]};
}}}};
`;

describe('WAI · cierre a medianoche por sucursal',()=>{
 for(const width of [375,1280])it('edita, guarda y vuelve a abrir a '+width+'px',()=>{
  cy.viewport(width,850);
  cy.intercept({pathname:'/vendor/supabase.js'},{headers:{'content-type':'application/javascript'},body:mock});
  cy.visit('/wai/?local=local-uno');
  cy.get('button[aria-label="Configuración del local"]').click();
  cy.contains('.wai-config-tabs button','Local').click();
  const inputs=()=>cy.get('.ajustes input[type="time"]',{includeShadowDom:true});
  inputs().eq(3).should('have.value','00:00');
  cy.contains('button','Guardar ajustes',{includeShadowDom:true}).click();
  cy.window().its('payCalls').should('have.length',1).then(calls=>{
   const c=calls[0];
   expect(c.p_sucursal).to.eq('local-uno');
   expect(c.p_config.turnos_chat).to.deep.eq([{inicio:'11:00',fin:'16:00'},{inicio:'18:00',fin:'24:00'}]);
   expect(c.p_config.horario).to.contain('18:00 a 00:00');
  });
  inputs().eq(3).should('have.value','00:00');
  inputs().eq(2).clear().type('15:00');
  cy.contains('button','Guardar ajustes',{includeShadowDom:true}).click();
  cy.contains('Los turnos se superponen.',{includeShadowDom:true}).should('exist');
  cy.window().its('payCalls').should('have.length',1);
  inputs().eq(2).clear().type('18:00');
  inputs().eq(3).clear().type('23:15');
  cy.contains('button','Guardar ajustes',{includeShadowDom:true}).click();
  cy.window().its('payCalls').should('have.length',2);
  inputs().eq(3).should('have.value','23:15');
  inputs().eq(3).clear().type('00:00');
  cy.contains('button','Guardar ajustes',{includeShadowDom:true}).click();
  cy.window().its('payCalls').should('have.length',3);
  inputs().eq(3).should('have.value','00:00');
  cy.window().then(win=>expect(win.payConfigs['local-dos'].turnos_chat).to.deep.eq([{inicio:'11:00',fin:'14:45'},{inicio:'19:00',fin:'23:15'}]));
 });
});
