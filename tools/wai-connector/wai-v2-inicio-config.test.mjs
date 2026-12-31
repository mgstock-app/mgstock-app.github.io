import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
import {initialPollDefinition,projectInitialMenu} from './v2-inicio-menu-contract.mjs';
const sql=readFileSync(new URL('./wai-v2-inicio-config.sql',import.meta.url),'utf8');
test('Local scope, order link, canonical ids, role/version isolation',async()=>{
 const db=new PGlite();
 const a='10000000-0000-0000-0000-000000000001',b='10000000-0000-0000-0000-000000000002';
 try{
 await db.exec("create schema gestlok_chat_private;create schema auth;create role anon;create role authenticated;create table gestlok_chat_private.sucursales(id uuid primary key,activa boolean);create table gestlok_chat_private.wai_autogestion(sucursal_id uuid primary key,config jsonb);create table gestlok_chat_private.wai_atencion_config(sucursal_id uuid primary key,pedidos boolean);create table gestlok_chat_private.wai_enlaces_pedidos(sucursal_id uuid primary key,url text);create function auth.uid() returns uuid language sql as $$select '10000000-0000-0000-0000-000000000001'::uuid$$;create function gestlok_chat_private.wai_portal_nivel(s uuid) returns text language sql as $$select case when s=auth.uid() then 'configurar' else 'ver' end$$;create function gestlok_chat_private.wai_configuracion_local_autorizada(s uuid) returns boolean language sql as $$select s=auth.uid()$$;create function gestlok_chat_private.wai_v2_menu_normalizar(t text) returns text language sql as $$select lower(t)$$;");
 await db.exec(sql);
 await db.query('insert into gestlok_chat_private.sucursales values ($1,true),($2,true)',[a,b]);
 await db.query('insert into gestlok_chat_private.wai_atencion_config values ($1,true),($2,true)',[a,b]);
 await db.query("insert into gestlok_chat_private.wai_enlaces_pedidos values ($1,'https://pedido.example/a'),($2,'http://pedido.example/b')",[a,b]);
 const read=async s=>(await db.query('select gestlok_chat_private.wai_v2_inicio_menu($1) as v',[s])).rows[0].v;
 assert.deepEqual((await read(a)).opciones.map(x=>x.id),['catalogo','horario','pedido','humano']);
 assert.deepEqual((await read(b)).opciones.map(x=>x.id),['catalogo','horario','humano']);
 await db.query('insert into gestlok_chat_private.wai_autogestion values ($1,$2)',[b,JSON.stringify({inicio:{pregunta:'Hola B',opciones:[{id:'catalogo',label:'Carta B'},{id:'carta_123',label:'Unsupported'},{id:'humano',label:'Equipo B'}]}})]);
 assert.deepEqual((await read(b)).opciones.map(x=>x.id),['catalogo','humano']);
 const m={pregunta:'Hola A',opciones:[{id:'catalogo',label:'La carta'},{id:'pedido',label:'Ordenar ahora'}]};
 const write=async(s,v,version)=>(await db.query('select public.gestlok_chat_wai_v2_inicio_config($1,$2,$3) as v',[s,JSON.stringify(v),version])).rows[0].v;
 assert.equal(await write(b,m,0),null);assert.equal((await write(a,m,0)).version,1);
 assert.equal((await read(a)).pregunta,'Hola A');assert.notEqual((await read(b)).pregunta,'Hola A');
 await assert.rejects(write(a,m,0),/configuración cambió/i);
 assert.deepEqual(initialPollDefinition(await read(a)),{name:'Hola A',choices:[['La carta','Carta'],['Ordenar ahora','Pedido']]});
 assert.equal(projectInitialMenu({pregunta:'Hola',opciones:[{id:'__proto__',label:'A'},{id:'pedido',label:'B'}]}),null);
 assert.equal(projectInitialMenu({pregunta:'Hola',opciones:[{id:'pedido',label:'Sí'},{id:'humano',label:'Si'}]}),null);
 await assert.rejects(write(a,{pregunta:'https://unsafe.example',opciones:m.opciones},1),/inválido/i);
 assert.equal((await db.query("select has_function_privilege('anon','public.gestlok_chat_wai_v2_inicio_config(uuid,jsonb,integer)','EXECUTE') as v")).rows[0].v,false);
 await db.query("delete from gestlok_chat_private.wai_enlaces_pedidos where sucursal_id=$1",[a]);assert.equal(await read(a),null);
 }finally{await db.close()}
});
