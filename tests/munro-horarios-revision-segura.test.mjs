import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import ts from "typescript";
import {PGlite} from "@electric-sql/pglite";
const read=p=>fs.readFileSync(new URL("../"+p,import.meta.url),"utf8");
const load=(p,requires={})=>{const js=ts.transpileModule(read(p),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2017}}).outputText;const m={exports:{}};new Function("module","exports","require",js)(m,m.exports,n=>requires[n]);return m.exports;};
const model=load("modules/empleados/features/schedules/munro-model.ts");
const draft=load("modules/empleados/features/schedules/munro-drafts.ts",{"./munro-model":model});
const dia="2026-12-07";
const fila=(datos={},version=0)=>({id:1,nombre:"Persona ficticia",estado:"activo",modalidad:"hora",datos,version});
test("domingos 19:30 Argentina; no trabaja es independiente de OFF y no suma turnos",()=>{
 assert.equal(model.revisarSemana(dia,new Date("2026-12-13T22:29:59Z")),false);
 assert.equal(model.revisarSemana(dia,new Date("2026-12-13T22:30:00Z")),true);
 assert.equal(model.revisarSemana(dia,new Date("2026-12-14T03:01:00Z")),true);
 const d={tt_e:"19:00",tt_s:"23:00",tm_no_trabaja:true};
 assert.deepEqual(model.revisarFranjas(d).map(x=>x.estado),["ok","completo"]);
 assert.deepEqual(model.revisarFranjas({}).map(x=>x.estado),["sin cargar","sin cargar"]);
 assert.deepEqual(model.revisarFranjas({tt_e:"19:00"}).map(x=>x.estado),["sin cargar","falta salida"]);
 assert.equal(model.evaluarDia(d,true).horas,240);
 assert.equal(model.evaluarDia(d,true).turnos,1);
 assert.equal(model.minutosOffDia(d),0);
 assert.ok(model.evaluarDia({...d,tm_e:"09:00"}).errores.length);
 assert.deepEqual(model.revisarFranjas({descanso:"off"}).map(x=>x.estado),["ok","ok"]);
 assert.deepEqual(model.revisarFranjas({descanso:"medio_off",tt_e:"19:00",tt_s:"23:00"}).map(x=>x.estado),["ok","completo"]);
});
test("borradores recuperables por celda, no pisan cambios ajenos; guardado parcial independiente",()=>{
 const base=fila({[dia]:{tm_e:"09:00"}},1);
 const editada=fila({[dia]:{tm_e:"09:00",tm_s:"13:00"},"2026-12-08":{tt_e:"19:00"}},1);
 const cambios=draft.diferencias(base,editada);
 const otro=fila({[dia]:{tm_e:"09:00",tt_e:"19:00",tt_s:"23:00"}},2);
 const r=draft.reconciliar(otro,cambios);
 assert.equal(r.conflictos.length,0);assert.equal(r.fila.datos[dia].tt_s,"23:00");assert.equal(r.fila.datos[dia].tm_s,"13:00");
 const conflicto=draft.reconciliar(fila({[dia]:{tm_e:"09:00",tm_s:"12:00"}},2),cambios);
 assert.equal(conflicto.conflictos.length,1);assert.equal(conflicto.fila.datos[dia].tm_s,"12:00");
 const fallo=fila({[dia]:{tm_e:"09:00",tm_s:"08:00"},"2026-12-08":{tt_e:"19:00"}},1);
 const preparado=draft.prepararGuardado(base,draft.diferencias(base,fallo),f=>Object.values(f.datos).every(d=>!model.evaluarDia(d,false).errores.length));
 assert.equal(preparado.candidato.datos["2026-12-08"].tt_e,"19:00");
 assert.equal(preparado.candidato.datos[dia].tm_s,undefined);
 assert.equal(preparado.enviados.length,1);
 const guardado=fila({[dia]:{tm_e:"09:00",tm_s:"13:00"},"2026-12-08":{tt_e:"19:00"}},2);
 assert.deepEqual(draft.reconciliar(guardado,cambios).pendientes,[]);
 // Revertir una celda durante un guardado: seguirá pendiente frente al valor confirmado.
 assert.equal(draft.diferencias(guardado,base).find(c=>c.campo==="tm_s").despues,null);
});
test("SQL real: guarda entrada sin salida, marca No trabaja, audita, rechaza conflicto y cierre incompleto",async()=>{
 const db=new PGlite();
 try{
 await db.exec(`
 create role anon;create role authenticated;create schema auth;create schema rm_test_private;
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('t.uid',true),'')::uuid$$;
 create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb);
 create function rm_test_private.horarios_puede_archivar(text) returns boolean language sql stable as $$select current_setting('t.permiso',true)='yes' and $1='munro'$$;
 create function rm_test_private.munro_horarios_semana_editable(date) returns boolean language sql as $$select true$$;
 create table rm_test_private.munro_horarios_colaboradores(id integer primary key,nombre text,modalidad text,estado text,inactivo_desde date,actualizado_at timestamptz);
 create table rm_test_private.munro_horarios_planillas(colaborador_id int,semana date,datos jsonb,nombre_semana text,modalidad_semana text,version int,actualizado_por uuid,actualizado_at timestamptz,primary key(colaborador_id,semana));
 create table rm_test_private.munro_horarios_auditoria(colaborador_id int,semana date,version_anterior int,version_nueva int,datos_antes jsonb,datos_despues jsonb,nombre_antes text,nombre_despues text,estado_antes text,estado_despues text,inactivo_desde_antes date,inactivo_desde_despues date,editado_por uuid,editado_at timestamptz default now());
 create table rm_test_private.munro_horarios_correcciones_cierre(colaborador_id int,semana date,version_anterior int,version_nueva int,datos_antes jsonb,datos_despues jsonb,motivo text,corregido_por uuid,corregido_at timestamptz default now());
 create table rm_test_private.munro_horarios_semanas_cerradas(semana date primary key,registros jsonb,feriados jsonb,cerrado_por uuid);
 create table rm_test_private.munro_horarios_feriados(semana date,dias jsonb,version int default 0);
 create function rm_test_private.horarios_puede_ver(text) returns boolean language sql stable as $$select current_setting('t.permiso',true)='yes' and $1='munro'$$;
 insert into auth.users values('00000000-0000-0000-0000-000000000001','gerente@example.invalid','{"full_name":"Gerente ficticio"}');
 insert into rm_test_private.munro_horarios_colaboradores values(1,'Persona ficticia','hora','activo',null,now());
 `);
 const migration=fs.readdirSync(new URL("../supabase/migrations/",import.meta.url)).find(n=>n.endsWith("_munro_horarios_revision_segura.sql"));
 assert.ok(migration);await db.exec(read("supabase/migrations/"+migration));
 // Instalar la consulta real del historial y simular el lunes siguiente al corte.
 const obtener=read("supabase/migrations/20261116094500_munro_staff_cierre_semanal.sql").split("create or replace function public.rm_munro_horarios_obtener")[1];
 await db.exec(("create or replace function public.rm_munro_horarios_obtener"+obtener).replace("v_actual date := (now() at time zone 'America/Argentina/Buenos_Aires')::date","v_actual date := date '2026-12-14'"));
 await db.exec(read("supabase/migrations/20261213231956_munro_historial_solo_semanas_finalizadas.sql"));
 const rpc=(n,args)=>db.query("select public."+n+"("+args.map((_,i)=>"$"+(i+1)).join(",")+") r",args).then(x=>x.rows[0].r);
 const guardar=(d,v)=>rpc("rm_munro_horarios_guardar",[1,dia,"Persona ficticia","activo",JSON.stringify(d),v]);
 await assert.rejects(()=>guardar({},0),/Sin permiso/);
 await db.exec("set t.uid='00000000-0000-0000-0000-000000000001';set t.permiso='yes'");
 // Un legado ya visible se conserva sin exigir las marcas nuevas.
 await db.exec(`insert into rm_test_private.munro_horarios_planillas(colaborador_id,semana,datos,nombre_semana,modalidad_semana,version) values(1,'2026-11-30','{}','Persona ficticia','hora',1)`);
 let datos={[dia]:{tt_e:"19:00",tm_no_trabaja:true}};
 assert.equal((await guardar(datos,0)).version,1);
 const abierto=await rpc("rm_munro_horarios_obtener",[dia]);
 assert.equal(abierto.semana_cerrada,false);
 assert.deepEqual(abierto.semanas_pendientes,["2026-12-14",dia]);
 assert.deepEqual(abierto.historial.map(p=>p.semana),["2026-11-30"]);
 assert.equal(abierto.planillas[0].datos[dia].tt_e,"19:00");
 await assert.rejects(()=>guardar(datos,0),/Otra persona/);
 await assert.rejects(()=>guardar({[dia]:{tm_e:"09:00",tm_no_trabaja:true}},1),/No trabaja/);
 await assert.rejects(()=>rpc("rm_munro_horarios_finalizar_semana",[dia]),/incompletas/);
 datos[dia].tt_s="23:00";assert.equal((await guardar(datos,1)).version,2);
 await assert.rejects(()=>rpc("rm_munro_horarios_finalizar_semana",[dia]),/franjas sin revisar/);
 for(const d of model.diasSemana(dia).slice(1))datos[d]={tm_no_trabaja:true,tt_no_trabaja:true};
 assert.equal((await guardar(datos,2)).version,3);
 const cambios=await rpc("rm_munro_horarios_cambios",[1,dia]);
 assert.equal(cambios.length,3);assert.equal(cambios[0].autor,"Gerente ficticio");
 assert.equal(cambios[1].antes[dia].tt_e,"19:00");
 assert.equal((await rpc("rm_munro_horarios_finalizar_semana",[dia])).archivado,true);
 const cerrado=await rpc("rm_munro_horarios_obtener",[dia]);
 assert.equal(cerrado.semana_cerrada,true);
 assert.deepEqual(cerrado.semanas_pendientes,["2026-12-14"]);
 assert.deepEqual(cerrado.historial.map(p=>p.semana),[dia,"2026-11-30"]);
 // Borrar una franja completa de un cierre tampoco puede dejar un resumen parcial.
 const incompleto={...datos,[dia]:{}};
 await assert.rejects(()=>rpc("rm_munro_horarios_corregir_cierre",[1,dia,JSON.stringify(incompleto),3,"Corrección incompleta"]),/Horario pendiente/);
 const correccion={...datos,[dia]:{tt_e:"19:00",tt_s:"23:15",tm_no_trabaja:true}};
 assert.equal((await rpc("rm_munro_horarios_corregir_cierre",[1,dia,JSON.stringify(correccion),3,"Corrección de hora"])).version,4);
 assert.equal((await rpc("rm_munro_horarios_cambios",[1,dia])).length,4);
 await db.exec("set t.permiso='no'");
 await assert.rejects(()=>rpc("rm_munro_horarios_cambios",[1,dia]),/Sin permiso/);
 }finally{await db.close();}
});

test("resumen pendiente solo desde la semana actual hasta su cierre",()=>{
 assert.equal(model.semanaPendiente("2026-11-30"),false);
 assert.equal(model.semanaPendiente(dia),true);
 assert.equal(model.semanaPendiente(dia,[dia]),false);
 const ui=read("modules/empleados/components/schedules/MunroWeeklySchedule.tsx");
 assert.match(ui,/consultaDueño=user\?\.role==="owner"/);
 assert.match(ui,/ocultarResumen=consultaDueño&&cierrePendiente/);
 assert.match(ui,/\{!ocultarResumen&&<>/);
 assert.match(ui,/planilla\?\.semanas_pendientes/);
 assert.equal(model.HORARIO_PENDIENTE,"Horario pendiente, falta completar");
});
