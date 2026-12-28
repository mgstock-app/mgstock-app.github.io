import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
const sql=readFileSync('entornos/sql/wai-nuevo-chat-ambito-y-lectura-dirigida.sql','utf8');
const scopeSource=readFileSync('entornos/sql/wai-piloto-ambito-v2.sql','utf8');
const scope=scopeSource.slice(0,scopeSource.indexOf('-- Patch exact anchors')).replace('begin;','');
const source=readFileSync('entornos/sql/wai-nuevo-chat-munro.sql','utf8');
const nuevo=source.match(/create or replace function public\.gestlok_chat_wai_nuevo_chat[\s\S]*?end\$new\$;/)[0]
 .replace("s.slug='mi-gusto-munro'","s.activa")
 .replace('Nuevo chat disponible únicamente en Munro','Nuevo chat requiere un local de WAI habilitado');
const uid='00000000-0000-4000-8000-000000000010';
const L='00000000-0000-4000-8000-000000000001',R='00000000-0000-4000-8000-000000000002';
const X='00000000-0000-4000-8000-000000000101',Y='00000000-0000-4000-8000-000000000102',Z='00000000-0000-4000-8000-000000000103';
const I='00000000-0000-4000-8000-000000000201',J='00000000-0000-4000-8000-000000000202';
const E='00000000-0000-4000-8000-000000000301',P='00000000-0000-4000-8000-000000000401',Q='00000000-0000-4000-8000-000000000402',S='00000000-0000-4000-8000-000000000403';
const tester='+12025550177',other='+12025550178',hist='+12025550179',excluded='+12025550180';
test('Nuevo chat scope and explicit exact-contact / thread lookup (fictitious SQL)',async()=>{
 const db=new PGlite();
 const exec=q=>db.exec(q);
 const query=(q,p=[])=>db.query(q,p);
 try{
 await exec(`
 create role anon; create role authenticated;
 create schema gestlok_chat_private; create schema auth;
 create function auth.uid() returns uuid language sql stable as $$select current_setting('test.uid',true)::uuid$$;
 select set_config('test.uid','${uid}',false),set_config('test.nivel','gestionar',false);
 create function gestlok_chat_private.wai_portal_nivel(p_sucursal uuid) returns text language sql stable as $$
 select case when p_sucursal in ('${L}'::uuid,'${R}'::uuid) then current_setting('test.nivel',true) else null end$$;
 create function gestlok_chat_private.whatsapp_exclusion_key(p text) returns text language sql immutable as $$
 select case when p~'^\\+[1-9][0-9]{7,14}$' then p else null end$$;
 create table gestlok_chat_private.sucursales(id uuid primary key,tenant_id uuid,local_id text,activa boolean);
 create table gestlok_chat_private.whatsapp_premium_habilitaciones(id uuid primary key,tenant_id uuid,local_id text,habilitada boolean,numero text);
 create table gestlok_chat_private.wai_pilotos(id uuid primary key default gen_random_uuid(),habilitacion_id uuid,sucursal_id uuid,tester text,creado_por uuid,entrada_automatica boolean default false,creado_at timestamptz default now(),vence_at timestamptz default (now()+interval '6 hours'),cancelado boolean default false);
 create table gestlok_chat_private.wai_mensajes(id uuid primary key default gen_random_uuid(),piloto_id uuid,direccion text,texto text,estado text,evento text,creado_por uuid,origen text);
 create table gestlok_chat_private.wai_inicio_manual(mensaje_id uuid primary key,habilitacion_id uuid,sucursal_id uuid,operador_id uuid,evento uuid,jid text,consentimiento_at timestamptz default clock_timestamp(),unique(habilitacion_id,evento));
 create table gestlok_chat_private.wai_piloto_consumo(id bool primary key,habilitado bool,desde timestamptz,hasta timestamptz);
 create table gestlok_chat_private.wai_sesiones(habilitacion_id uuid primary key,central_instancia uuid);
 create function gestlok_chat_private.wai_hilo(p gestlok_chat_private.wai_pilotos) returns uuid language sql stable as $$select p.id$$;
 create function gestlok_chat_private.wai_recepcion_activa(p uuid) returns boolean language sql stable as $$select exists(select 1 from gestlok_chat_private.wai_sesiones w where w.habilitacion_id=p)$$;
 create function gestlok_chat_private.wai_turno_vigente(p uuid,i uuid) returns boolean language sql stable as $$select exists(select 1 from gestlok_chat_private.wai_sesiones w where w.habilitacion_id=p and w.central_instancia=i)$$;
 create function public.gestlok_chat_srv_whatsapp_excluido(s uuid,n text) returns boolean language sql stable as $$select n='${excluded}'$$;
 create table public.fixture_tick(n int); insert into public.fixture_tick values(0);
 insert into gestlok_chat_private.sucursales values ('${L}','${L}','a',true),('${R}','${R}','b',true);
 insert into gestlok_chat_private.whatsapp_premium_habilitaciones values ('${X}','${L}','a',true,'+12025550901'),('${Y}','${R}','b',true,'+12025550902'),('${Z}','${L}','a',false,'+12025550903');
 insert into gestlok_chat_private.wai_sesiones values ('${X}','${I}'),('${Y}','${J}');
 insert into gestlok_chat_private.wai_piloto_consumo values (true,true,now()-interval '1 minute',now()+interval '2 minutes');
 create function public.gestlok_chat_wai_bandeja(p_sucursal uuid,p_accion text default 'listar',p_piloto uuid default null,p_texto text default null,p_evento text default null)
 returns jsonb language plpgsql security definer set search_path='' as $f$
 declare resultado jsonb;
 begin
 if gestlok_chat_private.wai_portal_nivel(p_sucursal) is null then raise exception 'Sin permiso' using errcode='42501';end if;
 if p_accion='listar' then update public.fixture_tick set n=n+1;end if;
 if p_accion='responder' then return jsonb_build_object('ok',true);
 elsif p_accion is distinct from 'listar' then raise exception 'Acción inválida' using errcode='22023';end if;
 with candidatos as (
   select x.*,gestlok_chat_private.whatsapp_exclusion_key(x.tester) as numero_clave
   from gestlok_chat_private.wai_pilotos x where x.sucursal_id=p_sucursal
 ), hilos as (
 select habilitacion_id,numero_clave,(array_agg(id order by creado_at,id))[1] as id from candidatos group by habilitacion_id,numero_clave
 )
 select jsonb_build_object('chats',coalesce(jsonb_agg(jsonb_build_object('id',id,'linea',habilitacion_id,'cliente',numero_clave) order by id),'[]'::jsonb),'listado_pedidos_habilitado',true) into resultado from hilos;
 return resultado;
 end$f$;
 `);
 await exec(scope);
 await exec(nuevo);
 // Idempotent migration; the same targeted action never runs a global tick.
 await exec(sql); await exec(sql);
 const arm=(line,inst,phone)=>query(`update gestlok_chat_private.wai_piloto_ambito_v2 set habilitacion_id=$1,instancia=$2,tester_hash=encode(sha256(convert_to(gestlok_chat_private.whatsapp_exclusion_key($3),'UTF8')),'hex'),desde=clock_timestamp()-interval '1 second',hasta=clock_timestamp()+interval '4 minutes' where id`,[line,inst,phone]);
 const send=(local,phone,text='hola',event=E,consent=true)=>query('select public.gestlok_chat_wai_nuevo_chat($1,$2,$3,$4,$5) r',[local,phone,text,event,consent]);
 const count=async()=>(await query("select count(*)::int n from gestlok_chat_private.wai_mensajes")).rows[0].n;
 // With the private scope closed, an authorized operator still cannot queue.
 await assert.rejects(send(L,tester),/contacto autorizado/);
 await arm(X,I,tester);
 await assert.rejects(send(L,other),/contacto autorizado/);
 await assert.rejects(send(R,tester),/contacto autorizado/);
 await assert.rejects(send(L,tester,'hola',E,false),/autorización/);
 await arm(X,J,tester);
 await assert.rejects(send(L,tester),/contacto autorizado/);
 await arm(X,I,excluded);
 await assert.rejects(send(L,excluded),/Número no disponible/);
 await arm(X,I,tester);
 assert.equal(await count(),0);
 const sent=(await send(L,tester)).rows[0].r;
 assert.equal(sent.registrado,true);
 assert.equal(await count(),1);
 const expiry=(await query("select p.vence_at=c.hasta exacta,p.vence_at<=a.hasta acotada from gestlok_chat_private.wai_pilotos p cross join gestlok_chat_private.wai_piloto_consumo c cross join gestlok_chat_private.wai_piloto_ambito_v2 a where p.id=$1",[sent.hilo])).rows[0];
 assert.deepEqual(expiry,{exacta:true,acotada:true});
 assert.deepEqual((await send(L,tester)).rows[0].r,sent);
 await assert.rejects(send(L,other,'otro'),/Solicitud duplicada/);
 // Expiry stops new sends but a read-only exact prior event can be retried.
 await exec("update gestlok_chat_private.wai_piloto_consumo set desde=now()-interval '2 minutes',hasta=now()-interval '1 second'");
 assert.deepEqual((await send(L,tester)).rows[0].r,sent);
 await assert.rejects(send(L,tester,'nuevo','00000000-0000-4000-8000-000000000302'),/contacto autorizado/);
 assert.equal(await count(),1);
 // Fictitious old histories: same contact in two lines in A and another local B.
 await query(`insert into gestlok_chat_private.wai_pilotos(id,habilitacion_id,sucursal_id,tester,creado_por) values ($1,$2,$3,$4,$5),($6,$7,$3,$4,$5),($8,$9,$10,$4,$5)`,[P,X,L,hist,uid,Q,Z,S,Y,R]);
 const read=(local,action,hilo=null,phone=null)=>query('select public.gestlok_chat_wai_bandeja($1,$2,$3,$4,null) r',[local,action,hilo,phone]);
 const chats=async(...args)=>(await read(...args)).rows[0].r.chats;
 assert.deepEqual((await chats(L,'contacto',null,hist)).map(x=>x.id),[P,Q]);
 assert.deepEqual((await chats(L,'contacto',null,'+1 (202) 555-0179')).map(x=>x.id),[P,Q]);
 assert.deepEqual((await chats(L,'hilo',P)).map(x=>x.id),[P]);
 assert.deepEqual(await chats(L,'hilo',S),[]);
 assert.deepEqual(await chats(L,'contacto',null,other),[]);
 await assert.rejects(read(L,'contacto',null,'555'),/Número internacional/);
 await assert.rejects(read(L,'hilo'),/Conversación inválida/);
 assert.equal((await query('select n from public.fixture_tick')).rows[0].n,0);
 assert.equal((await read(L,'hilo',P)).rows[0].r.listado_pedidos_habilitado,true);
 await exec("select set_config('test.nivel','ver',false)");
 await assert.rejects(read(L,'contacto',null,hist),/Sin permiso/);
 await assert.rejects(read(L,'hilo',P),/Sin permiso/);
 assert.equal((await chats(L,'listar')).length,3);
 assert.equal((await query('select n from public.fixture_tick')).rows[0].n,1);
 // Verify the exact predicate is indexable, without claiming a live cost.
 const ix=await query("select count(*)::int n from pg_indexes where schemaname='gestlok_chat_private' and indexname='wai_pilotos_canal_contacto_idx' and indexdef like '%(sucursal_id, gestlok_chat_private.whatsapp_exclusion_key(tester))%'");
 assert.equal(ix.rows[0].n,1);
 }finally{await db.close();}
});
