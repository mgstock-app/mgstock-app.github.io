import test from'node:test';import assert from'node:assert/strict';
class E{constructor(tag){this.tagName=tag;this.children=[];this.textContent='';this.handlers={};this.className='';this.classList={toggle:(k,on)=>{const a=new Set(this.className.split(' '));on?a.add(k):a.delete(k);this.className=[...a].join(' ')},add:k=>this.classList.toggle(k,true),remove:k=>this.classList.toggle(k,false)}}set textContent(value){this._textContent=String(value);this.children=[]}get textContent(){return this._textContent||''}append(...children){this.children.push(...children)}replaceChildren(...children){this.children=[...children]}setAttribute(k,v){this[k]=v}removeAttribute(k){delete this[k]}addEventListener(e,f){this.handlers[e]=f}showModal(){this.open=true}close(){this.open=false}remove(){}get text(){return this.textContent+this.children.map(c=>c.text??'').join('')}}
const t=x=>new E(x),id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');const settle=()=>new Promise(r=>setImmediate(r));function find(e,p){if(p(e))return e;for(const c of e.children){const o=find(c,p);if(o)return o}return null}
function install(enabled,{menu=false,nivel='gestionar',failInbox=false,multi=true,admin=false,requested=null,activo=true,pcFixture=false,simple=false,offerUrl=null,autoStart=false,centralAvailable=false,centralPrepared=false,pcPrepared=false,organized=false,qrFailOnce=false,qrState="pendiente"}={}){const root=t('div'),calls=[],params=[],events={};globalThis.Node=E;globalThis.document={getElementById:()=>root,createElement:t,createTextNode:s=>Object.assign(t('#text'),{textContent:s}),addEventListener:(k,v)=>events[k]=v,hidden:false,body:t('body')};globalThis.location={href:offerUrl||'https://fixture.invalid/wai'+(requested?'?local='+requested:''),reload(){}};globalThis.history={pushState(){},replaceState(_s,_t,url){location.href=url;}};globalThis.window={GESTLOK_CHAT_CONFIG:{waiComercial:enabled,waiComercialOrganizacion:organized,waiComercialVinculoSimple:simple,waiComercialAutoArranque:autoStart,waiComercialMenuWhatsapp:menu,url:'https://fixture.invalid',key:'fake'},addEventListener:(k,v)=>events[k]=v,removeEventListener:(k,v)=>{if(events[k]===v)delete events[k]},supabase:{createClient:()=>{calls.push('createClient');return{auth:{getUser:async()=>({data:{user:{id:'fixture'}}}),getSession:async()=>({data:{session:{access_token:'fixture-jwt'}}}),signOut:async()=>{}},rpc:async(name,args)=>{calls.push(name);params.push({name,args});if(name.endsWith('locales'))return{data:{administradora:admin,autogestion:autoStart,locales:[{id:id(1),slug:'local-demo',nombre:'Local demostración',nivel,activo,preparado:centralPrepared||!pcFixture,equipo:pcFixture?null:id(3),central_disponible:centralAvailable,central_preparado:centralPrepared,pc_preparado:pcPrepared,pc_equipo:pcPrepared?id(7):null},...(multi?[{id:id(2),slug:'local-dos',nombre:'Segundo local',nivel,activo:false,preparado:true,equipo:id(4)}]:[])]}};if(name.endsWith('whatsapp_excluidos'))return{data:{numeros:[{numero:'+12025550199',nombre:'Fixture'}],cambio:false}};if(name.endsWith('pc_registrar_local'))return{data:{registrado:true,sucursal:args.p_sucursal,equipo:args.p_equipo,instancia:args.p_instancia,linea:id(101),number:'12025550100'}};if(name.endsWith('central_qr_pedir'))return{data:{sucursal:args.p_sucursal,equipo:id(3),instancia:id(4),orden:id(19),vence_ms:Date.now()+240000}};if(name.endsWith('central_encender'))return{data:true};if(name.endsWith('qr_pedir')||name.endsWith('pc_arranque_pedir'))return{data:{orden:id(19),vence_ms:Date.now()+240000}};if(name.endsWith('qr_estado')){if(qrFailOnce&&!args.p_cancelar){qrFailOnce=false;return{error:{code:'fixture-network'}};}return{data:{estado:args.p_cancelar?'cancelado':qrState}};}if(name.endsWith('bandeja_organizada'))return{data:{pausado:!activo,senal:activo,archivo:false,marca:'a'.repeat(64),chats:[]}};if(name.endsWith('bandeja')&&failInbox)return{error:{code:'25006'}};if(name.endsWith('bandeja'))return{data:{senal:true,marca:'a'.repeat(64),chats:[{clave:'12025550199',telefono:'12025550199',pendiente:false}]}};if(name.endsWith('menu_whatsapp_config'))return{data:{activa:args.p_activa??false}};if(name.endsWith('enviar_texto')){const old=window.jobs?.get(args.p_evento);if(!window.jobs)window.jobs=new Map();if(!old)window.jobs.set(args.p_evento,args);if(window.loseNext){window.loseNext=false;return {error:{code:'fixture-lost'}};}return {data:{ok:true,clave:'AR:1100000000',duplicado:!!old}};}if(name.endsWith('hilo'))return{data:{mensajes:[{direccion:'entrada',texto:'Hola',estado:'recibido'}],publicidad_consentida:false}};return{data:{ok:true}}}}}}};return{root,calls,params,events,body:document.body}}
const button=(r,t)=>find(r,e=>e.tagName==='button'&&e.text===t);
test('actual page is visibly paused without initializing Supabase, enabled scoped list then current chat/buttons without old RPC',async()=>{const off=install(false);await import('./comercial.mjs?off');await settle();assert.match(off.root.text,/Servicio de WhatsApp pausado/);assert.deepEqual(off.calls,[]);const f=install(true);await import('./comercial.mjs?on');await settle();const open=button(f.root,'Abrir local');assert.ok(open);await open.handlers.click();await settle();assert.match(f.root.text,/señal comprobada/);const chat=find(f.root,e=>e.className?.split(' ').includes('chat-row'));assert.ok(chat);chat.handlers.click();await settle();assert.match(f.root.text,/Aviso Retira/);assert.match(f.root.text,/Atención humana/);assert.ok(button(f.root,'Publicidad').disabled);assert.equal(button(f.root,'Enviar').disabled,true);const composer=find(f.root,e=>e.tagName==='textarea'&&e['aria-label']==='Escribí un mensaje');assert.ok(composer);composer.value='Borrador ficticio';composer.handlers.input();assert.equal(button(f.root,'Enviar').disabled,false);assert.deepEqual(f.calls,['createClient','gestlok_chat_wai_v2_locales','gestlok_chat_wai_v2_bandeja','gestlok_chat_wai_v2_hilo']);f.events.pagehide();});

