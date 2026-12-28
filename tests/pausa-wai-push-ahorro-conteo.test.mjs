import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {readFileSync} from "node:fs";
const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
const auth=read("public/stock/auth.js");
const begin=auth.indexOf("  const pendingCollections = new Map();");
const end=auth.indexOf("  const db = Object.freeze({",begin);

test("Conteo: el tablero consulta una fila y el historial sigue completo, sin mezclar cachés",async()=>{
 const calls=[],rows=[{id:"a",data:{fecha:10}},{id:"b",data:{fecha:30}},{id:"c",data:{fecha:20}}];
 const nav={onLine:true};
 const sb={from(){let col,sort=[];return {select(){return this},eq(k,v){col=v;return this},order(k,o){sort.push([k,o]);return this},async limit(n){calls.push({col,sort,n});return {data:[rows[1]],error:null}},async range(a,b){calls.push({col,sort,a,b});return {data:rows.slice(a,b+1),error:null}}}}};
 const box={sb,toErr:e=>e,navigator:nav};
 vm.runInNewContext(auth.slice(begin,end)+"\nthis.fetchCol=fetchCol;",box);
 const opts={o:"fecha",d:"desc",l:1};
 const [latest,history]=await Promise.all([box.fetchCol("munro/conteos",opts),box.fetchCol("munro/conteos")]);
 assert.equal(latest.length,1);assert.equal(latest[0].id,"b");assert.equal(history.length,3);
 assert.equal(calls[0].sort[0][0],"data->fecha");assert.equal(calls[0].sort[0][1].ascending,false);
 assert.equal(calls[0].n,1);
 nav.onLine=false;
 assert.equal((await box.fetchCol("torcuato/conteos",opts)).length,3);
 assert.equal(calls.at(-1).a,0);
});

test("Conteo: no solicita estado hasta abrir el módulo en ninguna de las dos sucursales",async()=>{
 for(const local of ["munro","torcuato"]){
  const calls=[],window={GestLokSupabase:{rpc:async name=>{calls.push(name);return {data:{products:[],counts:[],history:[],settings:{}}}}}};
  vm.runInNewContext(read("public/stock/mi-gusto-conteo.js"),{window,document:{addEventListener(){}},navigator:{onLine:true},Date,Intl,console});
  const S={me:{tenant_id:"cb0dc04a-9a13-434f-a3d0-47f1d8f39670",id:"tester"},local,view:"inicio",ro:false,offline:false};
  const instance=window.GestLokMunroConteo;
  instance.attach({S,miRol:()=>"gerente",misLocales:()=>[local],render(){},toast(){}});
  instance.subscribe(local,()=>{});assert.equal(calls.length,0);
  S.view="conteo-munro";instance.view();assert.equal(calls.length,1);
  assert.equal(calls[0],"gestlok_"+local+"_conteo_state");
 }
});

test("pausa productiva: no inicia cliente WAI ni solicita permisos o APIs push",async()=>{
 const url="https://vgsepaaewbctjsjcpeta.supabase.co";
 class NodeMock{constructor(tag=''){this.tag=tag;this.children=[];this.attrs={};} append(x){this.children.push(x)}setAttribute(k,v){this.attrs[k]=v;}addEventListener(){}replaceChildren(...x){this.children=x}}
 const root=new NodeMock();const window={GESTLOK_CHAT_CONFIG:{url,serviciosPausados:true},SPM_CONFIG:{url,serviciosPausados:true},alert(){}};
 const doc={documentElement:{dataset:{}},getElementById:()=>root,createElement:tag=>new NodeMock(tag),createTextNode:x=>x,addEventListener(){}};
 let calls=0;
 window.supabase={createClient(){calls++;throw Error("No debe iniciar cliente")}};
 const ctx={window,document:doc,location:{pathname:"/wai/",search:"",hostname:"gestlok.com.ar",protocol:"https:"},URLSearchParams,Node:NodeMock,navigator:{clearAppBadge:async()=>{}},fetch(){calls++;throw Error("No debe llamar API")},supabase:{createClient(){calls++;throw Error("No debe iniciar cliente")}}};
 vm.runInNewContext(read("public/chat/wai/wai.js"),ctx);
 assert.equal(root.children.length,1);assert.equal(doc.documentElement.dataset.waiVisualPreview,'true');
 const flat=n=>n instanceof NodeMock?[n,...n.children.flatMap(flat)]:[];
 const controls=flat(root).filter(n=>['button','input','textarea'].includes(n.tag));
 assert.ok(controls.length>=10);assert.ok(controls.every(n=>Object.hasOwn(n.attrs,'disabled')));
 assert.equal(calls,0);
 vm.runInNewContext(read("public/stock/gestlok-push.js"),ctx);
 window.GestLokPush.attach({miRol:()=>"dueno",S:{local:"munro",me:{email:"ficticio"}}});
 assert.equal(window.GestLokPush.homePrompt(),"");
 await window.GestLokPush.onOpen();await window.GestLokPush.onLogout();
 vm.runInNewContext(read("public/chat/cliente-push.js"),ctx);
 window.GestLokChatPush.setup("mi-gusto-munro","ficticio");
 await window.GestLokChatPush.refresh();await window.GestLokChatPush.open();
 assert.equal(calls,0);
});

