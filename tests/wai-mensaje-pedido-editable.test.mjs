import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';

const sql=readFileSync('entornos/sql/wai-mensaje-pedido-editable.sql','utf8');
test('WAI: plantilla privada por sucursal, permisos de administración, enlace propio y restauración',async()=>{
 const db=new PGlite();
 try{
  await db.exec(`
   create role anon; create role authenticated;
   create schema auth; create schema gestlok_chat_private; create schema gestlok_platform;
   create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
   create function gestlok_chat_private.es_creadora_chat() returns boolean language sql stable as $$select current_setting('test.admin',true)='1'$$;
   create function gestlok_platform.require_admin() returns uuid language plpgsql stable as $$begin if current_setting('test.admin',true) is distinct from '1' then raise exception 'Sin permiso' using errcode='42501';end if;return auth.uid();end$$;
   create table gestlok_chat_private.sucursales(id uuid primary key,tenant_id uuid,local_id text);
   create table gestlok_chat_private.wai_enlaces_pedidos(sucursal_id uuid primary key,url text);
   create table gestlok_chat_private.wai_mensajes(piloto_id uuid,direccion text,texto text,estado text,evento text,origen text,unique(piloto_id,direccion,evento));
   ${sql.slice(0,sql.indexOf('-- Reemplazos acotados'))}`);
  const munro='00000000-0000-4000-8000-000000000001',dt='00000000-0000-4000-8000-000000000002',tenant='cb0dc04a-9a13-434f-a3d0-47f1d8f39670',otro='00000000-0000-4000-8000-000000000009';
  for(const [id,local] of [[munro,'munro'],[dt,'dt']]){
   await db.query('insert into gestlok_chat_private.sucursales values($1,$2,$3)',[id,tenant,local]);
   await db.query('insert into gestlok_chat_private.wai_enlaces_pedidos values($1,$2)',[id,'https://example.com/'+local]);
  }
  const rpc=(accion,local,t=null,empresa=tenant)=>db.query('select public.gestlok_chat_wai_admin_mensaje_pedido($1,$2,$3,$4) as r',[accion,empresa,local,t]).then(r=>r.rows[0].r);
  await assert.rejects(()=>rpc('obtener','munro'),/Solo administradora/);
  await db.exec(`set test.uid='${otro}';set test.admin='0'`);
  await assert.rejects(()=>rpc('guardar','munro','No autorizado {{enlace}}'),/Solo administradora/);
  await db.exec("set test.admin='1'");
  const defaultMunro=await rpc('obtener','munro');
  assert.match(defaultMunro.plantilla,/Bienvenido a Mi Gusto/);
  await assert.rejects(()=>rpc('obtener','munro',null,otro),/Local no perteneciente/);
  await assert.rejects(()=>rpc('guardar','munro','Sin enlace'),/incluí/);
  await assert.rejects(()=>rpc('guardar','munro','{{enlace}} {{enlace}}'),/incluí/);
  await rpc('guardar','munro','Hola Munro 😊\n{{enlace}}');
  await rpc('guardar','dt','Hola Torcuato\n{{enlace}}');
  for(const [id,local,msg] of [[munro,'munro','Hola Munro 😊'],[dt,'dt','Hola Torcuato']]){
   const {rows}=await db.query('select gestlok_chat_private.wai_mensaje_pedido_render($1,$2) as mensaje',[id,'https://example.com/'+local]);
   assert.equal(rows[0].mensaje,msg+'\nhttps://example.com/'+local);
   assert.equal((await rpc('obtener',local)).plantilla,msg+'\n{{enlace}}');
  }
  await assert.rejects(()=>db.query('update gestlok_chat_private.wai_enlaces_pedidos set url=$1 where sucursal_id=$2',['https://example.com/'+ 'x'.repeat(950),munro]),/demasiado largos/);
  assert.equal((await rpc('restaurar','munro')).plantilla,defaultMunro.plantilla);
  assert.equal((await rpc('obtener','dt')).plantilla,'Hola Torcuato\n{{enlace}}');
  const {rows}=await db.query("select has_function_privilege('anon','public.gestlok_chat_wai_admin_mensaje_pedido(text,uuid,text,text)','execute') a,has_table_privilege('authenticated','gestlok_chat_private.wai_mensajes_pedido_config','select') b,has_function_privilege('authenticated','gestlok_chat_private.wai_pedido_encolar_enlace(uuid,text,text,text)','execute') c");
  assert.deepEqual(rows[0],{a:false,b:false,c:false});
 }finally{await db.close();}
});
