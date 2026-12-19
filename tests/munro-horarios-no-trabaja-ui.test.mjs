import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {franjaSinTrabajoConfirmada,evaluarDia,revisarFranjas} from "../modules/empleados/features/schedules/munro-model.ts";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
test("Staff Munro: el OK oculta individualmente mañana o noche y destildar recupera los campos",()=>{
 const horarios={tm_no_trabaja:true,tt_e:"19:00",tt_s:"23:30"};
 assert.equal(franjaSinTrabajoConfirmada(horarios,"tm"),true);
 assert.equal(franjaSinTrabajoConfirmada(horarios,"tt"),false);
 assert.equal(franjaSinTrabajoConfirmada({...horarios,tm_no_trabaja:false},"tm"),false);
 assert.equal(evaluarDia(horarios).horas,270);
 assert.equal(revisarFranjas(horarios)[0].estado,"ok");
 const tarde={tt_no_trabaja:true,tm_e:"11:00",tm_s:"14:00"};
 assert.equal(franjaSinTrabajoConfirmada(tarde,"tt"),true);
 assert.equal(franjaSinTrabajoConfirmada(tarde,"tm"),false);
 assert.equal(franjaSinTrabajoConfirmada({tm_no_trabaja:true,tt_no_trabaja:true},"tm"),true);
 assert.equal(franjaSinTrabajoConfirmada({tm_no_trabaja:true,tt_no_trabaja:true},"tt"),true);
 assert.equal(franjaSinTrabajoConfirmada({},"tm"),false);
 assert.equal(franjaSinTrabajoConfirmada({descanso:"off"},"tt"),false);
 // Datos inconsistentes no se ocultan: así pueden ser reparados sin borrar horas.
 assert.equal(franjaSinTrabajoConfirmada({tm_no_trabaja:true,tm_e:"11:00"},"tm"),false);
 assert.equal(franjaSinTrabajoConfirmada({tt_no_trabaja:true,tt_s:"23:30"},"tt"),false);
});
test("La matriz no renderiza los inputs confirmados y conserva el OK (también en solo lectura)",()=>{
 const ui=read("modules/empleados/components/schedules/MunroWeeklySchedule.tsx");
 const css=read("modules/empleados/components/schedules/munro-weekly-matrix.css");
 assert.match(ui,/CAMPOS\.map\(\(\[campo,label\]\)=>ausente\|\|franjaSinTrabajoConfirmada\(d,campo\.startsWith\("tm_"\)\?"tm":"tt"\)\s*\?<span[^>]*mhs-hora-oculta[^>]*\/>\s*:<label/);
 assert.match(ui,/aria-pressed=\{d\[campo\]===true\}/);
 assert.match(ui,/onClick=\{\(\)=>cambiarDia\(f\.id,dia,campo,d\[campo\]!==true\)\}/);
 assert.match(ui,/No trabaja · ✓ OK/);
 assert.match(css,/\.mhs-tabla \.mhs-cuatro>\.mhs-hora-oculta\{[^}]*height:70px[^}]*visibility:hidden/);
 assert.match(css,/\.mhs-card \.mhs-hora-oculta\{display:none\}/);
});
