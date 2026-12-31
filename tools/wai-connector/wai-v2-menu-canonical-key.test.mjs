import test from 'node:test';import assert from 'node:assert/strict';import{readFile}from'node:fs/promises';import{PGlite}from'@electric-sql/pglite';
const S='gestlok_chat_private',id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),hash=c=>c.repeat(64);
test('manual menu canonical AR, +E164 and historical digits preserve role, scope, confirmation and dedup',async()=>{const db=new PGlite();try{
 await db.exec(`create schema ${S};create schema auth;create role anon;create role authenticated;
 create function auth.uid() returns uuid language sql stable as $$select '${id(99)}'::uuid$$;
 create function ${S}.wai_portal_nivel(uuid) returns text language sql stable as $$select case when $1 in ('${id(1)}','${id(2)}') then 'gestionar' else 'ver' end$$;
 create function ${S}.wai_v2_comercial_epoca() returns uuid language sql stable as $$select '${id(5)}'::uuid$$;
 create function ${S}.wai_v2_excluido(uuid,text) returns boolean language sql stable as $$select false$$;
 create function ${S}.wai_v2_menu_responder(uuid,text) returns jsonb language sql stable as $$select '{"texto":"Menú ficticio"}'::jsonb$$;
 create table ${S}.wai_v2_comercial_locales(sucursal_id uuid primary key,epoca uuid,activo boolean,desde timestamptz,hasta timestamptz);
 create table ${S}.wai_v2_contactos(sucursal_id uuid,clave text,telefono text,manual boolean,pendiente boolean,bienvenida_at timestamptz,actualizado_at timestamptz,primary key(sucursal_id,clave));
 create table ${S}.wai_v2_comercial_trabajos(sucursal_id uuid,evento text,tipo text,destino text,texto text,epoca_global uuid,epoca_local uuid,vence_at timestamptz,menu_consulta text,unique(sucursal_id,evento));
 insert into ${S}.wai_v2_comercial_locales select x,'${id(6)}',true,now()-interval '1 minute',now()+interval '1 minute' from unnest(array['${id(1)}'::uuid,'${id(2)}','${id(3)}']) x;
 insert into ${S}.wai_v2_contactos(sucursal_id,clave,telefono,manual,pendiente) values ('${id(1)}','AR:1100000000','5491100000000',true,true),('${id(1)}','+14155550123','14155550123',true,true),('${id(1)}','12025559010','12025559010',true,true),('${id(2)}','AR:1100000001','5491100000001',true,true),('${id(3)}','AR:1100000000','5491100000000',true,true);`);
 await db.exec(await readFile(new URL('./wai-v2-menu-canonical-key-candidate.sql',import.meta.url),'utf8'));
 const call=async(s,k,e,confirm=true)=>(await db.query('select public.gestlok_chat_wai_v2_enviar_menu($1,$2,$3,$4) as r',[s,k,e,confirm])).rows[0].r;
 await db.exec('set role anon');await assert.rejects(call(id(1),'AR:1100000000',hash('a')),/permission denied/i);await db.exec('reset role;set role authenticated');
 assert.equal(await call(id(1),'AR:1100000000',hash('a'),false),null);assert.equal(await call(id(1),'AR:1100000001',hash('a')),null);assert.equal(await call(id(3),'AR:1100000000',hash('a')),null);assert.equal(await call(id(1),'AR:123',hash('a')),null);
 for(const [i,k] of ['AR:1100000000','+14155550123','12025559010'].entries()){const e=hash('abc'[i]);assert.deepEqual(await call(id(1),k,e),{ok:true,duplicado:false});assert.deepEqual(await call(id(1),k,e),{ok:true,duplicado:true});}
 await db.exec('reset role');const rows=(await db.query('select sucursal_id,destino from '+S+'.wai_v2_comercial_trabajos order by evento')).rows;assert.deepEqual(rows.map(x=>x.destino),['5491100000000','14155550123','12025559010']);assert.ok(rows.every(x=>x.sucursal_id===id(1)));assert.equal((await db.query('select count(*)::int n from '+S+'.wai_v2_contactos where manual')).rows[0].n,2);
 }finally{await db.close()}});
