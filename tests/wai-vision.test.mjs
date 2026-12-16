import {test} from 'node:test';
import assert from 'node:assert/strict';
import {classifyImage,parseClassification,UNKNOWN,validImage} from '../supabase/functions/gestlok-wai-vision/vision.mjs';
const base64='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aMZkAAAAASUVORK5CYII=';
const config={provider:'openai',key:'test-only'};
const response=(category,confidence=0.99,visualEvidence=true)=>({ok:true,json:async()=>({choices:[{message:{content:JSON.stringify({category,confidence,visualEvidence})}}]})});
test('recibe bytes reales aun sin texto, no solo palabras clave',async()=>{
 const result=await classifyImage({mime:'image/png',base64,config,fetchImpl:async(url,r)=>{
  const body=JSON.parse(r.body);
  assert.equal(url,'https://api.openai.com/v1/chat/completions');
  assert.equal(body.messages[1].content[1].image_url.url,'data:image/png;base64,'+base64);
  assert.equal(r.redirect,'error');
  return response('comprobante');
 }});
 assert.deepEqual(result,{category:'comprobante',confidence:0.99});
});
test('reclamo con contexto acotado y datos textuales enmascarados',async()=>{
 const result=await classifyImage({mime:'image/png',base64,config,context:['Me llegó quemada','mi cuenta 1234567890 usuario@example.com'],fetchImpl:async(u,r)=>{
  const text=JSON.parse(r.body).messages[1].content[0].text;
  assert.match(text,/quemada/);assert.doesNotMatch(text,/1234567890|usuario@example.com/);
  return response('reclamo');
 }});
 assert.equal(result.category,'reclamo');
});
test('incertidumbre, ausencia de evidencia, categorías inventadas o salida maliciosa: desconocida',()=>{
 for(const raw of ['{}','no json','{"category":"comprobante","confidence":0.2,"visualEvidence":true}','{"category":"reclamo","confidence":0.99,"visualEvidence":false}','{"category":"pago_acreditado","confidence":1,"visualEvidence":true}','{"category":"comprobante","confidence":2,"visualEvidence":true}'])assert.deepEqual(parseClassification(raw),UNKNOWN);
});
test('imagen desconocida o API caída, no inventa un resultado',async()=>{
 for(const fetchImpl of [async()=>response('desconocida'),async()=>({ok:false}),async()=>{throw Error('red');}])assert.deepEqual(await classifyImage({mime:'image/png',base64,config,fetchImpl}),UNKNOWN);
});
test('formato, ausencia de credencial y URL no permitida: no llama al proveedor',async()=>{
 const fetchImpl=async()=>assert.fail('no debe llamar');
 assert.equal(validImage('image/jpeg',base64),false);
 for(const args of [{mime:'image/jpeg',base64,config},{mime:'image/png',base64,config:{provider:'openai'}},{mime:'image/png',base64,config:{...config,url:'https://example.com'}}])assert.deepEqual(await classifyImage({...args,fetchImpl}),UNKNOWN);
});
test('Anthropic recibe imagen como base64 y no un enlace público',async()=>{
 let result=await classifyImage({mime:'image/png',base64,config:{provider:'anthropic',key:'test-only'},fetchImpl:async(u,r)=>{
  const image=JSON.parse(r.body).messages[0].content[0];
  assert.deepEqual(image,{type:'image',source:{type:'base64',media_type:'image/png',data:base64}});
  return {ok:true,json:async()=>({content:[{type:'text',text:'{"category":"reclamo","confidence":0.9,"visualEvidence":true}'}]})};
 }});
 assert.equal(result.category,'reclamo');
});
