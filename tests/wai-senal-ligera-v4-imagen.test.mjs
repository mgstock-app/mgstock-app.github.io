import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
const sql=readFileSync('entornos/sql/wai-senal-ligera-v4-imagen.sql','utf8');
test('v4 capability only on verified Munro signal; zero media download and same response',async()=>{
 const db=new PGlite();try{
 await db.exec(`
 create role anon;create role authenticated;create schema gestlok_chat_private;
 create table gestlok_chat_private.wai_piloto_entorno(id boolean,habilitado boolean);insert into gestlok_chat_private.wai_piloto_entorno values(true,false);
 create function gestlok_chat_private.wai_piloto_consumo_vigente() returns boolean language sql stable as $$select habilitado from gestlok_chat_private.wai_piloto_entorno where id$$;
 create table gestlok_chat_private.sucursales(id uuid,slug text);
 insert into gestlok_chat_private.sucursales values('00000000-0000-0000-0000-000000000001','mi-gusto-munro'),('00000000-0000-0000-0000-000000000002','mi-gusto-torcuato');
 create table gestlok_chat_private.lineas(id uuid,sucursal uuid);
 insert into gestlok_chat_private.lineas values('00000000-0000-0000-0000-000000000011','00000000-0000-0000-0000-000000000001'),('00000000-0000-0000-0000-000000000012','00000000-0000-0000-0000-000000000002');
 create function gestlok_chat_private.wai_central_lineas() returns setof gestlok_chat_private.lineas language sql stable as $$select * from gestlok_chat_private.lineas$$;
 create function gestlok_chat_private.wai_turno_vigente(uuid,uuid) returns boolean language sql stable as $$select true$$;
 create table gestlok_chat_private.wai_sesiones(habilitacion_id uuid,revision uuid,clave_hash text,estado text,senal_at timestamptz,wa_verificada_at timestamptz,solicitada_at timestamptz,central_instancia uuid,imagenes_at timestamptz,motor_fotos text,motor_fotos_at timestamptz);
 insert into gestlok_chat_private.wai_sesiones(habilitacion_id,revision,clave_hash,estado,solicitada_at) select id,'00000000-0000-0000-0000-000000000021',encode(sha256(convert_to(repeat('a',64),'UTF8')),'hex'),'sin_senal',now()-interval '1 minute' from gestlok_chat_private.lineas;
 create function public.gestlok_chat_wai_senal_ligera_v3(i uuid,k text,r uuid,e text,n text,q text) returns jsonb language plpgsql as $$
 begin
 if k<>repeat('a',64) then return null;end if;
 update gestlok_chat_private.wai_sesiones set estado=case when n='ficticio' and e='conectado' then 'conectado' else 'desconectado' end,senal_at=now(),wa_verificada_at=case when n='ficticio' and e='conectado' then now() else null end where habilitacion_id=i and revision=r;
 return jsonb_build_object('habilitada',true,'revision','00000000-0000-0000-0000-000000000021','piloto',null);
 end$$;
 `);
 await db.exec(sql);
 const f='select public.gestlok_chat_wai_senal_ligera_v4($1,$2,$3,$4,$5,$6,null) as v';
 const munro='00000000-0000-0000-0000-000000000011',other='00000000-0000-0000-0000-000000000012',rev='00000000-0000-0000-0000-000000000021',key='a'.repeat(64);
 const args=[munro,key,'manual_imagen_v1',rev,'conectado','ficticio'];
 const marked=async()=>Number((await db.query('select count(*) as n from gestlok_chat_private.wai_sesiones where imagenes_at is not null')).rows[0].n);
 assert.equal((await db.query(f,args)).rows[0].v,null);assert.equal(await marked(),0);
 await db.exec('update gestlok_chat_private.wai_piloto_entorno set habilitado=true');
 for(const invalid of [[other,...args.slice(1)],[munro,'b'.repeat(64),...args.slice(2)],[munro,key,'falsa',...args.slice(3)],[...args.slice(0,5),'otro'],[...args.slice(0,4),'qr','ficticio']]){
  await db.query(f,invalid);assert.equal(await marked(),0);
 }
 const ok=(await db.query(f,args)).rows[0].v;
 assert.equal(ok.habilitada,true);assert.equal(await marked(),1);
 assert.equal((await db.query('select motor_fotos from gestlok_chat_private.wai_sesiones where habilitacion_id=$1',[munro])).rows[0].motor_fotos,'actual');
 assert.equal((await db.query('select imagenes_at from gestlok_chat_private.wai_sesiones where habilitacion_id=$1',[other])).rows[0].imagenes_at,null);
 }finally{await db.close();}
});
