import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';

const migration=readFileSync('entornos/sql/wai-respuestas-automaticas.sql','utf8');
const elogios=readFileSync('entornos/sql/wai-migusto-elogios.sql','utf8').split('do $patch$')[0];
const js=readFileSync('public/chat/wai/wai.js','utf8');
const a='10000000-0000-4000-8000-000000000001',b='10000000-0000-4000-8000-000000000002',c='20000000-0000-4000-8000-000000000001';
const expected='¡Muchas gracias por tus lindas palabras! ❤️ Nos alegra mucho saber que tuviste una buena experiencia . ¡Te esperamos pronto!';

test('Catálogo SQL: edición, desactivación, variables y alcance local, con datos sintéticos',async()=>{
 const db=new PGlite();
 try{
  await db.exec(`create schema gestlok_chat_private; create role anon; create role authenticated;
  create table gestlok_chat_private.wai_pilotos(id uuid,sucursal_id uuid);
  create table gestlok_chat_private.config(s uuid primary key,c jsonb);
  create table gestlok_chat_private.cola(p uuid,e text,t text);
  create function gestlok_chat_private.wai_autog_config(s uuid) returns jsonb language sql as $$ select coalesce((select c from gestlok_chat_private.config where config.s=$1),'{}') $$;
  create function gestlok_chat_private.wai_pedido_encolar(p uuid,e text,t text) returns boolean language plpgsql as $$begin insert into gestlok_chat_private.cola values(p,e,t);return true;end$$;
  create function gestlok_chat_private.wai_normalizar(t text) returns text language sql as $$select trim(regexp_replace(translate(lower($1),'áéíóúü','aeiouu'),'[^a-zñ0-9 ]',' ','g'))$$;
  create function gestlok_chat_private.wai_regreso_problema(t text) returns boolean language sql as $$select false$$;
  create function gestlok_chat_private.wai_migusto_pide_ayuda(t text) returns boolean language sql as $$select false$$;`);
  await db.exec(elogios);
  // Solo funciones puras y cola sintética: el parche de motores reales se verifica en Testing.
  await db.exec(migration.replace(/^begin;\s*/,'').split('-- Sustituciones con anclas únicas')[0]);
  const qry=async(q,args=[])=> (await db.query(q,args)).rows[0]?.v;
  const text=(s,k,d={})=>qry('select gestlok_chat_private.wai_respuesta_texto($1,$2,$3::jsonb) v',[s,k,JSON.stringify(d)]);
  const catalog=await qry('select gestlok_chat_private.wai_respuestas_default() v');
  assert.equal(Object.keys(catalog).length,16);
  for(const s of [a,b,c])assert.equal(await text(s,'elogio'),expected);
  const save=(s,d)=>db.query('insert into gestlok_chat_private.config values ($1,$2::jsonb) on conflict(s) do update set c=excluded.c',[s,JSON.stringify({respuestas_automaticas:d})]);
  const validate=d=>db.query('select gestlok_chat_private.wai_validar_respuestas($1::jsonb)',[JSON.stringify(d)]);
  const edit={elogio:{habilitado:true,texto:'¡Gracias por tu comentario!'}};
  await validate(edit);await save(a,edit);
  assert.equal(await text(a,'elogio'),'¡Gracias por tu comentario!');
  assert.equal(await text(b,'elogio'),expected);assert.equal(await text(c,'elogio'),expected);
  await save(a,{elogio:{habilitado:false,texto:expected}});
  assert.equal(await text(a,'elogio'),null);
  assert.equal(await qry('select gestlok_chat_private.wai_encolar_respuesta_automatica(row($1::uuid,$1::uuid)::gestlok_chat_private.wai_pilotos,\'e\',\'elogio\') v',[a]),true);
  assert.equal(await qry('select count(*)::int v from gestlok_chat_private.cola'),0);
  await qry('select gestlok_chat_private.wai_encolar_respuesta_automatica(row($1::uuid,$1::uuid)::gestlok_chat_private.wai_pilotos,\'e\',\'elogio\') v',[b]);
  assert.equal(await qry('select count(*)::int v from gestlok_chat_private.cola'),1);
  assert.equal(await qry('select t v from gestlok_chat_private.cola'),expected);
  assert.match(await text(c,'local_cerrado',{empresa:'Tienda futura',apertura:'mañana a las 9'}),/Tienda futura[\s\S]*mañana a las 9/);
  assert.match(await text(c,'programacion_aceptada',{fecha:'martes 11:00'}),/martes 11:00/);
  await validate({local_cerrado:{habilitado:true,texto:'Abrimos {{apertura}}'}});
  for(const invalid of [
   {inventado:{habilitado:true,texto:'x'}},{elogio:{habilitado:'false',texto:'x'}},{elogio:{habilitado:true,texto:'  '}},
   {elogio:{habilitado:true,texto:'{{secreto}}'}},{local_cerrado:{habilitado:true,texto:'Cerrado'}},
   {local_cerrado:{habilitado:true,texto:'{{apertura}} {{apertura}}'}}
  ])await assert.rejects(validate(invalid));
  for(const t of ['Nos atendió Camila, muchas simpatía y buena onda','Excelente atención','Excelente servicio de reparación','Me encantó el resultado','Un lujo','Quiero felicitar al equipo'])
   assert.equal(await qry('select gestlok_chat_private.wai_elogio($1) v',[t]),true,t);
  for(const t of ['Excelente atención, quiero un corte','Excelente servicio, necesito reservar','Excelente pero llegó mal','¿Cuánto sale?','Dos camisas excelentes','Hola','Gracias'])
   assert.equal(await qry('select gestlok_chat_private.wai_elogio($1) v',[t]),false,t);
  await save(a,{});assert.equal(await text(a,'elogio'),expected);
 }finally{await db.close();}
});

test('Editor de respuestas usa API versionada y alcance de sucursal',()=>{
 const ed=js.slice(js.indexOf('async function renderAutomaticReplies('),js.indexOf('async function renderWaiStatistics('));
 assert.match(js,/\['Respuestas automáticas',h=>void renderAutomaticReplies\(h,true\)\]/);
 assert.match(js,/\['Respuestas base y reseña',h=>void renderAutomaticReplies\(h\)\]/);
 assert.match(ed,/localScope\?\(puedeEditarLocal\(\)\|\|sessionLocal\?\.nivel==='configurar'\)/);
 assert.match(ed,/rpc\('wai_respuestas_locales',\{p_sucursal:local,p_cambios:cambios,p_version:data.version\}\)/);
 assert.match(ed,/data\.locales\?\.\[key\]\|\|inherited/);
 assert.match(ed,/Volver al texto base/);
 assert.match(ed,/puedeEditarLocal\(\)/);
 assert.match(ed,/p_sucursal:local,p_accion:'guardar',p_version:data.version,p_config:draft/);
 assert.match(ed,/Restaurar predeterminado/);
 assert.match(ed,/Enviar automáticamente/);
 assert.match(ed,/Vista previa · no envía mensajes/);
 assert.match(ed,/saved.version!==result.version/);
 assert.match(migration,/wai_elogio\(t\) then return;end if/);
 assert.match(migration,/m.evento not like 'agente-voto:%' and gestlok_chat_private.wai_elogio/);
 assert.match(migration,/if t is null then return true;end if/);
 assert.match(migration,/revoke all on function[\s\S]*from public,anon,authenticated/);
 assert.match(migration,/^begin;/);
 assert.match(migration,/commit;\s*$/);
});
