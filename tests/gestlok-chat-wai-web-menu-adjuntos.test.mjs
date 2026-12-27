import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
import {botonesBienvenida,responder,fotoWebPermitida} from '../public/chat/motor.js';
const sql=readFileSync('entornos/sql/wai-web-menu-adjuntos.sql','utf8');
test('WAI Web: botón personalizado con texto/foto, no abre un pedido interno',()=>{
 const id='resp_'+'a'.repeat(32),url='https://gestlok.com.ar/chat/carta-wai/ejemplo.webp';
 const s={modo_pedido:'enlace',pedido_externo:{url:'https://example.org/pedido'},inicio_web:{opciones:[{id:'pedido',label:'Pedir'},{id,label:'Nuestra promo',respuesta:'Mirá nuestra promoción',imagen_url:url}]}};
 assert.ok(botonesBienvenida(s,{}).some(b=>b.id==='web_respuesta:'+id&&b.texto==='Nuestra promo'));
 const r=responder({sucursal:s,catalogo:{categorias:[],productos:[]},entrada:{boton:'web_respuesta:'+id}});
 assert.equal(r.mensajes[0].texto,'Mirá nuestra promoción\n'+url);
 assert.equal(r.mensajes[0].foto,url);assert.equal(r.accion,undefined);
 assert.equal(fotoWebPermitida('https://evil.example/foto.jpg'),false);
});
test('UI pide tipo de imagen y realiza una sola llamada de adjunto; editor se abre manualmente',()=>{
 const js=readFileSync('public/chat/chat.js','utf8'),edge=readFileSync('supabase/functions/gestlok-chat/index.ts','utf8'),panel=readFileSync('public/chat/panel/panel.js','utf8');
 assert.match(js,/\['comprobante','Comprobante de pago'\],\['reclamo','Reclamo con foto'\]/);
 assert.match(js,/api\('adjuntar',\{\.\.\.imagen,\.\.\.\(tipoAdjunto/);
 assert.match(edge,/rpc\(tipoWeb \? "gestlok_chat_srv_adjunto_web" : "gestlok_chat_srv_adjunto"/);
 assert.match(panel,/abrir\.onclick=async\(\)=>\{abrir\.disabled=true;try\{pintar\(await call\(\)\)/);
 assert.match(panel,/\?\{pregunta:|p_inicio:\{pregunta:pregunta\.value\.trim\(\),opciones\}/);
});
test('SQL WAI Web conserva configuración del modelo y tipos de adjunto son privados y auditables',async()=>{
 const db=new PGlite();try{
 const id=n=>'10000000-0000-4000-8000-'+String(n).padStart(12,'0');
 await db.exec(`
 create role anon;create role authenticated;create role service_role;create schema gestlok_chat_private;create schema auth;
 create function auth.uid() returns uuid language sql set search_path=gestlok_chat_private,public as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
 set search_path=gestlok_chat_private,public;
 create table sucursales(id uuid primary key,tenant_id uuid,slug text,activa bool);
 create table wai_autogestion(sucursal_id uuid primary key,config jsonb,version int);
 create table conversaciones(id uuid primary key,sucursal_id uuid,ciclo int,mensajes int,ultima_at timestamptz,token_hash bytea);
 create table mensajes(id bigint generated always as identity,conversacion_id uuid,rol text,texto text);
 create table reclamos(conversacion_id uuid,ciclo int,estado text,tipo text,detalle text);
 create function exigir(uuid,text) returns void language plpgsql set search_path=gestlok_chat_private,public as $$begin if auth.uid() is null or auth.uid() not in ('${id(8)}','${id(9)}') or auth.uid()='${id(9)}' and $1<>'${id(2)}' then raise exception 'denegado';end if;end$$;
 create function es_marca_mi_gusto(uuid) returns bool language sql set search_path=gestlok_chat_private,public as $$select $1='${id(1)}'::uuid$$;
 create function es_creadora_chat() returns bool language sql set search_path=gestlok_chat_private,public as $$select auth.uid()='${id(8)}'::uuid$$;
 create function wai_portal_nivel(uuid) returns text language sql set search_path=gestlok_chat_private,public as $$select 'configurar'$$;
 create function wai_franquicia_fuente(uuid) returns uuid language sql set search_path=gestlok_chat_private,public as $$select '${id(2)}'::uuid$$;
 create function wai_franquicia_info(uuid) returns jsonb language sql set search_path=gestlok_chat_private,public as $$select jsonb_build_object('modelo',$1='${id(2)}','nombre','Munro')$$;
 create function wai_autog_config(uuid) returns jsonb language sql set search_path=gestlok_chat_private,public as $$select config from wai_autogestion where sucursal_id='${id(2)}'$$;
 create function wai_autog_default(uuid) returns jsonb language sql set search_path=gestlok_chat_private,public as $$select '{"pregunta":"Hola","opciones":[]}'::jsonb$$;
 create function wai_autog_inicio(uuid) returns jsonb language sql set search_path=gestlok_chat_private,public as $$select coalesce(wai_autog_config($1)->'inicio',wai_autog_default($1))$$;
 create function wai_menu_paginas(uuid) returns jsonb language sql set search_path=gestlok_chat_private,public as $$select '[]'::jsonb$$;
 create function public.gestlok_chat_wai_autogestion(s uuid,ac text,c jsonb,v int,rv int) returns jsonb language plpgsql set search_path=gestlok_chat_private,public as $$begin update wai_autogestion set config=c,version=version+1 where sucursal_id=s and version=v;if not found then raise exception 'versión';end if;return '{}'::jsonb;end$$;
 create function conversacion_de(uuid,bytea) returns conversaciones language plpgsql set search_path=gestlok_chat_private,public as $$declare c conversaciones;begin select * into c from conversaciones where id=$1 and token_hash=$2;if not found then raise exception 'token';end if;return c;end$$;
 create function public.gestlok_chat_srv_adjunto(p uuid,h bytea,ip text,path text,mime text,bytes int) returns jsonb language plpgsql set search_path=gestlok_chat_private,public as $$declare c conversaciones;m bigint;begin c:=conversacion_de(p,h);insert into mensajes(conversacion_id,rol,texto) values(c.id,'cliente','Foto enviada') returning id into m;update conversaciones set mensajes=mensajes+1 where id=c.id;insert into reclamos values(c.id,c.ciclo,'pendiente','otro','El cliente envió una foto o comprobante');return jsonb_build_object('mensaje_id',m);end$$;
 create function wai_respuesta_texto(s uuid,k text,d jsonb) returns text language sql set search_path=gestlok_chat_private,public as $$select case when k='imagen_comprobante' then 'Recibimos tu comprobante' when s='${id(3)}' then null else 'Recibimos la imagen' end$$;
 insert into sucursales values('${id(2)}','${id(1)}','mi-gusto-munro',true),('${id(3)}','${id(1)}','mi-gusto-torcuato',true),('${id(4)}','${id(4)}','other',true);
 insert into wai_autogestion values('${id(2)}','{"inicio":{"pregunta":"Hola","opciones":[]},"cierres":["2026-12-31"],"otros":{"clave":"conservar"}}',4);
 insert into conversaciones values('${id(5)}','${id(2)}',1,0,now(),decode('aa','hex')),('${id(6)}','${id(3)}',1,0,now(),decode('bb','hex')),('${id(7)}','${id(4)}',1,0,now(),decode('cc','hex'));
 ${sql}
 `);
 const q=async(s,args=[]) => (await db.query(s,args)).rows;
 const login=uid=>q("select set_config('test.uid',$1,false)",[uid]);
 const menu=async(s,ini=null,v=null)=>(await q('select public.gestlok_chat_panel_web_menu($1,$2,$3) r',[s,ini,v]))[0].r;
 await assert.rejects(()=>menu(id(2)));
 await login(id(9));assert.equal((await menu(id(2))).editable,false);
 await assert.rejects(()=>menu(id(2),{pregunta:'Cambio'},4));
 await assert.rejects(()=>menu(id(3)));
 await login(id(8));assert.equal((await menu(id(2))).editable,true);assert.equal((await menu(id(3))).editable,false);
 await assert.rejects(()=>menu(id(3),{pregunta:'Cambio'},4));
 const ini={pregunta:'Bienvenidos',opciones:[{id:'pedido',label:'Pedir'},{id:'humano',label:'Ayuda'}]};
 assert.equal((await menu(id(2),ini,4)).version,5);
 assert.equal((await menu(id(3))).inicio.pregunta,'Bienvenidos');
 assert.deepEqual((await q('select config from wai_autogestion'))[0].config.otros,{clave:'conservar'});
 await assert.rejects(()=>menu(id(2),ini,4));
 const adj=async(n,h,t)=>(await q("select public.gestlok_chat_srv_adjunto_web($1,decode($2,'hex'),'ip','path','image/png',32,$3) r",[id(n),h,t]))[0].r;
 await assert.rejects(()=>adj(5,'bb','comprobante'));await assert.rejects(()=>adj(7,'cc','otro'));await assert.rejects(()=>adj(5,'aa','invalido'));
 const comp=await adj(5,'aa','comprobante');assert.match(comp.etiqueta,/pendiente de verificación/);assert.equal(comp.respuesta,'Recibimos tu comprobante');
 const recl=await adj(6,'bb','reclamo');assert.match(recl.etiqueta,/pendiente de revisión/);assert.equal(recl.respuesta,null);
 const msgs=await q('select rol,texto from mensajes order by id');assert.equal(msgs.length,3);assert.equal(msgs[1].rol,'asistente');assert.equal(msgs[2].rol,'cliente');
 const perms=await q("select has_function_privilege('anon','public.gestlok_chat_srv_adjunto_web(uuid,bytea,text,text,text,integer,text)','execute') anon,has_function_privilege('authenticated','public.gestlok_chat_srv_adjunto_web(uuid,bytea,text,text,text,integer,text)','execute') auth,has_function_privilege('service_role','public.gestlok_chat_srv_adjunto_web(uuid,bytea,text,text,text,integer,text)','execute') srv");
 assert.deepEqual(perms[0],{anon:false,auth:false,srv:true});
 }finally{await db.close();}
});
