import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const s=readFileSync(new URL('../public/chat/wai/wai.js',import.meta.url),'utf8');
test('Nuevo chat no sondea sin avisos; los avisos explícitos mantienen ritmo lento',()=>{
 const ctx=vm.createContext({});
 vm.runInContext(s.slice(s.indexOf('function operatorPollPlan('),s.indexOf('let diagnosticCursor='))+'\nthis.plan=operatorPollPlan;',ctx);
 const call=(alerts)=>JSON.parse(JSON.stringify(ctx.plan(10,true,alerts,'nuevo_chat',[{estado:'conectado'}],true,false,3000,false)));
 assert.deepEqual(call(false),{connection:null,inbox:null});assert.deepEqual(call(true),{connection:60000,inbox:30000});
 assert.match(s,/drawerKind==='nuevo_chat'\|\|scopedRefreshes.size\|\|panelDiagnostic/);
});
test('consulta puntual conserva otros chats, deduplica solicitudes y nunca invoca bandeja completa',async()=>{
 const calls=[],pendingUnknown=new Map([['a','e1']]);
 let response={chats:[{id:'a',cliente:'+12025550101',mensajes:[{evento:'e1'}]}]};
 const ctx={generation:1,destroyed:false,sessionLocal:{id:'local'},scopedRefreshes:new Map(),refreshPromise:null,
  panelHardPaused:()=>false,chats:[{id:'b',cliente:'+12025550102',mensajes:[]}],canalPending:new Map(),publicidadPending:new Map(),pendingUnknown,drafts:new Map([['a','borrador']]),selected:'a',textarea:{value:'borrador'},lastSignature:'',lastInboxRequest:0,lastInboxChange:0,boardOpen:false,
  orderedMessages:a=>a,renderList(){},renderThread(){},renderOrderBoard(){},markVisibleRead(){},updateOrderAlerts(){},orderMessage(){},
  newChatContactDigits:x=>String(x||'').replace(/\D/g,''),
  rpc:async(name,args)=>{calls.push({name,args});return response;}};
 vm.createContext(ctx);vm.runInContext(s.slice(s.indexOf('function refreshScopedChat('),s.indexOf('function refresh(withConnection='))+'\nthis.lookup=refreshScopedChat;',ctx);
 const one=ctx.lookup('hilo','a'),two=ctx.lookup('hilo','a');assert.equal(one,two);
 assert.equal((await one).length,1);assert.equal(calls.length,1);assert.deepEqual(JSON.parse(JSON.stringify(calls[0])),{name:'wai_bandeja',args:{p_sucursal:'local',p_accion:'hilo',p_piloto:'a'}});
 assert.deepEqual(ctx.chats.map(x=>x.id),['a','b']);assert.equal(pendingUnknown.has('a'),false);assert.equal(ctx.textarea.value,'');
 response={chats:[{id:'intruso',cliente:'+12025550109',mensajes:[]}]};
 assert.equal(await ctx.lookup('hilo','a'),null);assert.equal(await ctx.lookup('contacto','+12025550101'),null);
 assert.ok(!ctx.chats.some(x=>x.id==='intruso'));assert.equal(calls.every(c=>c.args.p_accion!=='listar'),true);
 ctx.rpc=async()=>{throw Error('red');};assert.equal(await ctx.lookup('hilo','a'),null);
});
