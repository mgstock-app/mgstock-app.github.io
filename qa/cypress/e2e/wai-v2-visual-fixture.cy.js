describe('WAI comercial · fixture visual real sin datos de clientes',()=>{
 const S='11111111-1111-4111-8111-111111111111',K='AR:1100000000';
 function fixture(width,height){
  cy.viewport(width,height);
  cy.intercept('/chat/config.js*',{headers:{'content-type':'application/javascript'},body:"window.GESTLOK_CHAT_CONFIG={url:'https://mock.supabase.co',key:'fake',waiComercial:true,waiComercialActivacion:false,waiComercialOrganizacion:true,waiComercialBotonesNativos:true};"});
  cy.intercept('/vendor/supabase.js',{headers:{'content-type':'application/javascript'},body:`
   window.calls=[];const branch=${JSON.stringify(S)},key=${JSON.stringify(K)};
   const rows=Array.from({length:25},(_,i)=>({clave:'AR:11000000'+String(i).padStart(2,'0'),telefono:'54911000000'+String(i).padStart(2,'0'),alias:i===0?'Cliente de ensayo':'Conversación ficticia '+i,manual:i%3===0,pendiente:i===0,no_leido:i===1,archivado:false,actualizado_at:'2027-01-01T03:00:00Z'}));
   const messages=Array.from({length:50},(_,i)=>({id:String(i+1).padStart(64,'0'),direccion:i%2?'salida':'entrada',texto:i%2?'¡Hola! Para realizar tu pedido, ingresá a nuestra tienda online.':'Hola, quisiera consultar la carta y hacer un pedido.',estado:i%2?'entregado':'recibido',creado_at:'2027-01-01T03:00:00Z'}));
   window.supabase={createClient:()=>({auth:{getUser:async()=>({data:{user:{id:'fixture'}}}),signOut:async()=>({})},rpc:async(n,a)=>{window.calls.push([n,a]);
    if(n==='gestlok_chat_wai_v2_locales')return{data:{locales:[{id:branch,slug:'munro',nombre:'Local ficticio',nivel:'configurar',activo:true,preparado:true}]}};
    if(n==='gestlok_chat_wai_v2_bandeja_organizada')return{data:{senal:true,pausado:false,archivo:false,marca:'a'.repeat(64),chats:rows}};
    if(n==='gestlok_chat_wai_v2_hilo_organizado')return{data:{clave:key,senal:true,pausado:false,no_leido:false,manual:true,pendiente:true,publicidad_consentida:true,publicidad_version:'22222222-2222-4222-8222-222222222222',accesos:{resena:true,canal:true,transferencia:true},mensajes:messages}};
    throw Error('Unexpected '+n);
   }})};`});
  cy.visit('/chat/wai/comercial/?local=munro');
 }
 const near=(a,b)=>expect(Math.abs(a-b)).to.be.lessThan(3);
 const geometry=(w,desktop)=>{
   const d=w.document,q=s=>d.querySelector(s),b=s=>q(s).getBoundingClientRect(),ib=b('.inbox'),ch=b('.chat'),th=b('.thread'),cp=b('.compose'),head=b('.chat-head'),act=b('.wai-visual-actions');
   expect(d.documentElement.scrollWidth).to.be.at.most(w.innerWidth);
   expect(ch.height).to.be.greaterThan(200);expect(th.height).to.be.greaterThan(desktop?75:149);
   expect(cp.bottom).to.be.at.most(w.innerHeight+2);expect(cp.height).to.be.greaterThan(42);expect(cp.top).to.be.greaterThan(th.bottom-2);
   expect(head.top).to.be.lessThan(th.top);if(desktop)expect(act.top).to.be.at.least(th.bottom-2);
   expect(q('.thread').scrollHeight).to.be.greaterThan(q('.thread').clientHeight);
   expect(w.getComputedStyle(q('.thread')).backgroundImage).to.contain('wallpaper-gestlok');
   expect(w.getComputedStyle(q('.bubble')).alignSelf).to.equal('flex-start');expect(w.getComputedStyle(q('.bubble.out')).alignSelf).to.equal('flex-end');
   expect(w.getComputedStyle(q('.bubble')).backgroundColor).not.to.equal(w.getComputedStyle(q('.bubble.out')).backgroundColor);
   if(desktop){expect(ib.width).to.be.within(269,351);near(ib.right,ch.left);expect(ch.width).to.be.greaterThan(ib.width);expect(q('.chat-list').scrollHeight).to.be.greaterThan(q('.chat-list').clientHeight);}
   else{expect(w.getComputedStyle(q('.inbox')).display).to.equal('none');expect(ch.width).to.be.at.least(w.innerWidth-2);expect(w.getComputedStyle(q('.back-mobile')).display).not.to.equal('none');}
   const before=cp.top;q('.thread').scrollTop=0;near(b('.compose').top,before);
   cy.log('geometry '+JSON.stringify({desktop,inbox:Math.round(ib.width),chat:Math.round(ch.width),thread:Math.round(th.height),composerBottom:Math.round(cp.bottom),window:w.innerHeight}));
 };
 it('desktop two panes, direction, separated scroll and pinned composer',()=>{
  fixture(1280,800);cy.contains('.chat-row','Cliente de ensayo').click();cy.contains('.bubble.out','tienda online').should('exist');
  cy.window().then(w=>geometry(w,true));cy.get('.thread').scrollTo('bottom');cy.screenshot('wai-desktop-sintetico',{capture:'viewport'});cy.window().then(w=>expect(w.calls.map(([n])=>n)).to.deep.equal(['gestlok_chat_wai_v2_locales','gestlok_chat_wai_v2_bandeja_organizada','gestlok_chat_wai_v2_hilo_organizado']));
 });
 it('mobile one pane, back, scrollable thread, visible composer and all actions',()=>{
  fixture(375,667);cy.get('.inbox').should('be.visible');cy.get('.chat').should('not.be.visible');cy.get('.inbox-head').contains('button','Números excluidos').should('be.visible');cy.get('.chat-list').should($list=>expect($list[0].clientHeight).to.be.greaterThan(100));cy.screenshot('wai-mobile-bandeja-sintetica',{capture:'viewport'});cy.contains('.chat-row','Cliente de ensayo').click();cy.contains('.bubble.out','tienda online').should('exist');
  cy.window().then(w=>geometry(w,false));cy.get('.thread').scrollTo('bottom');cy.screenshot('wai-mobile-chat-sintetico',{capture:'viewport'});
  cy.get('.wai-operator-panel').should('not.be.visible');
  cy.get('[aria-label="Acciones del chat"]').click();cy.get('.wai-operator-panel').should('be.visible');cy.window().then(w=>geometry(w,false));cy.get('.wai-operator-panel').contains('button','Finalizar chat').scrollIntoView().should('be.visible');cy.screenshot('wai-mobile-acciones-sinteticas',{capture:'viewport'});
  cy.go('back');cy.get('.wai-operator-panel').should('not.be.visible');cy.get('.chat').should('be.visible');
  cy.get('[aria-label="Acciones del chat"]').click();cy.get('.compose textarea').focus();cy.get('.wai-operator-panel').should('not.be.visible');cy.get('.chat').should('be.visible');
  cy.get('[aria-label="Volver a chats"]').click();cy.get('.inbox').should('be.visible');cy.get('.chat').should('not.be.visible');
  cy.window().then(w=>expect(w.calls.map(([n])=>n)).to.deep.equal(['gestlok_chat_wai_v2_locales','gestlok_chat_wai_v2_bandeja_organizada','gestlok_chat_wai_v2_hilo_organizado','gestlok_chat_wai_v2_bandeja_organizada']));
 });
});
