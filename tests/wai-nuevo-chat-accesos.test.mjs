import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {Script,createContext} from 'node:vm';

const source=readFileSync(new URL('../public/chat/wai/wai.js',import.meta.url),'utf8');
const start=source.indexOf('const normalizeNewChatNumber');
const stop=source.indexOf('/* Editor del bot:',start);
assert.ok(start>=0&&stop>start);
function scenario({slug='mi-gusto-munro',nivel='gestionar',chats=[],consent=true}={}){
 const controls=[],requests=[],selected=[],notice=[],scoped=[];
 const node=(tag,attrs,...children)=>{
  const e={tag,...attrs,children,value:'',checked:false,isConnected:true,focus(){},replaceChildren(...c){this.children=c;}};
  controls.push(e);return e;
 };
 const env={sessionLocal:{id:'local-de-prueba',slug,nivel},node,
  button:(label,onclick,className)=>node('button',{type:'button',onclick,class:className},label),
  rows:[{estado:'conectado'}],chats,search:{value:'buscado'},showArchived:false,drawerKind:'nuevo_chat',generation:0,destroyed:false,refreshPromise:null,
  refresh:async()=>{assert.fail('bandeja completa no permitida');},refreshScopedChat:async(a,v)=>{scoped.push([a,v]);return [];},closeDrawer:()=>{env.drawerKind='';},selection:id=>selected.push(id),
  orderMessage:msg=>notice.push(msg),RETIRA_MUNRO_TEXT:'Aviso configurado de Munro',crypto:{randomUUID:()=> 'evento-prueba'},
  confirmInPanel:async()=>consent,rpc:async(name,args)=>{requests.push([name,args]);return name==='wai_aviso_retira'?'Aviso de esta sucursal':{registrado:true,hilo:'otro'};}};
 new Script(source.slice(start,stop)+'\nthis.renderNewChat=renderNewChat;').runInContext(createContext(env));
 const host=node('div',{});env.renderNewChat(host);
 return {env,host,controls,requests,selected,notice,scoped,tel:controls.find(e=>e.type==='tel'),msg:controls.find(e=>e.tag==='textarea'),
  check:controls.find(e=>e.type==='checkbox'),form:controls.find(e=>e.tag==='form'),
  action:label=>controls.find(e=>e.type==='button'&&e.children.includes(label)).onclick(),
  submit:()=>controls.find(e=>e.tag==='form').onsubmit({preventDefault(){}})};
}
test('Aviso Retira prepara el texto sin enviarlo y no pisa otro borrador',async()=>{
 const a=scenario();a.msg.value='Otro mensaje';await a.action('Aviso Retira');assert.equal(a.msg.value,'Otro mensaje');
 a.msg.value='';await a.action('Aviso Retira');assert.equal(a.msg.value,'Aviso configurado de Munro');assert.equal(a.requests.length,0);
 a.tel.value='+5491112345678';await a.submit();assert.equal(a.requests.length,0);
 a.check.checked=true;await a.submit();assert.equal(a.requests[0][0],'wai_nuevo_chat');assert.equal(a.requests[0][1].p_texto,a.msg.value);
});
test('Cada local usa su aviso, y cancelar no envía',async()=>{
 const a=scenario({slug:'mi-gusto-don-torcuato',consent:false});
 await a.action('Aviso Retira');assert.equal(a.msg.value,'Aviso de esta sucursal');assert.equal(a.requests[0][1].p_sucursal,'local-de-prueba');
 a.tel.value='+5491112345678';a.check.checked=true;await a.submit();assert.deepEqual(a.requests.map(x=>x[0]),['wai_aviso_retira']);
});
test('Publicidad abre el contacto existente exacto, incluso en archivo, sin enviar',async()=>{
 const a=scenario({chats:[{id:'no',numero:'541112345670'},{id:'si',numero:'541112345678',visibilidad:'archivada'}]});
 a.tel.value='+54 9 11 1234-5678';await a.action('Publicidad');
 assert.deepEqual(a.selected,['si']);assert.equal(a.env.showArchived,true);assert.equal(a.requests.length,0);
});
test('Publicidad no inicia chat con un número nuevo o ambiguo; sin permiso no hay botones',async()=>{
 const a=scenario({chats:[{id:'a',numero:'541112345678'},{id:'b',numero:'5491112345678'}]});
 a.tel.value='+5491112345678';await a.action('Publicidad');a.tel.value='+5491112345670';await a.action('Publicidad');
 assert.equal(a.selected.length,0);assert.equal(a.requests.length,0);assert.deepEqual(a.scoped,[['contacto','+5491112345670']]);
 assert.equal(scenario({nivel:'ver'}).form,undefined);
});

test('Publicidad encuentra un contacto no cacheado con una sola consulta específica',async()=>{
 const a=scenario();a.tel.value='+12025550123';
 let n=0;a.env.refreshScopedChat=async(action,value)=>{n++;assert.equal(action,'contacto');assert.equal(value,'+12025550123');return [{id:'nuevo',cliente:value,visibilidad:'archivada'}];};
 await a.action('Publicidad');assert.equal(n,1);assert.deepEqual(a.selected,['nuevo']);assert.equal(a.requests.length,0);
});
