import {PGlite} from '@electric-sql/pglite';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const A='00000000-0000-4000-8000-000000000001',B='00000000-0000-4000-8000-000000000002',H='00000000-0000-4000-8000-000000000003',C='00000000-0000-4000-8000-000000000004';
test('conversaciones: permisos, aislamiento, protección comercial y reaparición ante nuevo mensaje',async()=>{
 const db=new PGlite();try{
 await db.exec(`create role anon;create role authenticated;create schema auth;create schema gestlok_chat_private;
 create function auth.uid() returns uuid language sql as $$select '${A}'::uuid$$;
 create function gestlok_chat_private.wai_portal_nivel(uuid) returns text language sql as $$select case when $1='${A}' then 'gestionar' when $1='${C}' then 'ver' end$$;
 create table gestlok_chat_private.sucursales(id uuid primary key);
 create table gestlok_chat_private.wai_pilotos(id uuid primary key,sucursal_id uuid,habilitacion_id uuid,tester text);
 create function gestlok_chat_private.wai_hilo(gestlok_chat_private.wai_pilotos) returns uuid language sql as $$select $1.id$$;
 create function gestlok_chat_private.whatsapp_exclusion_key(text) returns text language sql as $$select $1$$;
 create table gestlok_chat_private.wai_pedidos(hilo_id uuid,estado text,valoracion text,resuelto_at timestamptz);
 create table gestlok_chat_private.wai_atencion_hilos(hilo_id uuid,pedido_solicitado_at timestamptz);
 create table gestlok_chat_private.wai_mensajes(piloto_id uuid,direccion text,creado_at timestamptz);
 create function public.gestlok_chat_wai_bandeja(p_sucursal uuid,p_accion text default 'listar',p_piloto uuid default null,p_texto text default null,p_evento text default null) returns jsonb language sql security definer as $$
 with candidatos as (select *,tester as numero_clave from gestlok_chat_private.wai_pilotos where sucursal_id=p_sucursal)
 select jsonb_agg(jsonb_build_object('id',d.id,'linea',d.habilitacion_id)) from candidatos d$$;
 insert into gestlok_chat_private.sucursales values('${A}'),('${B}'),('${C}');
 insert into gestlok_chat_private.wai_pilotos values('${H}','${A}','${A}','ficticio');
 `);
 const sql=readFileSync('entornos/sql/wai-conversaciones-privadas.sql','utf8');await db.exec(sql);await db.exec(sql);
 const act=(s,a)=>db.query('select public.gestlok_chat_wai_conversacion($1,$2,$3)',[s,H,a]);
 const view=async()=> (await db.query('select public.gestlok_chat_wai_bandeja($1) as r',[A])).rows[0].r[0];
 await db.exec('set role anon');await assert.rejects(act(A,'eliminar'),/permission denied/);
 await db.exec('reset role;set role authenticated');await assert.rejects(act(B,'eliminar'),/Sin permiso/);
 await assert.rejects(act(C,'archivar'),/Sin permiso/);
 await assert.rejects(db.query('select * from gestlok_chat_private.wai_conversacion_visibilidad'),/permission denied/);
 await act(A,'archivar');assert.equal((await view()).visibilidad,'archivada');
 await act(A,'restaurar');assert.equal((await view()).visibilidad,null);
 await act(A,'eliminar');assert.equal((await view()).visibilidad,'eliminada');
 await db.exec(`reset role;insert into gestlok_chat_private.wai_mensajes values('${H}','entrada',clock_timestamp()+interval '1 second');set role authenticated`);
 assert.equal((await view()).visibilidad,null);
 await db.exec(`reset role;insert into gestlok_chat_private.wai_pedidos values('${H}','preparacion',null,null);set role authenticated`);
 await assert.rejects(act(A,'eliminar'),/Finalizá/);await assert.rejects(act(A,'archivar'),/Finalizá/);
 await db.exec(`reset role;update gestlok_chat_private.wai_pedidos set estado='entregado',valoracion='problema';set role authenticated`);
 await assert.rejects(act(A,'eliminar'),/reclamo/);
 await db.exec(`reset role;update gestlok_chat_private.wai_pedidos set resuelto_at=now();set role authenticated`);
 await act(A,'eliminar');await db.exec('reset role');
 assert.equal((await db.query('select count(*)::int n from gestlok_chat_private.wai_pedidos')).rows[0].n,1);
 assert.equal((await db.query('select count(*)::int n from gestlok_chat_private.wai_mensajes')).rows[0].n,1);
 }finally{await db.close();}
});
