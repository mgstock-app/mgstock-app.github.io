import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {botonesBienvenida, responder, estadoInicial, textoPago, enlacePedidoExterno} from '../public/chat/motor.js';
const catalogo={categorias:[],productos:[]};
const local=(slug,url,extra={})=>({slug,empresa:'Comercio',nombre:slug,modo_pedido:'enlace',
 pedido_externo:{url,texto:'¡Hola! Pedido:\n'+url},acepta_envio:true,acepta_retiro:true,...extra});
const stores=[
 local('munro','https://tepido.com.ar/pedir?a=Mi-Gusto-Munro&qr=X',{canal_url:'https://whatsapp.com/channel/CanalMunro',resena_url:'https://g.page/r/Munro/review'}),
 local('torcuato','https://tepido.com.ar/pedir?a=Mi-Gusto-Don-Torcuato&qr=X',{resena_url:'https://g.page/r/Torcuato/review'})];
for(const s of stores){
 test(s.slug+' muestra el enlace correcto, sin carrito ni comando de pedido',()=>{
  for(const entrada of [{boton:'pedido_externo'},{texto:'Hola y el pedido'},{texto:'Quiero hacer un pedido'},{boton:'programar_si'}]){
   const r=responder({sucursal:s,catalogo,estado:estadoInicial(),entrada});
   assert.equal(r.mensajes[0].enlace_pedido,s.pedido_externo.url);
   assert.equal(r.mensajes[0].texto,s.pedido_externo.texto);
   assert.equal(r.accion,undefined);
   assert.deepEqual(r.estado.carrito,[]);
  }
  const cerrado={...s,atencion:{habilitado:true,abierto:false,proximo_texto:'mañana'}};
  const r=responder({sucursal:cerrado,catalogo,entrada:{boton:'pedido_externo'}});
  assert.equal(r.mensajes[0].enlace_pedido,s.pedido_externo.url);
  assert.equal(r.accion,undefined);
  const botones=botonesBienvenida(s,catalogo);
  assert.ok(botones.some(b=>b.id==='pedido_externo'));
  assert.ok(botones.some(b=>b.id==='web_carta'));
  assert.equal(botones.some(b=>b.id==='canal_web'),Boolean(s.canal_url));
 });
}
test('sin enlace o URL maliciosa el botón no aparece y no crea un carrito',()=>{
 for(const url of ['','javascript:alert(1)','https://user:pw@evil.example']){
  const s=local('x',url);
  assert.equal(enlacePedidoExterno(s),'');
  assert.equal(botonesBienvenida(s,catalogo).some(b=>b.id==='pedido_externo'),false);
  const r=responder({sucursal:s,catalogo,entrada:{boton:'pedido_externo'}});
  assert.equal(r.accion,undefined);
  assert.equal(r.mensajes[0].enlace_pedido,undefined);
 }
});
test('sin modo externo las otras empresas mantienen el carrito',()=>{
 const s={nombre:'Otro comercio'};
 assert.equal(botonesBienvenida(s,catalogo)[0].id,'carta');
 assert.equal(responder({sucursal:s,catalogo,entrada:{boton:'carta'}}).mensajes[0].tipo,'carta');
});
test('medios por modalidad corresponden al local; solo activos',()=>{
 const s=local('x','https://example.org',{wai_medios_pago:{retiro:[{nombre:'Efectivo',activo:true},{nombre:'Desactivado',activo:false}],delivery:[{nombre:'Transferencia',activo:true}]}});
 assert.equal(textoPago(s),'Retiro en el local: Efectivo.\nDelivery: Transferencia.');
});
test('WAI Web no sondea clientes sin soporte/pedido; deja WhatsApp y push en pausa',()=>{
 const js=readFileSync(new URL('../public/chat/chat.js',import.meta.url),'utf8');
 const panel=readFileSync(new URL('../public/chat/panel/panel.js',import.meta.url),'utf8');
 const edge=readFileSync(new URL('../supabase/functions/gestlok-chat/index.ts',import.meta.url),'utf8');
 assert.match(js,/modo_pedido==='enlace'&&!S.soportePendiente&&!\['pendiente','confirmado'\].includes/);
 assert.match(js,/!DEMO&&S.sucursal\?\.modo_pedido!=='enlace'&&window.GestLokChatPush/);
 assert.match(panel,/if\(ADMIN_CONFIG\|\|WAI_SLUG\|\|webEnlace\)return/);
 assert.match(edge,/sucursal.modo_pedido !== "enlace" && textoOriginal/);
});
