import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';

const sql=readFileSync('entornos/sql/wai-regreso-saludo-pausa-humana.sql','utf8');
test('Saludo posterior a contacto humano: solo reactivar sin atención activa ni envío humano reciente',async()=>{
 const db=new PGlite();
 try{
 await db.exec(`
 create role anon;create role authenticated;create schema gestlok_chat_private;
 create table gestlok_chat_private.wai_pilotos(id uuid primary key, sucursal_id uuid, habilitacion_id uuid, tester text,vence_at timestamptz default now()+interval '1 day');
 create table gestlok_chat_private.wai_mensajes(id uuid primary key default gen_random_uuid(),piloto_id uuid,direccion text,jid text,agente_procesado_at timestamptz,evento text default 'normal',creado_at timestamptz default clock_timestamp(),texto text,estado text,origen text,creado_por uuid,canal_invitacion boolean default false,cancelada_at timestamptz);
 create table gestlok_chat_private.wai_atencion_hilos(hilo_id uuid primary key,ciclo_id uuid,manual boolean default false,pendiente boolean default false,ficha jsonb,pedido_solicitado_at timestamptz,espera_modalidad boolean default false,actualizado_at timestamptz);
 create table gestlok_chat_private.wai_contactos_humanos(habilitacion_id uuid,contacto_hash text,ultimo_at timestamptz,reanudado_at timestamptz default '-infinity',primary key(habilitacion_id,contacto_hash));
 create table gestlok_chat_private.wai_ciclos(id uuid primary key,hilo_id uuid,cerrado_at timestamptz);
 create table gestlok_chat_private.wai_canal_config(sucursal_id uuid,url text);
 create table gestlok_chat_private.wai_programaciones(ciclo_id uuid,estado text);
 create table gestlok_chat_private.wai_pedidos(hilo_id uuid,valoracion text,resuelto_at timestamptz,estado text,atencion_finalizada_at timestamptz);
 create function gestlok_chat_private.wai_migusto_enlace(uuid) returns text language sql as $$select 'link'$$;
 create function gestlok_chat_private.wai_atencion_ajustes(uuid) returns jsonb language sql as $$select '{"agente_activo":true}'::jsonb$$;
 create function gestlok_chat_private.wai_piloto_vigente(gestlok_chat_private.wai_pilotos) returns boolean language sql as $$select $1.vence_at>now()$$;
 create function gestlok_chat_private.wai_migusto_saludo_tipo(text) returns text language sql as $$select case when lower($1) in ('hola','están trabajando?') then 'saludo' end$$;
 create function gestlok_chat_private.wai_contacto_humano_hash(uuid,text) returns text language sql as $$select $2$$;
 create function gestlok_chat_private.whatsapp_exclusion_key(text) returns text language sql as $$select $1$$;
 create function gestlok_chat_private.wai_hilo(gestlok_chat_private.wai_pilotos) returns uuid language sql as $$select $1.id$$;
 create function gestlok_chat_private.wai_postventa_hasta(uuid,uuid) returns timestamptz language sql as $$select null::timestamptz$$;
 create function gestlok_chat_private.wai_ciclo_entrada(p gestlok_chat_private.wai_pilotos,m uuid,modo text default null) returns void language plpgsql as $$
 declare h uuid;c uuid;
 begin
 h=gestlok_chat_private.wai_hilo(p);
 select a.ciclo_id into c from gestlok_chat_private.wai_atencion_hilos a where hilo_id=h;
 if c is null then
 insert into gestlok_chat_private.wai_atencion_hilos(hilo_id,ciclo_id,manual,pendiente) values(h,gen_random_uuid(),false,false)
 on conflict(hilo_id) do update set ciclo_id=excluded.ciclo_id,manual=false,pendiente=false;
 end if;
 end$$;
 create function public.gestlok_chat_wai_atencion_accion(uuid,uuid,p_accion text,uuid) returns void language plpgsql as $$
 declare a record;begin select $2 as id into a;
 insert into gestlok_chat_private.wai_atencion_hilos(hilo_id,manual) values(a.id,p_accion='manual')
  on conflict(hilo_id) do update set manual=excluded.manual,actualizado_at=now();
 end$$;
 ${sql}
 `);
 const q=async(s,args=[])=> (await db.query(s,args)).rows;
 const p='00000000-0000-4000-8000-000000000001',m='00000000-0000-4000-8000-000000000002',line='00000000-0000-4000-8000-000000000003',c='00000000-0000-4000-8000-000000000004',s='00000000-0000-4000-8000-000000000005';
 const t='00000000-0000-4000-8000-000000000006',tl='00000000-0000-4000-8000-000000000007';
 const link='https://whatsapp.com/channel/ejemplo';
 await q('insert into gestlok_chat_private.wai_pilotos(id,sucursal_id,habilitacion_id,tester) values ($1,$2,$3,\'cliente\'),($4,$5,$6,\'cliente\')',[p,s,line,t,tl,tl]);
 await q('insert into gestlok_chat_private.wai_canal_config values($1,$2)',[s,link]);
 const setup=async({minutes=30,invite=false,manual=false,pending=false,order=false,complaint=false,greeting='Hola',id=p,enableLine=line}={})=>{
 await db.exec('truncate gestlok_chat_private.wai_atencion_hilos,gestlok_chat_private.wai_contactos_humanos,gestlok_chat_private.wai_ciclos,gestlok_chat_private.wai_mensajes,gestlok_chat_private.wai_pedidos');
 await q("insert into gestlok_chat_private.wai_contactos_humanos(habilitacion_id,contacto_hash,ultimo_at) values($1,'cliente',clock_timestamp()-$2::int*interval '1 minute')",[enableLine,minutes]);
 await q('insert into gestlok_chat_private.wai_ciclos(id,hilo_id) values($1,$2)',[c,id]);
 await q('insert into gestlok_chat_private.wai_atencion_hilos(hilo_id,ciclo_id,manual,manual_explicito,pendiente,pedido_solicitado_at) values($1,$2,true,$3,$4,case when $5 then now() end)',[id,c,manual,pending,order]);
 if(complaint)await q("insert into gestlok_chat_private.wai_pedidos(hilo_id,valoracion,estado) values($1,'problema','entregado')",[id]);
 if(invite)await q("insert into gestlok_chat_private.wai_mensajes(piloto_id,direccion,texto,origen,estado,creado_at) select $1,'salida',$2,'telefono','aceptado',ultimo_at from gestlok_chat_private.wai_contactos_humanos",[id,link]);
 await q("insert into gestlok_chat_private.wai_mensajes(id,piloto_id,direccion,jid,texto) values($1,$2,'entrada','cliente', $3)",[m,id,greeting]);
 };
 const resume=async(id=p)=>(await q('select gestlok_chat_private.wai_reanudar_saludo_inactivo(p,$2) as r from gestlok_chat_private.wai_pilotos p where id=$1',[id,m]))[0].r;
 await setup({minutes:130,invite:true}); assert.equal(await resume(),true);
 assert.equal((await q('select manual from gestlok_chat_private.wai_atencion_hilos'))[0].manual,false);
 assert.equal((await q("select count(*)::integer n from gestlok_chat_private.wai_mensajes where direccion='salida'"))[0].n,1);
 assert.equal(await resume(),false);
 await setup({invite:true});
 const expired='00000000-0000-4000-8000-000000000008';
 await q("insert into gestlok_chat_private.wai_pilotos(id,sucursal_id,habilitacion_id,tester,vence_at) values($1,$2,$3,'cliente',now()-interval '1 day')",[expired,s,line]);
 await q("insert into gestlok_chat_private.wai_mensajes(piloto_id,direccion,estado,creado_at) values($1,'salida','reservado',now()-interval '2 days')",[expired]);
 assert.equal(await resume(),true);
 await setup({invite:true});
 await q("insert into gestlok_chat_private.wai_mensajes(piloto_id,direccion,estado) values($1,'salida','reservado')",[p]);
 assert.equal(await resume(),false);
 await setup({minutes:1,invite:true}); assert.equal(await resume(),true);
 await setup({minutes:5}); assert.equal(await resume(),false);
 await setup({minutes:16,greeting:'están trabajando?'}); assert.equal(await resume(),true);
 await setup({greeting:'quiero empanadas'}); assert.equal(await resume(),false);
 for(const condition of [{manual:true},{pending:true},{order:true},{complaint:true}]){await setup({...condition,invite:true}); assert.equal(await resume(),false);}
 await setup({id:t,enableLine:tl}); assert.equal(await resume(t),true);
 await setup({id:t,enableLine:line}); assert.equal(await resume(t),false);
 await setup({invite:true}); await q("select public.gestlok_chat_wai_atencion_accion($1,$2,'manual',$1)",[s,p]); assert.equal(await resume(),false);
 await q("select public.gestlok_chat_wai_atencion_accion($1,$2,'asistido',$1)",[s,p]); assert.equal(await resume(),true);
 await setup({invite:true}); await q("select gestlok_chat_private.wai_ciclo_entrada(p,$2) from gestlok_chat_private.wai_pilotos p where id=$1",[p,m]); assert.equal((await q('select manual from gestlok_chat_private.wai_atencion_hilos'))[0].manual,false);
 await db.exec(sql);
 }finally{await db.close();}
});
