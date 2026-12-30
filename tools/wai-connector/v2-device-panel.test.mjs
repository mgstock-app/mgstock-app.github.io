import test from 'node:test';
import assert from 'node:assert/strict';
import {describeDevice,createDevicePanel} from './v2-device-panel.mjs';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
class Element{
 constructor(tag,doc){this.tagName=tag;this.ownerDocument=doc;this.children=[];this.handlers={};this.textContent='';}
 append(...items){this.children.push(...items);}
 replaceChildren(){this.children=[];}
 addEventListener(event,fn){this.handlers[event]=fn;}
}
const doc={createElement:tag=>new Element(tag,doc)};
const A={sucursal:id(1),equipo:id(2),estado:'activo',nombre:'PC ensayo A'};
const B={sucursal:id(11),equipo:id(12),estado:'activo',nombre:'PC ensayo B'};
test('non-admin and pending states, no false verified status',()=>{
 assert.deepEqual(describeDevice(A).actions,[]);
 assert.deepEqual(describeDevice(A,{mayManage:true}).actions,['apagar','desinstalar']);
 assert.equal(describeDevice({...A,estado:'revocado'},{mayManage:true}).pending,true);
 assert.equal(describeDevice({...A,estado:'retirado_confirmado'}).verified,false);
 assert.equal(describeDevice({...A,estado:'retirado_verificado'}).verified,true);
});
test('confirmation exact and result changes only targeted device; failed request no fake confirmation',async()=>{
 const root=new Element('div',doc),devices=[{...A},{...B}];let allow=false,valid=false,requests=[];
 createDevicePanel({root,devices,mayManage:true,createId:()=>id(33),confirmAction:async x=>{assert.equal(x.equipo,A.equipo);return allow;},
 submit:async x=>{requests.push(x);return valid?{sucursal:x.sucursal,equipo:x.equipo,orden:x.orden,estado:'solicitado',accion:x.accion}:null;}});
 const button=()=>root.children[0].children.find(x=>x.textContent==='Desinstalar WAI');
 await button().handlers.click();assert.equal(requests.length,0);
 allow=true;await button().handlers.click();assert.equal(requests.length,1);assert.equal(devices[0].estado,'activo');
 valid=true;await button().handlers.click();assert.equal(requests[1].accion,'desinstalar');assert.equal(requests[1].equipo,A.equipo);
 assert.equal(devices[0].estado,'revocado');assert.equal(devices[1].estado,'activo');assert.equal(root.children[0].children.length,2);
});
