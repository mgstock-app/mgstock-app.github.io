import {createWaiCommercialHttp,issueCommercialTicket} from '../tools/wai-connector/v2-http-commercial.mjs';
import assert from 'node:assert/strict';import {generateKeyPairSync,randomUUID}from'node:crypto';
const a='11111111-1111-1111-1111-111111111111',b='22222222-2222-2222-2222-222222222222';
const raw='a'.repeat(64),ticketKey='b'.repeat(64),scope={sucursal:a,linea:a,equipo:a,instancia:a,generacion:a};
const {privateKey}=generateKeyPairSync('ed25519');const ticket=issueCommercialTicket({key:ticketKey,kind:'equipo',scope,raw,expires:Date.now()+60000});
let d=0,result;const http=createWaiCommercialHttp({privateKey,ticketKey,rateGate:()=>true,db:{centralControl:()=>null,deviceControl:()=>null,confirm:()=>null,operation:(s,t,n,data)=>{d++;assert.deepEqual(s,scope);assert.equal(t,raw);if(n==='tomar')assert.deepEqual(Object.keys(data),['peticion']);else {assert.equal(n,'resultado');assert.equal(data.media_enviada,true);}return result}}});
const request=async(extra={},overrides={})=>http(new Request('https://fixture.invalid/operacion',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+raw,'x-wai-ticket':ticket,...overrides},body:JSON.stringify({scope,name:'tomar',data:{peticion:randomUUID()},...extra})}));
const base={estado:'reservado',trabajo_id:randomUUID(),reserva:randomUUID(),tipo:'texto',destino:'15555550101',texto:'Carta',mas:false,interno:'secret fixture'};
result={...base,interaccion:{consulta:'inicio',internal:'secret'}};let r=await request();assert.equal(r.status,200);let out=await r.json();assert.deepEqual(out.interaccion,{consulta:'inicio'});assert(!('interno'in out));
const categorias=['Promociones de almuerzo','Promociones de empanadas','Empanadas clásicas y premium','Pizzas Family','Pizzas INDI y promociones'];result={...base,interaccion:{consulta:'carta',categorias,extra:'hidden'}};out=await(await request()).json();assert.deepEqual(out.interaccion,{consulta:'carta',categorias});
for(const i of [{consulta:'inventada',categorias},{consulta:'carta',categorias:['x','X']},{consulta:'carta',categorias:['a\n','b']},{consulta:'carta',categorias:['a'.repeat(61)]},{consulta:'carta',categorias:Array(9).fill('x')}]){
 result={...base,interaccion:i};out=await(await request()).json();assert(!('interaccion'in out));
}
result={...base,interaccion:{consulta:'foto_nav',categoria:'pizzas family',otras:true,promos:false,pedido:true,internal:'secret'}};out=await(await request()).json();assert.deepEqual(out.interaccion,{consulta:'foto_nav',categoria:'pizzas family',otras:true,promos:false,pedido:true});
for(const i of [{consulta:'foto_nav',categoria:'https://bad.invalid',otras:true,promos:false,pedido:true},{consulta:'foto_nav',categoria:'pizzas',otras:true,promos:false,pedido:'true'},{consulta:'foto_nav',categoria:'x'.repeat(91),otras:true,promos:false,pedido:true}]){
 result={...base,interaccion:i};out=await(await request()).json();assert(!('interaccion'in out));
}
result={estado:'registrado',mas:true,internal:'secret'};out=await(await request({name:'resultado',data:{trabajo_id:randomUUID(),reserva:randomUUID(),estado:'enviado',media_enviada:true}})).json();assert.deepEqual(out,{estado:'registrado',mas:true});
assert.equal((await request({name:'resultado',data:{trabajo_id:randomUUID(),reserva:randomUUID(),estado:'incierto',media_enviada:true}})).status,400);
assert.equal((await request({name:'resultado',data:{trabajo_id:randomUUID(),reserva:randomUUID(),estado:'enviado',media_enviada:false}})).status,400);
const media={kind:'carta',sucursal:a,url:'https://gestlok.com.ar/chat/carta-wai/pizzas-family.jpg',bytes:275544,caption:'Foto',file:'not transmitted'};
result={...base,media,interaccion:{consulta:'inicio'},private:'other'};
out=await(await request()).json();assert.deepEqual(out.media,{kind:'carta',sucursal:a,url:media.url,bytes:275544,caption:'Foto'});assert(!('interaccion'in out));assert(!('private'in out));
for(const m of [{...media,sucursal:b},{...media,bytes:275545},{...media,bytes:409601},{...media,url:media.url+'?x=1'},{...media,caption:'x'.repeat(2049)}]){
 result={...base,media:m};out=await(await request()).json();assert(!('media'in out));assert.equal(out.texto,'Carta');
}
result={...base,tipo:'publicidad',media};assert.equal((await request()).status,403);
const pub={url:'https://vgsepaaewbctjsjcpeta.supabase.co/storage/v1/object/public/gestlok-chat-cartas/'+a+'/33333333-3333-3333-3333-333333333333.jpg',bytes:4,caption:'Public'};result={...base,tipo:'publicidad',media:pub};assert.deepEqual((await(await request()).json()).media,pub);
const count=d;await request({scope:{...scope,sucursal:b}}).then(r=>assert.equal(r.status,403));await request({}, {'x-wai-ticket':'invalid'}).then(r=>assert.equal(r.status,403));await request({data:{peticion:randomUUID(),extra:'bad'}}).then(r=>assert.equal(r.status,400));assert.equal(d,count);
console.log('Signed gateway media and poll projection passed',d,'authorized calls');
