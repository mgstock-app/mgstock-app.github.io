import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
function mountBack(enabled=true){
 const listeners={},clicks={},historyEntries=[{external:true},{__NA:true}],ctx={local:'munro',view:'inicio'},calls=[];let i=1,exit=false,overlay=false,allowed=true;
 const history={get state(){return historyEntries[i];},replaceState(s){historyEntries[i]=s;},pushState(s){historyEntries.splice(++i);historyEntries[i]=s;},back(){if(i>0){i--;listeners.popstate({state:historyEntries[i]});}}};
 const win={history,addEventListener:(name,fn)=>listeners[name]=fn},doc={addEventListener:(name,fn)=>clicks[name]=fn};
 vm.runInNewContext(read('public/stock/gestlok-back.js'),{window:win,Date,Math});
 const back=win.GestLokBack.create({win,doc,context:()=>ctx,enabled:()=>enabled,canArm:()=>allowed,back:prior=>{calls.push(prior);if(overlay){overlay=false;return 'stay';}if(ctx.local&&prior){ctx.view=prior;return 'view';}if(ctx.local){ctx.local=null;return 'hub';}return exit?'exit':'stay';},leave:()=>history.back()});
 return {history,back,ctx,calls,click:()=>clicks.click(),setExit:v=>exit=v,setOverlay:v=>overlay=v,setAllowed:v=>allowed=v,size:()=>historyEntries.length};
}
test('Atrás móvil vuelve por las vistas, conserva una sola guarda, pide salida solo desde inicio',()=>{
 const a=mountBack();a.click();assert.equal(a.size(),3);
 a.back.record('inicio','stock','munro');a.ctx.view='stock';a.back.record('stock','conteo-munro','munro');a.ctx.view='conteo-munro';
 a.history.back();assert.equal(a.ctx.view,'stock');assert.equal(a.size(),3);
 a.history.back();assert.equal(a.ctx.view,'inicio');a.history.back();assert.equal(a.ctx.local,null);
 a.history.back();assert.equal(a.history.state.glAppBackGuard!=null,true);a.setExit(true);a.history.back();assert.equal(a.history.state.external,true);
});
test('Atrás conserva paneles existentes que tienen su propia entrada y no interfiere con escritorio',()=>{
 const a=mountBack();a.click();a.history.pushState({...a.history.state,glCajaApp:true});a.history.back();assert.deepEqual(a.calls,[]);
 a.back.record('inicio','stock','munro');a.ctx.view='stock';a.setOverlay(true);a.history.back();assert.equal(a.ctx.view,'stock');a.history.back();assert.equal(a.ctx.view,'inicio');
 const desktop=mountBack(false);desktop.click();assert.equal(desktop.size(),2);
 const unauth=mountBack();unauth.setAllowed(false);unauth.click();assert.equal(unauth.size(),2);
});
test('suscripción no descarga por cambios ocultos; acumula y recupera datos al volver',async()=>{
 const source=read('public/stock/auth.js');const code=source.slice(source.indexOf('  function query(col, opts){'),source.indexOf('  // Una colección = una sola descarga a la vez'));
 let reads=0,now=100000,changes,onVis,timer,polled,removed=false;
 const document={visibilityState:'visible',addEventListener(name,fn){if(name==='visibilitychange')onVis=fn;},removeEventListener(){removed=true;}};
 const channel={on(_name,_opts,fn){changes=fn;return channel;},subscribe(){return channel;}};
 const context=vm.createContext({Date:{now:()=>now},document,window:{addEventListener(){},removeEventListener(){}},navigator:{onLine:true},fetchCol:async()=>{reads++;return[];},snap:x=>x,docSnap:x=>x,refreshers:new Map(),collectionRevisions:new Map(),uid:()=>1,sb:{channel:()=>channel,removeChannel(){}},setTimeout(fn){timer=fn;return 1;},clearTimeout(){timer=null;},setInterval(fn){polled=fn;return 2;},clearInterval(){}});
 vm.runInContext(code+'\nthis.queryFn=query;',context);
 const unsub=context.queryFn('munro/productos',{}).onSnapshot(()=>{});await Promise.resolve();assert.equal(reads,1);
 document.visibilityState='hidden';changes();changes();polled();assert.equal(reads,1);assert.equal(timer,null);
 document.visibilityState='visible';onVis();await Promise.resolve();assert.equal(reads,2);onVis();await Promise.resolve();assert.equal(reads,2);
 changes();assert.ok(timer);document.visibilityState='hidden';timer();assert.equal(reads,2);
 document.visibilityState='visible';onVis();await Promise.resolve();assert.equal(reads,3);
 now+=31000;onVis();await Promise.resolve();assert.equal(reads,4);unsub();assert.equal(removed,true);
});
test('historial de proveedores solo se suscribe al entrar; salir o cambiar local cancela',()=>{
 const app=read('public/stock/app.js'),code=app.slice(app.indexOf('let supplierHistorySub='),app.indexOf('function subscribeLocal(){'));
 const calls=[],S={local:'munro',view:'stock',db:{}},context=vm.createContext({S,errLive(){},render(){},C(name){assert.equal(name,'proveedores_historial');return {orderBy(){return this;},limit(n){assert.equal(n,200);return this;},onSnapshot(cb){const r={local:S.local,cb,closed:false};calls.push(r);return()=>r.closed=true;}};}});
 vm.runInContext(code+'\nthis.sync=syncSupplierHistory;this.stop=stopSupplierHistory;',context);
 context.sync();assert.equal(calls.length,0);S.view='proveedores';context.sync();context.sync();assert.equal(calls.length,1);
 S.view='conteo-munro';context.sync();assert.equal(calls[0].closed,true);
 S.local='torcuato';S.view='proveedores';context.sync();assert.equal(calls.length,2);calls[0].cb({docs:[{id:'wrong',data:()=>({})}]});assert.equal(S.provHistorial,undefined);
 calls[1].cb({docs:[{id:'right',data:()=>({fecha:1})}]});assert.equal(S.provHistorial[0].id,'right');context.stop();assert.equal(calls[1].closed,true);
});
