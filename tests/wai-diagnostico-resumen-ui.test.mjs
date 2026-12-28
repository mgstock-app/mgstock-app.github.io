import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const src=process.env.WAI_DIAG_UI||readFileSync('public/wai/diagnostico-resumen/diagnostico.js','utf8');
function fixture({id='00000000-0000-4000-8000-000000000777',deny=false,cap=false,expiry=600000}={}){
 let now=1000,seq=0,clientCount=0,stopped=0;const timers=new Map(),calls=[],elements={};
 function eventTarget(value=''){const listeners=new Map();return {value,disabled:false,textContent:'',addEventListener(k,fn){listeners.set(k,fn)},emit(k){return listeners.get(k)?.()}};}
 for(const x of ['start','stop','cadence','status','calls','rows','metadata','payload','latency','quota'])elements[x]=eventTarget(x==='cadence'?'60000':'');
 const doc=eventTarget();doc.hidden=false;doc.getElementById=x=>elements[x];
 const window=eventTarget();window.GESTLOK_CHAT_CONFIG={url:'qa',key:'ficticia'};
 let options;
 window.supabase={createClient(_u,_k,o){clientCount++;options=o;return{auth:{stopAutoRefresh(){stopped++}},rpc:async(name,args)=>{
  calls.push([name,args]);if(deny)return{error:{message:'Error PII FICTICIO'}};
  return {data:{ok:true,senal:'pausada_ficticia',etag:'a'.repeat(32),sin_cambios:!!args.p_etag,filas:args.p_etag?0:25,metadata_bytes:args.p_etag?450:27000,consulta_ms:3,restantes_sesion:cap?0:32-calls.length,restantes_ventana:96-calls.length,vence_en_ms:expiry}};
 }}}};
 const ctx={window,document:doc,location:{search:id?'?v='+id:''},URLSearchParams,crypto:{randomUUID:()=> '00000000-0000-4000-8000-000000000201'},TextEncoder,Date:{now:()=>now},setTimeout:(fn,delay)=>{const key=++seq;timers.set(key,{fn,at:now+delay});return key},clearTimeout:key=>timers.delete(key)};
 vm.createContext(ctx);vm.runInContext(src,ctx);
 const flush=async()=>{await Promise.resolve();await Promise.resolve();await Promise.resolve();};
 async function advance(ms){const end=now+ms;while(true){const entry=[...timers].filter(([,v])=>v.at<=end).sort((a,b)=>a[1].at-b[1].at)[0];if(!entry)break;const [key,v]=entry;timers.delete(key);now=v.at;v.fn();await flush();}now=end;await flush();}
 return {elements,doc,calls,advance,flush,clientCount:()=>clientCount,options:()=>options,stopped:()=>stopped};
}
test('diagnóstico UI: nunca arranca sin ventana; inicio manual, 60/30s y pestaña oculta',async()=>{
 const missing=fixture({id:null});assert.equal(missing.elements.start.disabled,true);assert.equal(missing.calls.length,0);assert.equal(missing.clientCount(),0);
 const f=fixture();assert.equal(f.calls.length,0);assert.equal(f.clientCount(),0);f.elements.start.emit('click');await f.flush();
 assert.equal(f.calls.length,1);assert.equal(f.calls[0][0],'gestlok_chat_wai_diagnostico_resumen');assert.equal(f.options().auth.autoRefreshToken,false);
 await f.advance(59999);assert.equal(f.calls.length,1);await f.advance(1);assert.equal(f.calls.length,2);assert.equal(f.calls[1][1].p_etag,'a'.repeat(32));
 f.elements.cadence.value='30000';f.elements.cadence.emit('change');await f.advance(30000);assert.equal(f.calls.length,3);
 f.doc.hidden=true;f.doc.emit('visibilitychange');await f.advance(120000);assert.equal(f.calls.length,3);
 f.doc.hidden=false;f.doc.emit('visibilitychange');await f.advance(29999);assert.equal(f.calls.length,3);await f.advance(1);assert.equal(f.calls.length,4);
 f.elements.stop.emit('click');await f.advance(120000);assert.equal(f.calls.length,4);assert.equal(f.elements.stop.disabled,true);
});
test('diagnóstico UI: denegación sanitizada, vencimiento y cuota cortan sin reintentar',async()=>{
 for(const cfg of [{deny:true},{cap:true},{expiry:5000}]){
  const f=fixture(cfg);f.elements.start.emit('click');await f.flush();assert.equal(f.calls.length,1);
  await f.advance(180000);assert.equal(f.calls.length,1);assert.equal(f.elements.stop.disabled,true);assert.equal(f.elements.start.disabled,true);assert.ok(f.stopped()>0);
  assert.doesNotMatch(f.elements.status.textContent,/PII FICTICIO/);
 }
});
