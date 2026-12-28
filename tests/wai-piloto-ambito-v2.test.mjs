import test from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
const migration=readFileSync(new URL('../entornos/sql/wai-piloto-ambito-v2.sql',import.meta.url),'utf8');
const line1='00000000-0000-4000-8000-000000000001',line2='00000000-0000-4000-8000-000000000002',inst1='00000000-0000-4000-8000-000000000011',inst2='00000000-0000-4000-8000-000000000012';
const tester='+12025550101',wrong='+12025550102';
test('global gate alone fails closed; exactly one line, instance and recent test number are allowed',async()=>{
 const db=new PGlite();
 try {
 await db.exec(`
 create role anon;create role authenticated;
 create schema gestlok_chat_private;
 create table gestlok_chat_private.wai_piloto_entorno(id boolean primary key,habilitado boolean);
 create table gestlok_chat_private.lines(id uuid primary key,numero text,sucursal uuid);
 create table gestlok_chat_private.wai_pilotos(habilitacion_id uuid,tester text,creado_at timestamptz,vence_at timestamptz,entrada_automatica boolean);
 insert into gestlok_chat_private.wai_piloto_entorno values(true,true);
 insert into gestlok_chat_private.lines values('${line1}','+12025550199','${line1}'),('${line2}','+12025550198','${line2}');
 create function gestlok_chat_private.whatsapp_exclusion_key(p text) returns text language sql immutable as $$select p$$;
 create function gestlok_chat_private.wai_piloto_consumo_vigente() returns boolean language sql stable as $$select (select habilitado from gestlok_chat_private.wai_piloto_entorno where id)$$;
 create function gestlok_chat_private.wai_central_lineas() returns table(id uuid,numero text,sucursal uuid) language sql stable set search_path='' as $$
 select h.id,h.numero,h.sucursal from gestlok_chat_private.lines h where true and gestlok_chat_private.wai_piloto_consumo_vigente()
 $$;
 create function public.gestlok_chat_wai_central_sync(p_clave text,p_instancia uuid,p_accion text) returns jsonb language plpgsql security definer set search_path='' as $$
 begin
 if not gestlok_chat_private.wai_piloto_consumo_vigente() then return null;end if;
 if p_clave<>'fake' then return null;end if;
 return jsonb_build_object('ok',true,'sessions',(select jsonb_agg(id) from gestlok_chat_private.wai_central_lineas()));
 end$$;
 create function gestlok_chat_private.wai_turno_vigente(p_id uuid,p_instancia uuid) returns boolean language sql stable set search_path='' as $$
 select exists(select 1 from gestlok_chat_private.wai_central_lineas() a where a.id=p_id)
 $$;
 create function gestlok_chat_private.wai_piloto_vigente(p gestlok_chat_private.wai_pilotos) returns boolean language sql stable security definer set search_path='' as $$
 select (select habilitado from gestlok_chat_private.wai_piloto_entorno where id) and p.vence_at>now() and p.entrada_automatica
 $$;
 create function public.gestlok_chat_wai_admitir_entrada(p_id uuid,p_clave text,p_revision uuid,p_jid text,p_evento text,p_fecha bigint) returns jsonb language plpgsql security definer set search_path='' as $$
 declare fecha timestamptz;
 begin
 if p_clave<>'fake' then return null;end if;
 fecha=to_timestamp(p_fecha);
 insert into gestlok_chat_private.wai_pilotos values(p_id,'+'||split_part(p_jid,'@',1),fecha,fecha+interval '6 hours',true);
 return jsonb_build_object('ok',true);
 end$$;
 create function public.gestlok_chat_wai_aviso_humano(p_id uuid,p_clave text,p_revision uuid,p_jid text,p_evento text,p_fecha bigint) returns jsonb language plpgsql security definer set search_path='' as $$
 declare fecha timestamptz;
 begin
 if p_clave<>'fake' then return null;end if;
 fecha=least(to_timestamp(p_fecha),clock_timestamp());
 return jsonb_build_object('ok',true);
 end$$;`);
 await db.exec(migration);await db.exec(migration);
 const q=async(s,p=[]) => (await db.query(s,p)).rows;
 const central=async(i)=> (await q("select public.gestlok_chat_wai_central_sync('fake',$1::uuid,'sincronizar_v3') result",[i]))[0].result;
 const lines=async()=> (await q('select id from gestlok_chat_private.wai_central_lineas() order by id')).map(x=>x.id);
 const entry=async(line,n,age=0)=>(await q("select public.gestlok_chat_wai_admitir_entrada($1::uuid,'fake',null,$2,'abc',(extract(epoch from now())::bigint-$3::bigint)) result",[line,n.slice(1)+'@s.whatsapp.net',age]))[0].result;
 const human=async(line,n)=>(await q("select public.gestlok_chat_wai_aviso_humano($1::uuid,'fake',null,$2,'abc',extract(epoch from now())::bigint) result",[line,n.slice(1)+'@s.whatsapp.net']))[0].result;
 assert.deepEqual(await lines(),[]);assert.equal(await central(inst1),null);assert.equal(await entry(line1,tester),null);assert.equal(await human(line1,tester),null);
 assert.deepEqual((await q("select has_table_privilege('anon','gestlok_chat_private.wai_piloto_ambito_v2','SELECT') a,has_table_privilege('authenticated','gestlok_chat_private.wai_piloto_ambito_v2','UPDATE') b"))[0],{a:false,b:false});
 await db.query("update gestlok_chat_private.wai_piloto_ambito_v2 set habilitacion_id=$1,instancia=$2,tester_hash=encode(sha256(convert_to($3,'UTF8')),'hex'),desde=now()-interval '1 second',hasta=now()+interval '4 minutes' where id",[line1,inst1,tester]);
 assert.deepEqual(await lines(),[line1]);assert.equal(await central(inst2),null);assert.deepEqual(await central(inst1),{ok:true,sessions:[line1]});
 assert.equal((await q("select gestlok_chat_private.wai_turno_vigente($1,$2) ok",[line1,inst1]))[0].ok,true);
 assert.equal((await q("select gestlok_chat_private.wai_turno_vigente($1,$2) ok",[line1,inst2]))[0].ok,false);
 assert.equal(await entry(line2,tester),null);assert.equal(await entry(line1,wrong),null);assert.equal(await entry(line1,tester,30),null);assert.equal(await entry(line1,tester,-300),null);
 assert.deepEqual(await entry(line1,tester),{ok:true});assert.equal(await human(line1,wrong),null);assert.equal(await human(line2,tester),null);assert.deepEqual(await human(line1,tester),{ok:true});
 assert.deepEqual(await q("select p.vence_at<=a.hasta as limitado,gestlok_chat_private.wai_piloto_vigente(p) as vigente from gestlok_chat_private.wai_pilotos p cross join gestlok_chat_private.wai_piloto_ambito_v2 a"),[{limitado:true,vigente:true}]);
 await db.exec('update gestlok_chat_private.wai_piloto_entorno set habilitado=false');
 assert.deepEqual(await lines(),[]);assert.equal(await central(inst1),null);
 await db.exec('update gestlok_chat_private.wai_piloto_entorno set habilitado=true');
 await db.exec("update gestlok_chat_private.wai_piloto_ambito_v2 set desde=now()-interval '4 minutes',hasta=now()-interval '1 second'");
 assert.deepEqual(await lines(),[]);assert.equal(await central(inst1),null);assert.equal(await entry(line1,tester),null);
 assert.equal((await q("select gestlok_chat_private.wai_piloto_vigente(p) as vigente from gestlok_chat_private.wai_pilotos p"))[0].vigente,false);
 assert.equal((await q('select count(*) as n from gestlok_chat_private.lines'))[0].n,2);
 } finally {await db.close();}
});
