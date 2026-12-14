import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
const sql=readFileSync('entornos/sql/wai-reabrir-conversacion.sql','utf8');
const s='00000000-0000-4000-8000-000000000001',h='00000000-0000-4000-8000-000000000002',l='00000000-0000-4000-8000-000000000003',c='00000000-0000-4000-8000-000000000004',actor='00000000-0000-4000-8000-000000000005',other='00000000-0000-4000-8000-000000000006';
test('Reabrir historial: nueva atención sin enviar mensajes, con permiso y contacto verificado',async()=>{
 const db=new PGlite();
 try{
 await db.exec(`
 create role anon;create role authenticated;create schema auth;create schema gestlok_chat_private;
 create function auth.uid() returns uuid language sql as $$select '${actor}'::uuid$$;
 create table gestlok_chat_private.whatsapp_premium_habilitaciones(id uuid primary key,habilitada boolean,numero text,sucursal uuid);
 create table gestlok_chat_private.wai_pilotos(id uuid primary key default gen_random_uuid(),habilitacion_id uuid,sucursal_id uuid,tester text,creado_at timestamptz,vence_at timestamptz,creado_por uuid,entrada_automatica boolean,cancelado boolean default false);
 create table gestlok_chat_private.wai_mensajes(id uuid default gen_random_uuid(),piloto_id uuid,direccion text,jid text,creado_at timestamptz default now());
 create table gestlok_chat_private.wai_atencion_hilos(hilo_id uuid primary key,ciclo_id uuid,manual boolean default false,manual_explicito boolean default false,pendiente boolean default false,modalidad text,espera_modalidad boolean default false,pedido_solicitado_at timestamptz,pedido_texto text,ficha jsonb,ultima_carta text,actualizado_at timestamptz default now());
 create table gestlok_chat_private.wai_ciclos(id uuid primary key default gen_random_uuid(),hilo_id uuid,inicio_at timestamptz default now(),cerrado_at timestamptz);
 create function gestlok_chat_private.whatsapp_exclusion_key(text) returns text language sql as $$select regexp_replace($1,'[^0-9]','','g')$$;
 create function gestlok_chat_private.wai_hilo(p gestlok_chat_private.wai_pilotos) returns uuid language sql as $$select x.id from gestlok_chat_private.wai_pilotos x where x.sucursal_id=p.sucursal_id and x.habilitacion_id=p.habilitacion_id and x.tester=p.tester order by x.creado_at,x.id limit 1$$;
 create function gestlok_chat_private.wai_recepcion_activa(uuid) returns boolean language sql as $$select current_setting('test.connected',true)='yes'$$;
 create function gestlok_chat_private.wai_central_lineas() returns table(id uuid,sucursal uuid) language sql as $$select id,sucursal from gestlok_chat_private.whatsapp_premium_habilitaciones where habilitada$$;
 create function public.gestlok_chat_srv_whatsapp_excluido(uuid,text) returns boolean language sql as $$select current_setting('test.excluded',true)='yes'$$;
 create function gestlok_chat_private.wai_piloto_vigente(p gestlok_chat_private.wai_pilotos) returns boolean language sql as $$select p.vence_at>now() and not p.cancelado and p.entrada_automatica$$;
 create function gestlok_chat_private.wai_portal_nivel(uuid) returns text language sql as $$select current_setting('test.permission',true)$$;
 create function public.gestlok_chat_wai_atencion_accion(p_sucursal uuid,p_hilo uuid,p_accion text,p_evento uuid) returns boolean language plpgsql as $$
 begin
 if p_accion='sync_revisado' then return true;end if;
 return false;
 end$$;
 set test.connected='yes';set test.excluded='no';set test.permission='gestionar';
 insert into gestlok_chat_private.whatsapp_premium_habilitaciones values('${l}',true,'5491111111111','${s}');
 insert into gestlok_chat_private.wai_pilotos values('${h}','${l}','${s}','+5491122222222',now()-interval '2 days',now()-interval '1 day','${actor}',true,false);
 insert into gestlok_chat_private.wai_ciclos(id,hilo_id,inicio_at,cerrado_at) values('${c}','${h}',now()-interval '2 days',now()-interval '1 day');
 insert into gestlok_chat_private.wai_atencion_hilos(hilo_id,ciclo_id,manual) values('${h}','${c}',true);
 insert into gestlok_chat_private.wai_mensajes(piloto_id,direccion,jid) values('${h}','entrada','5491122222222@s.whatsapp.net');
 ${sql}
 `);
 const q=async(x,a=[])=> (await db.query(x,a)).rows;
 const run=async(local=s,chat=h)=>(await q("select public.gestlok_chat_wai_atencion_accion($1,$2,'reabrir',$2) ok",[local,chat]))[0].ok;
 await db.exec("set test.permission='leer'"); await assert.rejects(()=>run(),/Sin permiso/);
 await db.exec("set test.permission='gestionar';set test.connected='no'");await assert.rejects(()=>run(),/conexión activa/);
 await db.exec("set test.connected='yes';set test.excluded='yes'");await assert.rejects(()=>run(),/excluido/);
 await db.exec("set test.excluded='no'");await assert.rejects(()=>run(other),/Conversación no disponible/);
 assert.equal(await run(),true);
 assert.equal((await q('select count(*)::int n from gestlok_chat_private.wai_pilotos'))[0].n,2);
 assert.equal((await q('select count(*)::int n from gestlok_chat_private.wai_ciclos where cerrado_at is not null'))[0].n,1);
 const a=(await q('select ciclo_id,manual from gestlok_chat_private.wai_atencion_hilos'))[0];assert.notEqual(a.ciclo_id,c);assert.equal(a.manual,false);
 assert.equal((await q('select count(*)::int n from gestlok_chat_private.wai_mensajes'))[0].n,1);
 assert.equal(await run(),true);
 assert.equal((await q('select count(*)::int n from gestlok_chat_private.wai_pilotos'))[0].n,2);
 assert.equal((await q('select count(*)::int n from gestlok_chat_private.wai_ciclos'))[0].n,2);
 await db.exec(sql);
 }finally{await db.close();}
});

test('El panel ofrece Reabrir chat en historial conectado y respeta el permiso',async()=>{
 const vm=await import('node:vm');
 const js=readFileSync('public/chat/wai/wai.js','utf8');
 const ctx={sessionLocal:{nivel:'gestionar'},rows:[{id:'linea',estado:'conectado',recepcion_prueba:true}]};
 vm.createContext(ctx);
 vm.runInContext(js.slice(js.indexOf('function canReopenConversation('),js.indexOf('function renderCanalState(')),ctx);
 const chat={archivado:true,linea:'linea',mensajes:[{direccion:'entrada'}]};
 assert.equal(ctx.canReopenConversation(chat),true);
 assert.equal(ctx.canReopenConversation({...chat,archivado:false,cerrado_at:'ayer'}),true);
 assert.equal(ctx.canReopenConversation({...chat,mensajes:[]}),false);
 ctx.rows[0].estado='sin_senal';assert.equal(ctx.canReopenConversation(chat),false);
 ctx.rows[0].estado='conectado';ctx.sessionLocal.nivel='leer';assert.equal(ctx.canReopenConversation(chat),false);
 assert.match(js,/button\('Reabrir chat',\(\)=>void attentionAction\(c,'reabrir'\)/);
 assert.match(js,/Tocá Reabrir chat para escribirle/);
});
