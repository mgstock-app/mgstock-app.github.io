import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
const sql=readFileSync('entornos/sql/wai-pausa-respuesta.sql','utf8');
test('la pausa de 4 s no reserva antes de tiempo, ofrece espera sin claim y excluye manuales',async()=>{
 const db=new PGlite();
 try{
 await db.exec(`create schema gestlok_chat_private;
 create table gestlok_chat_private.wai_mensajes(id int,origen text,creado_at timestamptz,estado text,reservado_at timestamptz);
 create function public.gestlok_chat_wai_piloto_motor(uuid,text,uuid,p_accion text,uuid,text,text,p_texto text,uuid,text) returns jsonb language plpgsql as $$
 declare m gestlok_chat_private.wai_mensajes%rowtype;
 begin
 if p_accion='control' then return null;
 elsif p_accion='tomar' then
  select * into m from gestlok_chat_private.wai_mensajes where estado='pendiente' order by creado_at,id limit 1 for update;
  if not found then return null;end if;
  update gestlok_chat_private.wai_mensajes set estado='reservado',reservado_at=now() where id=m.id;
  return to_jsonb(m.id);
 end if;return null;end$$;
 insert into gestlok_chat_private.wai_mensajes values (1,'wai',clock_timestamp()-interval '1 second','pendiente',null),(2,'manual',clock_timestamp(),'pendiente',null);`);
 await db.exec(sql);await db.exec(sql);
 const take=async(hint=null)=>(await db.query("select public.gestlok_chat_wai_piloto_motor(null,null,null,'tomar',null,null,null,$1::text,null,null) as id",[hint])).rows[0].id;
 assert.equal(await take(),null);
 const hint=await take('espera_v1');assert.ok(hint.espera_ms>0&&hint.espera_ms<=3000);assert.deepEqual(Object.keys(hint),['espera_ms']);
 assert.equal((await db.query("select count(*)::int as n from gestlok_chat_private.wai_mensajes where estado='reservado'")).rows[0].n,0);
 await db.exec("update gestlok_chat_private.wai_mensajes set creado_at=clock_timestamp()-interval '4.1 seconds' where id=1");
 assert.equal(await take('espera_v1'),1);assert.equal(await take('espera_v1'),2);assert.equal(await take('espera_v1'),null);
 }finally{await db.close();}
});
test('el laboratorio muestra el nombre solicitado en todas las zonas y producción conserva su local',()=>{
 const ui=readFileSync('public/chat/wai/wai.js','utf8');
 assert.ok(ui.includes("?'Mi Gusto (Prueba)':empresa+' · '+local;"));
 const line=ui.split('\n').find(l=>l.startsWith('const displayLocalName='));
 const name=Function('trialPanel',line+'return displayLocalName;')(true);
 assert.equal(name('Mi Gusto (prueba)','Don Torcuato'),'Mi Gusto (Prueba)');
 assert.equal(name('Otro comercio','Centro'),'Otro comercio · Centro');
 assert.ok(ui.includes('displayLocalName(s.empresa,s.nombre)'));
 assert.equal((ui.match(/displayLocalName\(r\.empresa,r\.local\)/g)||[]).length,2);
 assert.equal((ui.match(/displayLocalName\(l\.empresa,l\.nombre\)/g)||[]).length,2);
 assert.ok(ui.includes('displayLocalName(sessionLocal.empresa,sessionLocal.nombre)'));
 assert.ok(ui.includes('brand(label)'));
});

