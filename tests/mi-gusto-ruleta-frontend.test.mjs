import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const read = path => readFileSync(new URL('../'+path,import.meta.url),'utf8');
function browser({registered=false, prize=null, token='a'.repeat(64), failRegister=false, sucursal='munro', spinResults=[], delaySpin=false}={}) {
 const calls=[];
 const elements=Object.fromEntries(['girar','resultado','nombre-local','nombre','telefono','datos-cliente','participar','marco-ruleta','premio-cartel','premio-titulo','premio-nombre','premio-detalle','premio-codigo','premio-whatsapp'].map(id=>[id,{hidden:['datos-cliente','premio-cartel','premio-whatsapp'].includes(id),disabled:['participar','girar'].includes(id),value:'',textContent:'',focus(){},classList:{add(){}},removeAttribute(name){delete this[name]},addEventListener(e,fn){this[e]=fn;}}]));
 const wheel={style:{},running:false,animate(){this.running=true;return {currentTime:200,cancel:()=>{this.running=false}}}};
 const tick=()=>new Promise(resolve=>setImmediate(resolve));
 let releaseSpin;
 const runtime={URLSearchParams,location:{hash:token?'#invite='+token:''},document:{getElementById:id=>elements[id],querySelector:()=>wheel},setTimeout(fn){fn()},fetch:async(_url,opts)=>{
   assert.equal(opts.headers['Content-Type'],'text/plain;charset=UTF-8');
   const d=JSON.parse(opts.body);calls.push(d);
   let data={sucursal,registrado:registered};
   if(d.accion==='registrar'){if(failRegister)return {ok:false,json:async()=>({error:'Datos inválidos'})};registered=true;data.registrado=true;}
   if(d.accion==='girar'){
     if(delaySpin)await new Promise(resolve=>{releaseSpin=resolve});
     const spin=spinResults.shift()||{codigo:'PRUEBA',premio_id:3};
     if(spin.codigo)prize=spin;
     data={...data,...spin};
   }
   if(prize&&d.accion!=='registrar')data={...data,...prize};
   return {ok:true,json:async()=>data};
 }};
 runInNewContext(read('public/ruleta/script.js'),runtime);
 return {elements,calls,tick,wheel,releaseSpin:()=>releaseSpin()};
}
test('Ruleta: formulario y giro solo tras confirmación del servidor; un premio recuperable',async()=>{
 const b=browser();const e=b.elements;await b.tick();
 assert.equal(e['datos-cliente'].hidden,false);assert.equal(e.girar.disabled,true);
 await e.girar.click();assert.equal(b.calls.length,1);
 e.nombre.value='Persona Prueba';e.telefono.value='abc1234567890';
 await e['datos-cliente'].submit({preventDefault(){}});assert.equal(b.calls.length,1);
 e.telefono.value='11 0000-0000';
 await e['datos-cliente'].submit({preventDefault(){}});
 assert.deepEqual(b.calls.map(d=>d.accion),['estado','registrar']);
 assert.equal(b.calls[1].nombre,'Persona Prueba');
 assert.equal(e['datos-cliente'].hidden,true);assert.equal(e.girar.disabled,false);
 await e.girar.click();assert.match(e.resultado.textContent,/10% OFF.*PRUEBA/);assert.equal(e.girar.disabled,true);
 assert.equal(e['premio-cartel'].hidden,false);
 assert.equal(e['premio-nombre'].textContent,'10% OFF');
 assert.equal(e['premio-codigo'].textContent,'PRUEBA');
 assert.equal(e['marco-ruleta'].hidden,true);
 const enlace=new URL(e['premio-whatsapp'].href);
 assert.equal(enlace.pathname,'/5491171446654');
 assert.match(enlace.searchParams.get('text'),/Munro.*10% OFF.*PRUEBA/);
 await e.girar.click();assert.equal(b.calls.filter(d=>d.accion==='girar').length,1);
});
test('Ruleta: el movimiento comienza antes de la respuesta y permite otro giro si corresponde',async()=>{
 const b=browser({registered:true,sucursal:'torcuato',delaySpin:true,spinResults:[{codigo:null,premio_id:2,giro_extra:true},{codigo:'TOR123',premio_id:7}]});const e=b.elements;await b.tick();
 const first=e.girar.click();
 assert.equal(b.wheel.running,true);
 assert.equal(e.girar.disabled,true);
 assert.equal(e['premio-cartel'].hidden,true);
 await e.girar.click();assert.equal(b.calls.filter(d=>d.accion==='girar').length,1);
 b.releaseSpin();await first;
 assert.equal(b.wheel.running,false);
 assert.equal(e.girar.disabled,false);
 assert.match(e.resultado.textContent,/Un giro más/);
 const second=e.girar.click();assert.equal(b.wheel.running,true);
 b.releaseSpin();await second;
 assert.equal(e['premio-cartel'].hidden,false);
 const enlace=new URL(e['premio-whatsapp'].href);
 assert.equal(enlace.pathname,'/5491176617182');
 assert.match(enlace.searchParams.get('text'),/Don Torcuato.*1 lata de regalo.*TOR123/);
});
test('Ruleta: registro rechazado, acceso sin invitación y cupón anterior',async()=>{
 const rejected=browser({failRegister:true});await rejected.tick();
 rejected.elements.nombre.value='Persona Prueba';rejected.elements.telefono.value='1100000000';
 await rejected.elements['datos-cliente'].submit({preventDefault(){}});
 assert.equal(rejected.elements.girar.disabled,true);assert.equal(rejected.elements.participar.disabled,false);
 const invalid=browser({token:''});await invalid.tick();assert.equal(invalid.calls.length,0);assert.equal(invalid.elements['datos-cliente'].hidden,true);
 const old=browser({prize:{codigo:'ANTERIOR',premio_id:1}});await old.tick();
 assert.equal(old.elements['datos-cliente'].hidden,true);assert.equal(old.elements.girar.disabled,true);assert.match(old.elements.resultado.textContent,/ANTERIOR/);
 assert.equal(old.elements['premio-cartel'].hidden,false);
 const used=browser({prize:{codigo:'USADO1',premio_id:3,usado:true}});await used.tick();
 assert.equal(used.elements['premio-cartel'].hidden,false);
 assert.equal(used.elements['premio-whatsapp'].hidden,true);
 assert.equal(used.elements['premio-titulo'].textContent,'PREMIO UTILIZADO');
});
