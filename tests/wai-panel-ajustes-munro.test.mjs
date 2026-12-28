import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
const sql=readFileSync('entornos/sql/wai-panel-ajustes-munro.sql','utf8');
test('Caja 3: sólo Munro autorizado, ventana cerrada y cambios explícitos conservan imagen',async()=>{
 const db=new PGlite();
 try{
 await db.exec(`
 create role anon;create role authenticated;create schema auth;create schema gestlok_chat_private;
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
 create table gestlok_chat_private.wai_piloto_entorno(habilitado boolean);insert into gestlok_chat_private.wai_piloto_entorno values(false);
 create table gestlok_chat_private.wai_piloto_consumo(habilitado boolean);insert into gestlok_chat_private.wai_piloto_consumo values(false);
 create table gestlok_chat_private.respaldo_test(habilitado boolean);insert into gestlok_chat_private.respaldo_test values(false);
 create function gestlok_chat_private.wai_respaldo_habilitado() returns boolean language sql stable as $$select habilitado from gestlok_chat_private.respaldo_test limit 1$$;
 create table gestlok_chat_private.wai_panel_lectura_munro_control(desde timestamptz,hasta timestamptz);
 create table gestlok_chat_private.sucursales(id uuid primary key,slug text);
 insert into gestlok_chat_private.sucursales values('00000000-0000-0000-0000-000000000001','mi-gusto-munro'),('00000000-0000-0000-0000-000000000002','mi-gusto-torcuato');
 create function gestlok_chat_private.wai_portal_nivel(uuid) returns text language sql stable as $$select 'configurar'::text$$;
 create function gestlok_chat_private.wai_migusto_enlace(uuid) returns text language sql stable as $$select 'https://example.invalid/tienda'::text$$;
 create table gestlok_chat_private.anuncio(sucursal uuid primary key,texto text,imagen text,modo text);
 insert into gestlok_chat_private.anuncio values('00000000-0000-0000-0000-000000000001','Original','https://example.invalid/imagen.png','ambos'),('00000000-0000-0000-0000-000000000002','Otro','otra','ambos');
 create function public.gestlok_chat_wai_publicidad_config(s uuid,a text,t text,i text,m text) returns jsonb language plpgsql as $$
 begin if a='guardar' then update gestlok_chat_private.anuncio set texto=t,imagen=i,modo=m where sucursal=s;end if;
 return (select jsonb_build_object('sucursal_id',s,'texto',texto,'imagen_url',imagen,'modo',modo) from gestlok_chat_private.anuncio where sucursal=s);end$$;
 create function public.gestlok_chat_wai_canal_config(s uuid,a text,u text,t text) returns jsonb language sql as $$select jsonb_build_object('sucursal_id',s,'url',u,'plantilla',t)$$;
 `);
 await db.exec(sql);
 const state='select public.gestlok_chat_wai_panel_ajustes_estado() as v',call='select public.gestlok_chat_wai_panel_ajustes_munro($1,$2,$3,$4,$5) as v';
 const user='00000000-0000-0000-0000-000000000099',suc='00000000-0000-0000-0000-000000000001';
 await db.exec('set role anon');await assert.rejects(db.query(state),/permission denied/i);
 await db.exec("set role authenticated;set test.uid='"+user+"'");await assert.rejects(db.query(state),/Sin permiso/);
 await assert.rejects(db.query(call,['publicidad','obtener',null,null,null]),/Sin permiso/);
 await db.exec("reset role;update gestlok_chat_private.wai_panel_ajustes_munro_control set sucursal_id='"+suc+"',usuario_id='"+user+"',desde=now(),hasta=now()+interval '10 minutes';set role authenticated");
 await db.exec("set test.uid='00000000-0000-0000-0000-000000000098'");await assert.rejects(db.query(state),/Sin permiso/);
 await db.exec("set test.uid='"+user+"'");assert.equal((await db.query(state)).rows[0].v.sucursal_id,suc);
 const initial=(await db.query(call,['publicidad','obtener',null,null,null])).rows[0].v;assert.equal(initial.texto,'Original');
 const saved=(await db.query(call,['publicidad','guardar','Nuevo','https://evil.invalid/remove','ambos'])).rows[0].v;assert.equal(saved.texto,'Nuevo');assert.equal(saved.imagen_url,initial.imagen_url);
 await assert.rejects(db.query(call,['enlaces','guardar','x',null,null]),/Sección inválida/);
 await db.exec('reset role');assert.equal((await db.query("select texto from gestlok_chat_private.anuncio where sucursal='00000000-0000-0000-0000-000000000002'")).rows[0].texto,'Otro');
 await db.exec("insert into gestlok_chat_private.wai_panel_lectura_munro_control values(now(),now()+interval '1 minute');set role authenticated");await assert.rejects(db.query(state),/Sin permiso/);
 await db.exec('reset role;delete from gestlok_chat_private.wai_panel_lectura_munro_control;update gestlok_chat_private.wai_piloto_entorno set habilitado=true;set role authenticated');await assert.rejects(db.query(state),/Sin permiso/);
 }finally{await db.close();}
});
