import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
const migration=process.env.WAI_MANUAL_SQL||readFileSync('entornos/sql/wai-operador-ligero-ahorro.sql','utf8');
const source=name=>readFileSync('entornos/sql/'+name+'.sql','utf8');
const extract=(from,start,end)=>{
 const s=source(from),i=s.indexOf(start),j=s.indexOf(end,i+start.length);
 assert.ok(i>=0&&j>i,'Missing compatible definition: '+start);
 return s.slice(i,j+end.length);
};
const original=source('wai-whatsapp-ligero').split('-- Preserve every existing authentication')[0]+'commit;';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
test('WAI operador: confirma escritura ligera sin bandeja completa, conserva permisos, cancela solo automáticas no reservadas',async()=>{
 const db=new PGlite();
 try {
 await db.exec(`
 create role anon; create role authenticated; create role service_role;
 create schema auth;create schema storage;create schema gestlok_chat_private;
 set search_path=gestlok_chat_private,public;
 create function auth.uid() returns uuid language sql as $$select '${id(99)}'::uuid$$;
 create table storage.objects(bucket_id text,name text);
 create table sucursales(id uuid primary key,tenant_id uuid,slug text,activa boolean default true);
 create table whatsapp_premium_habilitaciones(id uuid primary key,actualizada_at timestamptz);
 create table wai_pilotos(id uuid primary key,sucursal_id uuid,habilitacion_id uuid,tester text,cancelado boolean default false,vence_at timestamptz default now()+interval '5 minutes',creado_at timestamptz default now());
 create table wai_sesiones(habilitacion_id uuid,estado text,senal_at timestamptz);
 create table wai_mensajes(id uuid primary key default gen_random_uuid(),piloto_id uuid,direccion text,evento text,creado_at timestamptz default clock_timestamp(),texto text,agente_procesado_at timestamptz,ciclo_id uuid,cancelada_at timestamptz,interaccion jsonb,canal_invitacion boolean default false,creado_por uuid,estado text default 'pendiente',origen text default 'wai',unique(piloto_id,direccion,evento));
 create table wai_atencion_hilos(hilo_id uuid primary key,ciclo_id uuid,manual boolean default false,manual_explicito boolean default false,pendiente boolean default false,modalidad text,espera_modalidad boolean default false,pedido_solicitado_at timestamptz,pedido_texto text,ficha jsonb,ultima_carta jsonb,actualizado_at timestamptz);
 create table wai_ciclos(id uuid primary key default gen_random_uuid(),hilo_id uuid,cerrado_at timestamptz);
 create unique index ciclos_open on wai_ciclos(hilo_id) where cerrado_at is null;
 create table wai_pedidos(hilo_id uuid,valoracion text,resuelto_at timestamptz,estado text);
 create table wai_piloto_consumo(id boolean primary key,desde timestamptz);
 insert into wai_piloto_consumo values(true,now()-interval '1 minute');
 create function es_marca_mi_gusto(uuid) returns boolean language sql as $$select $1='${id(1)}'::uuid$$;
 create function wai_hilo(wai_pilotos) returns uuid language sql as $$select $1.id$$;
 create function whatsapp_exclusion_key(text) returns text language sql as $$select $1$$;
 create function wai_portal_nivel(uuid) returns text language sql as $$select case when $1='${id(2)}'::uuid then 'configurar' else null end$$;
 create function wai_piloto_vigente(wai_pilotos) returns boolean language sql as $$select not $1.cancelado and $1.vence_at>now()$$;
 create function wai_contacto_humano_reciente(wai_pilotos) returns boolean language sql as $$select false$$;
 create function wai_acuse_simple(text) returns boolean language sql as $$select lower($1)='gracias'$$;
 create function wai_migusto_pide_ayuda(text) returns boolean language sql as $$select $1 ilike '%ayuda%'$$;
 create function wai_normalizar(text) returns text language sql as $$select lower($1)$$;
 create function wai_regreso_problema(text) returns boolean language sql as $$select lower($1) like '%no me llegó%'$$;
 create function wai_migusto_intencion(text,boolean) returns boolean language sql as $$select lower($1)='hacer pedido'$$;
 create function wai_migusto_enlace(uuid) returns text language sql as $$select 'https://example.test/pedir'::text$$;
 create function wai_atencion_ajustes(uuid) returns jsonb language sql as $$select '{"agente_activo":true}'::jsonb$$;
 create function wai_pedido_encolar(id uuid,ev text,t text) returns boolean language plpgsql set search_path=gestlok_chat_private,public as $$
 begin insert into wai_mensajes(piloto_id,direccion,evento,texto,ciclo_id) select id,'salida',ev,t,h.ciclo_id from wai_atencion_hilos h where h.hilo_id=id;return true;end$$;
 create function wai_imagen_permitida(uuid,text) returns boolean language sql as $$select $2 like 'https://test.supabase.co/storage/v1/object/public/gestlok-chat-cartas/'||$1::text||'/%'$$;
 ${original}
 set check_function_bodies=off;
 ${extract('wai-produccion-base','CREATE OR REPLACE FUNCTION public.gestlok_chat_wai_bandeja(', 'end$function$;')}
 ${extract('wai-produccion-base','CREATE OR REPLACE FUNCTION public.gestlok_chat_wai_atencion_accion(', 'end$function$;')}
 ${extract('wai-prioridad-humana','create or replace function gestlok_chat_private.wai_priorizar_humano(', 'end$$;')}
 ${extract('wai-publicidad-manual','create or replace function gestlok_chat_private.wai_publicidad_imagen_valida(', '$f$;')}
 ${migration}
 ${migration}
 `);
 const q=async(s,args=[]) => (await db.query(s,args)).rows;
 for(const [n,slug] of [[2,'mi-gusto-munro'],[3,'mi-gusto-torcuato']]){
  await q('insert into sucursales(id,tenant_id,slug) values ($1,$2,$3)',[id(n),id(1),slug]);
  await q("insert into whatsapp_premium_habilitaciones values($1,now()-interval '1 minute')",[id(n+10)]);
  await q("insert into wai_sesiones values($1,'conectado',clock_timestamp())",[id(n+10)]);
 }
 for(const [n,s,phone] of [[20,2,'+11111111111'],[21,2,'+22222222222'],[22,2,'+33333333333'],[23,3,'+11111111111']]){
  await q('insert into wai_pilotos(id,sucursal_id,habilitacion_id,tester) values($1,$2,$3,$4)',[id(n),id(s),id(s+10),phone]);
  await q('insert into wai_ciclos(id,hilo_id) values ($1,$2)',[id(n+100),id(n)]);
  await q('insert into wai_atencion_hilos(hilo_id,ciclo_id) values ($1,$2)',[id(n),id(n+100)]);
  await q("insert into wai_mensajes(piloto_id,direccion,evento,texto,ciclo_id) values($1,'entrada','entrada','Hola',$2)",[id(n),id(n+100)]);
  await q("insert into wai_mensajes(piloto_id,direccion,evento,texto,ciclo_id,estado,creado_por) values($1,'salida','ligero:web:pendiente','auto',$2,'pendiente',null),($1,'salida','ligero:web:reservado','auto en vuelo',$2,'reservado',null),($1,'salida','manual','aviso',$2,'pendiente',$3),($1,'salida','ligero:web:manual','evento humano',$2,'pendiente',$3)",[id(n),id(n+100),id(99)]);
 }
 // The fixture deliberately omits the tables/columns needed by the full inbox;
 // success proves all existing authorization checks + enqueue, without materializing that read.
 const r=await q("select public.gestlok_chat_wai_bandeja($1,'responder',$2,'Aviso Retira',$3) as respuesta",[id(2),id(20),id(200)]);
 assert.deepEqual(r[0].respuesta,{ok:true});
 await q("select public.gestlok_chat_wai_bandeja($1,'responder',$2,'Aviso Retira',$3)",[id(2),id(20),id(200)]);
 assert.equal((await q("select count(*)::int n from wai_mensajes where evento=$1",[id(200)]))[0].n,1);
 await assert.rejects(q("select public.gestlok_chat_wai_bandeja($1,'responder',$2,'No autorizado',$3)",[id(3),id(23),id(201)]),/Sin permiso/);
 const state=async n=>Object.fromEntries((await q("select evento,cancelada_at is not null cancelado from wai_mensajes where piloto_id=$1 and direccion='salida'",[id(n)])).map(x=>[x.evento,x.cancelado]));
 const expected={'ligero:web:pendiente':true,'ligero:web:reservado':false,'manual':false,'ligero:web:manual':false};
 await q("select public.gestlok_chat_wai_atencion_accion($1,$2,'manual',$3)",[id(2),id(20),id(202)]);
 assert.deepEqual(await state(20),{...expected,[id(200)]:false});
 await q("select wai_priorizar_humano(p) from wai_pilotos p where id=$1",[id(21)]);
 assert.deepEqual(await state(21),expected);
 const [{id:help}]=await q("insert into wai_mensajes(piloto_id,direccion,evento,texto) values($1,'entrada','help','Necesito ayuda') returning id",[id(22)]);
 await q('select wai_web_ligero_entrada(p,$2) from wai_pilotos p where p.id=$1',[id(22),help]);
 assert.deepEqual(await state(22),expected);
 assert.equal((await q('select manual and pendiente as humano from wai_atencion_hilos where hilo_id=$1',[id(22)]))[0].humano,true);
 assert.deepEqual(await state(23),{'ligero:web:pendiente':false,'ligero:web:reservado':false,'manual':false,'ligero:web:manual':false});
 const prefix='https://test.supabase.co/storage/v1/object/public/gestlok-chat-cartas/';
 const path=id(2)+'/'+id(300)+'.jpeg';
 await q("insert into storage.objects values ('gestlok-chat-cartas',$1)",[path]);
 assert.equal((await q('select wai_publicidad_imagen_valida($1,$2) ok',[id(2),prefix+path]))[0].ok,true);
 assert.equal((await q('select wai_publicidad_imagen_valida($1,$2) ok',[id(3),prefix+path]))[0].ok,false);
 assert.equal((await q('select wai_publicidad_imagen_valida($1,$2) ok',[id(2),prefix+id(2)+'/'+id(301)+'.jpeg']))[0].ok,false);
 assert.equal((await q('select wai_publicidad_imagen_valida($1,$2) ok',[id(2),'https://not-authorized.test/'+path]))[0].ok,false);
 }finally{await db.close();}
});