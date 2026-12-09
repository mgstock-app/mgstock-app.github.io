import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';

const sql=readFileSync('entornos/sql/wai-intencion-pedidos-migusto.sql','utf8');
const normalizar=readFileSync('entornos/sql/wai-carta-y-pedidos.sql','utf8').match(/create or replace function gestlok_chat_private\.wai_normalizar\([\s\S]*?\$\$;/i)?.[0];
const problema=readFileSync('entornos/sql/wai-enlace-pedido-cierre-regreso.sql','utf8').match(/create or replace function gestlok_chat_private\.wai_regreso_problema\([\s\S]*?\$f\$;/i)?.[0];

test('WAI Mi Gusto: intención natural, reclamos y consultas; URLs aisladas por local',async()=>{
 const db=new PGlite();
 try{
  assert.ok(normalizar&&problema);
  await db.exec(`create schema gestlok_chat_private; create role anon; create role authenticated;
   create table gestlok_chat_private.sucursales(id uuid primary key, tenant_id uuid);
   create table gestlok_chat_private.wai_enlaces_pedidos(sucursal_id uuid primary key,url text);
   ${normalizar}
   ${problema}
   ${sql.slice(0,sql.indexOf('-- Guardas contra'))}`);
  for(const [texto,detalle,esperado] of [
   ['Hola\nTe puedo pedir\n6 empanadas?\nCalle Ensayo 123\nPago con efectivo\n3 pollo y champiñones\n2 carne cortada cuchillo\n1 carne picante',false,true],
   ['Buenas, me podés mandar 6 empanadas?',false,true],['3 de jamón y queso',false,true],['Quiero hacer un pedido',false,true],
   ['Pago con efectivo',false,false],['Pago con efectivo',true,true],['Calle Ensayo 123',false,false],['Calle Ensayo 123',true,true],
   ['¿Cuánto salen 6 empanadas?',false,false],['Me faltaron 3 empanadas',false,false],['Me llegaron 6 empanadas',false,false],
   ['¿Me mandás la carta?',false,false],['¿Me podés mandar el alias?',false,false],['No puedo registrarme',true,false],
   ['Dónde está mi pedido de 6 empanadas',false,false],['Hola',false,false],['Hablar con una persona',false,false]
  ]){
   const {rows}=await db.query('select gestlok_chat_private.wai_migusto_intencion($1,$2) as ok',[texto,detalle]);
   assert.equal(rows[0].ok,esperado,texto);
  }
  const munro='00000000-0000-4000-8000-000000000001',torcuato='00000000-0000-4000-8000-000000000002',otro='00000000-0000-4000-8000-000000000003';
  const tenant='cb0dc04a-9a13-434f-a3d0-47f1d8f39670';
  for(const [id,empresa,url] of [[munro,tenant,'https://example.com/munro'],[torcuato,tenant,'https://example.com/torcuato'],[otro,otro,'https://example.com/otro']]){
   await db.query('insert into gestlok_chat_private.sucursales values($1,$2)',[id,empresa]);
   await db.query('insert into gestlok_chat_private.wai_enlaces_pedidos values($1,$2)',[id,url]);
   const {rows}=await db.query('select gestlok_chat_private.wai_migusto_enlace($1) as url',[id]);
   assert.equal(rows[0].url,id===otro?null:url);
  }
  const {rows}=await db.query("select has_function_privilege('anon','gestlok_chat_private.wai_migusto_enlace(uuid)','execute') as anon,has_function_privilege('authenticated','gestlok_chat_private.wai_migusto_enlace(uuid)','execute') as authenticated");
  assert.deepEqual(rows[0],{anon:false,authenticated:false});
 }finally{await db.close();}
});