test('menu setting is feature gated and scoped, only one read on opening settings and one write to save',async()=>{const off=install(true,{nivel:'configurar'});await import('./comercial.mjs?menuoff');await settle();await button(off.root,'Abrir local').handlers.click();await settle();await button(off.root,'⚙ Ajustes').handlers.click();await settle();assert(!button(off.body,'Guardar atención por WhatsApp'));assert(!off.calls.includes('gestlok_chat_wai_v2_menu_whatsapp_config'));off.events.pagehide();
 const f=install(true,{menu:true,nivel:'configurar'});await import('./comercial.mjs?menuon');await settle();await button(f.root,'Abrir local').handlers.click();await settle();assert(!f.calls.includes('gestlok_chat_wai_v2_menu_whatsapp_config'));await button(f.root,'⚙ Ajustes').handlers.click();await settle();assert(!f.calls.includes('gestlok_chat_wai_v2_menu_whatsapp_config'));await button(f.body,'Atención por WhatsApp').handlers.click();await settle();const save=button(f.body,'Guardar atención por WhatsApp');assert.ok(save);const label=find(f.body,e=>e.tagName==='label'&&e.text.includes('Carta y promociones dentro de WhatsApp'));assert.ok(label);const check=find(label,e=>e.tagName==='input');assert.ok(check);check.checked=true;await save.handlers.click();await settle();assert.deepEqual(f.params.filter(x=>x.name==='gestlok_chat_wai_v2_menu_whatsapp_config').map(x=>x.args),[{p_sucursal:id(1)},{p_sucursal:id(1),p_activa:true}]);assert(!f.calls.some(n=>/activar|encender|control_lote/.test(n)));f.events.pagehide();});

