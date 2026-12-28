import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const src=process.env.WAI_SUMMARY_UI||readFileSync('public/chat/wai/wai.js','utf8');
const helper=src.slice(src.indexOf('function buildSummaryControls('),src.indexOf('function refresh(withConnection=true)'));
const make=()=>{
 const calls=[],renders=[];const now=Date.now();
 const ctx={summaryRows:[],summaryData:null,summaryView:'activas',summaryHistory:false,summaryCursor:null,summaryPrevious:[],summaryEtag:null,summaryEpoch:0,summaryTimer:null,summaryStale:false,summaryReadError:false,summaryDetailReady:true,summaryDetailError:false,summaryMarker:null,summaryMarkerOwner:null,boardChats:[],summarySignalDeadline:new Map(),summarySignalPromise:null,summarySignalEpoch:0,rows:[],connectionReadError:false,lastInboxChange:0,boardOpen:false,boardLoaded:false,boardError:false,showArchived:false,summaryMode:true,destroyed:false,sessionLocal:{id:'local1'},running:false,refreshPromise:null,generation:1,selected:'h1',chats:[{id:'h1',mensajes:[{id:'m1'}]}],search:{value:''},connectionKnown:true,document:{hidden:false},drawerKind:'',Date,clearTimeout,console,
 panelHardPaused:()=>false,refreshConnection:async()=>true,showPausedPanel:()=>renders.push('pause'),showNotice:()=>{},updateComposer:()=>{},renderList:()=>renders.push('list'),renderThread:()=>renders.push('detail-block'),renderOrderBoard:()=>renders.push('board'),markVisibleRead:()=>{},refreshScopedChat:async(a,id)=>{calls.push([a,id]);return[{id}]},summaryControls:null,summaryStatus:null};
 const signal=[{id:'linea1',habilitada:true,recepcion_prueba:true,estado:'conectado',vigencia_ms:29000,wa_verificada_at:new Date(now).toISOString()}];
 const payload={conexion:signal,chats:[{id:'h1',sin_leer:0,ultimo:{texto:'texto'}}],total_vista:2,snapshot:'s',revision_orden:'r',siguiente:{hilo:'h1'},etag:'e1',seleccion:{hilo:'h1',ultimo_id:'m1'},modo_ligero:true,listado_pedidos_habilitado:false};
 ctx.rpc=async(name,args)=>{calls.push([name,args]);return payload};
 vm.createContext(ctx);vm.runInContext(helper,ctx);
 return {ctx,calls,renders,payload};
};
test('primera página usa un solo RPC; sin cambios no repinta; marcador distinto revalida sólo hilo visible',async()=>{
 const {ctx,calls,renders,payload}=make();
 assert.equal(await ctx.refreshSummary(false),true);
 assert.equal(calls.length,1);assert.equal(calls[0][0],'wai_bandeja_resumen');assert.equal(calls[0][1].p_hilo_activo,'h1');
 assert.equal(renders.filter(x=>x==='list').length,1);
 ctx.rpc=async(name,args)=>{calls.push([name,args]);return{conexion:payload.conexion,etag:'e1',snapshot:'s2',revision_orden:'r',siguiente:{hilo:'h1'},sin_cambios:true}};
 assert.equal(await ctx.refreshSummary(false),true);assert.equal(calls[1][1].p_etag,'e1');assert.equal(renders.filter(x=>x==='list').length,1);
 ctx.rpc=async(name,args)=>{calls.push([name,args]);return{...payload,etag:'e2',seleccion:{hilo:'h1',ultimo_id:'m2'}}};
 assert.equal(await ctx.refreshSummary(false),true);
 await new Promise(r=>setImmediate(r));
 assert.equal(calls.filter(c=>c[0]==='hilo').length,1);
});
test('paginación conserva cursor/revisión, vista global, búsqueda histórica sin etag',async()=>{
 const {ctx,calls,payload}=make();await ctx.refreshSummary(false);
 ctx.rpc=async(name,args)=>{calls.push([name,args]);return{...payload,chats:[{id:'h2',ultimo:{texto:'otro'}}],siguiente:null}};
 await ctx.stepSummary(true);
 assert.equal(calls.at(-1)[1].p_cursor.hilo,'h1');assert.equal(calls.at(-1)[1].p_revision_orden,'r');assert.equal(calls.at(-1)[1].p_snapshot,'s');
 await ctx.stepSummary(false);assert.equal(calls.at(-1)[1].p_cursor,null);
 await ctx.changeSummaryView('archivadas');assert.equal(calls.at(-1)[1].p_vista,'archivadas');
 ctx.summaryHistory=true;ctx.search.value='pedido';await ctx.resetSummary();assert.equal(calls.at(-1)[1].p_buscar_mensajes,true);assert.equal(calls.at(-1)[1].p_etag,null);
});
test('fallo conserva filas sin fallback, invalida detalle; tablero prohibido en ligero y sólo lectura expresa en clásico',async()=>{
 const {ctx,calls,payload}=make();await ctx.refreshSummary(false);
 ctx.rpc=async(name,args)=>{calls.push([name,args]);throw Error('offline')};
 assert.equal(await ctx.refreshSummary(false),false);assert.equal(ctx.summaryRows.length,1);assert.equal(ctx.summaryStale,true);assert.equal(ctx.summaryDetailReady,false);
 ctx.boardOpen=true;assert.equal(await ctx.refreshExplicitBoard(false),false);assert.equal(calls.length,2);
 ctx.summaryData={...payload,modo_ligero:false,listado_pedidos_habilitado:true};
 ctx.rpc=async(name,args)=>{calls.push([name,args]);return{chats:[],listado_pedidos_habilitado:true}};
 assert.equal(await ctx.refreshExplicitBoard(false),true);assert.equal(calls.length,3);assert.equal(calls[2][0],'wai_bandeja');
 assert.equal(ctx.summaryRows.length,1);
});

test('tres observadores: señal y bandeja misma llamada, expiración local sin consulta, intervalos 60/30',async()=>{
 const {ctx,calls,payload}=make();
 assert.equal(ctx.summaryPollDelay(120000,false,0),60000);
 assert.equal(ctx.summaryPollDelay(120000,true,0),30000);
 assert.equal(ctx.summaryPollDelay(120000,false,119000),30000);
 await ctx.refreshSummary(false);assert.equal(calls.length,1);assert.equal(calls[0][0],'wai_bandeja_resumen');assert.equal(ctx.rows[0].estado,'conectado');
 ctx.summarySignalDeadline.set('linea1',Date.now()-1);ctx.expireSummarySignal();assert.equal(ctx.rows[0].estado,'verificando');assert.equal(calls.length,1);
 ctx.rpc=async(name,args)=>{calls.push([name,args]);return {conexion:payload.conexion,solo_senal:true}};
 assert.equal(await ctx.refreshSummarySignal(),true);assert.equal(calls.at(-1)[1].p_solo_senal,true);assert.equal(ctx.rows[0].estado,'conectado');
 ctx.rpc=async(name,args)=>{calls.push([name,args]);return {conexion:[],piloto_pausado:true}};
 assert.equal(await ctx.refreshSummarySignal(),false);assert.equal(ctx.rows[0].piloto_pausado,true);
});
