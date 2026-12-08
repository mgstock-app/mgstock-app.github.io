const assert=require("node:assert/strict");
const fs=require("node:fs");
const ts=require("typescript");
const text=fs.readFileSync("features/schedules/munro-model.ts","utf8");
const compiled=ts.transpileModule(text,{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;
const moduleLike={exports:{}};
new Function("module","exports","require",compiled)(moduleLike,moduleLike.exports,require);
const {fechaAR,semanaActual,lunesDe,diasSemana,revisarSemana,evaluarDia,resumenPersona,resumenLiquidacion,feriadoHabilitado,vacacionesHabilitadas,fechasFeriadoColaborador,formatoHoras}=moduleLike.exports;
assert.equal(lunesDe("2026-11-12"),"2026-11-09");
assert.equal(diasSemana("2026-11-09").at(-1),"2026-11-15");
assert.equal(semanaActual(new Date("2026-11-16T02:31:00Z")),"2026-11-09");
assert.equal(fechaAR(new Date("2026-11-16T02:31:00Z")),"2026-11-15");
assert.equal(revisarSemana("2026-11-09",new Date("2026-11-15T22:29:00Z")),false);
assert.equal(revisarSemana("2026-11-09",new Date("2026-11-15T22:29:30Z")),false);
assert.equal(revisarSemana("2026-11-09",new Date("2026-11-15T22:29:59Z")),false);
assert.equal(revisarSemana("2026-11-09",new Date("2026-11-15T22:30:00Z")),true);
assert.equal(revisarSemana("2026-11-09",new Date("2026-11-16T03:00:00Z")),true);
assert.equal(revisarSemana("2026-11-16",new Date("2026-11-16T03:00:00Z")),false);
const dia={tm_e:"09:00",tm_s:"13:00",tt_e:"19:00",tt_s:"23:00",feriado:true};
assert.equal(evaluarDia(dia).turnos,2);
assert.equal(evaluarDia(dia).horas,480);
const semanas={"2026-11-12":dia};
const hasta=new Date("2026-11-12T15:00:00Z");
const porTurno=resumenPersona("turno",semanas,"2026-11-09",hasta,["2026-11-12"]);
assert.equal(porTurno.turnos,2);
assert.equal(porTurno.extraFeriado,2);
assert.equal(porTurno.computados,4,"Feriado 2 trabajados + 2 extra = 4 turnos");
const porHora=resumenPersona("hora",semanas,"2026-11-09",hasta,["2026-11-12"]);
assert.equal(porHora.horas,0);
assert.equal(porHora.horasFeriado,480);
assert.equal(porHora.computados,960,"8 horas trabajadas + 8 horas extra feriado = 16 horas");
assert.equal(formatoHoras(480),"8:00");
assert.equal(evaluarDia({tt_e:"19:00"}).errores.length,0,"Entrada sola se guarda entre semana");
assert.ok(evaluarDia({tt_e:"19:00"},true).errores.length>0,"Revisión de una franja parcial");
assert.ok(evaluarDia({tm_e:"19:00",tm_s:"15:00"}).errores.length>0,"No permitir inversión de mañana");
assert.ok(evaluarDia({tm_e:"08:00",tm_s:"12:00",tt_e:"11:00",tt_s:"14:00"}).errores.length>0,"Evitar superposición");
assert.equal(evaluarDia({tt_e:"19:00",tt_s:"00:00"}).horas,300,"Turno tarde cruza medianoche");
const ui=fs.readFileSync("components/schedules/MunroWeeklySchedule.tsx","utf8");
const hub=fs.readFileSync("components/schedules/HorariosHub.tsx","utf8");
const archive=fs.readFileSync("components/schedules/ScheduleHistory.tsx","utf8");
const sql=fs.readFileSync("../../supabase/migrations/20261112230000_munro_horarios_colaboradores_v1.sql","utf8");
assert.match(ui,/Agregar colaborador por hora/);
assert.match(ui,/ESTADOS\.map/);
assert.match(ui,/Planilla/);
assert.match(ui,/rm_munro_horarios_guardar/);
assert.match(ui,/rm_munro_horarios_agregar/);
assert.match(hub,/MunroWeeklySchedule/);
assert.match(hub,/munro \? <MunroWeeklySchedule \/> : <>/);
assert.match(hub,/<BranchScheduleLink key=\{local\} local=\{local\} compact/);
assert.match(ui,/pestana==="resumen"&&!resumenDetalle&&<section className="mhs-resumen-semanas"/);
assert.match(ui,/pestana==="resumen"&&resumenDetalle&&<div className="mhs-resumen"/);
assert.match(archive,/soloArchivo/);
assert.match(sql,/generate_series\(1,8\)/);
assert.match(sql,/case when i<=3 then 'turno' else 'hora' end/);
assert.match(sql,/values\(v_id,btrim\(p_nombre\),'hora','activo'\)/);
assert.match(sql,/horarios_puede_archivar\('munro'\)/);
assert.match(sql,/enable row level security/);
assert.doesNotMatch(sql,/drop table|delete from rm_test_private\.horarios_/i,"El archivo existente es intocable");

const feriado=["2026-11-12"];
const porTurnoConOFF=resumenLiquidacion("turno",semanas,"2026-11-09",feriado,hasta);
assert.equal(porTurnoConOFF.trabajados,2,"dos turnos realmente trabajados");
assert.equal(porTurnoConOFF.extraFeriado,2,"el adicional feriado es solo lo trabajado");
assert.equal(porTurnoConOFF.off,1,"OFF inicial de colaboradores por turno");
assert.equal(porTurnoConOFF.total,5,"2 trabajados + 1 OFF + 2 extra");
assert.match(porTurnoConOFF.observaciones,/Feriado: 12\/11/);
const pHora=resumenLiquidacion("hora",semanas,"2026-11-09",feriado,hasta);
assert.equal(pHora.trabajados,480);
assert.equal(pHora.off,270,"OFF inicial 4:30 por hora");
assert.equal(pHora.extraFeriado,480,"un adicional por 8 horas trabajadas");
assert.equal(pHora.total,1230);
assert.equal(formatoHoras(pHora.total),"20:30");
assert.equal(resumenLiquidacion("hora",{"2026-11-09":{feriados_habilitados:false},...semanas},
 "2026-11-09",[],hasta).extraFeriado,0,"el adicional no se suma si el colaborador desactivó feriado");
const vacaciones={"2026-11-09":{off:"0",vacaciones:"1",vacaciones_dia:true},...semanas};
const rVac=resumenLiquidacion("turno",vacaciones,"2026-11-09",feriado,hasta);
assert.equal(rVac.off,0,"el OFF es modificable");
assert.equal(rVac.vacaciones,1);
assert.equal(rVac.total,5,"2 trabajados + 2 feriado + 1 vacaciones + OFF 0");
assert.match(rVac.observaciones,/Vacaciones: 09\/11/);
assert.ok(resumenLiquidacion("turno",{"2026-11-09":{vacaciones:"1"}},"2026-11-09",[],hasta).errores.length,
  "un adicional de vacaciones necesita seleccionar sus fechas");
assert.ok(evaluarDia({tm_e:"08:00",tm_s:"12:00",vacaciones_dia:true}).errores.length,
  "no pagar vacaciones y turno trabajado el mismo día");
assert.ok(resumenLiquidacion("hora",{"2026-11-09":{off:"99:99"}},"2026-11-09",[],hasta).errores.length,
  "no calcular un resumen con OFF inválido");
assert.match(ui,/Habilitar feriado/);
assert.match(ui,/Resumen semanal/);
assert.match(ui,/Total final a liquidar/);
assert.match(ui,/mhs-liquidacion/);
// Resumen individual: sin cuadro general; una tabla diaria y una liquidación por colaborador.
assert.doesNotMatch(ui,/<table className="mhs-liquidacion">/,"El cuadro general del resumen fue reemplazado");
assert.doesNotMatch(ui,/Cobra por/,"Sin columnas del cuadro general, tampoco en el Historial");
assert.match(ui,/filasResumen\.map\(f=>\{[\s\S]*?<details className="mhs-colab" key=\{semana\+":"\+f\.id\}>/);
assert.doesNotMatch(ui,/className="mhs-colab"[^>]* open>/);

assert.match(ui,/const editarPersona=\(id:number\)=>puedeEditar&&\(!semanaCerrada\|\|\(editando&&personaEnEdicion===id\)\)/,
 "La semana vigente se edita directamente y el historial requiere Modificar");
assert.match(ui,/if\(!puedeEditar\|\|!semanaCerrada\)return null;/,
 "Modificar solo se muestra en las semanas finalizadas");
assert.match(ui,/const controlesPersona=\(f:Pick<Borrador,"id"\|"nombre"\|"modalidad">,desdeResumen=false\)=>/,
 "Cada colaborador tiene su propio control de edición");
assert.match(ui,/if\(!editarPersona\(id\)\)return;/,
 "No permitir guardar cambios de una persona distinta");
assert.match(ui,/controlesPersona\(f,true\)/,
 "Modificar se mantiene en el Resumen de semanas finalizadas");
assert.match(ui,/disabled=\{!editarPersona\(f.id\)\}/,
 "OFF y feriado usan el permiso de edición individual");

assert.match(ui,/Día<\/th><th scope="col">Mañana<\/th>\s*<th scope="col">Noche<\/th><th scope="col">Trabajado<\/th><th scope="col">Estado/);
for(const texto of ["Resumen de liquidación","Turnos trabajados","Horas trabajadas","<dt>OFF</dt>","<dt>Feriado</dt>"])
  assert.ok(ui.includes(texto),"Falta en la liquidación individual: "+texto);
assert.match(ui,/aria-label=\{"OFF de "\+f\.nombre\}[\s\S]*?cambiarDia\(f\.id,semana,"off"/,"OFF sigue editable y con guardado automático");
assert.doesNotMatch(ui,/OFF pagos/,"La fila se llama solo OFF");
assert.match(ui,/\{conFeriado&&<div><dt>Feriado<\/dt>/,"Feriado solo se muestra con la casilla de feriado marcada");
assert.match(ui,/feriadoHabilitado\(f\.datos,semana,feriados\)\)\}/);
assert.match(ui,/mhs-resumen-semanas/,"El índice solo enumera semanas");
const stock=fs.readFileSync("../../public/stock/app.js","utf8");
assert.match(stock,/data-act="staff-horarios" aria-label="Staff · abrir Horarios de Munro"/,
 "Staff debe aparecer como atajo directo en el menú de Munro");
assert.match(stock,/case 'staff-horarios': window\.GestLokOwnerAreas\?\.openStaffHorarios\?\.\(\)/,
 "Staff debe abrir la ruta autorizada de Horarios");
assert.match(stock,/puedeVerStaffMunro\(\) \? '' : `<a class="snav-link"/,
 "No duplicar Horarios debajo de Motos Agencia cuando aparece Staff");

// Feriados y vacaciones por colaborador: una casilla independiente de cada fila.
const personaConFeriado={"2026-11-09":{feriados_habilitados:true},...semanas};
personaConFeriado["2026-11-12"]={...dia,feriado:true};
assert.equal(feriadoHabilitado(personaConFeriado,"2026-11-09"),true);
assert.deepEqual(fechasFeriadoColaborador(personaConFeriado,"2026-11-09"),["2026-11-12"]);
assert.equal(resumenLiquidacion("turno",personaConFeriado,"2026-11-09",[],hasta).extraFeriado,2,
 "solo las dos franjas trabajadas en el día marcado reciben adicional");
// La desmarcación explícita de un día legado prevalece sobre la fecha global.
const feriadoLegado={"2026-11-12":{...dia,feriado:false}};
assert.deepEqual(fechasFeriadoColaborador(feriadoLegado,"2026-11-09",feriado),[],
 "un feriado desmarcado no puede volver a activarse por el calendario anterior");
assert.equal(resumenLiquidacion("turno",feriadoLegado,"2026-11-09",feriado,hasta).extraFeriado,0,
 "destildar mantiene las horas y retira solamente el adicional feriado");
assert.equal(evaluarDia(feriadoLegado["2026-11-12"]).turnos,2,
 "destildar feriado no borra horarios guardados");
const personaSinFeriado={"2026-11-09":{feriados_habilitados:false},...semanas};
personaSinFeriado["2026-11-12"]={...dia,feriado:true};
assert.equal(feriadoHabilitado(personaSinFeriado,"2026-11-09",feriado),false);
assert.equal(resumenLiquidacion("turno",personaSinFeriado,"2026-11-09",feriado,hasta).extraFeriado,0,
 "un colaborador sin Feriado activado nunca cobra adicional, aunque otro sí");
const vacacionesPorPersona={"2026-11-09":{vacaciones_habilitadas:true,off:"1",vacaciones:"1",vacaciones_dia:true}};
assert.equal(vacacionesHabilitadas(vacacionesPorPersona,"2026-11-09"),true);
assert.equal(resumenLiquidacion("turno",vacacionesPorPersona,"2026-11-09",[],hasta).total,2);
const vacacionesDesactivadas={"2026-11-09":{vacaciones_habilitadas:false,off:"1",vacaciones:"3",vacaciones_dia:true}};
assert.equal(vacacionesHabilitadas(vacacionesDesactivadas,"2026-11-09"),false);
assert.equal(resumenLiquidacion("turno",vacacionesDesactivadas,"2026-11-09",[],hasta).total,1,
 "si se desactivaron vacaciones, una cifra vieja no puede sumarse oculta");
const sql3=fs.readFileSync("../../supabase/migrations/20261113030000_munro_horarios_opciones_por_colaborador_v3.sql","utf8");
assert.match(sql3,/add column if not exists inactivo_desde date/);
assert.match(sql3,/add column if not exists inactivo_desde_antes date/);
assert.match(sql3,/add column if not exists inactivo_desde_despues date/);
assert.match(sql3,/feriados_habilitados/);
assert.match(sql3,/vacaciones_habilitadas/);
assert.match(sql3,/p_estado='inactivo'/);
assert.match(sql3,/horarios_puede_archivar\('munro'\)/);
assert.doesNotMatch(sql3,/drop table|truncate|delete from rm_test_private/i,
 "nunca alterar destructivamente horarios o historial");
assert.match(ui,/Habilitar feriado/);
assert.match(ui,/Habilitar vacaciones/);
assert.match(ui,/Inactivo desde/);
assert.match(ui,/mhs-luz-estado/);
assert.match(ui,/vacacionesHabilitadas\(f\.datos,semana\)/);
assert.match(ui,/feriadoHabilitado\(f\.datos,semana,feriados\)/);

// Control visual y operativo OFF / Medio OFF: se guardan sin inventar horas.
assert.equal(evaluarDia({descanso:"off"}).horas,0);
assert.equal(evaluarDia({descanso:"off"}).turnos,0);
assert.equal(evaluarDia({descanso:"off",tm_e:"09:00",tm_s:"13:00"}).errores.length,1,
 "OFF no puede convivir con un turno cargado");
assert.equal(evaluarDia({descanso:"medio_off",tm_e:"09:00",tm_s:"13:00"}).horas,240);
assert.equal(evaluarDia({descanso:"medio_off",tm_e:"09:00",tm_s:"13:00"}).turnos,1);
assert.equal(evaluarDia({descanso:"medio_off",tm_e:"09:00",tm_s:"13:00",tt_e:"18:00",tt_s:"22:00"}).errores.length,1,
 "Medio OFF admite una sola franja");
assert.ok(evaluarDia({descanso:"medio_off",vacaciones_dia:true}).errores.length,
 "No acumular franco y vacaciones el mismo día");
assert.equal(resumenPersona("hora",{"2026-11-09":{descanso:"off"},"2026-11-10":{descanso:"medio_off",tm_e:"09:00",tm_s:"13:00"}},
 "2026-11-09",hasta).horas,240);
assert.equal(resumenPersona("turno",{"2026-11-09":{descanso:"off"},"2026-11-10":{descanso:"medio_off",tm_e:"09:00",tm_s:"13:00"}},
 "2026-11-09",hasta).turnos,1);
const v4=fs.readFileSync("../../supabase/migrations/20261114031000_munro_horarios_off_medio_off_v4.sql","utf8");
assert.match(v4,/horarios_puede_archivar\('munro'\)/);
assert.match(v4,/v_campo='descanso'/);
assert.match(v4,/medio_off/);
assert.match(v4,/OFF completo no admite horarios/);
assert.doesNotMatch(v4,/\b(drop table|truncate|delete from)\b/i);
assert.match(ui,/mhs-total-nombre/);
assert.match(ui,/mhs-horas-dia/);
assert.match(ui,/mhs-descansos/);
assert.match(ui,/ESTADOS\.map/);
assert.match(ui,/<select aria-label=\{"Estado de "/);
assert.doesNotMatch(ui,/\.map\(estado=><button/,"Los tres estados no deben mostrarse a la vez");

console.log("munro-horarios: 3 por turno, 5 por hora, activos, feriados y archivo intacto: ok");