test('panel read error cannot display false offline claim or permit sends, no retry burst',async()=>{const f=install(true,{failInbox:true});await import('./comercial.mjs?readfail');await settle();await button(f.root,'Abrir local').handlers.click();await settle();assert.match(f.root.text,/Estado sin verificar/);assert.equal(button(f.root,'Enviar').disabled,true);assert.equal(f.calls.filter(x=>x==='gestlok_chat_wai_v2_bandeja').length,1);await button(f.root,'Actualizar').handlers.click();await settle();assert.equal(f.calls.filter(x=>x==='gestlok_chat_wai_v2_bandeja').length,2);f.events.pagehide();});

test('single-store operator enters original WAI shell directly, no admin installer or chooser, zero inbox when off',async()=>{const f=install(true,{multi:false,activo:false,requested:'local-demo'});await import('./comercial.mjs?singlelocal');await settle();assert.ok(find(f.root,e=>e.className?.split(' ').includes('shell')));assert.ok(find(f.root,e=>e.className?.split(' ').includes('topbar')));assert.ok(find(f.root,e=>e.className?.split(' ').includes('workspace')));assert.ok(find(f.root,e=>e.className?.split(' ').includes('inbox')));assert.ok(find(f.root,e=>e.className?.split(' ').includes('chat')));assert(!button(f.root,'Mis locales'));assert(!button(f.root,'Abrir local'));assert(!f.root.text.includes('Descargar instalador'));assert.match(f.root.text,/Vinculado, apagado/);assert.deepEqual(f.calls,['createClient','gestlok_chat_wai_v2_locales']);f.events.pagehide();});
test('multi-store users only see authorized choices; admin installer is not present for managers',async()=>{const f=install(true,{multi:true});await import('./comercial.mjs?multilocal');await settle();assert(button(f.root,'Abrir local'));assert(!f.root.text.includes('Descargar instalador'));assert(f.root.text.includes('Segundo local'));f.events.pagehide();const admin=install(true,{multi:false,admin:true});await import('./comercial.mjs?adminlocal');await settle();assert(admin.root.text.includes('Descargar instalador Windows'));assert.equal(find(admin.root,e=>e.tagName==='a'&&e.text==='Descargar instalador Windows').href,'https://github.com/mgstock-app/mgstock-app.github.io/releases/download/wai-v2-comercial-polls-2f033c9672c7/GESTLOK-WAI-V2-COMERCIAL.exe');assert(button(admin.root,'Abrir local'));admin.events.pagehide();});

test('local manager synchronization opens with zero RPC and only explicit scoped status refresh',async()=>{const f=install(true,{multi:false,activo:false,nivel:'configurar'});await import('./comercial.mjs?sync');await settle();assert(button(f.root,'Sincronización'));await button(f.root,'Sincronización').handlers.click();assert.deepEqual(f.calls,['createClient','gestlok_chat_wai_v2_locales']);assert.match(f.body.text,/Sin registrar/);assert.equal(find(f.body,e=>e.tagName==='a'&&e.text==='Descargar instalador Windows').href,'https://github.com/mgstock-app/mgstock-app.github.io/releases/download/wai-v2-comercial-polls-2f033c9672c7/GESTLOK-WAI-V2-COMERCIAL.exe');await button(f.body,'Actualizar estado').handlers.click();assert.deepEqual(f.params.at(-1),{name:'gestlok_chat_wai_v2_locales',args:{p_slug:'local-demo'}});assert(!f.body.text.includes('Registrar central'));assert(button(f.body,'Registrar y autorizar PC'));assert(!f.body.text.includes('solicitá autorización a la administradora'));f.events.pagehide();});
test('operational settings are capability gated; no read at dialog opening',async()=>{for(const nivel of ['gestionar','configurar']){const f=install(true,{multi:false,activo:false,nivel});await import('./comercial.mjs?settings-'+nivel);await settle();await button(f.root,'⚙ Ajustes').handlers.click();assert.deepEqual(f.calls,['createClient','gestlok_chat_wai_v2_locales']);assert(button(f.body,'Publicidad'));assert(button(f.body,'Canal de WhatsApp'));assert.equal(!!button(f.body,'Enlace y mensaje de pedido'),nivel==='configurar');assert(!button(f.body,'Configuración administrativa de bot'));f.events.pagehide();}});


