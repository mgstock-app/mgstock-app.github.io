import test from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
const sql=readFileSync(new URL('../entornos/sql/wai-respaldo-legacy-retirado.sql',import.meta.url),'utf8');
test('legacy RPC retires only OFF; successful null from either role without database work',async()=>{
 const db=new PGlite();
 try {
 await db.exec(`create role anon;create role authenticated;create schema gestlok_chat_private;
 create table gestlok_chat_private.wai_piloto_entorno(id boolean primary key,habilitado boolean);
 create table gestlok_chat_private.wai_piloto_consumo(id boolean primary key,habilitado boolean);
 create table gestlok_chat_private.wai_piloto_ambito_v2(id boolean primary key,hasta timestamptz);
 create table gestlok_chat_private.wai_respaldo_turnos(vence_at timestamptz);
 create table gestlok_chat_private.control(id boolean primary key,habilitado boolean);
 create table gestlok_chat_private.ficticio_historial(id int);
 insert into gestlok_chat_private.wai_piloto_entorno values(true,false);
 insert into gestlok_chat_private.wai_piloto_consumo values(true,false);
 insert into gestlok_chat_private.wai_piloto_ambito_v2 values(true,null);
 insert into gestlok_chat_private.control values(true,false);
 insert into gestlok_chat_private.ficticio_historial values(7);
 create function gestlok_chat_private.wai_respaldo_habilitado() returns boolean language sql stable as $$ select habilitado from gestlok_chat_private.control where id$$;
 create function public.gestlok_chat_wai_respaldo_sync(p_token text,p_instancia uuid,p_accion text default 'sincronizar')
 returns jsonb language plpgsql security definer as $$begin update gestlok_chat_private.ficticio_historial set id=id+1;return '{"ok":true}'::jsonb;end$$;
 revoke all on function public.gestlok_chat_wai_respaldo_sync(text,uuid,text) from public;
 grant execute on function public.gestlok_chat_wai_respaldo_sync(text,uuid,text) to anon,authenticated;`);
 for(const [table,column,on,off] of [
 ['control','habilitado','true','false'],['wai_piloto_entorno','habilitado','true','false'],['wai_piloto_consumo','habilitado','true','false'],
 ['wai_piloto_ambito_v2','hasta',"now()+interval '1 min'",'null']]){
 await db.exec(`update gestlok_chat_private.${table} set ${column}=${on}`);
 await assert.rejects(db.exec(sql),/Cerrá WAI/);await db.exec('rollback');
 await db.exec(`update gestlok_chat_private.${table} set ${column}=${off}`);}
 await db.exec("insert into gestlok_chat_private.wai_respaldo_turnos values(now()+interval '1 minute')");
 await assert.rejects(db.exec(sql),/Cerrá WAI/);await db.exec('rollback');
 await db.exec('delete from gestlok_chat_private.wai_respaldo_turnos');
 await db.exec(sql);await db.exec(sql);
 // Even an accidentally changed legacy flag cannot reenable the retired RPC.
 await db.exec('update gestlok_chat_private.control set habilitado=true');
 for(const role of ['anon','authenticated']){
 await db.exec('set role '+role);
 for(const action of ['sincronizar','sincronizar_v2','liberar','invalida']){
 const {rows}=await db.query("select public.gestlok_chat_wai_respaldo_sync($1,'00000000-0000-4000-8000-000000000001',$2) is null ok",['ficticio',action]);
 assert.equal(rows[0].ok,true);}
 await db.exec('reset role');}
 assert.deepEqual((await db.query('select id from gestlok_chat_private.ficticio_historial')).rows,[{id:7}]);
 assert.deepEqual((await db.query("select prosecdef,provolatile from pg_proc where oid='public.gestlok_chat_wai_respaldo_sync(text,uuid,text)'::regprocedure")).rows,[{prosecdef:false,provolatile:'i'}]);
 } finally {await db.close();}
});

test('official legacy Windows update parks both old local modes before reading config, without network',async()=>{
 const vm=await import('node:vm');
 const s=readFileSync(new URL('../tools/wai-connector/connector.mjs',import.meta.url),'utf8');
 const from=s.indexOf('if(localMode){\n console.log(\'GESTLOK WAI · respaldo anterior retirado');
 const to=s.indexOf('const configFile=',from);assert.ok(from>0&&to>from);
 assert.ok(to<s.indexOf('const config=localMode?'));
 for(const mode of ['local:produccion','local:prueba']){
 const sent=[],listeners=new Map(),exits=[],timers=[];
 const c=vm.createContext({localMode:mode,console:{log(){}},process:{send:(x)=>sent.push(x.type),on:(k,v)=>listeners.set(k,v),exit:code=>exits.push(code)},setInterval:(f,ms)=>{timers.push(ms);return 1;},clearInterval:()=>{},fetch(){assert.fail('legacy worker must not call network');}});
 const running=vm.runInContext('(async()=>{'+s.slice(from,to)+'\n throw Error("retired worker must never continue");})()',c);
 await Promise.resolve();assert.deepEqual(sent,['wai-ready']);assert.deepEqual(timers,[60000]);assert.deepEqual(exits,[]);
 listeners.get('message')({type:'wai-update'});assert.deepEqual(exits,[75]);
 listeners.get('SIGTERM')();assert.deepEqual(exits,[75,0]);
 // Pending promise has no real timer; the fixture never starts a process or network.
 assert.ok(running); }
});
