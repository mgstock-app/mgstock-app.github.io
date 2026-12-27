import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
const sql=readFileSync('entornos/sql/wai-whatsapp-ligero-senal-v3.sql','utf8');
const id='00000000-0000-4000-8000-000000000001', rev='00000000-0000-4000-8000-000000000002', other='00000000-0000-4000-8000-000000000003', key='a'.repeat(64);
test('señal ligera combina control autorizado y bandeja sin habilitar ningún otro local',async()=>{
 const db=new PGlite();
 try{
 await db.exec(`create role anon;create role authenticated;create schema gestlok_chat_private;
 create table gestlok_chat_private.wai_piloto_entorno(id boolean primary key,habilitado boolean);
 insert into gestlok_chat_private.wai_piloto_entorno values(true,false);
 create table gestlok_chat_private.qa_control(pilot boolean,scope uuid,verified boolean,signals integer,admissions integer);
 insert into gestlok_chat_private.qa_control values(false,'${id}',false,0,0);
 create function gestlok_chat_private.wai_piloto_consumo_vigente() returns boolean language sql as $$select pilot from gestlok_chat_private.qa_control$$;
 create function gestlok_chat_private.wai_central_lineas() returns table(id uuid,sucursal uuid) language sql as $$select scope,scope from gestlok_chat_private.qa_control where pilot$$;
 create function gestlok_chat_private.wai_web_ligero(uuid) returns boolean language sql as $$select $1='${id}'::uuid$$;
 create function public.gestlok_chat_wai_senal_v2(uuid,text,uuid,text,text,text) returns jsonb language plpgsql as $$begin
  if $1<>'${id}'::uuid or $2<>'${key}' then return null;end if;
  update gestlok_chat_private.qa_control set signals=signals+1,verified=($4='conectado' and $5='+541100000001');
  return jsonb_build_object('habilitada',true,'revision','${rev}','numero','+541100000001');end$$;
 create function public.gestlok_chat_wai_ensayos_autorizados_v2(uuid,text,uuid,boolean) returns jsonb language plpgsql as $$begin
  if $1<>'${id}'::uuid or $2<>'${key}' or $3<>'${rev}'::uuid or not $4 or not (select verified from gestlok_chat_private.qa_control) then return null;end if;
  update gestlok_chat_private.qa_control set admissions=admissions+1;
  return jsonb_build_object('ensayos','[]'::jsonb,'recepcion_entrante',true);end$$;
 ${sql}`);
 const q=async(s,args=[]) => (await db.query(s,args)).rows;
 const privileges=(await q(`select has_function_privilege('anon','public.gestlok_chat_wai_senal_ligera_v3(uuid,text,uuid,text,text,text)','execute') as anon, has_function_privilege('authenticated','public.gestlok_chat_wai_senal_ligera_v3(uuid,text,uuid,text,text,text)','execute') as authenticated`))[0];
 assert.deepEqual(privileges,{anon:true,authenticated:false});
 const call=async(local=id,k=key,revision=rev,estado='conectado',numero='+541100000001') => (await q('select public.gestlok_chat_wai_senal_ligera_v3($1,$2,$3,$4,$5) as r',[local,k,revision,estado,numero]))[0].r;
 assert.equal(await call(),null,'paused');
 await db.exec('update gestlok_chat_private.qa_control set pilot=true;update gestlok_chat_private.wai_piloto_entorno set habilitado=true;');
 assert.equal(await call(other),null,'different line');
 assert.equal(await call(id,'b'.repeat(64)),null,'wrong key');
 assert.equal((await call(id,key,null,'reconectando')).piloto,null);
 assert.equal((await call(id,key,other)).piloto,null,'stale revision');
 assert.equal((await call(id,key,rev,'conectado','+541100009999')).piloto,null,'wrong number');
 const ok=await call();assert.equal(ok.habilitada,true);assert.deepEqual(ok.piloto,{ensayos:[],recepcion_entrante:true});
 assert.equal((await q('select admissions from gestlok_chat_private.qa_control'))[0].admissions,1);
 await db.exec('update gestlok_chat_private.qa_control set pilot=false');assert.equal(await call(),null,'cutoff');
 }finally{await db.close();}
});
