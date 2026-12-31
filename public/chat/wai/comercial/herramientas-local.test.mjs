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

test('publicidad manager and admin: explicit local read/save/upload, bounded, no sends',async()=>{
 const branch='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222',origin='https://example.supabase.co';
 const id='12345678-1234-4234-8234-123456789abc',root=origin+'/storage/v1/object/public/gestlok-chat-cartas/',path=branch+'/ad345678-1234-4234-8234-123456789abc.jpg';
 for(const nivel of ['gestionar','configurar']){
  const body=el('body',{}),calls=[],uploads=[];let state={sucursal_id:branch,texto:'Hola',imagen_url:'',modo:'ambos'};
  const rpc=async(name,args)=>{calls.push({name,args});assert.equal(name,'gestlok_chat_wai_publicidad_config');assert.equal(args.p_sucursal,branch);if(args.p_accion==='guardar')state={...state,texto:args.p_texto,imagen_url:args.p_imagen_url,modo:args.p_modo};return state;};
  const storage={from:b=>{assert.equal(b,'gestlok-chat-cartas');return{upload:async(p,f,o)=>{uploads.push({p,size:f.size,o});return{data:{path:p}}},getPublicUrl:p=>({data:{publicUrl:root+p}})}}};
  const opts={sucursal:branch,nivel,rpc,el,btn,input,body,storage,storageOrigin:origin,randomUUID:()=>id,confirm:()=>true};
  assert.equal(createLocalTools({...opts,nivel:'ver'}),null);
  const tools=createLocalTools(opts);assert.equal(calls.length,0);assert.equal(uploads.length,0);await button(body,'Publicidad').click();assert.equal(calls.length,1);
  const file=find(body,e=>e.tag==='input'&&e.type==='file');file.files=[{type:'image/jpeg',size:409601}];await button(body,'Subir foto').click();assert.equal(uploads.length,0);
  file.files=[{type:'image/jpeg',size:409600}];await button(body,'Subir foto').click();assert.deepEqual(uploads,[{p:path,size:409600,o:{contentType:'image/jpeg',upsert:false}}]);assert.equal(calls.length,1);
  assert.equal(find(body,e=>e.tag==='img'),null);await button(body,'Ver foto').click();assert.equal(find(body,e=>e.tag==='img').src,root+path);
  find(body,e=>e.tag==='textarea').value='Nueva';find(body,e=>e.tag==='select').value='publicidad';await button(body,'Guardar publicidad').click();assert.equal(calls.length,2);assert.deepEqual(calls[1].args,{p_sucursal:branch,p_accion:'guardar',p_texto:'Nueva',p_imagen_url:root+path,p_modo:'publicidad'});
  find(body,e=>e.tag==='input'&&e.type==='file').files=[{type:'image/jpeg',size:409601}];await button(body,'Subir foto').click();assert.equal(uploads.length,1);await button(body,'Guardar publicidad').click();assert.equal(calls[2].args.p_imagen_url,root+path);
  await button(body,'Quitar foto').click();await button(body,'Guardar publicidad').click();assert.equal(calls[3].args.p_imagen_url,'');
  state={...state,imagen_url:root+other+'/'+id+'.jpg'};await tools.open('publicidad');await button(body,'Guardar publicidad').click();assert.equal(calls.length,5);tools.close();await tools.open('publicidad');assert.equal(calls.length,5);
 }
});


test('exclusions keep existing optional names, count, validate and add/remove with one explicit RPC each',async()=>{const body=el('body',{}),calls=[];let rows=[{numero:'+12025550199',nombre:null}];const rpc=async(name,args)=>{calls.push({name,args});assert.equal(name,'gestlok_chat_panel_whatsapp_excluidos');assert.equal(args.p_sucursal,'s2');if(args.p_accion==='agregar')rows.push({numero:args.p_numero,nombre:args.p_nombre});if(args.p_accion==='quitar')rows=rows.filter(n=>n.numero!==args.p_numero);return{cambio:true,numeros:rows};};const t=createLocalTools({sucursal:'s2',nivel:'configurar',rpc,el,btn,input,body,confirm:()=>true});assert.equal(calls.length,0);await t.open('excluidos');assert.match(body.text,/1 número excluido/);const phone=()=>find(body,e=>e.placeholder==='+54 9 11…');phone().value='invalid';await button(body,'Agregar número').click();assert.equal(calls.length,1);phone().value='+1 (202) 555-0198';find(body,e=>e.placeholder==='Identificador opcional').value='Ficticio';await button(body,'Agregar número').click();assert.deepEqual(calls.at(-1).args,{p_sucursal:'s2',p_accion:'agregar',p_numero:'+12025550198',p_nombre:'Ficticio'});assert.match(body.text,/2 números excluidos/);await button(body,'Quitar').click();assert.equal(calls.at(-1).args.p_accion,'quitar');assert.match(body.text,/1 número excluido/);await button(body,'Quitar').click();assert.match(body.text,/Todavía no hay números excluidos/);assert.equal(calls.length,4);t.close();});