test('configuring manager can register and authorize own PC without a central or extra background calls',async()=>{const f=install(true,{multi:false,activo:false,nivel:'configurar',pcFixture:true});const prev=globalThis.fetch,oldConfirm=globalThis.confirm;let requests=[];globalThis.confirm=()=>true;globalThis.fetch=async(url,options)=>{const payload=JSON.parse(options.body);requests.push({url,payload});return{ok:true,json:async()=>({...payload,ticket:'fixture-ticket',expires:Date.now()+10000,publicKey:'fixture-public'})}};try{
 await import('./comercial.mjs?pc-autonomy');await settle();await button(f.root,'📱 Vincular').handlers.click();assert.deepEqual(f.calls,['createClient','gestlok_chat_wai_v2_locales']);assert(button(f.body,'Registrar y autorizar PC'));assert(!button(f.body,'Vincular respaldo central (opcional)'));
 await button(f.body,'Registrar y autorizar PC').handlers.click();const seed=find(f.body,e=>e.placeholder==='Código público de la PC (JSON)');seed.value=JSON.stringify({equipo:id(8),instancia:id(9),hash:'a'.repeat(64)});await button(f.body,'Registrar y obtener autorización').handlers.click();await settle();
 assert.deepEqual(f.params.at(-1),{name:'gestlok_chat_wai_v2_pc_registrar_local',args:{p_sucursal:id(1),p_equipo:id(8),p_instancia:id(9),p_hash:'a'.repeat(64),p_confirma:true}});
 assert.deepEqual(requests,[{url:'https://fixture.invalid/functions/v1/gestlok-wai-v2-admin',payload:{modo:'pc-local',sucursal:id(1),equipo:id(8),instancia:id(9),hash:'a'.repeat(64)}}]);assert.match(f.body.text,/Autorizar PC/);assert(!f.calls.some(n=>/central|activar|qr_pedir/.test(n)));f.events.pagehide();
 }finally{globalThis.fetch=prev;globalThis.confirm=oldConfirm;}
});


test('direct exclusions shortcut reads the selected local only when clicked, and not for read-only',async()=>{for(const nivel of ['gestionar','configurar','ver']){const f=install(true,{multi:false,activo:false,nivel});await import('./comercial.mjs?excluidos-'+nivel);await settle();const shortcut=button(f.root,'Números excluidos');assert.deepEqual(f.calls,['createClient','gestlok_chat_wai_v2_locales']);if(nivel==='ver'){assert.equal(shortcut,null);}else{assert(shortcut);await shortcut.handlers.click();await settle();assert.deepEqual(f.params.at(-1),{name:'gestlok_chat_panel_whatsapp_excluidos',args:{p_sucursal:id(1),p_accion:'ver'}});assert.match(f.body.text,/Lista de números excluidos/);assert.match(f.body.text,/1 número excluido/);assert.match(f.body.text,/Fixture/);assert.equal(f.calls.length,3);}f.events.pagehide();}});


