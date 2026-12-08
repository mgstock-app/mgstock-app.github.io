import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read=path=>fs.readFileSync(new URL("../"+path,import.meta.url),"utf8");
const ui=read("modules/empleados/components/schedules/MunroWeeklySchedule.tsx");
const css=read("modules/empleados/components/schedules/munro-weekly-matrix.css");

test("Semana abierta editable automáticamente y con Guardar manual, sin Modificar ni Listo",()=>{
 assert.match(ui,/const editarPersona=\(id:number\)=>puedeEditar&&\(!semanaCerrada\|\|\(editando&&personaEnEdicion===id\)\)/);
 assert.match(ui,/if\(!puedeEditar\|\|!semanaCerrada\)return null;/);
 assert.match(ui,/className="mhs-primario mhs-guardar"[\s\S]*?onClick=\{\(\)=>void guardar\(true\)\}/); // Listo permanece únicamente en historial finalizado.
 assert.match(ui,/if\(!editarPersona\(id\)\)return;/);
 assert.match(ui,/if\(!puedeEditar\|\|\(semanaCerrada&&!editando\)\|\|guardadoEnCurso\.current\)return;/);
 assert.match(ui,/void guardar\(\);/);
});
test("Auto guardado confirma sin modificar el diseño ni perder el foco",()=>{
 assert.match(ui,/mhs-guardado-flotante/);
 assert.match(ui,/Guardando…/);
 assert.match(ui,/Guardado automáticamente\./);
 assert.match(css,/\.mhs-guardado-flotante\{[\s\S]*?position:fixed/);
 assert.match(ui,/document\.activeElement\?\.closest\(/);
 assert.match(ui,/revisionLocal\.current!==revisionAnterior/);
 assert.match(ui,/guardadoEnCurso\.current\|\|campoEnUso\(\)/);
 assert.match(ui,/JSON\.stringify\(prev\)===JSON\.stringify\(nuevas\)\?prev:nuevas/);
});
test("Semana finalizada conserva botón Modificar y correcciones con auditoría",()=>{
 assert.match(ui,/const controlesPersona=/);
 assert.match(ui,/onClick=\{\(\)=>empezarEdicionPersona\(f\.id\)\}/);
 assert.match(ui,/rm_munro_horarios_corregir_cierre/);
 assert.match(ui,/p_motivo:"Corrección de carga en semana finalizada"/);
});

test("Guardar conserva pendientes ante errores o cambios durante otro RPC",()=>{
 const captura=ui.indexOf("const revisionesEnviadas={...revisiones.current}");
 const envio=ui.indexOf("const resultado=semanaCerrada");
 assert.ok(captura>=0&&captura<envio);
 assert.match(ui,/const revision=revisionesEnviadas\[f.id\]\|\|0/);
 assert.match(ui,/if\(revisiones.current\[f.id\]!==revision\)continue/);
 assert.match(ui,/resultado.id!==f.id/);
 assert.match(ui,/resultado.version<f.version/);
 assert.match(ui,/borradores.current\[f.id\]=diferencias\(base,editada\)/);
 assert.match(ui,/setPendientes\(Object.keys\(borradores.current\).map\(Number\)\)/);
 assert.match(ui,/else if\(!primerError&&objetivos.every/);
 assert.match(ui,/Guardado exitoso/);
 assert.match(ui,/Cambios sin guardar/);
});

test("Guardar manual confirma incluso si el autoguardado terminó y deja el resultado junto al botón",()=>{
 assert.match(ui,/setAvisoManual\(true\)/);
 const sinCambios=ui.slice(ui.indexOf("if(!objetivos.length)"),ui.indexOf("// Capturar las revisiones"));
 assert.match(sinCambios,/rm_munro_horarios_obtener/);
 assert.match(sinCambios,/p\.planillas\.find\(r=>r\.id===f\.id\)\?\.version/);
 assert.match(sinCambios,/revisionLocal\.current!==revisionAnterior/);
 assert.match(sinCambios,/Se guardó con éxito/);
 assert.match(sinCambios,/No se pudo confirmar el guardado/);
 assert.match(ui,/\{avisoManual&&estadoGuardado\(true\)\}/);
 assert.match(ui,/if\(avisoManual\|\|!mensaje\|\|pendientes\.length\)return/);
 assert.match(css,/\.mhs \.mhs-guardado-en-linea\{\s*position:static/);
});
