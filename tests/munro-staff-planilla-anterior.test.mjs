import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {PGlite} from "@electric-sql/pglite";
const migration=fs.readFileSync("supabase/migrations/20261219205900_munro_staff_mensual_archivo_noviembre.sql","utf8");
test("Solo titular de mensual puede abrir la última copia válida de esa semana en Munro",async()=>{
 const db=new PGlite();
 try{
  await db.exec(`
  create schema auth; create schema rm_test_private; create role anon; create role authenticated;
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('qa.uid',true),'')::uuid$$;
  create function rm_test_private.horarios_puede_ver(text) returns boolean language sql stable as $$select $1='munro' and current_setting('qa.staff',true)='true'$$;
  create table rm_test_private.munro_resumen_mensual_acceso(user_id uuid primary key);
  create table rm_test_private.horarios_archivos(id int primary key,local_id text,semana_desde date,semana_hasta date,tablas jsonb,archivado_at timestamptz);
  insert into rm_test_private.munro_resumen_mensual_acceso values('10000000-0000-4000-8000-000000000001');
  insert into rm_test_private.horarios_archivos values
   (1,'munro','2026-11-02','2026-11-08','{"Semana":{"values":[["Vieja"]]}}','2026-11-09 11:00Z'),
   (2,'munro','2026-11-02','2026-11-08','{"Semana":{"values":[["Correcta"]]},"Resumen":{"values":[["Ignorar"]]}}','2026-11-09 17:00Z'),
   (3,'munro','2026-11-02','2026-11-08','{"Semana":{"values":[]}}','2026-11-09 19:00Z'),
   (4,'otro','2026-11-02','2026-11-08','{"Semana":{"values":[["Ajena"]]}}','2026-11-10 00:00Z'),
   (5,'munro','2026-11-09','2026-11-15','{"Semana":{"values":[["Siguiente"]]}}','2026-11-17 00:00Z');
  `);
  await db.exec(migration);
  const call=async()=> (await db.query("select public.rm_munro_mensual_planilla_anterior() v")).rows[0].v;
  const auth=(id,staff)=>db.query("select set_config('qa.uid',$1,false),set_config('qa.staff',$2,false)",[id,staff]);
  await db.exec("set role authenticated");
  await auth("10000000-0000-4000-8000-000000000001","true");
  assert.deepEqual(await call(),{values:[["Correcta"]]});
  await auth("10000000-0000-4000-8000-000000000002","true");
  await assert.rejects(call(),{code:"42501"});
  await auth("10000000-0000-4000-8000-000000000001","false");
  await assert.rejects(call(),{code:"42501"});
  await db.exec("reset role; set role anon");
  await assert.rejects(call(),{code:"42501"});
 }finally{await db.close();}
});