test('one click Vincular automatically authorizes PC and begins the QR without manual code',async()=>{
 const {preparePcLink,parsePcProtocol,consumePcLink}=await import('../../../../tools/wai-connector/v2-pc-enlace.mjs');
 const {mkdtemp,rm}=await import('node:fs/promises');const {tmpdir}=await import('node:os');const {join}=await import('node:path');const root=await mkdtemp(join(tmpdir(),'wai-simple-ui-'));const identity={equipo:id(77),instancia:id(78),hash:'c'.repeat(64)};
 const prev=globalThis.fetch;try{
 const offerUrl=await preparePcLink({root,identity,local:'local-demo'});
 const f=install(true,{multi:false,nivel:'configurar',activo:false,pcFixture:true,simple:true});
 const requests=[];let handoff;
 globalThis.fetch=async(url,options)=>{
  requests.push(url);
  if(url.includes('/status?'))return{ok:true,json:async()=>({version:1,setupUrl:offerUrl})};
  if(url.endsWith('/pair')){const {enlace}=JSON.parse(options.body);handoff=await consumePcLink({root,payload:parsePcProtocol(enlace).payload,identity});return{status:202,json:async()=>({ok:true})};}
  const payload=JSON.parse(options.body);return{ok:true,json:async()=>({...payload,ticket:'fixture-ticket',expires:Date.now()+300000,publicKey:'fixture-public-key'})};
 };
 await import('./comercial.mjs?enlace-one-click');await settle();assert.deepEqual(f.calls,['createClient','gestlok_chat_wai_v2_locales']);assert.deepEqual(requests,[]);
 await button(f.root,'📱 Vincular').handlers.click();await settle();
 assert.deepEqual(f.calls,['createClient','gestlok_chat_wai_v2_locales','gestlok_chat_wai_v2_pc_registrar_local','gestlok_chat_wai_v2_qr_pedir','gestlok_chat_wai_v2_qr_estado']);
 assert.deepEqual(requests,['http://127.0.0.1:17485/status?local=local-demo','https://fixture.invalid/functions/v1/gestlok-wai-v2-admin','http://127.0.0.1:17485/pair']);
 assert.equal(handoff.authorization.sucursal,id(1));assert.equal(handoff.orden,id(19));assert.equal(handoff.authorization.ticket,'fixture-ticket');assert(!button(f.body,'Vincular este local'));assert(!button(f.body,'Copiar autorización'));
 f.events.pagehide();await settle();assert.equal(f.params.at(-1).args.p_cancelar,true);
 }finally{globalThis.fetch=prev;await rm(root,{recursive:true,force:true});}
});

test('QR auto-start is an encrypted explicit local intent, not a background activation',async()=>{
 const {preparePcLink,parsePcProtocol,consumePcLink}=await import('../../../../tools/wai-connector/v2-pc-enlace.mjs');
 const {mkdtemp,rm}=await import('node:fs/promises');const {tmpdir}=await import('node:os');const {join}=await import('node:path');const root=await mkdtemp(join(tmpdir(),'wai-simple-ui-'));const identity={equipo:id(77),instancia:id(78),hash:'c'.repeat(64)};
 const prev=globalThis.fetch;try{
 const offerUrl=await preparePcLink({root,identity,local:'local-demo'});
 const f=install(true,{multi:false,nivel:'configurar',activo:false,pcFixture:true,simple:true,autoStart:true});
 const requests=[];let handoff;
 globalThis.fetch=async(url,options)=>{
  requests.push(url);
  if(url.includes('/status?'))return{ok:true,json:async()=>({version:1,setupUrl:offerUrl})};
  if(url.endsWith('/pair')){const {enlace}=JSON.parse(options.body);handoff=await consumePcLink({root,payload:parsePcProtocol(enlace).payload,identity});return{status:202,json:async()=>({ok:true})};}
  const payload=JSON.parse(options.body);return{ok:true,json:async()=>({...payload,ticket:'fixture-ticket',expires:Date.now()+300000,publicKey:'fixture-public-key'})};
 };
 await import('./comercial.mjs?enlace-auto-start');await settle();assert.deepEqual(f.calls,['createClient','gestlok_chat_wai_v2_locales']);assert.deepEqual(requests,[]);
 await button(f.root,'📱 Vincular').handlers.click();await settle();
 assert.deepEqual(f.calls,['createClient','gestlok_chat_wai_v2_locales','gestlok_chat_wai_v2_pc_registrar_local','gestlok_chat_wai_v2_pc_arranque_pedir','gestlok_chat_wai_v2_qr_estado']);
 assert.deepEqual(requests,['http://127.0.0.1:17485/status?local=local-demo','https://fixture.invalid/functions/v1/gestlok-wai-v2-admin','http://127.0.0.1:17485/pair']);
 assert.equal(handoff.authorization.sucursal,id(1));assert.equal(handoff.orden,id(19));assert.equal(handoff.modo,'qr-auto');assert.equal(handoff.authorization.ticket,'fixture-ticket');assert(!button(f.body,'Vincular este local'));assert(!button(f.body,'Copiar autorización'));
 f.events.pagehide();await settle();assert.equal(f.params.at(-1).args.p_cancelar,true);
 }finally{globalThis.fetch=prev;await rm(root,{recursive:true,force:true});}
});

 test('first setup shows a direct download for the same single verified Windows installer without any RPC',async()=>{const f=install(true,{multi:false,nivel:'configurar',activo:false,pcFixture:true,simple:true});await import('./comercial.mjs?installer-single');await settle();const a=find(f.root,e=>e.tagName==='a'&&e.text==='⬇ Instalar WAI en PC');assert.equal(a?.href,'https://github.com/mgstock-app/mgstock-app.github.io/releases/download/wai-v2-comercial-polls-2f033c9672c7/GESTLOK-WAI-V2-COMERCIAL.exe');assert.deepEqual(f.calls,['createClient','gestlok_chat_wai_v2_locales']);f.events.pagehide();});

