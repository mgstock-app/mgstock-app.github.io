import test from 'node:test';import assert from 'node:assert/strict';import {PGlite} from '@electric-sql/pglite';import{createHash}from'node:crypto';import{readFile}from'node:fs/promises';
const S='gestlok_chat_private',id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),digest=t=>createHash('sha256').update(t).digest('hex'),file=n=>readFile(new URL(n,import.meta.url),'utf8');
test('optional central: a new local uses browser QR, no installer, activates only on exact confirmed signed pairing, then pause/resume',async()=>{const db=new PGlite();try{
 await db.exec(`create schema ${S};create schema auth;create schema gestlok_platform;create role anon;create role authenticated;create role service_role;create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;create function ${S}.es_creadora_chat() returns boolean language sql stable as $$select auth.uid()='${id(99)}'::uuid$$;create function gestlok_platform.require_admin() returns uuid language sql stable as $$select auth.uid()$$;create function ${S}.wai_portal_nivel(s uuid) returns text language sql stable as $$select case when s='${id(10)}' and auth.uid()='${id(98)}' then 'configurar' when s='${id(20)}' and auth.uid()='${id(97)}' then 'configurar' end$$;create table ${S}.sucursales(id uuid primary key,tenant_id uuid,local_id text,activa boolean,slug text,nombre text);create table ${S}.whatsapp_premium_habilitaciones(id uuid primary key,tenant_id uuid,local_id text,numero text,habilitada boolean);`);
 for(const t of ['wai_piloto_entorno','wai_piloto_consumo','wai_respaldo_control'])await db.exec(`create table ${S}.${t}(id boolean primary key,habilitado boolean);insert into ${S}.${t} values(true,false);`);
 await db.exec(`create table ${S}.wai_piloto_ambito_v2(id boolean primary key,hasta timestamptz);insert into ${S}.wai_piloto_ambito_v2 values(true,null);`);
 for(const f of ['wai-v2-relevo-contract.sql','wai-v2-comercial-contract.sql','wai-v2-device-lifecycle-contract.sql','wai-v2-central-registry-contract.sql','wai-v2-gateway-commercial.sql','wai-v2-commercial-enrollment.sql','wai-v2-commercial-pairing.sql','wai-v2-pc-autonomia.sql','wai-v2-pc-arranque.sql','wai-v2-central-autogestion.sql'])await db.exec(await file('./'+f));
 const q=async(s,p=[]) =>(await db.query(s,p)).rows,val=async(s,p=[]) =>(await q(s,p))[0].v;const setUser=n=>q("select set_config('test.uid',$1,false)",[id(n)]);
 for(const n of [10,20]){await q(`insert into ${S}.sucursales values($1,$2,$3,true,$3,$3)`,[id(n),id(n),'local-'+n]);await q(`insert into ${S}.whatsapp_premium_habilitaciones values($1,$2,$3,$4,true)`,[id(n+1),id(n),'local-'+n,'+12025550'+String(n).padStart(3,'0')]);}
 const c=id(90),raw='c'.repeat(64),pcRaw='d'.repeat(64),publicKey=JSON.stringify({kty:'RSA',e:'AQAB',n:'a'.repeat(342)}),envelope=JSON.stringify({clave:'a'.repeat(342),iv:'a'.repeat(16),cifrado:'a'.repeat(24)});
 const ask=(n=10)=>val('select public.gestlok_chat_wai_v2_central_qr_pedir($1,$2::jsonb,true) v',[id(n),publicKey]);
 await setUser(99);assert.equal((await val('select public.gestlok_chat_wai_v2_admin_central($1,$2,true) v',[c,digest(raw)])).registrado,true);
 assert.equal(await val('select public.gestlok_chat_wai_v2_admin_autogestion(true,true) v'),true);
 await setUser(98);assert.equal(await ask(),null); // central is not running/prepared
 await setUser(99);assert.equal(await val('select public.gestlok_chat_wai_v2_admin_preparar_central($1,true,true) v',[c]),true);
 await setUser(98);assert.equal(await ask(20),null);const r=await ask();assert.equal(r.estado,'pendiente');
 assert.equal(await val(`select count(*)::int v from ${S}.wai_v2_comercial_pc`),0);assert.equal(await val(`select activo v from ${S}.wai_v2_comercial_global where id`),false);
 assert.equal(await val('select public.gestlok_chat_wai_v2_gateway_bootstrap($1,$2,$3,$4,$5,$6) v',[c,raw,id(10),r.equipo,r.instancia,digest(pcRaw)]),true);
 const pair=(op,num=null,env=null,t=pcRaw)=>val('select public.gestlok_chat_wai_v2_gateway_parear($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb) v',[id(10),id(11),r.equipo,r.instancia,t,op,r.orden,num,env]);
 assert.equal(await pair('solicitar',null,null,'b'.repeat(64)),null);assert.equal((await pair('solicitar')).estado,'autorizado');assert.equal(await pair('confirmar','12025550010'),null);
 assert.equal((await pair('publicar',null,envelope)).estado,'qr');assert.equal(await pair('confirmar','12025550020'),null);assert.equal(await val(`select activo v from ${S}.wai_v2_comercial_global where id`),false);
 assert.equal((await pair('confirmar','12025550010')).estado,'confirmado');
 assert.equal((await val('select public.gestlok_chat_wai_v2_qr_estado($1,$2) v',[id(10),r.orden])).arranque,'activado');
 assert.equal(await val(`select count(*)::int v from ${S}.wai_v2_comercial_locales where activo`),1);
 assert.equal(await val(`select habilitada v from ${S}.wai_v2_comercial_central_locales where sucursal_id=$1`,[id(10)]),true);
 assert.equal(await val('select public.gestlok_chat_wai_v2_pc_pausar($1,true) v',[id(10)]),true);
 assert.equal(await val(`select habilitada v from ${S}.wai_v2_comercial_central_locales where sucursal_id=$1`,[id(10)]),false);
 assert.equal(await val('select public.gestlok_chat_wai_v2_central_encender($1,true) v',[id(20)]),false);
 assert.equal(await val('select public.gestlok_chat_wai_v2_central_encender($1,true) v',[id(10)]),true);
 await setUser(99);assert.equal(await val('select public.gestlok_chat_wai_v2_admin_autogestion(false,true) v'),true);
 await setUser(98);assert.equal(await val('select public.gestlok_chat_wai_v2_central_encender($1,true) v',[id(10)]),false);assert.equal(await val(`select count(*)::int v from ${S}.wai_v2_comercial_locales where activo`),0);
 }finally{await db.close();}});
