import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
const migration=readFileSync('entornos/sql/wai-operador-escritura-permisos.sql','utf8');
const definition=(path,name,end='end\\$\\$;')=>readFileSync('entornos/sql/'+path,'utf8')
 .match(new RegExp('create or replace function public\\.'+name+'\\([\\s\\S]*?'+end,'i'))[0];
const real=[
 definition('wai-contactos-alias-agenda.sql','gestlok_chat_wai_contacto_alias'),
 definition('wai-votaciones-definitivas.sql','gestlok_chat_wai_mensaje_accion'),
 definition('wai-interacciones-generales.sql','gestlok_chat_wai_atencion_accion'),
 definition('wai-postventa-cuatro-horas.sql','gestlok_chat_wai_pedido','end\\$function\\$\\s*;'),
 definition('wai-conversaciones-privadas.sql','gestlok_chat_wai_conversacion')
].join('\n');
const A='00000000-0000-4000-8000-000000000001',B='00000000-0000-4000-8000-000000000002';
const U='00000000-0000-4000-8000-000000000011';
const H='00000000-0000-4000-8000-000000000021',HB='00000000-0000-4000-8000-000000000022';
const M='00000000-0000-4000-8000-000000000031',MB='00000000-0000-4000-8000-000000000032';
const P='00000000-0000-4000-8000-000000000041',PB='00000000-0000-4000-8000-000000000042';
test('WAI mutation buttons require the management role; visibility already guarded and reads unchanged',async()=>{
 const db=new PGlite(),q=(s,p=[])=>db.query(s,p);
 try{
 await db.exec(`
 create schema auth; create schema gestlok_chat_private;
 create role anon;create role authenticated;
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
 create function gestlok_chat_private.wai_portal_nivel(p_sucursal uuid) returns text language sql stable as $$
 select case when p_sucursal='${A}'::uuid then current_setting('test.nivel',true) else null end$$;
 create function gestlok_chat_private.whatsapp_exclusion_key(p text) returns text language sql immutable as $$select p$$;
 create table gestlok_chat_private.wai_pilotos(id uuid primary key,sucursal_id uuid,habilitacion_id uuid,tester text,cancelado boolean default false,vence_at timestamptz default(now()+interval '1 hour'),creado_at timestamptz default now());
 create function gestlok_chat_private.wai_hilo(p gestlok_chat_private.wai_pilotos) returns uuid language sql stable as $$select p.id$$;
 create function gestlok_chat_private.wai_piloto_vigente(p gestlok_chat_private.wai_pilotos) returns boolean language sql stable as $$select not p.cancelado and p.vence_at>now()$$;
 create table gestlok_chat_private.wai_mensajes(id uuid primary key,piloto_id uuid,direccion text,creado_por uuid,wa_id text,wa_ruta text,estado text,eliminado_at timestamptz,accion_estado text,creado_at timestamptz default now(),accion_tipo text,accion_texto text,accion_solicitada_at timestamptz,accion_reservada_at timestamptz,wa_accion_id text,accion_entregada_at timestamptz,cancelada_at timestamptz,evento text,jid text,interaccion jsonb);
 create table gestlok_chat_private.wai_alias_contactos(sucursal_id uuid,numero_clave text,alias text,actualizado_por uuid,actualizado_at timestamptz,primary key(sucursal_id,numero_clave));
 create table gestlok_chat_private.wai_atencion_hilos(hilo_id uuid primary key,manual boolean default false,pendiente boolean default true,pedido_solicitado_at timestamptz,actualizado_at timestamptz);
 create table gestlok_chat_private.wai_pedidos(id uuid primary key,hilo_id uuid,estado text,valoracion text,resuelto_at timestamptz,actualizado_at timestamptz);
 create table gestlok_chat_private.sucursales(id uuid primary key);
 create table gestlok_chat_private.wai_conversacion_visibilidad(sucursal_id uuid,hilo_id uuid primary key,estado text,hasta timestamptz,usuario_id uuid);
 create table public.fixture_writes(n int);insert into public.fixture_writes values(0);
 insert into gestlok_chat_private.wai_pilotos(id,sucursal_id,habilitacion_id,tester) values('${H}','${A}','${A}','+12025550101'),('${HB}','${B}','${B}','+12025550101');
 insert into gestlok_chat_private.wai_mensajes(id,piloto_id,direccion,creado_por,wa_id,wa_ruta,estado) values('${M}','${H}','salida','${U}','fake-wa','12025550101@s.whatsapp.net','aceptado'),('${MB}','${HB}','salida','${U}','fake-2','12025550101@s.whatsapp.net','aceptado');
 insert into gestlok_chat_private.wai_atencion_hilos(hilo_id) values('${H}'),('${HB}');
 insert into gestlok_chat_private.wai_pedidos(id,hilo_id,estado,valoracion) values('${P}','${H}','entregado','problema'),('${PB}','${HB}','entregado','problema');
 insert into gestlok_chat_private.wai_conversacion_visibilidad values('${A}','${H}','archivada',now(),'${U}'),('${B}','${HB}','archivada',now(),'${U}');
 create function public.gestlok_chat_wai_bandeja(p_sucursal uuid,p_accion text,p_piloto uuid,p_texto text,p_evento text)
 returns jsonb language plpgsql security definer set search_path='' as $f$
 begin
 if gestlok_chat_private.wai_portal_nivel(p_sucursal) is null then raise exception 'Sin permiso' using errcode='42501';end if;
 if p_accion='responder' then
  if not exists(select 1 from gestlok_chat_private.wai_pilotos where id=p_piloto and sucursal_id=p_sucursal) then raise exception 'Conversación no disponible';end if;
  update public.fixture_writes set n=n+1;
  return jsonb_build_object('ok',true);
 end if;
 return jsonb_build_object('chats','[]'::jsonb);
 end$f$;
 `);
 await db.exec(real);
 const visBefore=(await q("select pg_get_functiondef('public.gestlok_chat_wai_conversacion(uuid,uuid,text)'::regprocedure) d")).rows[0].d;
 await db.exec(migration);await db.exec(migration);
 const visAfter=(await q("select pg_get_functiondef('public.gestlok_chat_wai_conversacion(uuid,uuid,text)'::regprocedure) d")).rows[0].d;
 assert.equal(visAfter,visBefore);
 const role=(nivel,uid=U)=>q("select set_config('test.nivel',$1,false),set_config('test.uid',$2,false)",[nivel,uid]);
 const actions=(local=A,hilo=H,mensaje=M,pedido=P)=>[
  ()=>q("select public.gestlok_chat_wai_bandeja($1,'responder',$2,'hola',null)",[local,hilo]),
  ()=>q("select public.gestlok_chat_wai_atencion_accion($1,$2,'manual',null)",[local,hilo]),
  ()=>q("select public.gestlok_chat_wai_contacto_alias($1,$2,'Alias')",[local,hilo]),
  ()=>q("select public.gestlok_chat_wai_mensaje_accion($1,$2,$3,'editar','QA')",[local,hilo,mensaje]),
  ()=>q("select public.gestlok_chat_wai_pedido($1,$2,'resolver',$3,null,2,null)",[local,hilo,pedido]),
  ()=>q("select public.gestlok_chat_wai_conversacion($1,$2,'restaurar')",[local,hilo])
 ];
 const snapshot=async()=> (await q(`select
 (select n from public.fixture_writes) enviados,
 (select count(*)::int from gestlok_chat_private.wai_alias_contactos) aliases,
 (select count(*)::int from gestlok_chat_private.wai_mensajes where accion_estado is not null) editados,
 (select count(*)::int from gestlok_chat_private.wai_atencion_hilos where manual) manuales,
 (select count(*)::int from gestlok_chat_private.wai_pedidos where resuelto_at is not null) resueltos,
 (select count(*)::int from gestlok_chat_private.wai_conversacion_visibilidad) ocultos`)).rows[0];
 const empty=await snapshot();
 for(const [nivel,uid] of [['ver',U],['otro',U],['gestionar','']]){
  await role(nivel,uid);
  for(const run of actions())await assert.rejects(run(),e=>e.code==='42501'&&/Sin permiso/.test(e.message));
 }
 await role('gestionar');
 for(const run of actions(B,HB,MB,PB))await assert.rejects(run(),e=>e.code==='42501');
 // A claimed local A must also reject a target owned by B.
 for(const run of actions(A,HB,MB,PB))await assert.rejects(run(),/no disponible|Prueba no disponible/);
 assert.deepEqual(await snapshot(),empty);
 await role('ver');
 for(const read of ['listar','contacto','hilo'])
  assert.deepEqual((await q('select public.gestlok_chat_wai_bandeja($1,$2,$3,null,null) r',[A,read,H])).rows[0].r,{chats:[]});
 assert.deepEqual(await snapshot(),empty);
 await role('gestionar');
 for(const [i,run] of actions().entries()){await run();if(i===1)assert.equal((await snapshot()).manuales,1);}
 assert.deepEqual(await snapshot(),{enviados:1,aliases:1,editados:1,manuales:0,resueltos:1,ocultos:1});
 await role('configurar');
 await q("update gestlok_chat_private.wai_mensajes set accion_estado=null where id=$1",[M]);
 for(const [i,run] of actions().entries()){await run();if(i===1)assert.equal((await snapshot()).manuales,1);}
 assert.deepEqual(await snapshot(),{enviados:2,aliases:1,editados:1,manuales:0,resueltos:1,ocultos:1});
 }finally{await db.close();}
});
