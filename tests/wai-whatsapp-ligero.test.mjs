import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
const sql=readFileSync('entornos/sql/wai-whatsapp-ligero.sql','utf8');
const part=sql.split('-- Preserve every existing authentication')[0]+'commit;';
test('WhatsApp ligero: enlaces separados, deduplicación, casos humanos y filtro de cola',async()=>{
 const db=new PGlite();
 try {
 await db.exec(`
 create role anon; create role authenticated; create schema gestlok_chat_private;
 set search_path=gestlok_chat_private,public;
 create table sucursales(id uuid primary key,tenant_id uuid,slug text,activa boolean default true);
 create table wai_pilotos(id uuid primary key,sucursal_id uuid);
 create table wai_mensajes(id uuid primary key default gen_random_uuid(),piloto_id uuid,direccion text,evento text,creado_at timestamptz default clock_timestamp(),texto text,agente_procesado_at timestamptz,ciclo_id uuid,cancelada_at timestamptz,interaccion jsonb,canal_invitacion boolean default false,creado_por uuid);
 create table wai_atencion_hilos(hilo_id uuid primary key,ciclo_id uuid,manual boolean default false,manual_explicito boolean default false,pendiente boolean default false,modalidad text,espera_modalidad boolean default false,pedido_solicitado_at timestamptz,pedido_texto text,ficha jsonb,ultima_carta text,actualizado_at timestamptz);
 create table wai_ciclos(id uuid primary key default gen_random_uuid(),hilo_id uuid,cerrado_at timestamptz);
 create unique index ciclos_open on wai_ciclos(hilo_id) where cerrado_at is null;
 create table wai_pedidos(hilo_id uuid,valoracion text,resuelto_at timestamptz,estado text);
 create table wai_piloto_consumo(id boolean primary key,desde timestamptz);
 insert into wai_piloto_consumo values(true,now()-interval '1 minute');
 create function es_marca_mi_gusto(uuid) returns boolean language sql as $$select $1='00000000-0000-4000-8000-000000000001'::uuid$$;
 create function wai_hilo(wai_pilotos) returns uuid language sql as $$select $1.id$$;
 create function wai_contacto_humano_reciente(wai_pilotos) returns boolean language sql as $$select false$$;
 create function wai_acuse_simple(text) returns boolean language sql as $$select lower($1)='gracias'$$;
 create function wai_migusto_pide_ayuda(text) returns boolean language sql as $$select $1 ilike '%ayuda%'$$;
 create function wai_normalizar(text) returns text language sql as $$select lower($1)$$;
 create function wai_regreso_problema(text) returns boolean language sql as $$select lower($1) like '%no me llegó%'$$;
 create function wai_migusto_intencion(text,boolean) returns boolean language sql as $$select lower($1) in ('hacer pedido','quiero 6 empanadas','6 carne, 6 jamón y queso','hola, quiero hacer un pedido','hola 2 pizzas')$$;
 create function wai_migusto_enlace(uuid) returns text language sql as $$select case slug when 'mi-gusto-munro' then 'https://tepido.com.ar/pedir?a=Mi-Gusto-Munro&qr=X' when 'mi-gusto-torcuato' then 'https://tepido.com.ar/pedir?a=Mi-Gusto-Don-Torcuato&qr=X' end from gestlok_chat_private.sucursales where id=$1$$;
 create function wai_atencion_ajustes(uuid) returns jsonb language sql as $$select '{"agente_activo":true}'::jsonb$$;
 create function wai_pedido_encolar(id uuid,ev text,t text) returns boolean language plpgsql set search_path=gestlok_chat_private,public as $$
 begin insert into wai_mensajes(piloto_id,direccion,evento,texto,ciclo_id) select id,'salida',ev,t,h.ciclo_id from wai_atencion_hilos h where h.hilo_id=id;return true;end$$;
 ${process.env.WAI_TEST_PROD_DEFS ? 'set check_function_bodies=off;'+readFileSync(process.env.WAI_TEST_PROD_DEFS,'utf8')+sql : part}
 `);
 const q=async(s,args=[]) => (await db.query(s,args)).rows;
 const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
 for(const [n,slug,tenant] of [[2,'mi-gusto-munro',1],[3,'mi-gusto-torcuato',1],[4,'mi-gusto-munro',9],[5,'mi-gusto-torcuato',1],[6,'mi-gusto-munro',1],[7,'mi-gusto-munro',1]]){
   await q('insert into sucursales(id,tenant_id,slug) values ($1,$2,$3)',[id(n),id(tenant),slug]);
   await q('insert into wai_pilotos values($1,$2)',[id(n+10),id(n)]);
 }
 const input=async(p,txt)=>{
   const [{id:m}]=await q("insert into wai_mensajes(piloto_id,direccion,texto) values($1,'entrada',$2) returning id",[id(p),txt]);
   await q('select wai_web_ligero_entrada(p,$2) from wai_pilotos p where p.id=$1',[id(p),m]);
   return m;
 };
 const outgoing=async p=>await q("select texto from wai_mensajes where piloto_id=$1 and direccion='salida' order by creado_at",[id(p)]);
 await input(12,'Hola');await input(13,'Hacer pedido');
 const invitacion=slug=>`¡Hola!  Para consultar nuestra carta, promociones y realizar tu pedido, ingresá a:\nhttps://gestlok.com.ar/chat/?s=${slug}\n\nSi necesitás atención de una persona, escribinos por acá.`;
 const pedido=sucursal=>`¡Hola! Para realizar tu pedido, ingresá a nuestra tienda online.\n*https://tepido.com.ar/pedir?a=Mi-Gusto-${sucursal}&qr=X*`;
 assert.equal((await outgoing(12))[0].texto,invitacion('mi-gusto-munro'));
 assert.equal((await outgoing(13))[0].texto,pedido('Don-Torcuato'));
 await input(12,'Quiero 6 empanadas');assert.equal((await outgoing(12))[1].texto,pedido('Munro'));
 await input(12,'Quiero pedido');await input(12,'Gracias');assert.equal((await outgoing(12)).length,2);
 await input(14,'Hola');assert.equal((await outgoing(14)).length,0);
 await input(15,'Hola y el pedido');assert.equal((await outgoing(15))[0].texto,pedido('Don-Torcuato'));
 await input(16,'6 carne, 6 jamón y queso');assert.equal((await outgoing(16))[0].texto,pedido('Munro'));
 await input(17,'No me llegó mi pedido');assert.equal((await outgoing(17)).length,0);
 assert.equal((await q('select pendiente from wai_atencion_hilos where hilo_id=$1',[id(17)]))[0].pendiente,true);
 await input(12,'[Adjunto recibido en WhatsApp]');await input(12,'Hola de nuevo');
 assert.equal((await q('select pendiente from wai_atencion_hilos where hilo_id=$1',[id(12)]))[0].pendiente,true);
 assert.equal((await outgoing(12)).length,2);
 await q("insert into wai_mensajes(piloto_id,direccion,evento,texto,creado_por) values($1,'salida','manual','Aviso Retira',$2),($1,'salida','agente:antiguo','old',null)",[id(13),id(99)]);
 await q("insert into wai_mensajes(piloto_id,direccion,evento,texto,creado_por,creado_at) values($1,'salida','manual:old','old',$2,now()-interval '1 day')",[id(13),id(99)]);
 await q("insert into wai_mensajes(piloto_id,direccion,evento,texto,creado_por,canal_invitacion) values($1,'salida','canal','old',$2,true)",[id(13),id(99)]);
 const allowed=await q("select m.evento from wai_mensajes m join wai_pilotos p on p.id=m.piloto_id where p.id=$1 and m.direccion='salida' and wai_web_ligero_envio(m,p) order by m.evento",[id(13)]);
 assert.equal(allowed.length,2);assert.ok(allowed.some(x=>x.evento==='manual'));assert.ok(allowed.some(x=>x.evento.startsWith('ligero:web:')));
 }finally{await db.close();}
});
