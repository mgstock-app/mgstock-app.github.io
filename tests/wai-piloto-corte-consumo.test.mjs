import test from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
test('solo central v3 vigente puede apagar el piloto por consumo, sin alterar respaldo o datos',async()=>{
 const db=new PGlite();
 await db.exec(`create schema gestlok_chat_private;
 create table gestlok_chat_private.wai_piloto_consumo(id boolean primary key,habilitado boolean);
 create table gestlok_chat_private.wai_piloto_entorno(id boolean primary key,habilitado boolean);
 create table gestlok_chat_private.wai_respaldo_control(id boolean primary key,habilitado boolean);
 create table gestlok_chat_private.wai_servidor_central(id boolean primary key,instancia uuid,vence_at timestamptz);
 create table gestlok_chat_private.ficticio_dato(id int);
 insert into gestlok_chat_private.wai_piloto_consumo values(true,true);
 insert into gestlok_chat_private.wai_piloto_entorno values(true,true);
 insert into gestlok_chat_private.wai_respaldo_control values(true,false);
 insert into gestlok_chat_private.wai_servidor_central values(true,'00000000-0000-0000-0000-000000000001',now()+interval '45 seconds');
 insert into gestlok_chat_private.ficticio_dato values(1);
 create function public.gestlok_chat_wai_central_sync(p_clave text,p_instancia uuid,p_accion text default 'sincronizar') returns jsonb language plpgsql security definer set search_path to '' as $$
 declare c gestlok_chat_private.wai_servidor_central;
 begin
 if p_clave<>'fake' then return null;end if;
 if not exists(select 1 from gestlok_chat_private.wai_piloto_consumo where id and habilitado) then return null;end if;
 if p_accion not in ('sincronizar_v3','liberar') or p_accion is null then return null;end if;
 select * into c from gestlok_chat_private.wai_servidor_central where id;
 if p_accion='liberar' then return jsonb_build_object('ok',true);end if;
 return jsonb_build_object('ok',true,'action',p_accion);
 end$$;`);
 const migration=readFileSync(new URL('../entornos/sql/wai-piloto-corte-consumo.sql',import.meta.url),'utf8');await db.exec(migration);await db.exec(migration);
 const q=async(clave='fake',instance='00000000-0000-0000-0000-000000000001')=>(await db.query(`select public.gestlok_chat_wai_central_sync($1,$2::uuid,'detener_consumo_v3') as result`,[clave,instance])).rows[0].result;
 assert.equal(await q('bad'),null);assert.equal(await q('fake','00000000-0000-0000-0000-000000000002'),null);
 await db.exec(`update gestlok_chat_private.wai_servidor_central set vence_at=now()-interval '1 seconds'`);assert.equal(await q(),null);
 await db.exec(`update gestlok_chat_private.wai_servidor_central set vence_at=now()+interval '45 seconds'`);assert.deepEqual(await q(),{ok:true,piloto_pausado:true});
 assert.deepEqual((await db.query(`select (select habilitado from gestlok_chat_private.wai_piloto_consumo) as gate,(select habilitado from gestlok_chat_private.wai_piloto_entorno) as wai,(select habilitado from gestlok_chat_private.wai_respaldo_control) as respaldo,(select count(*) from gestlok_chat_private.ficticio_dato) as datos`)).rows,[{gate:false,wai:false,respaldo:false,datos:1}]);
 assert.equal(await q(),null);await db.close();
});
