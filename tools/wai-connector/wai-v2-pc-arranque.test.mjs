import test from 'node:test';import assert from 'node:assert/strict';import {PGlite} from '@electric-sql/pglite';import {readFile} from 'node:fs/promises';
const S='gestlok_chat_private',id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),hash='a'.repeat(64),file=n=>readFile(new URL(n,import.meta.url),'utf8');
test('PC QR auto-start only after confirmed exact pairing, pause and manual resume; master cut blocks replay',async()=>{const db=new PGlite();try{
 await db.exec(`create schema ${S};create schema auth;create schema gestlok_platform;create role anon;create role authenticated;create role service_role;create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;create function ${S}.es_creadora_chat() returns boolean language sql stable as $$select auth.uid()='00000000-0000-4000-8000-000000000099'::uuid$$;create function gestlok_platform.require_admin() returns uuid language sql stable as $$select auth.uid()$$;create function ${S}.wai_portal_nivel(s uuid) returns text language sql stable as $$select case when s='${id(10)}' and auth.uid()='${id(98)}' then 'configurar' when s='${id(10)}' and auth.uid()='${id(97)}' then 'gestionar' when s='${id(20)}' and auth.uid()='${id(96)}' then 'configurar' end$$;create table ${S}.sucursales(id uuid primary key,tenant_id uuid,local_id text,activa boolean,slug text,nombre text);create table ${S}.whatsapp_premium_habilitaciones(id uuid primary key,tenant_id uuid,local_id text,numero text,habilitada boolean);`);
 for(const t of ['wai_piloto_entorno','wai_piloto_consumo','wai_respaldo_control'])await db.exec(`create table ${S}.${t}(id boolean primary key,habilitado boolean);insert into ${S}.${t} values(true,false);`);
 await db.exec(`create table ${S}.wai_piloto_ambito_v2(id boolean primary key,hasta timestamptz);insert into ${S}.wai_piloto_ambito_v2 values(true,null);`);
 for(const f of ['wai-v2-relevo-contract.sql','wai-v2-comercial-contract.sql','wai-v2-device-lifecycle-contract.sql','wai-v2-central-registry-contract.sql','wai-v2-gateway-commercial.sql','wai-v2-commercial-enrollment.sql','wai-v2-commercial-pairing.sql','wai-v2-pc-autonomia.sql','wai-v2-pc-arranque.sql'])await db.exec(await file('./'+f));
 const q=async(s,p=[]) =>(await db.query(s,p)).rows,val=async(s,p=[]) =>(await q(s,p))[0].v;const setUser=u=>q("select set_config('test.uid',$1,false)",[u]);
 for(const n of [10,20]){await q(`insert into ${S}.sucursales values($1,$2,$3,true,$3,$3)`,[id(n),id(n),'local-'+n]);await q(`insert into ${S}.whatsapp_premium_habilitaciones values($1,$2,$3,$4,true)`,[id(n+1),id(n),'local-'+n,'+12025550'+String(n).padStart(3,'0')]);}
 const enroll=(n=10,e=id(12),i=id(13),h=hash)=>val('select public.gestlok_chat_wai_v2_pc_registrar_local($1,$2,$3,$4,true) v',[id(n),e,i,h]);const ticket=(n=10,e=id(12),i=id(13),h=hash)=>val('select public.gestlok_chat_wai_v2_pc_ticket_local($1,$2,$3,$4) v',[id(n),e,i,h]);
 assert.equal(await enroll(),null);await setUser(id(97));assert.equal(await enroll(),null);await setUser(id(98));assert.equal(await enroll(20),null);
 // Use actual hash of a fixture raw token, long enough for production validation.
 const {createHash}=await import('node:crypto'),token='c'.repeat(64),digest=createHash('sha256').update(token).digest('hex');
 assert.equal((await enroll(10,id(12),id(13),digest)).registrado,true);
 assert.equal(await enroll(),null);assert.equal(await enroll(10,id(14),id(13),digest),null);assert.equal(await ticket(),null);assert.equal(await ticket(20),null);assert.equal(await ticket(10,id(12),id(99),digest),null);
 // PostgREST POST selects a read-only transaction for STABLE; the guard locks FOR SHARE.
 assert.equal(await val("select provolatile::text v from pg_proc where oid='public.gestlok_chat_wai_v2_pc_ticket_local(uuid,uuid,uuid,text)'::regprocedure"),'v');
 assert.deepEqual(await ticket(10,id(12),id(13),digest),{kind:'equipo',sucursal:id(10),equipo:id(12),hash:digest});
 assert.equal(await val(`select count(*)::int v from ${S}.wai_v2_centrales`),0);assert.equal(await val(`select count(*)::int v from ${S}.wai_v2_comercial_locales where activo`),0);
 const createRequest=()=>val('select public.gestlok_chat_wai_v2_pc_arranque_pedir($1,$2,$3,$4,true) v',[id(10),id(12),id(13),JSON.stringify({kty:'RSA',e:'AQAB',n:'a'.repeat(342)})]);assert.equal(await createRequest(),null);await setUser(id(99));assert.equal(await val('select public.gestlok_chat_wai_v2_admin_autogestion(true,true) v'),true);await setUser(id(98));const request=await createRequest();assert.equal(request.estado,'pendiente');
 const activate=(o=request.orden,t=token)=>val('select public.gestlok_chat_wai_v2_gateway_parear($1,$2,$3,$4,$5,$6,$7) v',[id(10),id(11),id(12),id(13),t,'activar',o]);
 assert.equal(await activate(),null);
 const paired=await val('select public.gestlok_chat_wai_v2_gateway_parear($1,$2,$3,$4,$5,$6,$7) v',[id(10),id(11),id(12),id(13),token,'solicitar',request.orden]);assert.equal(paired.estado,'autorizado');
 const envelope={clave:'a'.repeat(342),iv:'a'.repeat(16),cifrado:'a'.repeat(24)};
 const published=await val('select public.gestlok_chat_wai_v2_gateway_parear($1,$2,$3,$4,$5,$6,$7,null,$8) v',[id(10),id(11),id(12),id(13),token,'publicar',request.orden,JSON.stringify(envelope)]);assert.equal(published.estado,'qr');
 const wrong=await val('select public.gestlok_chat_wai_v2_gateway_parear($1,$2,$3,$4,$5,$6,$7,$8) v',[id(10),id(11),id(12),id(13),token,'confirmar',request.orden,'12025550999']);assert.equal(wrong,null);
 const finished=await val('select public.gestlok_chat_wai_v2_gateway_parear($1,$2,$3,$4,$5,$6,$7,$8) v',[id(10),id(11),id(12),id(13),token,'confirmar',request.orden,'12025550010']);assert.equal(finished.estado,'confirmado');
 assert.equal(await val(`select preparado v from ${S}.wai_v2_relevo_equipos where equipo_id=$1`,[id(12)]),true);
 assert.equal(await val(`select activo v from ${S}.wai_v2_comercial_global where id`),false);
 assert.equal(await activate(request.orden,'d'.repeat(64)),null);
 assert.deepEqual(await activate(),{estado:'activado'});
 assert.equal(await activate(),null);
 assert.equal(await val(`select count(*)::int v from ${S}.wai_v2_comercial_locales where activo`),1);
 assert.equal(await val(`select count(*)::int v from ${S}.wai_v2_centrales where activa`),0);
 // Another commercial store can activate independently while the first stays live.
 await setUser(id(96));const token2='d'.repeat(64),hash2=createHash('sha256').update(token2).digest('hex');
 assert.equal((await enroll(20,id(22),id(23),hash2)).registrado,true);
 const req2=await val('select public.gestlok_chat_wai_v2_pc_arranque_pedir($1,$2,$3,$4,true) v',[id(20),id(22),id(23),JSON.stringify({kty:'RSA',e:'AQAB',n:'a'.repeat(342)})]);
 const pair2=(op,num=null,env=null)=>val('select public.gestlok_chat_wai_v2_gateway_parear($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb) v',[id(20),id(21),id(22),id(23),token2,op,req2.orden,num,env&&JSON.stringify(env)]);
 assert.equal((await pair2('solicitar')).estado,'autorizado');assert.equal((await pair2('publicar',null,envelope)).estado,'qr');assert.equal((await pair2('confirmar','12025550020')).estado,'confirmado');
 assert.deepEqual(await pair2('activar'),{estado:'activado'});assert.equal(await val(`select count(*)::int v from ${S}.wai_v2_comercial_locales where activo`),2);
 await setUser(id(98));
 assert.equal(await val(`select public.gestlok_chat_wai_v2_pc_pausar($1,true) v`,[id(20)]),false);
 assert.equal(await val(`select public.gestlok_chat_wai_v2_pc_pausar($1,true) v`,[id(10)]),true);assert.equal(await val(`select activo v from ${S}.wai_v2_comercial_locales where sucursal_id=$1`,[id(20)]),true);
 assert.equal(await activate(),null);
 const manual=()=>val('select public.gestlok_chat_wai_v2_pc_arranque_pedir($1,$2,$3,null,true) v',[id(10),id(12),id(13)]);
 const start=await manual();assert.equal(start.estado,'pendiente');assert.deepEqual(await activate(start.orden),{estado:'activado'});
 assert.equal(await val('select public.gestlok_chat_wai_v2_admin_autogestion(false,true) v'),false);
 await setUser(id(99));assert.equal(await val('select public.gestlok_chat_wai_v2_admin_autogestion(false,true) v'),true);
 await setUser(id(98));assert.equal(await manual(),null);assert.equal(await activate(start.orden),null);
 assert.equal(await val(`select activo v from ${S}.wai_v2_comercial_global where id`),false);assert.equal(await val(`select count(*)::int v from ${S}.wai_v2_comercial_locales where activo`),0);
 await q(`update ${S}.wai_v2_relevo_equipos set autorizado=false where equipo_id=$1`,[id(12)]);assert.equal(await ticket(10,id(12),id(13),digest),null);
 }finally{await db.close();}});
