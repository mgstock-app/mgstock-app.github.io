import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
const source=read('public/chat/access.js');
class E{
 constructor(tag){this.tag=tag;this.children=[];this.events={};this.value='';this.type='';this.hidden=false;this.disabled=false;}
 setAttribute(k,v){if(k==='hidden')this.hidden=true;else this[k]=v;}
 addEventListener(k,f){this.events[k]=f;}
 append(...c){this.children.push(...c);}
 replaceChildren(...c){this.children=c.filter(Boolean);}
 reportValidity(){return true;}
}
const document={createElement:t=>new E(t),createElementNS:(ns,t)=>{const e=new E(t);e.namespaceURI=ns;return e;},createTextNode:t=>t};
const all=(e,tag)=>[...(e.tag===tag?[e]:[]),...e.children.filter(x=>x instanceof E).flatMap(x=>all(x,tag))];
const get=(host,text)=>all(host,'button').find(e=>e.children.includes(text));
test('el panel de accesos muestra alias en tarjetas plegadas y permite buscar por usuario; el enlace directo sigue sujeto a administración',()=>{
 const wai=read('public/chat/wai/wai.js');
 assert.match(wai,/result\.administradora===true&&!trialEnvironment\(\)\)\{renderAdminDashboard/);
 assert.match(wai,/let tab=params\.get\('accesos'\)==='1'\?'accesos':'locales'/);
 assert.match(wai,/accesos:button\('Usuarios y contraseñas'/);
 assert.match(wai,/accountFor\(r\)\?\.username\|\|''/);
 assert.match(wai,/class:'wa-admin-access-overview'[\s\S]*?account\?\.username\|\|'Sin asignar'/);
});
test('restablecer exige confirmación explícita, usa solo la cuenta seleccionada y borra el valor después',async()=>{
 const window={},calls=[];
 vm.runInNewContext(source,{window,document,Node:E,location:{origin:'https://example.invalid',pathname:'/wai/',search:''}});
 const host=new E('div'),sb={functions:{invoke:async(name,{body})=>{calls.push({name,body:JSON.parse(JSON.stringify(body))});return {data:{ok:true}};}}};
 const account={username:'local-demo',user_id:'ficticio-1',plan:'wai',enabled:true};
 window.GestlokLocalAccess.renderAdminAccount(host,sb,{nombre:'Sucursal ficticia',rubro:'gastronomia',activo:true},account);
 const reset=all(host,'form').find(e=>String(e.className).includes('wa-admin-password-reset'));
 // La clase se aplica vía className; el usuario jamás recibe una clave anterior.
 assert.ok(reset);const pass=all(reset,'input').find(e=>e.type==='password');
 assert.equal(pass.value,'');
 pass.value='Clave-Ficticia-123';reset.events.submit({preventDefault(){}});
 assert.equal(calls.length,0);
 const prompt=all(reset,'div').find(e=>String(e.className).includes('wa-admin-reset-confirm'));
 assert.equal(prompt.hidden,false);
 get(reset,'Cancelar').events.click();
 assert.equal(pass.value,'');assert.equal(prompt.hidden,true);assert.equal(calls.length,0);
 pass.value='Otra-Clave-Ficticia-456';reset.events.submit({preventDefault(){}});
 await get(reset,'Confirmar cambio').events.click();
 assert.deepEqual(calls,[{name:'gestlok-local-access',body:{action:'reset_password',user_id:'ficticio-1',password:'Otra-Clave-Ficticia-456'}}]);
 assert.equal(pass.value,'');assert.equal(pass.type,'password');assert.equal(prompt.hidden,true);
 assert.ok(all(reset,'p').some(e=>String(e.textContent).includes('Contraseña actualizada.')));
});
