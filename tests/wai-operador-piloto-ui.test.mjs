import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const script=process.env.WAI_PANEL_JS||readFileSync('public/wai/piloto-operador/operador.js','utf8');
class Element{
 constructor(){this.open=false;this.value='';this.textContent='';this.disabled=false;this.children=[];}
 replaceChildren(...nodes){this.children=nodes;}
 append(...nodes){this.children.push(...nodes);}
 showModal(){this.open=true;}
 close(){this.open=false;}
 focus(){}
 addEventListener(){}
}
async function mount({slug='local-ficticio',closed=false}={}){
 const els=new Map(),el=id=>{if(!els.has(id))els.set(id,new Element());return els.get(id);};
 const calls=[];let seq=0,timers=new Map();
 const state={nombre:'Local ficticio',restante_ms:300000,listo:true,imagenes:true,manual:false,pendiente:true,retira:'Aviso ficticio',publicidad:{lista:true,version:'version-ficticia',texto:'Texto ficticio',tiene_foto:true},mensajes:[{direccion:'entrada',estado:'recibido',texto:'Hola de prueba'}]};
 const window={GESTLOK_CHAT_CONFIG:{url:'ficticia',key:'ficticia'},supabase:{createClient(_url,_key,opts){
 assert.equal(opts.auth.autoRefreshToken,false);assert.equal(opts.auth.detectSessionInUrl,false);
 return {rpc:async(name,args)=>{
  assert.equal(name,'gestlok_chat_wai_operador_piloto');calls.push(JSON.parse(JSON.stringify(args)));
  if(closed)return {error:{message:'Ensayo cerrado'}};
  return {data:args.p_accion==='estado'?structuredClone(state):{ok:true}};
 }};
 }}};
 const context={window,document:{getElementById:el,createElement:()=>new Element()},location:{search:'?local='+encodeURIComponent(slug)},URLSearchParams,Date,crypto:{randomUUID:()=> '00000000-0000-4000-8000-000000000099'},setTimeout:(fn)=>{const n=++seq;timers.set(n,fn);return n;},clearTimeout:n=>timers.delete(n)};
 runInNewContext(script,context);const flush=async()=>{for(let i=0;i<10;i++)await Promise.resolve();};await flush();
 return {calls,el,flush,timers};
}
test('Operador WAI: diálogo, clic explícito, cero polling, expiración, sin sesión o local inválido',async()=>{
 const {calls,el,flush,timers}=await mount();
 assert.equal(calls.length,1);assert.equal(calls[0].p_accion,'estado');assert.equal(el('retira').disabled,false);assert.equal(timers.size,1);
 el('retira').onclick();assert.equal(el('confirmacion').open,true);assert.equal(el('confirmacion-texto').textContent,'Aviso ficticio');
 el('cancelar').onclick();assert.equal(calls.length,1);
 el('retira').onclick();el('aceptar').onclick();await flush();
 assert.equal(calls.length,2);assert.equal(calls[1].p_accion,'retira');assert.equal(calls[1].p_confirmar,true);assert.equal(el('retira').disabled,true);
 el('actualizar').onclick();await flush();assert.equal(calls.length,3);assert.equal(el('publicidad').disabled,false);
 el('publicidad').onclick();el('aceptar').onclick();await flush();
 assert.equal(calls.length,4);assert.equal(calls[3].p_version,'version-ficticia');assert.ok(!('p_piloto' in calls[3]));
 [...timers.values()][0]();assert.equal(calls.length,4);assert.equal(el('retira').disabled,true);assert.equal(el('mensajes').children.length,0);
 const invalid=await mount({slug:'/invalido'});assert.equal(invalid.calls.length,0);assert.equal(invalid.el('retira').disabled,true);
 const closed=await mount({closed:true});assert.equal(closed.calls.length,1);assert.equal(closed.timers.size,0);assert.equal(closed.el('mensaje').disabled,true);
});