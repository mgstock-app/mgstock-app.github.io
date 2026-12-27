import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const src=readFileSync(new URL('../public/chat/wai/wai.js',import.meta.url),'utf8');
const code=src.slice(src.indexOf('function refreshConnection(fresh=false)'),src.indexOf('// Volver desde WhatsApp o reabrir la pestaña'));
function mount(globalPause=false){
 const calls=[],timers=[],stops=[],notices=[];
 const context={globalPause,pilotClosed:false,navigatorTimer:1,sb:{auth:{stopAutoRefresh(){stops.push("auth");}}},clearInterval(){stops.push("timer");},access(title){notices.push(title);},node(){return {};},AbortController,console,Promise,Date,rows:[],connectionKnown:false,connectionReadError:false,connectionFeedback:'',connectionPoll:null,connectionEpoch:0,sessionLocal:{id:'sucursal-ficticia'},generation:1,destroyed:false,connectionBusy:false,drawerKind:'conexion',boardOpen:true,boardError:false,selected:null,
  rpc(name,args,signal){let resolve;const promise=new Promise(r=>{resolve=r;});calls.push({name,args,signal,resolve});return promise;},
  setTimeout(fn){timers.push(fn);return fn;},clearTimeout(){},renderConnection(){},showNotice(){},paintConnectionRefresh(){},renderOrderBoard(){},renderThread(){},updateComposer(){}};
 runInNewContext(code+';this.read=refreshConnection;',context);
 return {context,calls,timers,stops,notices};
}
const row=estado=>[{id:'linea-ficticia',habilitada:true,estado}];
test('actualización explícita sustituye la lectura colgada del QR y no solicita una revinculación',async()=>{
 const {context,calls}=mount();
 const pending=context.read();
 assert.equal(context.read(),pending,'sondeo automático no superpone peticiones');
 const fresh=context.read(true);
 assert.equal(calls.length,2);
 assert.equal(calls[0].signal.aborted,true);
 for(const c of calls){assert.equal(c.name,'wai_conexiones');assert.equal(c.args.p_sucursal,'sucursal-ficticia');assert.equal(c.args.p_accion,undefined);}
 calls[1].resolve(row('conectado'));assert.equal(await fresh,true);
 calls[0].resolve(row('qr'));assert.equal(await pending,false);
 assert.equal(context.rows[0].estado,'conectado','una respuesta antigua no vuelve a mostrar QR');
});
test('la consulta vencida permite otro sondeo sin recargar ni falsear señal',async()=>{
 const {context,calls,timers}=mount();
 const stale=context.read();timers[0]();assert.equal(await stale,false);
 assert.equal(context.connectionKnown,false);assert.equal(context.connectionReadError,true);assert.equal(calls[0].signal.aborted,true);
 const next=context.read();calls[1].resolve(row('conectado'));assert.equal(await next,true);
 assert.equal(context.connectionKnown,true);assert.equal(context.connectionReadError,false);
});
test('la lectura de otro local no se aplica después de salir del actual',async()=>{
 const {context,calls}=mount();
 const first=context.read();context.generation++;
 calls[0].resolve(row('conectado'));assert.equal(await first,false);assert.equal(context.connectionKnown,false);
});

test('la pausa del piloto detiene los sondeos y la renovación de sesión del panel',async()=>{
 const {context,calls,stops,notices}=mount(true);
 const pending=context.read();calls[0].resolve([{piloto_pausado:true}]);
 assert.equal(await pending,false);assert.equal(context.pilotClosed,true);assert.equal(context.destroyed,true);
 assert.deepEqual(stops,['timer','auth']);assert.deepEqual(notices,['GESTLOK WAI en pausa']);
 await context.read();assert.equal(calls.length,1);
});
