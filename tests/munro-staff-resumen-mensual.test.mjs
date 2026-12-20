import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import {PGlite} from "@electric-sql/pglite";

const modelDir="modules/empleados/features/schedules/";
function load(f,require=()=>{throw Error("unexpected import");}){
 const e={};
 const js=ts.transpileModule(fs.readFileSync(modelDir+f,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 vm.runInThisContext("(function(exports,require){"+js+"\n})")(e,require);
 return e;
}
const semanal=load("munro-model.ts");
const {calcularResumenMensual}=load("munro-monthly.ts",()=>semanal);
const sql=fs.readFileSync("supabase/migrations/20261219203700_munro_staff_resumen_mensual_privado.sql","utf8");
const sqlModalidad=fs.readFileSync("supabase/migrations/20261219212500_munro_staff_mensual_modalidad.sql","utf8");
const day=(e,s)=>({tm_e:e,tm_s:s,tt_no_trabaja:true});
const boundary={id:1,nombre:"Persona QA",semana:"2026-11-30",cerrada:true,inactivo_desde:null,feriados:["2026-12-01","2026-12-02"],feriados_habilitados:null,dias:{
 "2026-11-30":day("10:00","14:00"),
 "2026-12-01":day("10:00","14:00"),
 "2026-12-02":{...day("11:00","13:00"),feriado:false},
 "2026-12-03":{tm_no_trabaja:true,tt_e:"22:00",tt_s:"02:30"},
 "2026-12-04":{tm_e:"10:00",tt_no_trabaja:true},
 "2026-12-05":{tm_no_trabaja:true,tt_no_trabaja:true},
 "2026-12-06":day("10:00","14:00")
}};

test("Corta por mes y fecha guardada; OFF fijo, feriado sin duplicar y pendiente",()=>{
 const [nov]=calcularResumenMensual({mes:"2026-11-01",hoy:"2026-12-05",filas:[boundary]});
 assert.equal(nov.horas,240);
 assert.equal(nov.total,240+1080);
 const [dec]=calcularResumenMensual({mes:"2026-12-01",hoy:"2026-12-05",filas:[boundary]});
 assert.equal(dec.horas,630);
 assert.equal(dec.adicionalFeriado,240);
 assert.equal(dec.off,1080);
 assert.equal(dec.total,1950);
 assert.equal(dec.pendientes,1);
 assert.deepEqual(dec.dias.map(x=>x.estado),["Feriado trabajado","Trabajado","Trabajado","Pendiente","No trabaja"]);
});
test("Aísla fichas por identificador y respeta desactivación individual de feriados",()=>{
 const [a,b]=calcularResumenMensual({mes:"2026-12-01",hoy:"2026-12-01",filas:[boundary,{...boundary,id:2,feriados_habilitados:false}]});
 assert.equal(a.adicionalFeriado,240);
 assert.equal(b.adicionalFeriado,0);
 assert.equal(b.total,1320);
});
test("Por turno: cada franja completa vale uno, feriado duplica y suma solo cuatro OFF",()=>{
 const turno={...boundary,modalidad:"turno",dias:{...boundary.dias,"2026-12-01":{tm_e:"10:00",tm_s:"14:00",tt_e:"19:00",tt_s:"23:00"}}};
 const [r]=calcularResumenMensual({mes:"2026-12-01",hoy:"2026-12-05",filas:[turno]});
 assert.equal(r.modalidad,"turno");assert.equal(r.turnos,4);assert.equal(r.adicionalFeriado,2);assert.equal(r.off,4);assert.equal(r.total,10);
 assert.equal(r.pendientes,1);
 const [nov]=calcularResumenMensual({mes:"2026-11-01",hoy:"2026-12-05",filas:[turno]});
 assert.equal(nov.turnos,1);assert.equal(nov.total,5);
});
test("No suma horas y turnos si la modalidad cambió dentro del mes",()=>{
 const [r]=calcularResumenMensual({mes:"2026-12-01",hoy:"2026-12-12",filas:[
  {...boundary,modalidad:"turno"},{...boundary,modalidad:"hora",semana:"2026-12-07",dias:{"2026-12-07":day("10:00","14:00")}}
 ]});
 assert.equal(r.modalidad,"mixta");assert.equal(r.total,null);assert.equal(r.dias.at(-1).modalidad,"hora");
});

test("Historial anterior al OK obligatorio conserva turnos completos y distingue días sin registro",()=>{
 const dias={
  "2026-11-30":{tt_e:"19:00",tt_s:"23:00"},
  "2026-12-01":{tm_e:"10:00",tm_s:"14:00"},
  "2026-12-02":{},
  "2026-12-03":{descanso:"off"},
  "2026-12-04":{descanso:"medio_off",tt_e:"19:00",tt_s:"23:00"},
  "2026-12-05":{tm_e:"10:00",tt_no_trabaja:true},
  "2026-12-06":{tm_e:"10:00",tm_s:"14:00",tm_no_trabaja:true}
 };
 for(const cerrada of [true,false]){
  for(const modalidad of ["hora","turno"]){
   const [r]=calcularResumenMensual({mes:"2026-12-01",hoy:"2026-12-06",filas:[{...boundary,cerrada,modalidad,dias,feriados:[]}]});
   assert.equal(r.pendientes,2);
   assert.deepEqual(r.dias.map(d=>d.estado),["Trabajado","Sin turno registrado","OFF","Medio OFF","Pendiente","Pendiente"]);
   assert.equal(r.turnos,2);
   assert.equal(r.horas,480);
   assert.equal(r.total,modalidad==="turno"?6:1560);
  }
 }
});
test("Desde el OK obligatorio solo marca pendientes los datos realmente incompletos o sin verificar",()=>{
 const semana="2026-12-07",dias={
  "2026-12-07":{tt_e:"19:00",tt_s:"23:00",tm_no_trabaja:true},
  "2026-12-08":{tm_e:"10:00",tm_s:"14:00",tt_no_trabaja:true,feriado:true},
  "2026-12-09":{descanso:"ausente",ausencia_observacion:"QA"},
  "2026-12-10":{vacaciones_dia:true},
  "2026-12-11":{tm_no_trabaja:true,tt_no_trabaja:true},
  "2026-12-12":{tt_e:"19:00",tt_s:"23:00"},
  "2026-12-13":{tm_e:"10:00",tt_no_trabaja:true}
 };
 for(const cerrada of [true,false]){
  for(const modalidad of ["hora","turno"]){
   const fila={...boundary,semana,cerrada,modalidad,dias,feriados:[]};
   const [r]=calcularResumenMensual({mes:"2026-12-01",hoy:"2026-12-13",filas:[fila]});
   assert.deepEqual(r.dias.map(d=>d.estado),["Trabajado","Feriado trabajado","Ausente","Vacaciones","No trabaja","Pendiente","Pendiente"]);
   assert.equal(r.pendientes,2);
   assert.equal(r.turnos,3);
   assert.equal(r.horas,720);
   assert.equal(r.total,modalidad==="turno"?8:2040);
   const [hastaHoy]=calcularResumenMensual({mes:"2026-12-01",hoy:"2026-12-11",filas:[fila]});
   assert.equal(hastaHoy.pendientes,0);
   assert.equal(hastaHoy.dias.length,5);
  }
 }
});

test("RPC privada prefiere el cierre, corta fechas y rechaza otros perfiles",async()=>{
 const db=new PGlite();
 try{
  await db.exec(`
   create schema rm_test_private;create schema auth;
   create role anon;create role authenticated;
   create table auth.users(id uuid primary key);
   create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('qa.uid',true),'')::uuid$$;
   create function rm_test_private.horarios_puede_ver(text) returns boolean language sql stable as $$select $1='munro' and current_setting('qa.staff',true)='true'$$;
   create table rm_test_private.munro_horarios_semanas_cerradas(semana date primary key,registros jsonb,feriados jsonb);
   create table rm_test_private.munro_horarios_colaboradores(id int primary key,inactivo_desde date,modalidad text);
   create table rm_test_private.munro_horarios_planillas(semana date,colaborador_id int,nombre_semana text,datos jsonb,modalidad_semana text);
   create table rm_test_private.munro_horarios_feriados(semana date,dias jsonb);
  `);
  await db.exec(sql);
  await db.exec(sqlModalidad);
  const a="10000000-0000-4000-8000-000000000001",b="10000000-0000-4000-8000-000000000002";
  await db.query("insert into auth.users values ($1),($2)",[a,b]);
  await db.query("insert into rm_test_private.munro_resumen_mensual_acceso values ($1)",[a]);
  await db.exec("insert into rm_test_private.munro_horarios_colaboradores values (1,null,'turno'); insert into rm_test_private.munro_horarios_planillas values ('2020-11-30',1,'Fila equivocada','{}','hora'),('2020-12-07',1,'Persona QA','{}','turno');");
  await db.query("insert into rm_test_private.munro_horarios_semanas_cerradas values('2020-11-30',$1::jsonb,$2::jsonb)",[JSON.stringify([{id:1,nombre:boundary.nombre,modalidad:"hora",datos:{...Object.fromEntries(Object.entries(boundary.dias).map(([k,v])=>[k.replace("2026-","2020-"),v])),"2020-11-30":{...boundary.dias["2026-11-30"],feriados_habilitados:true,observaciones:"Privado"}}}]),JSON.stringify(boundary.feriados)]);
  const setUser=(u,staff="true")=>db.query("select set_config('qa.uid',$1,false), set_config('qa.staff',$2,false)",[u,staff]);
  const rpc=async(date)=> (await db.query("select public.rm_munro_resumen_mensual($1::date) v",[date])).rows[0].v;
  await db.exec("set role authenticated");
  await setUser(b);
  assert.equal(await rpc(null),null);
  await assert.rejects(rpc("2020-12-01"),{code:"42501"});
  await setUser(a,"false");
  assert.equal(await rpc(null),null);
  await setUser(a);
  const index=await rpc(null);
  assert.ok(index.meses.includes("2020-11-01")&&index.meses.includes("2020-12-01"));
  const dec=await rpc("2020-12-01");
  assert.equal(dec.filas.length,2);
  assert.equal(dec.filas[0].nombre,"Persona QA");
  assert.equal(dec.filas[0].cerrada,true);
  assert.equal(dec.filas[0].modalidad,"hora");
  assert.equal(dec.filas[1].modalidad,"turno");
  assert.equal(dec.filas[0].feriados_habilitados,true);
  assert.equal(Object.hasOwn(dec.filas[0].dias,"2020-11-30"),false);
  await assert.rejects(rpc("2020-12-03"),{code:"22023"});
  await db.exec("reset role; set role anon");
  await assert.rejects(rpc(null),{code:"42501"});
  await assert.rejects(db.query("select * from rm_test_private.munro_resumen_mensual_acceso"),{code:"42501"});
 }finally{await db.close();}
});
