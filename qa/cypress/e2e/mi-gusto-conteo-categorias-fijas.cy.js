/* global cy, describe, it, expect */
describe('Mi Gusto Conteo · acceso a categorías durante el desplazamiento',()=>{
 function entrar(local,width,searchFixture=false){
  cy.viewport(width,844);
  cy.task('conteoVisualAssets').then(({css,js})=>{
   // Módulo y CSS reales aislados, sin iniciar sesión ni consultar Supabase.
   cy.intercept('GET','/qa-conteo-categorias-fijas/',{headers:{'content-type':'text/html'},body:`<!doctype html>
    <html><head><meta name="viewport" content="width=device-width, initial-scale=1">
    <style>*{box-sizing:border-box}body{margin:0;font:14px system-ui;background:#eef2f7}button,input,select{font:inherit}
    .qa-header{position:fixed;z-index:100;inset:0 0 auto;height:68px;background:white}
    #qa-app{padding-top:73px}.qa-footer{position:fixed;z-index:100;inset:auto 0 0;height:56px;background:white}
    ${css}</style></head><body><header class="qa-header">GESTLOK · Conteo</header><div id="qa-app"></div><footer class="qa-footer">Inicio · Conteo</footer><script>${js.replace(/<\/script/gi,'<\\/script')}</script></body></html>`});
   cy.visit('/qa-conteo-categorias-fijas/');
  });
  cy.window().then(win=>{
   const products=[
    ...Array.from({length:18},(_,i)=>({id:'emp-'+i,name:'E'+i,section:'EMPANADAS',position:i+1,units_per_chapa:30,active:true})),
    ...['SALSAS','PIZZAS','HELADOS','GASEOSAS 2,25 L','GASEOSAS 1,75 L','GASEOSAS 354 CC','AGUAS'].flatMap((name,i)=>Array.from({length:4},(_,j)=>({id:'p-'+i+'-'+j,name:name+' '+j,section:name,position:30+i*4+j,units_per_chapa:0,active:true})))
   ];
   if(searchFixture)products.push({id:'mat-qa',name:'Matambre a la pizza',section:'EMPANADAS',position:19,units_per_chapa:30,active:true});
   const state={products,counts:[],history:[],settings:{locked:true,hidden_sections:[]}};
   win.qaCalls=[];
   win.GestLokSupabase={rpc:async name=>{win.qaCalls.push(name);return {error:null,data:state};}};
   const mod=win.GestLokMunroConteo;
   const render=()=>{const root=win.document.getElementById('qa-app');root.innerHTML=mod.view();mod.applySearch(root);};
   win.qaRender=render;
   mod.attach({S:{me:{tenant_id:'cb0dc04a-9a13-434f-a3d0-47f1d8f39670',id:'usuario-ficticio'},local,view:'conteo-munro',ro:false,offline:false},
    miRol:()=> local==='torcuato'?'creadora':'gerente',misLocales:()=>[local],render,toast:()=>{}});
   render();
  });
  cy.get('.gcm-expiry-ruler').should('be.visible');
 }
 const box=($el)=>$el[0].getBoundingClientRect();
 for(const [local,width] of [['munro',375],['torcuato',1280]]){
  it(local+': búsqueda por categoría y nombre parcial sin guardar ni perder filas',()=>{
   entrar(local,width,true);
   cy.get('#gcm-product-search').should('be.visible').then($input=>{
    const b=$input[0].getBoundingClientRect(),help=$input[0].ownerDocument.querySelector('.gcm-help').getBoundingClientRect();
    expect(b.top).to.be.at.least(help.bottom);
   }).type('Pizza');
   cy.get('[data-gcm-section="PIZZAS"]').should('be.visible').and('have.attr','open');
   cy.get('[data-gcm-morning-row="mat-qa"]').should('be.visible');
   cy.get('[data-gcm-morning-row="emp-0"]').should('not.be.visible');
   cy.get('[data-gcm-section="SALSAS"]').should('not.be.visible');
   cy.get('[data-gcm-product-search-status]').should('contain.text','5 productos');
   cy.window().then(win=>win.qaRender());
   cy.get('#gcm-product-search').should('have.value','Pizza');
   cy.get('[data-gcm-morning-row="mat-qa"]').should('be.visible');
   cy.get('[data-gcm-clear-product-search]').click();
   cy.get('[data-gcm-morning-row="emp-0"]').should('be.visible');
   cy.get('[data-gcm-section="SALSAS"]').should('be.visible');
   cy.window().then(win=>expect(win.qaCalls).to.deep.equal(['gestlok_'+local+'_conteo_state']));
  });
 }

 for(const [local,width] of [['munro',375],['torcuato',420],['munro',768],['torcuato',1280],['torcuato',320]]){
  it(local+' · '+width+'px: plegado, scroll, fechas alineadas y reapertura sin guardar datos',()=>{
   entrar(local,width);
   const mobile=width<=640;
   if(mobile){
    cy.get('.gcm-category-nav').should('not.be.visible');
    cy.get('.gcm-count-main').should($main=>{
     const layout=$main[0].closest('.gcm-count-layout');
     expect(box($main).width).to.be.closeTo(layout.getBoundingClientRect().width,2);
    });
    cy.get('.gcm-mode-nav [data-gcm-category-toggle]').should('have.attr','aria-expanded','false').click();
    cy.get('.gcm-category-nav').should('be.visible').and('have.css','position','fixed');
   }
   if(!mobile){
    cy.scrollTo(0,850,{duration:0});
    cy.get('.gcm-category-nav').should($nav=>{
     const r=box($nav),doc=$nav[0].ownerDocument;
     expect(r.top).to.be.within(65,200);
     const close=$nav[0].querySelector('[data-gcm-category-close]').getBoundingClientRect();
     expect(doc.elementFromPoint(close.left+close.width/2,close.top+close.height/2).closest('[data-gcm-category-close]')).not.to.eq(null);
    });
   }
   cy.get('[data-gcm-category-close]').click();
   cy.get('.gcm-count-screen').should('have.class','is-category-nav-collapsed');
   cy.scrollTo(0,1150,{duration:0});
   // Los guardados/refresh vuelven a crear el HTML. No deben perder el acceso.
   cy.window().then(win=>{
    win.qaRender();
    // Antes del próximo animation frame, el HTML nuevo ya debe ubicar las
    // pestañas y las fechas juntas, sin dejar que el botón quede fuera de pantalla.
    const doc=win.document,nav=doc.querySelector('.gcm-mode-nav').getBoundingClientRect();
    const ruler=doc.querySelector('.gcm-expiry-ruler').getBoundingClientRect();
    expect(nav.top).to.be.within(65,80);
    expect(ruler.top-nav.bottom).to.be.within(-2,5);
   });
   cy.get('.gcm-mode-nav [data-gcm-category-toggle]').should('be.visible').then($toggle=>{
    expect($toggle.attr('aria-expanded')).to.eq('false');
    const doc=$toggle[0].ownerDocument,nav=doc.querySelector('.gcm-mode-nav').getBoundingClientRect();
    const ruler=doc.querySelector('.gcm-expiry-ruler').getBoundingClientRect(),r=box($toggle);
    expect(r.top).to.be.at.least(nav.top);
    expect(ruler.top-nav.bottom).to.be.within(-2,5);
    expect(r.bottom).to.be.at.most(nav.bottom);
    expect(r.right).to.be.at.most(nav.right);
    expect(r.height).to.be.at.least(44);
    expect(doc.elementFromPoint(r.left+10,r.top+10).closest('[data-gcm-category-toggle]')).to.eq($toggle[0]);
   });
   cy.get('.gcm-sheet-scroll').first().scrollTo(320,0,{duration:0,ensureScrollable:false});
   cy.get('.gcm-expiry-ruler-scroll').should($ruler=>{
    const r=$ruler[0],doc=r.ownerDocument,table=doc.querySelector('.gcm-sheet-scroll');
    expect(r.scrollLeft).to.be.closeTo(table.scrollLeft,2);
    expect(doc.querySelector('.gcm-expiry-ruler-product').getBoundingClientRect().left).to.be.closeTo(r.getBoundingClientRect().left,2);
   });
   // El acceso permanece en Conteo/Historial incluso al llegar a una sección posterior a la tabla.
   cy.window().then(win=>{const panel=win.document.createElement('div');panel.style.height='1200px';panel.textContent='Comparación de prueba';win.document.querySelector('.gcm-count-screen').append(panel);});
   cy.window().then(win=>{const layout=win.document.querySelector('.gcm-count-layout');win.scrollTo(0,layout.getBoundingClientRect().bottom+win.scrollY+120);});
   cy.get('.gcm-mode-nav [data-gcm-category-toggle]').should($toggle=>{
    const r=box($toggle),doc=$toggle[0].ownerDocument;
    expect(r.top).to.be.greaterThan(0);
    expect(r.bottom).to.be.lessThan(250);
    expect(doc.elementFromPoint(r.left+r.width/2,r.top+r.height/2).closest('[data-gcm-category-toggle]')).to.eq($toggle[0]);
   });
   let before;
   cy.window().then(win=>{before=win.scrollY;});
   cy.get('[data-gcm-category-toggle]').click();
   cy.get('.gcm-category-nav').should('be.visible').then($nav=>{expect(box($nav).bottom).to.be.greaterThan(134);expect(box($nav).top).to.be.lessThan(788);});
   cy.window().then(win=>expect(win.scrollY).to.be.at.least(before-200));
   cy.get('[data-gcm-nav-section="SALSAS"]').click();
   if(mobile){cy.get('.gcm-category-nav').should('not.be.visible');cy.get('[data-gcm-category-toggle]').should('have.attr','aria-expanded','false');}
   cy.get('[data-gcm-section="SALSAS"]').should($s=>{
    expect($s[0].hasAttribute('open')).to.eq(true);
    const bottom=$s[0].ownerDocument.querySelector('.gcm-expiry-ruler').getBoundingClientRect().bottom;
    expect(box($s).top).to.be.at.least(bottom-2);
   });
   cy.window().then(win=>expect(win.qaCalls).to.deep.equal(['gestlok_'+local+'_conteo_state']));
   cy.document().then(doc=>expect(doc.documentElement.scrollWidth).to.be.at.most(width+1));
  });
 }
 for(const [local,width] of [['munro',768],['torcuato',1280]]){
  it(local+': la categoría de latas coincide con la visible al navegar y redibujar',()=>{
   entrar(local,width);
   const active='.gcm-category-nav [aria-current="true"]';
   cy.get('[data-gcm-nav-section="GASEOSAS 1,75 L"]').click();
   cy.get(active).should('have.attr','data-gcm-nav-section','GASEOSAS 1,75 L');
   cy.get('[data-gcm-nav-section="GASEOSAS 354 CC"]').click();
   cy.get('[data-gcm-section="GASEOSAS 354 CC"]').should($section=>{
    const r=box($section),ruler=$section[0].ownerDocument.querySelector('.gcm-expiry-ruler').getBoundingClientRect();
    expect(r.top).to.be.within(ruler.bottom-2,ruler.bottom+100);
   });
   cy.get(active).should('have.attr','data-gcm-nav-section','GASEOSAS 354 CC');
   cy.window().then(win=>win.qaRender());
   cy.get(active).should('have.attr','data-gcm-nav-section','GASEOSAS 354 CC');
   cy.get('[data-gcm-nav-section="GASEOSAS 1,75 L"]').click();
   cy.get(active).should('have.attr','data-gcm-nav-section','GASEOSAS 1,75 L');
   cy.window().then(win=>expect(win.qaCalls).to.deep.equal(['gestlok_'+local+'_conteo_state']));
  });
 }

 for(const local of ['munro','torcuato']){
  it(local+': sumar y restar preserva el foco del teclado, y guarda cada cantidad una sola vez',()=>{
   entrar(local,390);
   const campo='[data-gcm-suelta="emp-0"][data-idx="1"]';
   const mas='[data-gcm-suelta-plus="emp-0"][data-idx="1"]';
   const menos='[data-gcm-suelta-minus="emp-0"][data-idx="1"]';
   cy.get(campo).focus().type('5');
   cy.get(mas).then($button=>{
    const win=$button[0].ownerDocument.defaultView;
    const down=new win.PointerEvent('pointerdown',{button:0,isPrimary:true,pointerType:'touch',bubbles:true,cancelable:true});
    expect($button[0].dispatchEvent(down)).to.equal(false);
    expect(down.defaultPrevented).to.equal(true);
   }).click({force:true});
   cy.get(campo).should('have.value','6').and('be.focused');
   cy.get(menos).click({force:true});
   cy.get(campo).should('have.value','5').and('be.focused');
   cy.get('[data-gcm-plus="emp-0"][data-idx="1"]').click({force:true});
   cy.get(campo).should('have.value','5').and('be.focused');
   cy.get('[data-gcm-minus="emp-0"][data-idx="1"]').click({force:true});
   cy.get(campo).should('have.value','5').and('be.focused');
   cy.get(campo).closest('td').find('.gcm-cell-save').should('contain.text','Guardado');
   cy.window().then(win=>expect(win.qaCalls.filter(x=>x==='gestlok_'+local+'_conteo_set_cell')).to.have.length(5));
  });
  it(local+': toque sin click de compatibilidad completa el + y − con teclado abierto',()=>{
   entrar(local,390);
   const campo='[data-gcm-suelta="emp-0"][data-idx="1"]';
   const mas='[data-gcm-suelta-plus="emp-0"][data-idx="1"]';
   const menos='[data-gcm-suelta-minus="emp-0"][data-idx="1"]';
   cy.get(campo).focus().type('5');
   // Aproximar el alto visible con el teclado y usar coordenadas reales del botón.
   cy.viewport(390,530);
   let lastScrollY;
   function tocar(selector,drag=false){
    cy.get(selector).then($button=>{
     const button=$button[0],doc=button.ownerDocument,win=doc.defaultView;
     button.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'});
     const rect=button.getBoundingClientRect(),x=rect.left+rect.width/2,y=rect.top+rect.height/2;
     expect(doc.elementFromPoint(x,y).closest('button')).to.eq(button);
     lastScrollY=win.scrollY;
     const send=(type,dy=0)=>button.dispatchEvent(new win.PointerEvent(type,{bubbles:true,cancelable:true,pointerId:42,pointerType:'touch',isPrimary:true,button:0,clientX:x,clientY:y+dy}));
     expect(send('pointerdown')).to.equal(false);
     if(drag)send('pointermove',30);
     send('pointerup',drag?30:0);
     // Intencional: ningún .click() artificial de Cypress después del gesto.
    });
   }
   tocar(mas);cy.get(campo).should('have.value','6').and('be.focused');
   tocar(menos);cy.get(campo).should('have.value','5').and('be.focused');
   tocar(mas,true);cy.get(campo).should('have.value','5').and('be.focused');
   cy.get(campo).closest('td').find('.gcm-cell-save').should('contain.text','Guardado');
   // El teclado sigue inicialmente en emp-0, que queda fuera de pantalla.
   // Al tocar otro producto, el foco se traslada a esa casilla y no salta atrás.
   const otro='[data-gcm-suelta="emp-8"][data-idx="1"]';
   tocar('[data-gcm-suelta-plus="emp-8"][data-idx="1"]');
   cy.get(otro).should('have.value','1').and('be.focused');
   cy.get(campo).should('have.value','5');
   // Esperar confirmación del guardado asíncrono de la nueva casilla, no solo su valor optimista.
   cy.get(otro).closest('td').find('.gcm-cell-save').should('contain.text','Guardado');
   cy.window().should(win=>{
    expect(win.scrollY).to.be.closeTo(lastScrollY,3);
    expect(win.qaCalls.filter(x=>x==='gestlok_'+local+'_conteo_set_cell')).to.have.length(4);
   });
  });
 }

});

