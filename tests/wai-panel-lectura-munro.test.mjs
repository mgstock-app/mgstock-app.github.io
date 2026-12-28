import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
const js=fs.readFileSync('public/wai/panel-lectura/lectura.js','utf8');
const sql=fs.readFileSync('entornos/sql/wai-panel-lectura-munro.sql','utf8');
const fake=(tag)=>({tag,textContent:'',children:[],disabled:false,events:{},replaceChildren(...c){this.children=c;},append(...c){this.children.push(...c)},addEventListener(e,fn){this.events[e]=fn;}});
async function boot({enabled=true,scope='mi-gusto-munro',user=true,local=true}={}){
 const root=fake('root'),calls=[];
 const rpc=async(name,args)=>{calls.push([name,args]);if(name==='gestlok_chat_wai_portal_inicio')return{data:{locales:local?[{id:'munro',slug:'mi-gusto-munro',nivel:'gestionar'}]:[]}};
 return {data:Array.from({length:25},(_,i)=>({id:String(i),fecha:String(i),cliente:'test',direccion:'entrada',texto:'<img src=x>'}))};};
 const ctx={URLSearchParams,location:{search:'?local='+scope},document:{getElementById:()=>root,createElement:fake},window:{GESTLOK_CHAT_CONFIG:{waiPanelLecturaMunro:enabled},supabase:{createClient:()=>{calls.push(['client']);return{auth:{getUser:async()=>{calls.push(['auth']);return{data:{user:user?{id:'fake'}:null}};}},rpc};}}},setInterval(){assert.fail('No polling');},setTimeout(){assert.fail('No polling');},fetch(){assert.fail('No fetch');}};
 vm.runInNewContext(js,ctx);
 for(let i=0;i<20;i++)await Promise.resolve();
 return {root,calls};
}
test('panel flag off or another branch: no auth/requests',async()=>{for(const options of [{enabled:false},{scope:'mi-gusto-torcuato'}])assert.equal((await boot(options)).calls.length,0);});
test('no authenticated operator or no Munro permission: no history read',async()=>{
 for(const options of [{user:false},{local:false}])assert.ok(!(await boot(options)).calls.some(x=>x[0].includes('historial')));
});
test('authorized diagnostic reads once, no timers, images or HTML injection; manual pagination only',async()=>{
 const {root,calls}=await boot();assert.deepEqual(calls.map(x=>x[0]),['client','auth','gestlok_chat_wai_portal_inicio','gestlok_chat_wai_historial_munro_lectura']);
 const list=root.children.find(x=>x.tag==='ul');assert.equal(list.children.length,25);assert.match(list.children[0].textContent,/<img src=x>/);
 const more=root.children.find(x=>x.textContent==='Ver 25 mensajes anteriores');more.events.click();for(let i=0;i<20;i++)await Promise.resolve();
 assert.equal(calls.length,5);assert.equal(calls[4][1].p_antes_id,'24');assert.equal(calls[4][1].p_sucursal,'munro');assert.equal(list.children.length,50);
});
test('stable SQL: isolated data, role scope, cursor, cap, no writes',async()=>{
 const db=new PGlite();try{
 await db.exec(`create role anon;create role authenticated;create schema auth;create schema gestlok_chat_private;
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
 create table gestlok_chat_private.sucursales(id uuid primary key,slug text);
 create table gestlok_chat_private.wai_pilotos(id uuid primary key,sucursal_id uuid,tester text,habilitacion_id uuid default gen_random_uuid());
 create table gestlok_chat_private.wai_mensajes(id uuid primary key,piloto_id uuid,creado_at timestamptz,direccion text,texto text,estado text,eliminado_at timestamptz);
 create table gestlok_chat_private.wai_conversacion_visibilidad(sucursal_id uuid,hilo_id uuid,estado text,hasta timestamptz);
 create function gestlok_chat_private.wai_hilo(gestlok_chat_private.wai_pilotos) returns uuid language sql stable as $$select $1.id$$;
 create function gestlok_chat_private.whatsapp_exclusion_key(text) returns text language sql immutable as $$select $1$$;
 create function gestlok_chat_private.wai_portal_nivel(p uuid) returns text language sql stable as $$select case when auth.uid()='00000000-0000-0000-0000-000000000099'::uuid then 'gestionar' else null end$$;
 insert into gestlok_chat_private.sucursales values ('00000000-0000-0000-0000-000000000001','mi-gusto-munro'),('00000000-0000-0000-0000-000000000002','mi-gusto-torcuato');
 insert into gestlok_chat_private.wai_pilotos(id,sucursal_id,tester) values ('00000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000001','ficticio'),('00000000-0000-0000-0000-000000000004','00000000-0000-0000-0000-000000000002','otro');
 insert into gestlok_chat_private.wai_mensajes(id,piloto_id,creado_at,direccion,texto,estado) select gen_random_uuid(),'00000000-0000-0000-0000-000000000003',now(),'entrada','mensaje '||n,'recibido' from generate_series(1,55) n;
 insert into gestlok_chat_private.wai_mensajes(id,piloto_id,creado_at,direccion,texto,estado) values(gen_random_uuid(),'00000000-0000-0000-0000-000000000004',now(),'entrada','otro local','recibido');`);
 await db.exec(sql);const f='select public.gestlok_chat_wai_historial_munro_lectura($1,$2,$3,$4) as v';
 const m='00000000-0000-0000-0000-000000000001',t='00000000-0000-0000-0000-000000000002';
 await db.exec('set role anon');await assert.rejects(db.query(f,[m,null,null,25]),/permission denied/i);
 await db.exec("set role authenticated;set test.uid='00000000-0000-0000-0000-000000000098'");await assert.rejects(db.query(f,[m,null,null,25]),/Sin permiso/);
 await db.exec("set test.uid='00000000-0000-0000-0000-000000000099'");await assert.rejects(db.query(f,[t,null,null,25]),/Sin permiso/);
 const a=(await db.query(f,[m,null,null,100])).rows[0].v;assert.equal(a.length,50);assert.ok(a.every(x=>x.cliente==='ficticio'));
 const b=(await db.query(f,[m,a.at(-1).fecha,a.at(-1).id,50])).rows[0].v;assert.equal(b.length,5);assert.ok(b.every(x=>!a.some(y=>y.id===x.id)));
 await db.exec('reset role');assert.equal((await db.query('select count(*)::int as n from gestlok_chat_private.wai_mensajes')).rows[0].n,56);
 await db.exec("insert into gestlok_chat_private.wai_conversacion_visibilidad values ('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000003','eliminada',clock_timestamp());set role authenticated");
 assert.equal((await db.query(f,[m,null,null,50])).rows[0].v.length,0);
 await db.exec("reset role;insert into gestlok_chat_private.wai_mensajes(id,piloto_id,creado_at,direccion,texto,estado) values(gen_random_uuid(),'00000000-0000-0000-0000-000000000003',clock_timestamp()+interval '1 minute','entrada','nuevo mensaje','recibido');set role authenticated");
 assert.equal((await db.query(f,[m,null,null,50])).rows[0].v.length,50);
 }finally{await db.close();}
});
