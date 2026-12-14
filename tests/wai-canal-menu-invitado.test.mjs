import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';

const sql=readFileSync('entornos/sql/wai-canal-menu-invitado.sql','utf8');
const visible=readFileSync('entornos/sql/wai-canal-opcion-siempre-visible.sql','utf8');
const m='00000000-0000-4000-8000-000000000001',t='00000000-0000-4000-8000-000000000002',p='00000000-0000-4000-8000-000000000003',next='00000000-0000-4000-8000-000000000004',tp='00000000-0000-4000-8000-000000000005',other='00000000-0000-4000-8000-000000000006',line='00000000-0000-4000-8000-000000000007';
const link='https://whatsapp.com/channel/PruebaMunro',text='Te invitamos a sumarte! '+link;
test('Canal en menús: opt-in, mismo texto, marca persistente, aislamiento y deduplicación manual/automática',async()=>{
 const db=new PGlite();
 try{
 await db.exec(`
 create role anon;create role authenticated;create schema auth;create schema gestlok_chat_private;
 create function auth.uid() returns uuid language sql stable as $$select '${line}'::uuid$$;
 create table gestlok_chat_private.wai_canal_config(sucursal_id uuid primary key,url text,plantilla text);
 create table gestlok_chat_private.wai_pilotos(id uuid primary key,sucursal_id uuid,habilitacion_id uuid,tester text,cancelado boolean default false,vence_at timestamptz default now()+interval '1 day',creado_at timestamptz default now());
 create table gestlok_chat_private.wai_mensajes(id uuid primary key default gen_random_uuid(),piloto_id uuid,direccion text,texto text,estado text,evento text,origen text, reservado_at timestamptz,cancelada_at timestamptz,interaccion jsonb,opcion_elegida text,opcion_at timestamptz,opcion_respuesta_at timestamptz,jid text,agente_procesado_at timestamptz,unique(piloto_id,direccion,evento));
 create table gestlok_chat_private.wai_atencion_hilos(hilo_id uuid,manual boolean);
 create function gestlok_chat_private.whatsapp_exclusion_key(text) returns text language sql immutable as $$select regexp_replace($1,'[^0-9]','','g')$$;
 create function gestlok_chat_private.wai_portal_nivel(uuid) returns text language sql stable as $$select case when $1::text=current_setting('test.local',true) then 'gestionar' end$$;
 create function gestlok_chat_private.wai_hilo(p gestlok_chat_private.wai_pilotos) returns uuid language sql as $$select p.id$$;
 create function gestlok_chat_private.wai_ciclo_entrada(p gestlok_chat_private.wai_pilotos,m uuid) returns void language sql as $$select null::void$$;
 create function gestlok_chat_private.wai_autog_inicio(s uuid) returns jsonb language sql stable as $$select '{"pregunta":"Hola","opciones":[{"id":"catalogo","label":"Carta"},{"id":"pedido","label":"Pedido"}]}'::jsonb$$;
 create function gestlok_chat_private.wai_autog_menu(s uuid,menu text) returns jsonb language sql stable as $$select jsonb_build_object('pregunta',menu,'opciones','[{"id":"x","label":"X"},{"id":"y","label":"Y"}]'::jsonb)$$;
 create function gestlok_chat_private.wai_pedido_encolar(id uuid,e text,t text) returns boolean language plpgsql as $$begin insert into gestlok_chat_private.wai_mensajes(piloto_id,direccion,texto,estado,evento) values(id,'salida',t,'pendiente',e) on conflict do nothing;return true;end$$;
 create function gestlok_chat_private.wai_agente_poll(p gestlok_chat_private.wai_pilotos,e text,pregunta text,opciones jsonb) returns boolean language plpgsql as $$
 declare t text;begin
 t=pregunta||chr(10)||(select string_agg(v->>'label',chr(10)) from jsonb_array_elements(opciones) v);
 perform gestlok_chat_private.wai_pedido_encolar(p.id,e,t);
 update gestlok_chat_private.wai_mensajes set interaccion=jsonb_build_object('tipo','agente','opciones',opciones) where piloto_id=p.id and evento=e;return true;end$$;
 create function gestlok_chat_private.wai_encolar_menu(p gestlok_chat_private.wai_pilotos,p_evento text,c jsonb) returns boolean language plpgsql as $$
 declare texto text;begin
 texto=(c->>'pregunta')||chr(10);
 perform gestlok_chat_private.wai_pedido_encolar(p.id,p_evento,texto);update gestlok_chat_private.wai_mensajes set interaccion=jsonb_build_object('tipo','menu','opciones',c->'opciones') where piloto_id=p.id and evento=p_evento;return true;end$$;
 create function gestlok_chat_private.wai_recibir_voto(p gestlok_chat_private.wai_pilotos,p_jid text,p_evento text,p_opcion text) returns jsonb language plpgsql as $$
 declare m gestlok_chat_private.wai_mensajes%rowtype;o jsonb;h uuid;entrada uuid;
 begin
 select x.* into m from gestlok_chat_private.wai_mensajes x where x.piloto_id=p.id and x.evento=p_evento and x.opcion_elegida is null and x.estado='aceptado';
 select v into o from jsonb_array_elements(m.interaccion->'opciones') v where v->>'id'=p_opcion;
 if o is null then return null;end if;
 return jsonb_build_object('normal',true);
 end$$;
 create function public.gestlok_chat_wai_bandeja(p_sucursal uuid,p_accion text,p_piloto uuid,p_texto text,p_evento text) returns jsonb language plpgsql as $$
 declare d record;begin
 if p_accion='responder' then perform gestlok_chat_private.wai_pedido_encolar(p_piloto,p_evento,p_texto);end if;
 select tester as cliente into d from gestlok_chat_private.wai_pilotos where id=p_piloto;
 return jsonb_build_object(
   'transferencia_configurada',false);
 end$$;
 insert into gestlok_chat_private.wai_pilotos(id,sucursal_id,habilitacion_id,tester,creado_at) values
 ('${p}','${m}','${line}','+5491112345678',now()-interval '1 day'),('${next}','${m}','${line}','+5491112345678',now()),('${tp}','${t}','${line}','+5491112345678',now()),('${other}','${m}','${line}','+5491199999999',now());
 insert into gestlok_chat_private.wai_canal_config values('${m}','${link}','Te invitamos a sumarte! {{enlace}}');
 insert into gestlok_chat_private.wai_mensajes(piloto_id,direccion,texto,estado,evento) values('${other}','salida','Invitación previa ${link}','aceptado','historico');
 ${sql}
 `);
 const query=async(q,args=[])=> (await db.query(q,args)).rows;
 const menu=async(id,e='menu1',kind='inicio')=>{const q=kind==='inicio'?'gestlok_chat_private.wai_autog_inicio(p.sucursal_id)':"gestlok_chat_private.wai_autog_menu(p.sucursal_id,$3)";await query('select gestlok_chat_private.wai_agente_poll(p,$2,('+q+")->>'pregunta',("+q+")->'opciones') from gestlok_chat_private.wai_pilotos p where p.id=$1",kind==='inicio'?[id,e]:[id,e,kind]);return (await query('select interaccion from gestlok_chat_private.wai_mensajes where piloto_id=$1 and evento=$2',[id,e]))[0].interaccion.opciones;};
 const has=opts=>opts.some(o=>o.id==='canal_whatsapp');
 const state=async(id)=> (await query('select gestlok_chat_private.wai_canal_estado(sucursal_id,tester) as r from gestlok_chat_private.wai_pilotos where id=$1',[id]))[0].r;
 const messages=()=>query("select piloto_id,texto,estado from gestlok_chat_private.wai_mensajes where canal_invitacion order by piloto_id");
 assert.equal(await state(other),'enviada');assert.equal(has(await menu(other)),false);
 assert.equal(has(await menu(p)),true);assert.equal(has(await menu(tp)),false);
 assert.equal(has(await menu(p,'regreso','regreso')),true);assert.equal(has(await menu(p,'cerrado','cerrado')),true);
 assert.equal((await messages()).length,1); // No invitation just by opening the menu.
 await query("update gestlok_chat_private.wai_mensajes set estado='aceptado' where piloto_id=$1 and evento='menu1'",[p]);
 const vote=async()=> (await query("select gestlok_chat_private.wai_recibir_voto(p,'5491112345678@s.whatsapp.net','menu1','canal_whatsapp') r from gestlok_chat_private.wai_pilotos p where id=$1",[p]))[0].r;
 assert.equal((await vote()).ok,true);
 assert.equal((await messages()).find(x=>x.piloto_id===p).texto,text);
 assert.equal(await state(next),'pendiente');assert.equal(await state(tp),null);
 assert.equal(has(await menu(next,'nuevo')),false);
 await vote();assert.equal((await messages()).length,2);
 await db.exec(`set test.local='${m}'`);
 await assert.rejects(()=>query("select public.gestlok_chat_wai_canal_invitar($1,$2,'manual')",[m,next]),/ya tiene una invitación/);
 await query("update gestlok_chat_private.wai_mensajes set estado='aceptado' where piloto_id=$1 and canal_invitacion",[p]);
 assert.equal(await state(next),'enviada');
 assert.equal((await query("select public.gestlok_chat_wai_bandeja($1,'listar',$2,null,null) r",[m,next]))[0].r.canal_invitacion_estado,'enviada');
 await db.exec(sql); // Idempotent migration, no extra invitations.
 assert.equal((await messages()).length,2);
 // Nueva regla: la marca de envío es para el equipo, no para ocultar una opción al cliente.
 await db.exec(visible);
 assert.equal(await state(other),'enviada');
 assert.equal(has(await menu(other,'regreso-visible','regreso')),true);
 assert.equal(has(await menu(next,'inicio-visible')),true);
 assert.equal(has(await menu(next,'cerrado-visible','cerrado')),true);
 assert.equal(has(await menu(tp,'sin-canal')),false);
 assert.equal((await messages()).length,2);
 const click=async(id,event)=> {
  await query("update gestlok_chat_private.wai_mensajes set estado='aceptado' where piloto_id=$1 and evento=$2",[id,event]);
  return (await query("select gestlok_chat_private.wai_recibir_voto(p,'cliente',$2,'canal_whatsapp') r from gestlok_chat_private.wai_pilotos p where id=$1",[id,event]))[0].r;
 };
 assert.equal((await click(next,'inicio-visible')).ok,true);
 assert.equal((await messages()).length,3);
 assert.equal((await messages()).find(x=>x.piloto_id===next).texto,text);
 assert.equal(await state(next),'enviada');
 // Reintento del mismo voto y otro mientras está pendiente: no repetir.
 await click(next,'inicio-visible');
 await click(next,'cerrado-visible');
 assert.equal((await messages()).length,3);
 await assert.rejects(()=>query("select public.gestlok_chat_wai_canal_invitar($1,$2,'manual-nuevo')",[m,next]),/ya tiene una invitación/);
 assert.equal((await click(other,'regreso-visible')).ok,true);
 assert.equal((await messages()).length,4);
 assert.equal(await state(other),'enviada');
 await db.exec(visible);
 assert.equal((await messages()).length,4);
 }finally{await db.close();}
});
