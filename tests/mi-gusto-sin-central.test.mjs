import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const js=readFileSync(new URL('../public/stock/gestlok-chat-central.js',import.meta.url),'utf8');
const MI_GUSTO='cb0dc04a-9a13-434f-a3d0-47f1d8f39670';
function mount({tenant=MI_GUSTO,local='munro',role='gerente',payment=true}={}){
 const calls=[],badges=[],timers=[];
 const document={hidden:false,addEventListener(){},querySelector(){return null;},querySelectorAll(){return [];},getElementById(){return null;}};
 const data={habilitado:true,sucursales:['munro','torcuato','futura'].map((id,i)=>({id:'s'+i,local_id:id,nombre:id,nivel:'gestionar',activa:true,pendientes:i+1,pendientes_avisables:i+1}))};
 const window={GestLokSupabase:{rpc:async fn=>{calls.push(fn);return {data,error:null};}},GestLokMiGustoOnline:{permitido:()=>payment},addEventListener(){},removeEventListener(){}};
 runInNewContext(js,{window,document,navigator:{onLine:true,setAppBadge(n){badges.push(n);},clearAppBadge(){badges.push(0);}},setInterval(fn){timers.push(fn);},clearInterval(){},queueMicrotask(){},console});
 const central=window.GestLokMiGustoOrders;
 const api={S:{local,me:{tenant_id:tenant},ro:false,offline:false},miRol:()=>role,misLocales:()=>['munro','torcuato','futura'],render(){}};
 central.attach(api);
 return {central,api,calls,badges,timers};
}

test('Munro y Torcuato de Mi Gusto: la Central y sus avisos se retiran para todos los roles; Pagos Online sigue autorizado',async()=>{
 for(const local of ['munro','torcuato'])for(const role of ['gerente','dueno','creadora']){
  const {central,calls,timers}=mount({local,role});
  assert.equal(central.permitido(),false);
  assert.equal(central.view(),'');
  assert.equal(central.pendingCount(),0);
  assert.equal(central.navBadge(),'');
  assert.match(central.quickAccess(),/data-go="cierre-online"/);
  assert.doesNotMatch(central.quickAccess(),/pedidos-clientes|Central de mensajes|gcc-quick-count/);
  central.subscribe(local,()=>{});
  await central._test.consultar();
  assert.deepEqual(calls,[]);
  assert.deepEqual(timers,[]);
 }
});
test('los permisos de Pagos Online se conservan',()=>{
 assert.equal(mount({payment:false}).central.quickAccess(),'');
 assert.equal(mount({role:'lectura'}).central.quickAccess(),'');
});
test('otra empresa con locales homónimos y otra sucursal de Mi Gusto conservan la Central',async()=>{
 for(const [tenant,local] of [['otra-empresa','munro'],['otra-empresa','torcuato'],[MI_GUSTO,'futura']]){
  const {central,badges}=mount({tenant,local});
  await central._test.descubrir();
  assert.equal(central.permitido(),true);
  assert.match(central.quickAccess(),/Central de mensajes/);
  assert.match(central.view(),/data-gcc-lugar/);
  assert.ok(central.pendingCount()>0);
  assert.equal(badges.at(-1),tenant===MI_GUSTO?3:6,'las sucursales retiradas tampoco cuentan para la insignia instalada');
 }
});
