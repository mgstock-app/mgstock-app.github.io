import test from 'node:test';
import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
test('pilot SQL restricts old clients, scope, deadline and permissions',async()=>{
const db=new PGlite();
await db.exec(`create role anon;create role authenticated;create schema gestlok_chat_private;
create table gestlok_chat_private.sucursales(id uuid,slug text);
create table gestlok_chat_private.whatsapp_premium_habilitaciones(id uuid,numero text,sucursal uuid,habilitada boolean);
create function gestlok_chat_private.wai_rubro_activo(uuid) returns boolean language sql as $$select true$$;
create function gestlok_chat_private.wai_riesgo_ok(uuid) returns boolean language sql as $$select true$$;
create function gestlok_chat_private.wai_central_lineas() returns table(id uuid,numero text,sucursal uuid) language sql stable set search_path to '' as $$
 select h.id,h.numero,s.id from gestlok_chat_private.whatsapp_premium_habilitaciones h join gestlok_chat_private.sucursales s on s.id=h.sucursal
 where h.habilitada and gestlok_chat_private.wai_rubro_activo(s.id) and gestlok_chat_private.wai_riesgo_ok(s.id)$$;
create function public.gestlok_chat_wai_central_sync(p_clave text,p_instancia uuid,p_accion text default 'sincronizar') returns jsonb language plpgsql security definer set search_path to '' as $$
begin
 if p_clave<>'fake' then return null;end if;
 perform pg_advisory_xact_lock(198531297,651);
 return jsonb_build_object('action',p_accion,'lines',(select count(*) from gestlok_chat_private.wai_central_lineas()));
end$$;
create function public.gestlok_chat_wai_conexiones(p_sucursal uuid default null,p_accion text default 'listar',p_id uuid default null) returns jsonb language plpgsql as $$
begin
 if p_sucursal is null then raise exception 'Sin permiso';end if;
 if p_accion<>'listar' then return jsonb_build_object('action',p_accion);end if;
 return '[]'::jsonb;
end$$;
insert into gestlok_chat_private.sucursales values('00000000-0000-0000-0000-000000000001','mi-gusto-munro'),('00000000-0000-0000-0000-000000000002','mi-gusto-torcuato'),('00000000-0000-0000-0000-000000000003','mi-gusto-prueba'),('00000000-0000-0000-0000-000000000004','otro-local');
insert into gestlok_chat_private.whatsapp_premium_habilitaciones select id,'ficticio',id,true from gestlok_chat_private.sucursales;`);
const migrate=readFileSync(new URL('../entornos/sql/wai-piloto-consumo-produccion.sql',import.meta.url),'utf8');await db.exec(migrate);await db.exec(migrate);
const q=async(sql)=>(await db.query(sql)).rows;
const call=async(action)=>(await q(`select public.gestlok_chat_wai_central_sync('fake','00000000-0000-0000-0000-000000000005','${action}') as result`))[0].result;
assert.equal(await call('sincronizar_v3'),null);
assert.deepEqual((await q(`select public.gestlok_chat_wai_conexiones('00000000-0000-0000-0000-000000000001') as state`))[0].state,[{piloto_pausado:true}]);
await db.exec(`update gestlok_chat_private.wai_piloto_consumo set habilitado=true,desde=now()-interval '1 hour',hasta=now()+interval '22 hours' where id`);
assert.equal(await call('sincronizar'),null);assert.equal(await call('sincronizar_v2'),null);
assert.deepEqual(await call('sincronizar_v3'),{action:'sincronizar_v2',lines:2});
assert.equal((await q(`select public.gestlok_chat_wai_central_sync('bad','00000000-0000-0000-0000-000000000005','sincronizar_v3') as result`))[0].result,null);
assert.deepEqual(await call('liberar'),{action:'liberar',lines:2});
await db.exec(`update gestlok_chat_private.wai_piloto_consumo set hasta=now()-interval '30 minutes' where id`);
assert.equal(await call('sincronizar_v3'),null);
await db.exec(`update gestlok_chat_private.wai_piloto_consumo set habilitado=false where id`);
assert.equal(await call('sincronizar_v3'),null);
assert.deepEqual(await q(`select has_table_privilege('anon','gestlok_chat_private.wai_piloto_consumo','select') as access`),[{access:false}]);
await db.close();
});