test('central available: single click from the portal asks for QR, no PC code, no installer or localhost call',async()=>{
 const f=install(true,{multi:false,nivel:'configurar',activo:false,pcFixture:true,simple:true,autoStart:true,centralAvailable:true}),prev=globalThis.fetch;let external=0;globalThis.fetch=async()=>{external++;throw Error('unexpected PC request');};
 try{await import('./comercial.mjs?central-direct');await settle();assert.deepEqual(f.calls,['createClient','gestlok_chat_wai_v2_locales']);
 await button(f.root,'📱 Vincular').handlers.click();await settle();assert.equal(external,0);assert.equal(f.calls[2],'gestlok_chat_wai_v2_central_qr_pedir');assert.equal(f.params[1].args.p_sucursal,id(1));assert.equal(f.params[1].args.p_confirma,true);assert(!f.body.text.includes('identificador'));assert(!f.body.text.includes('Copiar autorización'));
 f.events.pagehide();await settle();assert.equal(f.params.at(-1).args.p_cancelar,true);
 }finally{globalThis.fetch=prev;}
});
test('normal synchronization hides the old paste-code flow and preserves optional download',async()=>{
 const f=install(true,{multi:false,nivel:'configurar',activo:false,pcFixture:true,simple:true,autoStart:true,centralAvailable:true});await import('./comercial.mjs?sync-central');await settle();
 await button(f.root,'Sincronización').handlers.click();assert(button(f.body,'Vincular WhatsApp'));assert(!button(f.body,'Registrar y autorizar PC'));assert(!button(f.body,'Vincular WhatsApp desde esta PC'));assert(!f.body.text.includes('Opciones avanzadas'));assert(f.body.text.includes('respaldo opcional'));
 assert.deepEqual(f.calls,['createClient','gestlok_chat_wai_v2_locales']);f.events.pagehide();
});
test('paired central can be turned on without a new QR or PC install',async()=>{
 const f=install(true,{multi:false,nivel:'configurar',activo:false,pcFixture:true,simple:true,autoStart:true,centralAvailable:true,centralPrepared:true});await import('./comercial.mjs?resume-central');await settle();await button(f.root,'▶ Encender bot').handlers.click();await settle();assert.equal(f.calls[2],'gestlok_chat_wai_v2_central_encender');assert.equal(f.params[1].args.p_sucursal,id(1));f.events.pagehide();
});

test('paired PC preferred; if unavailable before any authorization, use its linked central once',async()=>{
 const f=install(true,{multi:false,nivel:'configurar',activo:false,pcFixture:true,pcPrepared:true,simple:true,autoStart:true,centralAvailable:true,centralPrepared:true}),prev=globalThis.fetch;let offers=0;globalThis.fetch=async()=>{offers++;throw Error('PC off');};
 try{await import('./comercial.mjs?resume-fallback');await settle();await button(f.root,'▶ Encender bot').handlers.click();await settle();assert.equal(offers,1);assert.equal(f.calls[2],'gestlok_chat_wai_v2_central_encender');assert(!f.calls.includes('gestlok_chat_wai_v2_pc_registrar_local'));f.events.pagehide();}finally{globalThis.fetch=prev;}
});

