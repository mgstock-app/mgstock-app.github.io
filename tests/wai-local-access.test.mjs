import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const window={};
vm.runInNewContext(read('public/chat/access.js'),{window});
const access=window.GestlokLocalAccess;
test('el usuario administrado inicia por alias; los accesos históricos por correo se conservan',()=>{
 assert.equal(access.emailFor(' Mi-Gusto-Munro '),'mi-gusto-munro@accesos.gestlok.invalid');
 assert.equal(access.emailFor(' anterior@example.invalid '),'anterior@example.invalid');
 assert.equal(access.portal('wai'),'/wai/');
 assert.equal(access.portal('chat'),'/chat/panel/');
 const markup=JSON.parse(read('lib/stock/markup.json'));
 assert.doesNotMatch(markup,/<a[^>]*data-au="up"/);
 assert.match(markup,/autocomplete="username"/);
 assert.match(markup,/\/wai\/\?qr=1/);
});
test('el QR guarda el secreto solamente en la computadora y exige aprobación desde una cuenta habilitada',()=>{
 const src=read('public/chat/access.js'),sql=read('entornos/sql/wai-accesos-locales.sql');
 assert.match(src,/aprobar_qr='\+encodeURIComponent\(q\.id\)/);
 assert.match(src,/action:'qr_claim',id:q\.id,secret:q\.secret/);
 assert.match(src,/if\(!account\?\.enabled\)/);
 assert.match(src,/local_qr_approve/);
 assert.match(src,/linkIdentity\(\{provider:'google'/);
 assert.match(sql,/identity_data->>'email_verified'/);
 assert.match(sql,/revoke all on function public\.gestlok_chat_local_qr_claim/);
});
test('la cuenta WAI guarda un número y ofrece abrir la vinculación por QR',async()=>{
 class E{
  constructor(tag){this.tag=tag;this.children=[];this.events={};this.value='';this.isConnected=true}
  setAttribute(k,v){this[k]=v}
  addEventListener(k,f){this.events[k]=f}
  append(...c){this.children.push(...c)}
  replaceChildren(...c){this.children=c.filter(Boolean)}
 }
 const document={createElement:t=>new E(t),createTextNode:t=>t};
 let opened=false;const w={confirm:()=>true};
 vm.runInNewContext(read('public/chat/access.js'),{window:w,document,Node:E,location:{origin:'https://example.invalid',pathname:'/wai/',search:''}});
 const host=new E('div'),calls=[];
 const sb={rpc:async(name,a)=>{calls.push({name,a});if(name.endsWith('_me'))return {data:{username:'local-demo',local:'Demo'}};return {data:{wai:true,email:'',numero:a.p_numero||''}}}};
 await w.GestlokLocalAccess.renderContact(host,sb,'sucursal-demo',{onConnect:()=>{opened=true}});
 const all=(e,tag)=>[...(e.tag===tag?[e]:[]),...e.children.filter(x=>x instanceof E).flatMap(x=>all(x,tag))];
 const find=t=>all(host,'button').find(b=>b.children.includes(t));
 const connect=find('Vincular WhatsApp por QR'),remove=find('Quitar número de WhatsApp');assert.equal(connect.hidden,true);assert.equal(remove.hidden,true);
 const phone=all(host,'input').find(x=>x.type==='tel');phone.value='+12025550101';await find('Guardar número').events.click();await new Promise(r=>setTimeout(r,0));
 const call=calls.find(c=>c.a?.p_accion==='numero');assert.equal(call.a.p_sucursal,'sucursal-demo');assert.equal(call.a.p_numero,'+12025550101');
 assert.equal(connect.hidden,false);assert.equal(remove.hidden,false);connect.events.click();assert.equal(opened,true);
 await remove.events.click();await new Promise(r=>setTimeout(r,0));
 assert.equal(calls.filter(c=>c.a?.p_accion==='numero').at(-1).a.p_numero,'');assert.equal(phone.value,'');assert.equal(connect.hidden,true);assert.equal(remove.hidden,true);
 phone.value='+12025550102';await find('Guardar número').events.click();await new Promise(r=>setTimeout(r,0));
 assert.equal(calls.filter(c=>c.a?.p_accion==='numero').at(-1).a.p_numero,'+12025550102');assert.equal(connect.hidden,false);assert.equal(remove.hidden,false);
});
