describe('WAI: ajustes y sincronización de cada local',()=>{
 const id='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222',origin='https://mock.supabase.co';
 function setup(nivel='configurar',multi=false,simple=false,central=false){
  cy.viewport(390,844);
  cy.intercept('/chat/config.js*',{headers:{'content-type':'application/javascript'},body:"window.GESTLOK_CHAT_CONFIG={url:'"+origin+"',key:'fake',waiComercial:true,waiComercialActivacion:false,waiComercialVinculoSimple:"+JSON.stringify(simple)+",waiComercialAutoArranque:"+JSON.stringify(central)+",waiComercialMenuWhatsapp:true,waiComercialBotonesNativos:true};"});
  cy.intercept('/vendor/supabase.js',{headers:{'content-type':'application/javascript'},body:`
   window.calls=[];window.uploads=[];let branch=${JSON.stringify(id)},excluded=[{numero:'+12025550199',nombre:'Fixture empleado'}],promo={sucursal_id:branch,texto:'',imagen_url:'',modo:'ambos'},pedido={sucursal_id:branch,url:'https://pedido.example/',plantilla:'Entrá {{enlace}}'};
   window.supabase={createClient:()=>({auth:{getUser:async()=>({data:{user:{id:'fixture'}}}),signOut:async()=>({})},storage:{from:b=>({upload:async(p,f,o)=>{window.uploads.push({b,p,size:f.size,o});return{data:{path:p}}},getPublicUrl:p=>({data:{publicUrl:${JSON.stringify(origin)}+'/storage/v1/object/public/gestlok-chat-cartas/'+p}})})},rpc:async(name,a)=>{
   window.calls.push([name,a]);if(name==='gestlok_chat_wai_v2_locales')return{data:{administradora:false,autogestion:${JSON.stringify(central)},locales:[{id:branch,slug:'munro',nombre:'Munro',nivel:${JSON.stringify(nivel)},activo:false,preparado:!${JSON.stringify(central)},central_disponible:${JSON.stringify(central)},central_preparado:false},...(${JSON.stringify(multi)}?[{id:${JSON.stringify(other)},slug:'otro',nombre:'Otro local',nivel:'configurar',activo:false,preparado:false}]:[])]}};
   if(a.p_sucursal!==branch)throw Error('Wrong scope');
   if(name==='gestlok_chat_wai_v2_central_qr_pedir')return{data:{sucursal:branch,equipo:'44444444-4444-4444-8444-444444444444',instancia:'55555555-5555-4555-8555-555555555555',orden:'66666666-6666-4666-8666-666666666666',vence_ms:Date.now()+240000}};
   if(name==='gestlok_chat_wai_v2_qr_estado')return{data:{estado:a.p_cancelar?'cancelado':'pendiente'}};
   if(name==='gestlok_chat_panel_whatsapp_excluidos'){if(a.p_accion==='agregar')excluded.push({numero:a.p_numero,nombre:a.p_nombre});if(a.p_accion==='quitar')excluded=excluded.filter(n=>n.numero!==a.p_numero);return{data:{numeros:excluded,cambio:a.p_accion!=='ver'}};}
   if(name==='gestlok_chat_wai_pedidos_ajustes_local'){if(a.p_accion==='guardar_url')pedido.url=a.p_valor;return{data:pedido};}
   if(name==='gestlok_chat_wai_publicidad_config'){if(a.p_accion==='guardar')promo={...promo,texto:a.p_texto,imagen_url:a.p_imagen_url,modo:a.p_modo};return{data:promo};}
   throw Error('Unexpected RPC '+name);}})};
  `});
  cy.visit('/chat/wai/comercial/?local=munro');
 }
 it('configurar (gerente/dueño local): lazy links, publicity photo and status scoped; zero motor calls',()=>{
  setup('configurar',true);cy.contains('a','Instalar WAI en PC').should('have.attr','href','https://github.com/mgstock-app/mgstock-app.github.io/releases/download/wai-v2-comercial-polls-2f033c9672c7/GESTLOK-WAI-V2-COMERCIAL.exe');cy.contains('button','Sincronización').click();cy.contains('Sin registro').should('not.exist');cy.contains('PC del local: Sin registrar').should('exist');cy.contains('button','Registrar y autorizar PC').should('be.visible');cy.contains('button','Vincular respaldo central (opcional)').should('not.exist');
  cy.contains('a','Descargar instalador Windows').should('have.attr','href').and('include','wai-v2-comercial-polls-2f033c9672c7');
  cy.window().then(w=>expect(w.calls.map(([n])=>n)).to.deep.equal(['gestlok_chat_wai_v2_locales']));
  cy.contains('button','Actualizar estado').click();cy.window().then(w=>expect(w.calls.at(-1)).to.deep.equal(['gestlok_chat_wai_v2_locales',{p_slug:'munro'}]));
  cy.get('dialog[open]').contains('button','Cerrar').click();cy.contains('button','Ajustes').click();cy.contains('button','Configuración administrativa de bot').should('not.exist');
  cy.contains('button','Enlace y mensaje de pedido').click();cy.get('dialog[open]').contains('label','Enlace de pedido').find('input').clear().type('https://pedido.example/nuevo');cy.contains('button','Guardar enlace').click();cy.contains('Enlace guardado en este local.').should('exist');
  cy.get('dialog[open]').contains('button','Publicidad').click();cy.get('dialog[open]').find('textarea').type('Oferta de ensayo');cy.get('input[aria-label="Foto publicitaria"]').selectFile({contents:Cypress.Buffer.from([137,80,78,71,13,10,26,10]),fileName:'promo.png',mimeType:'image/png'},{force:true});cy.contains('button','Subir foto').click();cy.contains('Foto lista, falta guardar.').should('exist');cy.contains('button','Guardar publicidad').click();cy.contains('Publicidad guardada solo en este local.').should('exist');
  cy.window().then(w=>{expect(w.calls.map(([n])=>n)).to.deep.equal(['gestlok_chat_wai_v2_locales','gestlok_chat_wai_v2_locales','gestlok_chat_wai_pedidos_ajustes_local','gestlok_chat_wai_pedidos_ajustes_local','gestlok_chat_wai_publicidad_config','gestlok_chat_wai_publicidad_config']);expect(w.calls.slice(2).every(([,a])=>a.p_sucursal===id)).to.eq(true);expect(w.uploads).to.have.length(1);expect(w.uploads[0].p.startsWith(id+'/ad')).to.eq(true);expect(w.calls.at(-1)[1].p_imagen_url).to.include(id+'/ad');});
 });
 it('Números excluidos visible en móvil, lista y edición de la sucursal sin consultas de motor',()=>{
  setup('gestionar');cy.get('.inbox-head').contains('button','Números excluidos').should('be.visible').click();cy.get('dialog[open]').contains('Lista de números excluidos').should('exist');cy.contains('1 número excluido').should('exist');cy.contains('Fixture empleado').should('exist');
  cy.get('dialog[open]').contains('label','Número internacional').find('input').type('+12025550198');cy.get('dialog[open]').contains('label','Nombre o identificador').find('input').type('Ficticio');cy.get('dialog[open]').contains('button','Agregar número').click();cy.contains('2 números excluidos').should('exist');cy.get('dialog[open]').contains('.wc-tool-item','Ficticio').contains('button','Quitar').click();cy.contains('1 número excluido').should('exist');
  cy.window().then(w=>expect(w.calls.map(([n,a])=>[n,a?.p_sucursal,a?.p_accion])).to.deep.equal([['gestlok_chat_wai_v2_locales',undefined,undefined],['gestlok_chat_panel_whatsapp_excluidos',id,'ver'],['gestlok_chat_panel_whatsapp_excluidos',id,'agregar'],['gestlok_chat_panel_whatsapp_excluidos',id,'quitar']]));
 });
 it('vinculación simple: un solo clic en Vincular, sin código ni autorización visible',()=>{
  setup('configurar',false,true);cy.intercept('http://127.0.0.1:17485/status*',{statusCode:503,body:{error:'offline'},headers:{'access-control-allow-origin':'*'}}).as('asistente');cy.contains('button','Vincular').click();cy.get('dialog[open]').contains('Vincular WhatsApp · Munro').should('exist');cy.get('dialog[open]').contains('No pudimos conectar WAI en esta PC.').should('exist');cy.get('dialog[open]').contains('button','Registrar y obtener autorización').should('not.exist');cy.get('dialog[open]').contains('button','Cancelar').click();cy.window().then(w=>expect(w.calls.map(([n])=>n)).to.deep.equal(['gestlok_chat_wai_v2_locales']));
 });
 it('gestionar only: publicity and canal available; configure-only links hidden without any requests',()=>{
  setup('gestionar');cy.contains('button','Ajustes').click();cy.contains('button','Publicidad').should('exist');cy.contains('button','Canal de WhatsApp').should('exist');cy.contains('button','Enlace y mensaje de pedido').should('not.exist');cy.contains('button','Mensajes automáticos').should('not.exist');cy.contains('button','Configuración administrativa de bot').should('not.exist');cy.window().then(w=>expect(w.calls.map(([n])=>n)).to.deep.equal(['gestlok_chat_wai_v2_locales']));
 });
 it('central disponible: QR desde WAI sin instalador, Sincronización no ofrece códigos antiguos',()=>{
  setup('configurar',false,true,true);
  cy.contains('button','Sincronización').click();
  cy.get('dialog[open]').contains('button','Vincular WhatsApp').should('be.visible');
  cy.get('dialog[open]').contains('button','Registrar y autorizar PC').should('not.exist');
  cy.get('dialog[open]').contains('button','Vincular WhatsApp desde esta PC').should('not.exist');
  cy.get('dialog[open]').contains('button','Vincular WhatsApp').click();
  cy.get('dialog[open]').contains('Esperando a la central para generar el QR de WhatsApp').should('exist');
  cy.get('dialog[open]').contains('Pegá este identificador').should('not.exist');
  cy.window().should(w=>{expect(w.calls.map(([n])=>n)).to.include('gestlok_chat_wai_v2_central_qr_pedir');expect(w.calls.map(([n])=>n)).not.to.include('gestlok_chat_wai_v2_pc_registrar_local');});
  cy.get('dialog[open]').contains('button','Cancelar').click();
 });

});
