import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
const sql=readFileSync('entornos/sql/wai-ayuda-app-migusto.sql','utf8');
const normalizar=readFileSync('entornos/sql/wai-carta-y-pedidos.sql','utf8').match(/create or replace function gestlok_chat_private\.wai_normalizar\([\s\S]*?\$\$;/i)?.[0];
test('WAI Mi Gusto: identifica ayuda y conserva compras y reclamos',async()=>{
 const db=new PGlite();
 try{
  assert.ok(normalizar);
  await db.exec('create schema gestlok_chat_private; create role anon; create role authenticated;'+normalizar+sql.slice(0,sql.indexOf('do $patch$')));
  for(const [texto,esperado] of [
   ['Ayuda',true],['No puedo registrarme',true],['No sé cómo pedir',true],['Necesito ayuda con la app',true],
   ['No me llega el código',true],['¿Me pueden ayudar?',true],['Quiero hablar con una persona',true],
   ['¿Cómo me registro?',true],['No puedo hacer un pedido',true],['No me funciona la aplicación',true],
   ['Gracias',false],['No necesito ayuda',false],['Gracias por la ayuda',false],
   ['6 empanadas',false],['Me faltaron 3 empanadas',false],['No me llegó el pedido',false]
  ]){
   const {rows}=await db.query('select gestlok_chat_private.wai_migusto_pide_ayuda($1) as ok',[texto]);
   assert.equal(rows[0].ok,esperado,texto);
  }
  const {rows}=await db.query("select has_function_privilege('anon','gestlok_chat_private.wai_migusto_pide_ayuda(text)','execute') as anon,has_function_privilege('authenticated','gestlok_chat_private.wai_migusto_pide_ayuda(text)','execute') as authenticated");
  assert.deepEqual(rows[0],{anon:false,authenticated:false});
 } finally {await db.close();}
});
test('WAI ayuda: mensaje aprobado y derivación antes de redirigir el pedido',()=>{
 assert.ok(sql.includes("'¡Por supuesto! 😊 Estamos para ayudarte.'||chr(10)||"));
 assert.ok(sql.includes("'En breve, una persona de nuestro equipo te va a asesorar'"));
 assert.ok(sql.includes('set pendiente=true,manual=true'));
 assert.ok(sql.includes("x.evento<>'agente:'||m.id"));
 assert.ok(sql.includes('$new$||origen'));
});
