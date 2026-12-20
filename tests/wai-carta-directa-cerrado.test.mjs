import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {PGlite} from '@electric-sql/pglite';
const migration=readFileSync('supabase/migrations/20261220061000_wai_carta_directa_cerrado.sql','utf8');
const upstream=readFileSync('supabase/migrations/20261220042500_wai_carta_filtro_temprano.sql','utf8');
const routine=(sql)=>sql.slice(sql.indexOf('CREATE OR REPLACE FUNCTION gestlok_chat_private.wai_fuera_horario'));
test('La carta explícita no repite el menú cerrado y deja continuar la categoría',async()=>{
 const db=new PGlite();
 try{
  await db.exec(`
   create schema gestlok_chat_private; set search_path=gestlok_chat_private,public;
   create table wai_pilotos(id uuid,sucursal_id uuid,habilitacion_id uuid);
   create table wai_atencion_hilos(hilo_id uuid,ciclo_id uuid,manual bool,ficha jsonb,modalidad text,espera_modalidad bool,pedido_solicitado_at timestamptz,pedido_texto text,pendiente bool,actualizado_at timestamptz,ultima_carta text);
   create table sucursales(id uuid,tenant_id uuid,nombre text);
   create table empresas(tenant_id uuid,nombre_publico text);
   create table wai_programaciones(ciclo_id uuid primary key,estado text,apertura timestamptz,pregunta_evento text,entrada_id uuid,actualizado_at timestamptz default now());
   create table wai_mensajes(id uuid default gen_random_uuid(),piloto_id uuid,direccion text,evento text,texto text,estado text default 'pendiente',creado_at timestamptz default now(),imagen_url text,ciclo_id uuid,unique(piloto_id,evento));
   create table wai_carta_paginas(sucursal_id uuid,activa bool,clave text,orden int,titulo text,imagen_url text);
   create table wai_sesiones(habilitacion_id uuid,imagenes_at timestamptz,solicitada_at timestamptz);
   create table pedidos(id uuid);
   create table respuestas(evento text,pregunta text,opciones jsonb);
   create table flags(abierto bool,proxima bool);
   insert into flags values(false,true);
   create function wai_hilo(wai_pilotos) returns uuid language sql as $$ select $1.id $$;
   create function wai_normalizar(text) returns text language sql as $$ select translate(lower(trim($1)),'áéíóú','aeiou') $$;
   create function wai_migusto_saludo_tipo(text) returns text language sql as $$ select null::text $$;
   create function wai_pedido_reciente(wai_pilotos) returns pedidos language sql as $$ select * from gestlok_chat_private.pedidos limit 1 $$;
   create function wai_autog_horario(sucursales) returns jsonb language sql as $$ select jsonb_build_object('habilitado',true,'abierto',abierto,'proxima_apertura',case when proxima then '2099-12-20 14:00+00' end,'proximo_texto','11:00') from gestlok_chat_private.flags $$;
   create function wai_carta_paginas_con_oferta(uuid) returns jsonb language sql as $$ select jsonb_agg(jsonb_build_object('id','programar_cc_'||clave,'label',titulo) order by orden) from gestlok_chat_private.wai_carta_paginas where sucursal_id=$1 and activa $$;
   create function wai_ofertas(uuid,text) returns table(nombre text,precio numeric,orden int) language sql as $$ select 'Carne',1000,1 $$;
   create function wai_imagen_permitida(uuid,text) returns bool language sql as $$ select true $$;
   create function wai_agente_poll(wai_pilotos,text,text,jsonb) returns bool language sql as $$ insert into gestlok_chat_private.respuestas values ($2,$3,$4); insert into gestlok_chat_private.wai_mensajes(piloto_id,direccion,evento,texto) values ($1.id,'salida',$2,$3); select true $$;
   create function wai_pedido_encolar(uuid,text,text) returns bool language sql as $$ insert into gestlok_chat_private.wai_mensajes(piloto_id,direccion,evento,texto) values($1,'salida',$2,$3); select true $$;
   create function wai_encolar_texto_opcional(uuid,text,text) returns bool language sql as $$ select gestlok_chat_private.wai_pedido_encolar($1,$2,$3) $$;
   create function wai_respuesta_texto(uuid,text,jsonb default '{}') returns text language sql as $$ select $2 $$;
   create function wai_autog_mensaje(uuid,text,text) returns text language sql as $$ select $3 $$;
   create function wai_autog_menu(uuid,text) returns jsonb language sql as $$ select '{"pregunta":"Bienvenida","opciones":[{"id":"programar_carta","label":"Ver carta"},{"id":"programar_si","label":"Programar"}]}'::jsonb $$;
   insert into wai_pilotos values ('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000002',null);
   insert into wai_atencion_hilos(hilo_id,ciclo_id,manual) select id,id,false from wai_pilotos;
   insert into sucursales(id,nombre) select sucursal_id,'Local de prueba' from wai_pilotos;
   insert into wai_carta_paginas select sucursal_id,true,'empanadas',1,'Empanadas',null from wai_pilotos;
   insert into wai_carta_paginas select sucursal_id,true,'pizzas',2,'Pizzas',null from wai_pilotos;
  `);
  const run=async (evento,texto)=>{
   const a=(await db.query("insert into wai_mensajes(piloto_id,direccion,evento,texto,ciclo_id) select id,'entrada',$1,$2,id from wai_pilotos returning id",[evento,texto])).rows[0].id;
   return (await db.query("select wai_fuera_horario(p,m) ok from wai_pilotos p cross join wai_mensajes m where m.id=$1",[a])).rows[0].ok;
  };
  const reset=()=>db.exec('truncate wai_mensajes,respuestas,wai_programaciones');
  const surveys=async()=> (await db.query('select pregunta,opciones from respuestas order by ctid')).rows;
  const catalog='agente-voto:00000000-0000-0000-0000-000000000003:catalogo';
  await db.exec(routine(upstream));
  assert.equal(await run(catalog,'Ver carta'),true);
  assert.equal((await surveys())[0].pregunta,'Bienvenida'); // Regression reproduced.
  await reset();
  await db.exec("set search_path=public");
  await db.exec(migration);
  await db.exec("set search_path=gestlok_chat_private,public");
  assert.equal(await run(catalog,'Seleccionó: Ver carta'),true);
  let [s]=await surveys();
  assert.equal(s.pregunta,'¿Qué te gustaría conocer?');
  assert.deepEqual(s.opciones.map(x=>x.id),['programar_cc_empanadas','programar_cc_pizzas']);
  assert.equal((await db.query("select count(*)::int n from wai_mensajes where texto='local_cerrado'")).rows[0].n,0);
  let [poll]=(await db.query("select m.id,z.estado from wai_mensajes m join wai_programaciones z on m.evento=z.pregunta_evento")).rows;
  assert.equal(poll.estado,'ofrecido'); // Browsing never accepts a scheduled order.
  assert.equal(await run('agente-voto:'+poll.id+':programar_cc_empanadas','Empanadas'),true);
  assert.equal((await surveys()).length,2);
  assert.equal((await db.query("select count(*)::int n from wai_mensajes where direccion='salida' and texto like '%Carne%'")).rows[0].n,1);
  assert.equal(await run('agente-voto:'+poll.id+':programar_cc_pizzas','Pizzas'),true);
  assert.equal((await surveys()).length,2); // Previous poll remains closed.
  await reset();
  assert.equal(await run('whatsapp:ver-carta','Ver carta'),true);
  assert.equal((await surveys())[0].pregunta,'¿Qué te gustaría conocer?');
  await reset();
  assert.equal(await run('whatsapp:saludo','Hola'),true);
  assert.equal((await surveys())[0].pregunta,'Bienvenida');
  [poll]=(await db.query("select m.id from wai_mensajes m join wai_programaciones z on m.evento=z.pregunta_evento")).rows;
  assert.equal(await run('agente-voto:'+poll.id+':programar_carta','Ver carta'),true);
  assert.equal((await surveys())[1].pregunta,'¿Qué te gustaría conocer?');
  await reset();
  await db.exec('update wai_atencion_hilos set manual=true');
  assert.equal(await run(catalog,'Ver carta'),false);
  assert.equal((await surveys()).length,0);
  await db.exec('update wai_atencion_hilos set manual=false;update flags set abierto=true');
  assert.equal(await run('whatsapp:abierto','Ver carta'),false);
  assert.equal((await surveys()).length,0);
 }finally{await db.close();}
});
