import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const js=readFileSync('public/chat/wai/wai.js','utf8');
function fixture(sessionLocal={slug:'mi-gusto-munro',id:'munro',nivel:'gestionar'}){
 const calls=[],scoped=[];let retry=false;
 const ctx={generation:1,destroyed:false,sessionLocal,drawerKind:'nuevo_chat',
  rows:[{estado:'conectado'}],refreshPromise:null,chats:[{id:'chat'}],search:{value:'x'},showArchived:true,
  node:(tag,attrs,...children)=>({tag,attrs,children,value:'',checked:false,isConnected:true}),
  button:(label,onclick,className)=>ctx.node('button',{type:'button',onclick,class:className},label),
  crypto:{randomUUID:()=> 'same-uuid'},confirmInPanel:async()=>true,rpc:async(name,args)=>{calls.push({name,args});if(retry)throw Error('timeout');return {registrado:true,hilo:'chat'};},
  refresh:async()=>{assert.fail("full refresh prohibited");},refreshScopedChat:async(a,v)=>{scoped.push([a,v]);return [{id:v}];},closeDrawer(){ctx.closed=true;},selection(id){ctx.selected=id;}};
 vm.createContext(ctx);vm.runInContext(js.slice(js.indexOf('const normalizeNewChatNumber='),js.indexOf('/* Editor del bot:')),ctx);
 const host={replaceChildren(form){this.form=form;}};ctx.renderNewChat(host);
 const form=host.form;
 const flat=x=>[x,...(x?.children||[]).flatMap(flat)];
 const fields=flat(form).filter(x=>x?.attrs);
 const withAttr=(k,v)=>fields.find(x=>x.attrs[k]===v);
 const tel=withAttr('type','tel'),msg=withAttr('aria-label','Primer mensaje'),consent=withAttr('type','checkbox'),submit=withAttr('type','submit'),status=withAttr('role','status');
 const send=()=>form.attrs.onsubmit({preventDefault(){}});
 return {ctx,calls,scoped,host,tel,msg,consent,submit,status,send,timeout(){retry=true;},success(){retry=false;}};
}
test('Nuevo chat: input, consentimiento y local correcto',async()=>{
 const f=fixture();f.tel.value='+54 9 11 1234-5678';f.msg.value='Mensaje de prueba';
 await f.send();assert.equal(f.calls.length,0);
 f.consent.checked=true;f.ctx.rows=[];await f.send();assert.equal(f.calls.length,0);
 f.ctx.rows=[{estado:'conectado'}];f.ctx.confirmInPanel=async()=>false;await f.send();assert.equal(f.calls.length,0);
 f.ctx.confirmInPanel=async()=>true;await f.send();
 assert.equal(f.calls.length,1);
 assert.deepEqual(JSON.parse(JSON.stringify(f.calls[0])),{name:'wai_nuevo_chat',args:{p_sucursal:'munro',p_numero:'+5491112345678',p_texto:'Mensaje de prueba',p_evento:'same-uuid',p_consentimiento:true}});
 assert.equal(f.ctx.selected,'chat');assert.equal(f.ctx.closed,true);assert.deepEqual(f.scoped,[['hilo','chat']]);
});
test('Nuevo chat: reintento incierto conserva evento y destinatario',async()=>{
 const f=fixture();f.tel.value='+12025550123';f.msg.value='QA';f.consent.checked=true;f.timeout();
 await f.send();assert.equal(f.tel.disabled,true);assert.match(f.status.textContent,/no se duplicará/);
 f.tel.value='+12025550124';f.msg.value='otro';f.success();await f.send();
 assert.equal(f.calls.length,2);assert.deepEqual(f.calls[0].args,f.calls[1].args);
});
test('Nuevo chat: no disponible si el usuario no gestiona el local',()=>{
 const f=fixture();f.ctx.sessionLocal.nivel='ver';f.ctx.renderNewChat(f.host);
 assert.equal(f.host.form.tag,'p');assert.match(f.host.form.children[0],/permiso/);
});

test('Nuevo chat futuro conserva consentimiento y usa su sucursal',async()=>{
 const f=fixture({slug:'futuro-local',id:'futuro',nivel:'gestionar'});
 f.tel.value='+12025550123';f.msg.value='QA';await f.send();assert.equal(f.calls.length,0);
 f.consent.checked=true;await f.send();assert.equal(f.calls[0].args.p_sucursal,'futuro');
 assert.equal(f.calls[0].args.p_consentimiento,true);
});

test('Nuevo chat confirmado no vuelve a enviar si la lectura puntual falla',async()=>{
 const f=fixture();f.tel.value='+12025550123';f.msg.value='QA';f.consent.checked=true;
 f.ctx.refreshScopedChat=async()=>null;await f.send();
 assert.equal(f.calls.length,1);assert.equal(f.submit.disabled,true);assert.match(f.status.textContent,/Mensaje registrado/);
});
