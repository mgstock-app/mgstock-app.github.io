import test from'node:test';import assert from'node:assert/strict';import{createLocalTools}from'./herramientas-local.mjs';
class E{constructor(tag,attrs={},children=[]){this.tag=tag;this.children=children.filter(x=>x!=null);Object.assign(this,attrs);this.value='';}append(...x){this.children.push(...x)}replaceChildren(...x){this.children=x}showModal(){}close(){}remove(){}get text(){return this.children.map(x=>typeof x==='string'?x:x.text).join('')}}
const el=(t,a,...x)=>new E(t,a,x),btn=(t,f)=>el('button',{click:f},t),input=(p,t='input')=>el(t,{placeholder:p});
function find(e,fn){if(typeof e==='string')return null;if(fn(e))return e;for(const c of e.children){const m=find(c,fn);if(m)return m}return null}
const button=(body,t)=>find(body,e=>e.tag==='button'&&e.text===t);
test('tools are manual, only exact branch RPC on tab and stock change; channel does not send and excluded numbers scoped',async()=>{
 const body=el('body',{}),calls=[];let available=true;
 const rpc=async(name,args)=>{calls.push({name,args});if(name.endsWith('menu_ajustes')){if(args.p_accion==='stock')available=args.p_datos.disponible;return{categorias:[{nombre:'Empanadas',productos:[{id:'item',nombre:'Carne',disponible:available}]}]};}if(name.endsWith('canal_config'))return{url:'',plantilla:'{{enlace}}'};if(name.endsWith('whatsapp_excluidos'))return{numeros:[{numero:'+12025550199',nombre:'Test'}]};throw Error('Unexpected RPC');};
 assert.equal(createLocalTools({sucursal:'s1',nivel:'ver',rpc,el,btn,input,body}),null);const t=createLocalTools({sucursal:'s1',nivel:'gestionar',rpc,el,btn,input,body,confirm:()=>true});
 assert.deepEqual(calls,[]);await t.open('menu');assert.equal(calls.length,1);assert.equal(calls[0].args.p_sucursal,'s1');
 await button(body,'Disponible ✓').click();assert.equal(calls.length,2);assert.deepEqual(calls[1].args,{p_sucursal:'s1',p_accion:'stock',p_datos:{id:'item',disponible:false}});assert(button(body,'Sin stock'));
 await t.open('excluidos');assert.equal(calls.length,3);await button(body,'Quitar').click();assert.equal(calls.length,4);assert.equal(calls[3].args.p_accion,'quitar');
 await t.open('canal');assert.equal(calls.length,5);await button(body,'Guardar canal').click();assert.equal(calls.length,6);assert.equal(calls[5].args.p_accion,'guardar');assert(calls.every(c=>c.args.p_sucursal==='s1'));assert(!calls.some(c=>/invitar|gateway|bandeja|tomar/.test(c.name)));t.close();await t.open('menu');assert.equal(calls.length,6);
});
