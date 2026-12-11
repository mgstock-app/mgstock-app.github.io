import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const read = path => readFileSync(new URL('../'+path,import.meta.url),'utf8');
function browser({registered=false, prize=null, token='a'.repeat(64), failRegister=false}={}) {
 const calls=[];
 const elements=Object.fromEntries(['girar','resultado','nombre-local','nombre','telefono','datos-cliente','participar'].map(id=>[id,{hidden:id==='datos-cliente',disabled:['participar','girar'].includes(id),value:'',textContent:'',focus(){},addEventListener(e,fn){this[e]=fn;}}]));
 const wheel={style:{}};
 const tick=()=>new Promise(resolve=>setImmediate(resolve));
 const runtime={URLSearchParams,location:{hash:token?'#invite='+token:''},document:{getElementById:id=>elements[id],querySelector:()=>wheel},setTimeout(fn){fn()},fetch:async(_url,opts)=>{
   const d=JSON.parse(opts.body);calls.push(d);
   let data={sucursal:'munro',registrado:registered};
   if(d.accion==='registrar'){if(failRegister)return {ok:false,json:async()=>({error:'Datos inválidos'})};registered=true;data.registrado=true;}
   if(d.accion==='girar'){prize={codigo:'PRUEBA',premio_id:3};}
   if(prize&&d.accion!=='registrar')data={...data,...prize};
   return {ok:true,json:async()=>data};
 }};
 runInNewContext(read('public/ruleta/script.js'),runtime);
 return {elements,calls,tick,wheel};
}
test('Ruleta: formulario y giro solo tras confirmación del servidor; un premio recuperable',async()=>{
 const b=browser();const e=b.elements;await b.tick();
 assert.equal(e['datos-cliente'].hidden,false);assert.equal(e.girar.disabled,true);
 await e.girar.click();assert.equal(b.calls.length,1);
 e.nombre.value='Persona Prueba';e.telefono.value='abc1234567890';
 await e['datos-cliente'].submit({preventDefault(){}});assert.equal(b.calls.length,1);
 e.telefono.value='11 0000-0000';
 await e['datos-cliente'].submit({preventDefault(){}});
 assert.equal(b.calls[1].accion,'registrar');assert.equal(b.calls[1].nombre,'Persona Prueba');
 assert.equal(e['datos-cliente'].hidden,true);assert.equal(e.girar.disabled,false);
 await e.girar.click();assert.match(e.resultado.textContent,/10% OFF.*PRUEBA/);assert.equal(e.girar.disabled,true);
 await e.girar.click();assert.equal(b.calls.filter(d=>d.accion==='girar').length,1);
});
test('Ruleta: registro rechazado, acceso sin invitación y cupón anterior',async()=>{
 const rejected=browser({failRegister:true});await rejected.tick();
 rejected.elements.nombre.value='Persona Prueba';rejected.elements.telefono.value='1100000000';
 await rejected.elements['datos-cliente'].submit({preventDefault(){}});
 assert.equal(rejected.elements.girar.disabled,true);assert.equal(rejected.elements.participar.disabled,false);
 const invalid=browser({token:''});await invalid.tick();assert.equal(invalid.calls.length,0);assert.equal(invalid.elements['datos-cliente'].hidden,true);
 const old=browser({prize:{codigo:'ANTERIOR',premio_id:1}});await old.tick();
 assert.equal(old.elements['datos-cliente'].hidden,true);assert.equal(old.elements.girar.disabled,true);assert.match(old.elements.resultado.textContent,/ANTERIOR/);
});
