import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const js=readFileSync('public/chat/wai/wai.js','utf8');
const data=(mode,local='a',img='')=>({sucursal_id:local,configurado:true,modo:mode,version:'v',imagen_url:img,texto:'Promo'});
test('Publicidad: selección por local, un toque, requiere reapertura, evita duplicar y conserva Canal',async()=>{
 const c={id:'chat',puede_responder:true,linea:'line',vence_at:new Date(Date.now()+60000).toISOString(),pedidos:[],imagenes_activas:true};
 const sends=[],reopens=[],scoped=[];
 const ctx={orderHost:{replaceChildren(...items){this.items=items;}},orderSignature:'',orderMenuOpen:false,
  orderBusy:false,claimed:false,pendingUnknown:new Map(),canalPending:new Map(),rows:[{id:'line',estado:'conectado'}],
  canalConfig:{sucursal_id:'a',configurado:true},sessionLocal:{id:'a'},selected:c.id,generation:1,chats:[c],boardOpen:false,orderStatus:{},
  node:(type,attrs,...children)=>({type,attrs,children,append(...els){this.children.push(...els);}}),
  button:(label,fn,cls,attrs)=>({label,fn,cls,attrs}),refresh:async()=>{assert.fail('bandeja completa');},refreshScopedChat:async(a,v)=>{scoped.push([a,v]);return [];},crypto:{randomUUID:()=> 'evt'},rpc:async(name,p)=>{sends.push({name,p});return true;},orderLabels:{},confirmInPanel:async()=>true,attentionAction:async(c,a)=>{reopens.push(a);}};
 vm.createContext(ctx);
 vm.runInContext(js.slice(js.indexOf('const canalReady='),js.indexOf('const readBusy='))+js.slice(js.indexOf('const canalLabel='),js.indexOf('function unreadIds('))+js.slice(js.indexOf('function orderReady('),js.indexOf('async function orderAction('))+js.slice(js.indexOf('function renderOrder(c)'),js.indexOf('// Historical rows')),ctx);
 const set=d=>{ctx.fixture=d;vm.runInContext('publicidadConfig=fixture;orderSignature=""',ctx);ctx.renderOrder(c);};
 const buttons=()=>ctx.orderHost.items[0].children.filter(x=>x?.cls?.includes('wai-canal-direct'));
 set(null);assert.equal(buttons().length,2);assert.equal(buttons()[1].attrs.disabled,true);
 set(data('publicidad','b'));assert.equal(buttons()[1].attrs.disabled,true);
 set(data('canal'));assert.equal(buttons().length,2);assert.match(buttons()[0].label,/canal/i);assert.equal(buttons()[1].attrs.disabled,true);
 set(data('publicidad'));assert.equal(buttons().length,2);assert.equal(buttons()[0].attrs.disabled,true);assert.match(buttons()[1].label,/Publicidad/);
 c.cerrado_at=new Date().toISOString();ctx.renderOrder(c);assert.equal(buttons()[1].attrs.disabled,true);
 await ctx.sendPublicidad(c);assert.equal(sends.length,0);
 ctx.sessionLocal.nivel='gestionar';ctx.rows[0].recepcion_prueba=true;c.mensajes=[{direccion:'entrada'}];ctx.renderOrder(c);assert.equal(buttons()[1].attrs.disabled,false);assert.match(buttons()[1].label,/Reabrir/);await buttons()[1].fn();assert.deepEqual(reopens,['reabrir']);assert.equal(sends.length,0);
 delete c.cerrado_at;ctx.renderOrder(c);assert.equal(buttons()[1].attrs.disabled,false);
 ctx.confirmInPanel=async()=>false;await ctx.sendPublicidad(c);assert.equal(sends.length,0);ctx.confirmInPanel=async()=>true;
 c.imagenes_activas=false;set(data('publicidad','a','image'));assert.equal(buttons()[1].attrs.disabled,true);
 c.imagenes_activas=true;ctx.renderOrder(c);assert.equal(buttons()[1].attrs.disabled,false);
 await ctx.sendPublicidad(c);await ctx.sendPublicidad(c);
 assert.deepEqual(scoped,[['hilo','chat']]);assert.equal(sends.length,1);assert.deepEqual(JSON.parse(JSON.stringify(sends[0])),{name:'wai_publicidad_enviar',p:{p_sucursal:'a',p_piloto:'chat',p_evento:'evt',p_version:'v'}});
 assert.equal(buttons()[1].attrs.disabled,true);
 vm.runInContext('publicidadPending.clear()',ctx);
 c.publicidad={version:'v',estado:'enviada'};ctx.renderOrder(c);assert.equal(buttons()[1].label,'✓ Publicidad enviada');assert.match(buttons()[1].cls,/wai-publicidad-enviada/);assert.equal(buttons()[1].attrs.disabled,true);
 await ctx.sendPublicidad(c);assert.equal(sends.length,1);
 set({...data('ambos'),version:'v2'});assert.equal(buttons()[1].label,'📣 Publicidad');assert.equal(buttons()[1].attrs.disabled,false);
});
test('Publicidad: configuración en Ajustes, foto opcional y todas las rutas actualizadas',()=>{
 assert.match(js,/\['Publicidad',h=>void renderPublicidadSettings\(h\)\]/);
 assert.match(js,/waiPhotoField\(id,data\.imagen_url,current,true\)/);
 assert.match(js,/p_accion:'guardar',p_texto:text,p_imagen_url:url,p_modo:canalActivo\.checked/);
 for(const path of ['public/chat/wai/index.html','public/chat/wai/prueba/index.html','public/wai/index.html','public/gestlok-wai-mi-gusto-munro/index.html','public/gestlok-wai-mi-gusto-torcuato/index.html'])assert.match(readFileSync(path,'utf8'),/wai\.js\?v=20261216-publicidad-estado/);
});