test('Nuevo chat validates before RPC and lost confirmation retries exact same job',async()=>{
 const f=install(true,{multi:false,activo:true}),oldConfirm=globalThis.confirm;
 globalThis.confirm=()=>true;window.loseNext=true;
 try{
 await import('./comercial.mjs?newchat-uncertain');await settle();
 await button(f.root,'+ Nuevo chat').handlers.click();
 const d=find(f.body,e=>e.tagName==='dialog'),n=find(d,e=>e.placeholder==='Número internacional +54…'),t=find(d,e=>e.placeholder==='Mensaje'),cons=find(d,e=>e.type==='checkbox'),send=button(d,'Enviar');
 assert.ok(d.open);n.value='invalid';t.value='Fixture';cons.checked=true;await send.handlers.click();
 assert.equal(f.calls.filter(x=>x.endsWith('enviar_texto')).length,0);
 n.value='+1 (202) 555-0199';cons.checked=false;await send.handlers.click();assert.equal(f.calls.filter(x=>x.endsWith('enviar_texto')).length,0);
 cons.checked=true;await send.handlers.click();assert.equal(send.textContent,'Reintentar mismo mensaje');assert.equal(n.disabled,true);assert.equal(window.jobs.size,1);
 await send.handlers.click();assert.equal(window.jobs.size,1);
 const sends=f.params.filter(x=>x.name.endsWith('enviar_texto'));assert.equal(sends.length,2);assert.deepEqual(sends[0].args,sends[1].args);assert.equal(sends[0].args.p_numero,'+12025550199');assert.equal(sends[0].args.p_sucursal,id(1));assert.equal(d.open,false);
 }finally{f.events.pagehide();globalThis.confirm=oldConfirm;}
});

test('unlinked paused organized inbox never claims linked; manual refresh reloads exact store once',async()=>{
 const f=install(true,{multi:false,nivel:'configurar',activo:false,pcFixture:true,organized:true,simple:true,autoStart:true,centralAvailable:true});
 await import('./comercial.mjs?unlinked-paused');await settle();
 assert.match(f.root.text,/Sin vincular/);assert(!f.root.text.includes('Vinculado, apagado'));assert(button(f.root,'📱 Vincular'));
 assert.equal(f.calls.filter(n=>n.endsWith('bandeja_organizada')).length,1);
 await button(f.root,'Actualizar').handlers.click();await settle();
 assert.deepEqual(f.params.filter(x=>x.name.endsWith('locales')).at(-1).args,{p_slug:'local-demo'});
 assert.match(f.root.text,/Sin vincular/);assert(!f.calls.some(n=>/qr_pedir|encender|activar/.test(n)));f.events.pagehide();
});
test('temporary QR read error permits explicit same-order retry without cancel or new request',async()=>{
 const f=install(true,{multi:false,nivel:'configurar',activo:false,pcFixture:true,simple:true,autoStart:true,centralAvailable:true,qrFailOnce:true,qrState:'cancelado'});
 try{
 await import('./comercial.mjs?qr-retry');await settle();await button(f.root,'📱 Vincular').handlers.click();await settle();
 const retry=button(f.body,'Consultar el mismo QR');assert.equal(retry.hidden,false);assert.match(f.body.text,/La solicitud sigue vigente/);
 const before=f.params.filter(x=>x.name.endsWith('qr_estado'));assert.equal(before.length,1);assert.equal(before[0].args.p_cancelar,undefined);
 retry.handlers.click();await settle();assert.equal(f.params.filter(x=>x.name.endsWith('central_qr_pedir')).length,1);
 const attempts=f.params.filter(x=>x.name.endsWith('qr_estado'));assert.equal(attempts.length,2);assert.deepEqual(attempts[0].args,attempts[1].args);
 assert.match(f.root.text,/WhatsApp no confirmó la vinculación/);assert.match(f.root.text,/Sin vincular/);
 }finally{f.events.pagehide();}
});
