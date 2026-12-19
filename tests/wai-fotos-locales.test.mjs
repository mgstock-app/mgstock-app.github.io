import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';

const sql=readFileSync('entornos/sql/wai-fotos-locales-y-operacion.sql','utf8');
const a='10000000-0000-4000-8000-000000000000';
const b='20000000-0000-4000-8000-000000000000';
const uid='30000000-0000-4000-8000-000000000000';
const file='80000000-0000-4000-8000-000000000000.jpg';
const fakeUrl=s=>'https://example.invalid/storage/v1/object/public/gestlok-chat-cartas/'+s+'/'+file;

test('Fotos WAI: aislamiento de sucursal, objeto existente y versión del editor',async()=>{
 const db=new PGlite();
 try{
  await db.exec(`
create role anon;create role authenticated;
create schema auth;create schema storage;create schema gestlok_chat_private;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.actor',true),'')::uuid $$;
create table storage.objects(bucket_id text,name text);
alter table storage.objects enable row level security;
create table gestlok_chat_private.sucursales(id uuid primary key,nombre text,slug text,activa boolean);
create table gestlok_chat_private.wai_carta_paginas(sucursal_id uuid,clave text,titulo text,imagen_url text,orden int,editada_at timestamptz,primary key(sucursal_id,clave));
create function gestlok_chat_private.wai_portal_nivel(s uuid) returns text language sql stable as $$select case when auth.uid()='${uid}' and s='${a}' then 'gestionar' end$$;
create function gestlok_chat_private.wai_imagen_permitida(s uuid,u text) returns boolean language sql stable as $$select true$$;
create function gestlok_chat_private.wai_link_resena_activo(s uuid) returns text language sql stable as $$select null::text$$;
insert into gestlok_chat_private.sucursales values ('${a}','Sucursal futura','futura',true),('${b}','Otra sucursal','otra',true);
insert into gestlok_chat_private.wai_carta_paginas values ('${a}','carta','Carta','anterior',0,'2026-12-19'),('${b}','carta','Carta','sin tocar',0,'2026-12-19');
insert into storage.objects values ('gestlok-chat-cartas','${a}/${file}'),('gestlok-chat-cartas','${b}/${file}');
select set_config('test.actor','${uid}',false);
`.replaceAll('\${','${'));
  // Scope, row-guard and preview use the actual migration; franchise integration is tested separately.
  await db.exec(sql.slice(sql.indexOf('create or replace function public.gestlok_chat_wai_aviso_retira')));
  const call=(s,k=null,v=null,u=null)=>db.query('select public.gestlok_chat_wai_fotos_locales($1,$2,$3,$4) v',[s,k,v,u]);
  const version=(await call(a)).rows[0].v[0].version;
  await assert.rejects(call(b),{code:'42501'});
  await assert.rejects(call(a,'carta',version,fakeUrl(b)),{code:'22023'});
  await assert.rejects(call(a,'carta',version,fakeUrl(a).replace(file,'90000000-0000-4000-8000-000000000000.jpg')),{code:'22023'});
  const saved=(await call(a,'carta',version,fakeUrl(a))).rows[0].v[0];
  assert.equal(saved.imagen_url,fakeUrl(a));
  assert.equal((await db.query('select imagen_url from gestlok_chat_private.wai_carta_paginas where sucursal_id=$1',[b])).rows[0].imagen_url,'sin tocar');
  await assert.rejects(call(a,'carta',version,fakeUrl(a)),{code:'40001'});
  const permission=(s)=>db.query('select public.gestlok_chat_wai_fotos_puede_subir($1) v',[s+'/'+file]);
  assert.equal((await permission(a)).rows[0].v,true);
  assert.equal((await permission(b)).rows[0].v,false);
  const aviso=(s)=>db.query('select public.gestlok_chat_wai_aviso_retira($1) v',[s]);
  assert.match((await aviso(a)).rows[0].v,/Sucursal futura/);
  await assert.rejects(aviso(b),{code:'42501'});
  assert.equal((await db.query("select has_function_privilege('anon','public.gestlok_chat_wai_fotos_locales(uuid,text,text,text)','EXECUTE') v")).rows[0].v,false);
 }finally{await db.close();}
});
