import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const js=readFileSync('public/chat/wai/wai.js','utf8');
function fixture(){
 const c={id:'chat',puede_responder:true,linea:'line',vence_at:new Date(Date.now()+60000).toISOString(),mensajes:[{direccion:'entrada'}]};
 const sends=[],notices=[];
 const ctx={sessionLocal:{slug:'mi-gusto-munro',id:'a',nivel:'gestionar'},selected:'chat',generation:1,chats:[c],rows:[{id:'line',estado:'conectado',recepcion_prueba:true}],claimed:false,orderBusy:false,pendingUnknown:new Map(),textarea:{value:''},confirmInPanel:async()=>true,updateComposer(){},respond:async()=>{sends.push(ctx.textarea.value);ctx.textarea.value='';},orderMessage:m=>notices.push(m)};
 vm.createContext(ctx);
 vm.runInContext(js.slice(js.indexOf('function orderReady('),js.indexOf('function publicidadBlockedReason(')),ctx);
 return {ctx,c,sends,notices};
}
test('Aviso Retira: confirmación, texto del local, solo cliente seleccionado',async()=>{
 const {ctx,c,sends}=fixture();
 await ctx.sendRetira(c);
 assert.equal(sends.length,1);assert.match(sends[0],/Mi Gusto Munro/);assert.match(sends[0],/CZKKTkNsZpoiEBM/);
 ctx.confirmInPanel=async()=>false;await ctx.sendRetira(c);assert.equal(sends.length,1);
 ctx.confirmInPanel=async()=>{ctx.selected='otro';return true;};await ctx.sendRetira(c);assert.equal(sends.length,1);
});
test('Aviso Retira: bloquea usuario sin permiso, chat cerrado, sin conexión, borrador y envío incierto',async()=>{
 const {ctx,c,sends,notices}=fixture();
 ctx.sessionLocal.nivel='ver';assert.equal(ctx.canSendRetira(c),false);await ctx.sendRetira(c);
 ctx.sessionLocal.nivel='gestionar';c.cerrado_at='hoy';await ctx.sendRetira(c);delete c.cerrado_at;
 ctx.rows[0].estado='sin_senal';await ctx.sendRetira(c);ctx.rows[0].estado='conectado';
 ctx.pendingUnknown.set(c.id,'evt');await ctx.sendRetira(c);ctx.pendingUnknown.clear();
 ctx.textarea.value='borrador';await ctx.sendRetira(c);assert.equal(ctx.textarea.value,'borrador');assert.equal(notices.length,1);assert.equal(sends.length,0);
});

test('Aviso Retira Torcuato: vista previa de su local, sin reutilizar reseña de Munro',async()=>{
 const {ctx,c,sends}=fixture();
 ctx.sessionLocal={slug:'mi-gusto-torcuato',id:'torcuato',nivel:'gestionar'};
 ctx.rpc=async(name,args)=>{assert.equal(name,'wai_aviso_retira');assert.equal(args.p_sucursal,'torcuato');return 'Mi Gusto Don Torcuato: pedido listo';};
 ctx.confirmInPanel=async text=>{assert.match(text,/Don Torcuato/);assert.doesNotMatch(text,/CZKKTkNsZpoiEBM/);return true;};
 await ctx.sendRetira(c);assert.deepEqual(sends,['Mi Gusto Don Torcuato: pedido listo']);
 ctx.rpc=async()=>{ctx.sessionLocal.id='munro';return 'Aviso viejo';};
 await ctx.sendRetira(c);assert.equal(sends.length,1);
});

test('Aviso Retira para un local futuro obtiene su vista previa y pide confirmación',async()=>{
 const {ctx,c,sends}=fixture();
 ctx.sessionLocal={slug:'futuro-local',id:'futuro',nivel:'configurar'};
 ctx.rpc=async(name,args)=>{assert.equal(name,'wai_aviso_retira');assert.equal(args.p_sucursal,'futuro');return 'Local futuro: pedido listo';};
 ctx.confirmInPanel=async()=>false;await ctx.sendRetira(c);assert.equal(sends.length,0);
 ctx.confirmInPanel=async()=>true;await ctx.sendRetira(c);assert.deepEqual(sends,['Local futuro: pedido listo']);
});
