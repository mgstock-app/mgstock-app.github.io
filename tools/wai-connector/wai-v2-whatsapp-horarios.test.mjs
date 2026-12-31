import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
const read = name => readFileSync(new URL(name, import.meta.url), 'utf8');
const menu = read('./wai-v2-whatsapp-menu.sql');
const contract = read('./wai-v2-business-contract.sql');
const migration = read('./wai-v2-whatsapp-horarios.sql');
const extract = (src, name) => src.match(new RegExp('create or replace function gestlok_chat_private\\.'+name+'\\([\\s\\S]*?\\$\\$;', 'i'))[0];
test('Horarios y ubicación: scoped, bounded, no catalog snapshot or customer data', async () => {
 const db = new PGlite();
 const a='10000000-0000-0000-0000-000000000001', b='10000000-0000-0000-0000-000000000002', c='10000000-0000-0000-0000-000000000003', d='10000000-0000-0000-0000-000000000004';
 try {
  await db.exec(`create schema gestlok_chat_private;create role anon;create role authenticated;
  create table gestlok_chat_private.sucursales(id uuid primary key,activa boolean,horario text,direccion text,ubicacion_url text);
  create table gestlok_chat_private.enabled(id uuid primary key);
  create function gestlok_chat_private.wai_v2_menu_habilitado(p uuid) returns boolean language sql as 'select exists(select from gestlok_chat_private.enabled where id=p)';
  create function gestlok_chat_private.wai_v2_menu_filas_snapshot(p uuid) returns jsonb language plpgsql as $$begin raise exception 'unexpected catalog read';end$$;
  insert into gestlok_chat_private.sucursales values ('${a}', true,'11–16 / 18–00','Calle A 123',''), ('${b}',true,'10–12','Calle B 456','https://maps.example.test/b'), ('${c}',true,null,null,'http://insecure.test'), ('${d}',false,'NO PUBLICAR','NO PUBLICAR','https://maps.example.test/d');
  insert into gestlok_chat_private.enabled values ('${a}'),('${b}'),('${c}'),('${d}');`);
  await db.exec(extract(menu,'wai_v2_menu_normalizar'));await db.exec(extract(contract,'wai_v2_business_intent'));await db.exec(migration);
  const classify=async t=>(await db.query('select gestlok_chat_private.wai_v2_menu_consulta($1,gestlok_chat_private.wai_v2_business_intent($1)) as v',[t])).rows[0].v;
  for(const t of ['Horarios y ubicación','Ubicación','¿Dónde están?','Hola, horarios','3','¿A qué hora abren?','¿Están abiertos?']) assert.equal(await classify(t),'horarios',t);
  for(const t of ['Quiero hacer un pedido','Horarios y ubicación, necesito ayuda','Gracias','3 cosas','Necesito una persona','Mi pedido','Reclamo horarios']) assert.equal(await classify(t),null,t);
  assert.equal(await classify('Hola'),'inicio');assert.equal(await classify('Ver carta'),'carta');assert.equal(await classify('Ver promociones'),'promos');
  const respond=async (id,consulta='horarios')=>(await db.query('select gestlok_chat_private.wai_v2_menu_responder($1,$2) as v',[id,consulta])).rows[0].v;
  const x=await respond(a);assert.match(x.texto,/11–16 \/ 18–00/);assert.match(x.texto,/Calle A 123/);assert.doesNotMatch(x.texto,/Calle B|Mapa:|http/);assert.equal(Object.keys(x).join(','),'texto');
  const y=await respond(b);assert.match(y.texto,/10–12/);assert.match(y.texto,/Calle B 456/);assert.match(y.texto,/https:\/\/maps\.example\.test\/b/);assert.doesNotMatch(y.texto,/Calle A/);
  assert.equal(await respond(c),null);assert.equal(await respond(d),null);
  await db.exec(`update gestlok_chat_private.sucursales set horario=repeat('h',2000),direccion=repeat('d',2000),ubicacion_url='https://maps.example.test/'||repeat('x',650) where id='${a}';`);
  assert.ok((await respond(a)).texto.length<1800);
  await db.exec(`delete from gestlok_chat_private.enabled where id='${a}';`);assert.equal(await respond(a),null);
  assert.match((await respond(b,'inicio')).texto,/Horarios y ubicación/);
  await assert.rejects(respond(b,'carta'),/unexpected catalog read/);
 } finally {await db.close();}
});
