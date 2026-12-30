import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveLightResponse} from './v2-light-policy.mjs';
const cfg=(s,slug,host)=>({sucursal:s,slug,authorized:true,orderVerified:true,welcomeVerified:true,
 orderUrl:'https://'+host+'/pedir',orderTemplate:'¡Hola! Para realizar tu pedido, ingresá a nuestra tienda online.\n*{{enlace}}*',
 welcomeUrl:'https://gestlok.com.ar/chat/?s='+slug,welcomeTemplate:'¡Hola! Ingresá a {{enlace}}'});
const a=cfg('a','local-a','pedido-a.example.com'),b=cfg('b','local-b','pedido-b.example.com');
const call=(message,config=a,extra={})=>resolveLightResponse({message,scope:{sucursal:config.sucursal},config,verified:true,...extra});
test('generic greeting and order intent, correct local and editable exact message',()=>{
 assert.equal(call('Hola').text,'¡Hola! Ingresá a '+a.welcomeUrl);
 for(const msg of ['Hola y el pedido','Quiero realizar un pedido','te pido una cosa','quiero comprar'])assert.equal(call(msg).text,'¡Hola! Para realizar tu pedido, ingresá a nuestra tienda online.\n*'+a.orderUrl+'*');
 assert.equal(call('Hola',b).text,'¡Hola! Ingresá a '+b.welcomeUrl);
 assert.match(call('Pedido',b).text,/pedido-b/);assert.doesNotMatch(call('Pedido',b).text,/pedido-a/);
 assert.deepEqual(call('Hola',a,{welcomeSent:true}),{action:'none'});
});
test('human priority, duplicates and isolation, unknown codes no automatic reply',()=>{
 for(const m of ['Hola necesito ayuda con el pedido','no me deja hacer un pedido','quiero cancelar mi pedido','cuanto tarda','ya pagué','foto','hola quiero hablar con una persona'])assert.equal(call(m).action,'human');
 for(const f of ['manual','duplicate','excluded','old'])assert.equal(call('pedido',a,{[f]:true}).action,'none');
 assert.equal(call('pedido',a,{scope:{sucursal:'b'}}).action,'none');
 assert.equal(call('pedido',a,{verified:false}).action,'none');
 assert.equal(call('pedido',{...a,authorized:false}).action,'none');
});
test('invalid or unverified URL, cross-location link, and template with injected old URL fail safely',()=>{
 assert.equal(call('pedido',{...a,orderUrl:null}).action,'human');
 assert.equal(call('pedido',{...a,orderVerified:false}).action,'human');
 assert.equal(call('Hola',{...a,welcomeUrl:b.welcomeUrl}).action,'human');
 assert.equal(call('pedido',{...a,orderUrl:'http://pedido-a.example.com'}).action,'human');
 assert.equal(call('pedido',{...a,orderTemplate:'viejo https://other.example.com {{enlace}}'}).text,'Para realizar tu pedido, ingresá a: '+a.orderUrl);
});

test('direct written food orders without greeting, price questions and complaints stay human',()=>{
 for(const m of ['2 empanadas de carne','Hola, 3 pizzas','quiero una pizza','una docena de empanadas','4 DE JAMÓN'])assert.equal(call(m).kind,'pedido',m);
 assert.deepEqual(call('2 empanadas',a,{orderRecentlySent:true}),{action:'none'});
 for(const m of ['cuánto salen 2 empanadas','tienen 3 pizzas','problema con 2 empanadas','mi pedido de 3 pizzas'])assert.equal(call(m).action,'human',m);
});