test("motor WAI: en producción espera sin iniciar sincronización ni perder la actualización",()=>{
 const code=read("tools/wai-connector/connector.mjs");
 const start=code.indexOf("if(config.entorno==='produccion'&&!productionDeadline){");
 const end=code.indexOf("if(localMode&&process.platform",start);
 assert.ok(start>0&&end>start);
 const events={},sent=[],exits=[];
 const process={on:(name,cb)=>{events[name]=cb},send:x=>sent.push(x),exit:x=>exits.push(x)};
 const sandbox={config:{entorno:"produccion"},productionDeadline:0,scheduledPilotStart:0,process,console:{log(){}},setInterval:()=>1,clearInterval(){}};
 // The promise remains pending: no code after the pause may run.
 void vm.runInNewContext("(async()=>{"+code.slice(start,end)+";throw Error('Siguió ejecutando el motor')})()",sandbox);
 assert.equal(sent[0].type,"wai-ready");
 events.message({type:"wai-update"});assert.equal(exits[0],75);
 events.SIGTERM();assert.equal(exits[1],0);
});

test('motor programado despierta en el mismo proceso sin consultas antes de la hora',async()=>{
 const code=read('tools/wai-connector/connector.mjs');const start=code.indexOf("if(config.entorno==='produccion'&&!productionDeadline){"),end=code.indexOf('if(localMode&&process.platform',start);
 const events={},sent=[],exits=[],cleared=[];let wake;
 const process={on:(name,cb)=>{events[name]=cb},off:(name,cb)=>{assert.equal(events[name],cb);delete events[name];},send:x=>sent.push(x),exit:x=>exits.push(x)};
 const sandbox={config:{entorno:'produccion'},productionDeadline:0,scheduledPilotStart:1000,PRODUCTION_PILOT:{},pilotDeadline:()=>87400000,process,console:{log(){}},Date:{now:()=>500},setInterval:()=>1,clearInterval:id=>cleared.push(id),setTimeout:(fn,delay)=>{assert.equal(delay,500);wake=fn;return 2;},clearTimeout(){}};
 const waiting=vm.runInNewContext('(async()=>{'+code.slice(start,end)+';return productionDeadline;})()',sandbox);
 assert.equal(sent[0].type,'wai-ready');assert.equal(sandbox.productionDeadline,0);assert.deepEqual(exits,[]);
 wake();assert.equal(await waiting,87400000);assert.deepEqual(cleared,[1]);assert.deepEqual(Object.keys(events),[]);
});

test('la ventana publicada para el panel y motor es idéntica, sin activar push',async()=>{
 const {PRODUCTION_PILOT}=await import('../tools/wai-connector/config.mjs');
 const window={};vm.runInNewContext(read('public/chat/config.js'),{window});
 assert.equal(window.GESTLOK_CHAT_CONFIG.serviciosPausados,true);
 assert.equal(JSON.stringify(window.GESTLOK_CHAT_CONFIG.waiPiloto),JSON.stringify(PRODUCTION_PILOT));
 assert.equal(PRODUCTION_PILOT,null,'no se conserva ninguna futura ventana automática');
});


test('respaldo Windows y Android productivos no hacen sincronización ni liberación; Prueba no cambia',async()=>{
 const code=read('tools/wai-connector/connector.mjs');
 const start=code.indexOf('const localInventory=async action=>{'),end=code.indexOf('const centralInventory=',start);
 assert.ok(start>0&&end>start);
 for(const entorno of ['produccion','prueba']){
  const calls=[],config={entorno,token:'synthetic',privateKey:'synthetic'};
  const sandbox={config,instance:'synthetic',remote:async(name,args)=>{calls.push([name,args.p_accion]);return {ok:true,sessions:[]};},decodeLocalInventory:x=>x};
  const inventory=vm.runInNewContext(code.slice(start,end)+'localInventory',sandbox);
  await inventory('sincronizar');await inventory('liberar');
  assert.deepEqual(calls,entorno==='produccion'?[]:[['gestlok_chat_wai_respaldo_sync','sincronizar_v2'],['gestlok_chat_wai_respaldo_sync','liberar']]);
 }
});
