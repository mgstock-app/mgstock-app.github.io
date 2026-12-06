"use client";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, Pencil, Plus, CheckCircle2 } from "lucide-react";
import { rpc } from "@/features/access/api";
import { ScheduleHistory } from "./ScheduleHistory";
import { MunroEmployeeLinks } from "./MunroEmployeeLinks";
import {
 diasSemana,evaluarDia,fechaAR,fechaCorta,fechasFeriadoColaborador,feriadoHabilitado,vacacionesHabilitadas,formatoHoras,minutosOffDia,minutosOffSemana,revisarSemana,resumenPersona,resumenLiquidacion,semanaActual,
 sumarDias,type Estado,type Modalidad,type Persona,type Planilla,type Registro,type SemanaHorarios,
} from "@/features/schedules/munro-model";
import "./munro-weekly.css";
import "./munro-weekly-polish.css";
import "./munro-weekly-matrix.css";

type Borrador = Persona & {datos:SemanaHorarios;version:number};
type Pestaña = "semana"|"resumen";
const ESTADOS: readonly Estado[]=["activo","refuerzo","inactivo"];
const CAMPOS = [
 ["tm_e","Entrada TM"],["tm_s","Salida TM"],["tt_e","Entrada TT"],["tt_s","Salida TT"]
] as const;
const DIAS=["Lun","Mar","Mié","Jue","Vie","Sáb","Dom"];
const aviso=(e:unknown)=>e instanceof Error?e.message:"No se pudo actualizar Horarios. Intentá nuevamente.";
const formatoTurnos=(n:number)=>n+" "+(n===1?"turno":"turnos");
const semanaLabel=(s:string)=>fechaCorta(s)+" al "+fechaCorta(sumarDias(s,6));
const limiteFuturo=()=>semanaActual();

export function MunroWeeklySchedule(){
 const [semana,setSemana]=useState(()=>semanaActual());
 const [planilla,setPlanilla]=useState<Planilla|null>(null);
 const [filas,setFilas]=useState<Borrador[]>([]);
 const [pendientes,setPendientes]=useState<number[]>([]);
 const [pestana,setPestana]=useState<Pestaña>("semana");
 const [resumenDetalle,setResumenDetalle]=useState(false);
 const [diaSeleccionado,setDiaSeleccionado]=useState<number>(0);
 const [personaMovilAbierta,setPersonaMovilAbierta]=useState<number|null>(null);
 const [busquedaMovil,setBusquedaMovil]=useState("");
 const [editando,setEditando]=useState(false);
 const [personaEnEdicion,setPersonaEnEdicion]=useState<number|null>(null);
 const [cargando,setCargando]=useState(true);
 const [guardando,setGuardando]=useState(false);
 const [cerrandoSemana,setCerrandoSemana]=useState(false);
 const [error,setError]=useState("");
 const [mensaje,setMensaje]=useState("");
 const [avisoManual,setAvisoManual]=useState(false);
 const [agregando,setAgregando]=useState(false);
 const [nombreNuevo,setNombreNuevo]=useState("");
 const [momento,setMomento]=useState(()=>new Date());
 const [feriados,setFeriados]=useState<string[]>([]);
 const [reintento,setReintento]=useState(0);
 const revisiones=useRef<Record<number,number>>({});
 const revisionLocal=useRef(0);
 const fallosAutomaticos=useRef(0);
 const guardadoEnCurso=useRef(false);
 const intentoAutomatico=useRef("");

 const semanaCerrada=planilla?.semana_cerrada===true;
 const puedeEditar=planilla?.puede_editar===true; // Con permiso, una semana cerrada admite correcciones auditadas.
 const dias=useMemo(()=>diasSemana(semana),[semana]);
 const enRevision=revisarSemana(semana,momento);

 const cargar=useCallback(async()=>{
   setCargando(true);setError("");
   try{
     const p=await rpc<Planilla>("rm_munro_horarios_obtener",{p_semana:semana});
     const actual=p.personas.map(persona=>{
       const registro=p.planillas.find(x=>x.id===persona.id);
       return {...persona,...(p.semana_cerrada&&registro?{nombre:registro.nombre,modalidad:registro.modalidad,estado:registro.estado||persona.estado,inactivo_desde:registro.inactivo_desde??persona.inactivo_desde}:{}),datos:registro?.datos||{},version:registro?.version||0};
     });
     setPlanilla(p);setFilas(actual);setPendientes([]);setEditando(false);setPersonaEnEdicion(null);setPersonaMovilAbierta(null);
     revisiones.current={};intentoAutomatico.current="";setAvisoManual(false);
     setFeriados(p.feriados||[]);
   }catch(e){setError(aviso(e));}
   finally{setCargando(false);}
 },[semana]);
 useEffect(()=>{let active=true;queueMicrotask(()=>{if(active)void cargar();});return()=>{active=false;};},[cargar]);
 useEffect(()=>{
   const timer=window.setInterval(()=>setMomento(new Date()),30000);
   return()=>window.clearInterval(timer);
 },[]);
 useEffect(()=>{
   const onBeforeUnload=(event:BeforeUnloadEvent)=>{
     if(pendientes.length||guardando){event.preventDefault();event.returnValue="";}
   };
   window.addEventListener("beforeunload",onBeforeUnload);
   return()=>window.removeEventListener("beforeunload",onBeforeUnload);
 },[pendientes.length,guardando]);
 // Sincronización sin desplazar pantalla ni pisar un campo abierto.
 useEffect(()=>{
  if(editando||pendientes.length||guardando)return;
  let activo=true;
  const campoEnUso=()=>Boolean(document.activeElement?.closest(".mhs input, .mhs select, .mhs textarea"));
  const timer=window.setInterval(async()=>{
   if(guardadoEnCurso.current||campoEnUso())return;
   const revisionAnterior=revisionLocal.current;
   try{
    const p=await rpc<Planilla>("rm_munro_horarios_obtener",{p_semana:semana});
    if(!activo||guardadoEnCurso.current||campoEnUso()||revisionLocal.current!==revisionAnterior)return;
    setPlanilla(prev=>JSON.stringify(prev)===JSON.stringify(p)?prev:p);
    setFilas(prev=>{
     const nuevas=p.personas.map(persona=>{
      const r=p.planillas.find(x=>x.id===persona.id);
      return {...persona,...(p.semana_cerrada&&r?{nombre:r.nombre,modalidad:r.modalidad,estado:r.estado||persona.estado,inactivo_desde:r.inactivo_desde??persona.inactivo_desde}:{}),datos:r?.datos||{},version:r?.version||0};
     });
     return JSON.stringify(prev)===JSON.stringify(nuevas)?prev:nuevas;
    });
    setFeriados(prev=>JSON.stringify(prev)===JSON.stringify(p.feriados||[])?prev:p.feriados||[]);
   }catch{/* Mantener pantalla y campos actuales si falla la conexión. */}
  },15000);
  return()=>{activo=false;window.clearInterval(timer);};
 },[semana,editando,pendientes.length,guardando]);
 // Semana vigente editable directamente. Modificar únicamente en historial finalizado.
 const editarPersona=(id:number)=>puedeEditar&&(!semanaCerrada||(editando&&personaEnEdicion===id));
 const empezarEdicionPersona=(id:number)=>{
  if(!puedeEditar)return;
  if(guardando||guardadoEnCurso.current||pendientes.length){
   setError("Primero esperá que se guarden los cambios anteriores.");return;
  }
  setEditando(true);setPersonaEnEdicion(id);setPersonaMovilAbierta(id);setError("");
 };
 const terminarEdicionPersona=(id:number)=>{
  if(guardando||guardadoEnCurso.current||pendientes.includes(id)){
   setError("Hay cambios de este colaborador por guardar. Esperá la confirmación.");return;
  }
  setPersonaEnEdicion(null);setEditando(false);setError("");
 };
 const cambiar=(id:number,updater:(anterior:Borrador)=>Borrador)=>{
   if(!editarPersona(id))return;
   revisiones.current[id]=(revisiones.current[id]||0)+1;
   revisionLocal.current+=1;
   fallosAutomaticos.current=0;
   setFilas(actual=>actual.map(f=>f.id===id?updater(f):f));
   setPendientes(actual=>actual.includes(id)?actual:[...actual,id]);
   setAvisoManual(false);setMensaje("");setError("");
 };
 const cambiarDia=(id:number,dia:string,campo:string,valor:string|boolean)=>{
   cambiar(id,f=>({...f,datos:{...f.datos,[dia]:{...(f.datos[dia]||{}),[campo]:valor}}}));
 };
 const cambiarDescanso=(f:Borrador,dia:string,nuevo:""|"off"|"medio_off")=>{
   const actual=f.datos[dia]||{};
   if(nuevo===(actual.descanso||""))return;
   const hayMañana=Boolean(actual.tm_e||actual.tm_s);
   const hayTarde=Boolean(actual.tt_e||actual.tt_s);
   // Nunca borrar horas existentes de manera implícita.
   if(nuevo==="off"&&(hayMañana||hayTarde)){
     setError("Borrá las entradas y salidas antes de marcar OFF completo.");
     return;
   }
   if(nuevo==="medio_off"&&hayMañana&&hayTarde){
     setError("Medio OFF permite una sola franja: quitá primero el turno que no se trabajó.");
     return;
   }
   if(nuevo&&actual.vacaciones_dia){
     setError("No podés combinar OFF o Medio OFF con Vacaciones en el mismo día.");
     return;
   }
   cambiarDia(f.id,dia,"descanso",nuevo);
 };
 const cambiarOpcion=(f:Borrador,tipo:"feriado"|"vacaciones",habilitar:boolean)=>{
   const indicador=tipo==="feriado"?"feriados_habilitados":"vacaciones_habilitadas";
   const marca=tipo==="feriado"?"feriado":"vacaciones_dia";
   cambiar(f.id,prev=>{
     const datos={...prev.datos};
     for(const fecha of dias){
       // Al desactivar, borrar marcas invisibles para que el resumen no las siga sumando.
       if(!habilitar)datos[fecha]={...(datos[fecha]||{}),[marca]:false};
       // Mantener la selección histórica si esta semana ya tenía un feriado global.
       else if(tipo==="feriado"&&prev.datos[semana]?.feriados_habilitados===undefined
         &&feriados.includes(fecha))datos[fecha]={...(datos[fecha]||{}),feriado:true};
     }
     const ajustes={...(datos[semana]||{}),[indicador]:habilitar};
     if(tipo==="vacaciones"&&!habilitar)ajustes.vacaciones=f.modalidad==="hora"?"0:00":"0";
     datos[semana]=ajustes;
     return {...prev,datos};
   });
 };
 const cambiarEstado=(f:Borrador,estado:Estado)=>{
   cambiar(f.id,prev=>{
     const fecha=estado==="inactivo"?(prev.inactivo_desde||fechaAR(new Date())):null;
     return {...prev,estado,inactivo_desde:fecha,
       datos:{...prev.datos,[semana]:{...(prev.datos[semana]||{}),inactivo_desde:fecha||""}}};
   });
 };
 const cambiarInactivoDesde=(f:Borrador,fecha:string)=>{
   cambiar(f.id,prev=>({...prev,inactivo_desde:fecha||null,
     datos:{...prev.datos,[semana]:{...(prev.datos[semana]||{}),inactivo_desde:fecha}}}));
 };
 const seleccionarSemana=(siguiente:string):boolean=>{
  if(siguiente!==semana&&(pendientes.length||guardando||cerrandoSemana)){
   setError("Hay cambios pendientes o un cierre en curso. Revisá el estado antes de cambiar de semana.");
   return false;
  }
  if(siguiente!==semana){setPlanilla(null);setFilas([]);setCargando(true);setSemana(siguiente);}
  setDiaSeleccionado(0);setPersonaMovilAbierta(null);setBusquedaMovil("");setAvisoManual(false);setMensaje("");setError("");
  return true;
 };
 const guardar=useCallback(async(manual=false)=>{
  if(!puedeEditar||(semanaCerrada&&!editando)||guardadoEnCurso.current)return;
  if(manual){setAvisoManual(true);setMensaje("");setError("");}
  const objetivos=filas.filter(f=>pendientes.includes(f.id));
  if(!objetivos.length){
   if(!manual)return;
   // El autoguardado pudo terminar antes del clic o en una sesión anterior.
   // Confirmar la misma semana con el servidor, sin volver a escribir filas.
   const revisionAnterior=revisionLocal.current;
   guardadoEnCurso.current=true;setGuardando(true);
   try{
    const p=await rpc<Planilla>("rm_munro_horarios_obtener",{p_semana:semana});
    if(revisionLocal.current!==revisionAnterior)return;
    if(p?.semana!==semana||!Array.isArray(p.planillas)||!Array.isArray(p.personas)||
      filas.some(f=>!p.personas.some(persona=>persona.id===f.id)||
        (p.planillas.find(r=>r.id===f.id)?.version||0)!==f.version))
      throw new Error("La planilla cambió en otro equipo. Esperá la actualización y volvé a pulsar Guardar.");
    setMensaje("Guardado exitoso · Se guardó con éxito. Los horarios ya estaban guardados.");
   }catch(e){setError("No se pudo confirmar el guardado. "+aviso(e));}
   finally{guardadoEnCurso.current=false;setGuardando(false);}
   return;
  }
  // Capturar las revisiones junto con las filas, antes de esperar cualquier RPC.
  // Una edición durante el envío de otro colaborador nunca confirma un borrador viejo.
  const revisionesEnviadas={...revisiones.current};
  if(manual)fallosAutomaticos.current=0;
  const validos:Borrador[]=[];
  let primerError="";
  // Cada colaborador se valida de forma independiente, sin detener a otros.
  for(const f of objetivos){
   let fallo="";
   if(f.estado==="inactivo"&&(!f.inactivo_desde||f.inactivo_desde>fechaAR(new Date())))
    fallo="Completá una fecha válida en Inactivo desde para "+(f.nombre||"el colaborador")+".";
   else if(!f.nombre.trim()&&Object.keys(f.datos).length)
    fallo="Ingresá el nombre antes de cargar los horarios.";
   else{
    for(const fecha of dias){
     const r=evaluarDia(f.datos[fecha]||{},enRevision);
     if(r.errores.length){fallo=(f.nombre||"Colaborador "+f.id)+", "+fechaCorta(fecha)+": "+r.errores[0];break;}
    }
    if(!fallo){
     const r=resumenLiquidacion(f.modalidad,f.datos,semana,feriados);
     if(r.errores.length)fallo=(f.nombre||"Colaborador "+f.id)+": "+r.errores[0];
    }
   }
   if(fallo){if(!primerError)primerError=fallo;}
   else validos.push(f);
  }
  if(!validos.length){
   if(primerError)setError(primerError+" · No guardado hasta corregirlo.");
   return;
  }
  guardadoEnCurso.current=true;
  setGuardando(true);setMensaje("");setError(primerError?primerError+" · Falta guardar esta fila.":"");
  let huboFallo=false;
  let primerFallo="";
  try{
   for(const f of validos){
    const revision=revisionesEnviadas[f.id]||0;
    if(revisiones.current[f.id]!==revision)continue;
    try{
     const resultado=semanaCerrada
       ?await rpc<{ok:boolean;version:number;id:number}>("rm_munro_horarios_corregir_cierre",{
        p_persona:f.id,p_semana:semana,p_datos:f.datos,p_version:f.version,
        p_motivo:"Corrección de carga en semana finalizada"
       })
       :await rpc<{ok:boolean;version:number;id:number}>("rm_munro_horarios_guardar",{
        p_persona:f.id,p_semana:semana,p_nombre:f.nombre,
        p_estado:f.estado,p_datos:f.datos,p_version:f.version
       });
     if(!resultado?.ok||resultado.id!==f.id||!Number.isInteger(resultado.version)||resultado.version<f.version)throw new Error("No se confirmó el guardado.");
     setFilas(actual=>actual.map(fila=>fila.id===f.id?{...fila,version:resultado.version}:fila));
     // Si siguieron escribiendo mientras guardaba, la nueva edición sigue pendiente.
     setPendientes(actual=>revisiones.current[f.id]===revision?actual.filter(id=>id!==f.id):actual);
    }catch(e){
     huboFallo=true;
     if(!primerFallo)primerFallo=(f.nombre||"Colaborador "+f.id)+": "+aviso(e);
     // No bloquear el guardado de los demás colaboradores ante un error individual.
    }
   }
   if(huboFallo){
    fallosAutomaticos.current+=1;
    const volverAIntentar=fallosAutomaticos.current<3;
    setError(primerFallo+(volverAIntentar?" · Cambios sin guardar. Se reintentará automáticamente.":" · Cambios sin guardar. Presioná Guardar para reintentar."));
   }else if(!primerError&&objetivos.every(f=>revisiones.current[f.id]===revisionesEnviadas[f.id])){
    fallosAutomaticos.current=0;
    setMensaje(semanaCerrada?"Guardado exitoso · Corrección guardada en el historial.":manual?"Guardado exitoso · Se guardó con éxito.":"Guardado exitoso · Guardado automáticamente.");
   }
  }finally{
   guardadoEnCurso.current=false;
   setGuardando(false);
  }
 },[puedeEditar,semanaCerrada,editando,filas,pendientes,dias,enRevision,semana,feriados]);
 // Debounce de 900 ms sin recargar, borrar el borrador ni sacar el foco.
 useEffect(()=>{
  if(!puedeEditar||(semanaCerrada&&!editando)||!pendientes.length||guardando)return;
  const firma=semana+"|"+pendientes.map(id=>id+":"+(revisiones.current[id]||0)).join("|")+"|"+reintento;
  if(firma===intentoAutomatico.current)return;
  const timer=window.setTimeout(()=>{
   intentoAutomatico.current=firma;
   void guardar();
  },900);
  return()=>window.clearTimeout(timer);
 },[editando,semanaCerrada,puedeEditar,pendientes,filas,guardando,semana,reintento,guardar]);
 useEffect(()=>{
  const volver=()=>{fallosAutomaticos.current=0;intentoAutomatico.current="";setReintento(n=>n+1);};
  window.addEventListener("online",volver);
  return()=>window.removeEventListener("online",volver);
 },[]);
 useEffect(()=>{
   if(avisoManual||!mensaje||pendientes.length)return;
   const timer=window.setTimeout(()=>setMensaje(""),5000);
   return()=>window.clearTimeout(timer);
 },[avisoManual,mensaje,pendientes.length]);
 useEffect(()=>{
   if(!pendientes.length||!error.includes("Se reintentará automáticamente."))return;
   const demora=Math.min(20000,3000*2**fallosAutomaticos.current);
   const timer=window.setTimeout(()=>{intentoAutomatico.current="";setReintento(n=>n+1);},demora);
   return()=>window.clearTimeout(timer);
 },[pendientes.length,error,reintento]);
 const agregar=async()=>{
   if(!nombreNuevo.trim()||guardando)return;
   if(pendientes.length){setError("Revisá primero los horarios pendientes de guardado.");return;}
   setGuardando(true);setError("");
   try{
     await rpc("rm_munro_horarios_agregar",{p_nombre:nombreNuevo.trim()});
     setNombreNuevo("");setAgregando(false);
     await cargar();setMensaje("Colaborador por hora agregado.");
   }catch(e){setError(aviso(e));}
   finally{setGuardando(false);}
 };
 const finalizarSemana=async()=>{
   if(!puedeEditar||semanaCerrada||cerrandoSemana||guardadoEnCurso.current||guardando)return;
   if(pendientes.length){
     setError("Primero esperá a que se guarden todos los cambios; después finalizá la semana.");
     return;
   }
   if(semana>=semanaActual()){
     setError("La semana sigue vigente. Podés finalizarla a partir del lunes siguiente.");
     return;
   }
   const hasSaved=filas.some(f=>f.nombre.trim()&&f.version>0); // Incluir guardados confirmados sin esperar sincronización.
   if(!hasSaved){
     setError("No hay horarios guardados esta semana. Completá una planilla antes del cierre.");
     return;
   }
   if(!window.confirm("¿Finalizar la semana del "+semanaLabel(semana)+"? Se guardará una copia definitiva en Historial, se abrirá una semana nueva vacía. Las correcciones posteriores quedarán registradas en el historial."))return;
   setCerrandoSemana(true);setAvisoManual(false);setError("");setMensaje("");
   try{
     const resultado=await rpc<{ok:boolean;siguiente_semana:string;archivado:boolean}>("rm_munro_horarios_finalizar_semana",{p_semana:semana});
     if(!resultado?.ok||!resultado.archivado||resultado.siguiente_semana!==sumarDias(semana,7))
       throw new Error("El servidor no confirmó el cierre de la semana.");
     // Al cambiar la fecha se recarga la planilla vacía desde el servidor.
     // Nunca copiar datos ni horarios de la semana finalizada.
     revisiones.current={};intentoAutomatico.current="";setAvisoManual(false);
     setPlanilla(null);setFilas([]);setPendientes([]);setEditando(false);
     setDiaSeleccionado(0);setPestana("semana");setResumenDetalle(false);setEditando(false);setPersonaEnEdicion(null);setCargando(true);
     setSemana(resultado.siguiente_semana);
     setMensaje("Semana finalizada y enviada a Historial. Se abrió la siguiente semana con los colaboradores activos y sin horarios.");
   }catch(e){setError(aviso(e));}
   finally{setCerrandoSemana(false);}
 };
 const registros=useMemo(()=>Object.values(
   (planilla?.historial||[]).reduce<Record<string,Registro[]>>((m,r)=>{
     (m[r.semana]??=[]).push(r);return m;
   },{})
 ).sort((a,b)=>b[0].semana.localeCompare(a[0].semana)),[planilla?.historial]);
 const semanasResumen=[...new Set([
  semanaActual(momento),...(planilla?.cierres||[]),...registros.map(grupo=>grupo[0].semana)
 ])].filter(inicio=>inicio<=semanaActual(momento)).sort((a,b)=>b.localeCompare(a));
 const fuentesResumen=filas; // Actualizar en pantalla el total apenas se corrigen horarios.
 const filasResumen=fuentesResumen.filter(f=>f.nombre.trim()).map(f=>({
   ...f,resumen:resumenLiquidacion(f.modalidad,f.datos,semana,feriados,momento)
 }));
 const faltantes=filas.filter(f=>f.estado!=="inactivo"&&(
   !f.nombre.trim() || dias.some(fecha=>evaluarDia(f.datos[fecha]||{},true).errores.length>0)
 )).map(f=>f.nombre||"Colaborador "+f.id);
 // Resumen individual: la misma tabla diaria y la misma liquidación para la
 // semana abierta (editable, con guardado automático) y para el Historial.
 const cantidad=(modalidad:Modalidad,n:number)=>modalidad==="hora"?formatoHoras(n)+" h":formatoTurnos(n);
 const tablaDias=(modalidad:Modalidad,datos:SemanaHorarios,inicio:string,festivos:string[],exigir:boolean)=>{
   const conFeriado=fechasFeriadoColaborador(datos,inicio,festivos);
   const franja=(entrada?:string,salida?:string)=>entrada||salida?(entrada||"—")+" a "+(salida||"—"):"—";
   return <div className="mhs-resumen-desbordar"><table className="mhs-dias">
     <thead><tr><th scope="col">Día</th><th scope="col">Mañana</th>
       <th scope="col">Noche</th><th scope="col">Trabajado</th><th scope="col">Estado</th></tr></thead>
     <tbody>{diasSemana(inicio).map((dia,i)=>{
       const d=datos[dia]||{};
       const jornada=evaluarDia(d,exigir);
       const marcas=[
         d.descanso==="off"?"OFF":d.descanso==="medio_off"?"Medio OFF":"",
         d.vacaciones_dia?"Vacaciones":"",
         conFeriado.includes(dia)?"Feriado":"",
       ].filter(Boolean).join(" · ");
       const trabajado=modalidad==="turno"?jornada.turnos+" t.":formatoHoras(jornada.horas)+" h";
       return <tr key={dia} className={conFeriado.includes(dia)?"mhs-resumen-dia-feriado":undefined}>
         <th scope="row">{DIAS[i]} {fechaCorta(dia)}</th>
         <td>{franja(d.tm_e,d.tm_s)}</td><td>{franja(d.tt_e,d.tt_s)}</td>
         <td>{jornada.errores.length?"—":trabajado}</td>
         <td>{jornada.errores.length?jornada.errores.join(" "):marcas||"—"}</td>
       </tr>;
     })}</tbody>
   </table></div>;
 };
 const liquidacion=(modalidad:Modalidad,r:ReturnType<typeof resumenLiquidacion>,
   off:ReactNode,vacaciones:ReactNode,nota:ReactNode,conFeriado:boolean)=>{
   const porHora=modalidad==="hora";
   return <section className="mhs-liquidacion" aria-label="Resumen de liquidación">
     <h4 className="mhs-liq-titulo">Resumen de liquidación</h4>
     <dl>
     <div><dt>{porHora?"Horas trabajadas":"Turnos trabajados"}</dt><dd>{cantidad(modalidad,r.trabajados)}</dd></div>
     <div><dt>OFF</dt><dd>{off}</dd></div>
     {vacaciones!==null&&<div><dt>Vacaciones</dt><dd>{vacaciones}</dd></div>}
     {conFeriado&&<div><dt>Feriado</dt><dd>{cantidad(modalidad,r.extraFeriado)}
       {r.feriadosTrabajados.length>0&&<small> · {r.feriadosTrabajados.map(fechaCorta).join(", ")}</small>}</dd></div>}
     <div className="mhs-liq-total"><dt>Total final a liquidar</dt>
       <dd className="mhs-total-liquidacion">{r.errores.length>0
         ?<span className="mhs-liquidacion-error">Revisar</span>
         :r.pendientes>0?"Pendiente":r.total===null?"Revisar":<strong>{cantidad(modalidad,r.total)}</strong>}</dd></div>
     {(r.observaciones||nota)&&<div className="mhs-liq-nota"><dt>Observaciones</dt>
       <dd><small className="mhs-nota-auto">{r.observaciones||"—"}</small>{nota}</dd></div>}
     </dl>
   </section>;
 };
 const cabecera=(f:Pick<Borrador,"id"|"nombre"|"modalidad">)=>f.nombre.trim()||("Colaborador "+f.id+" · "+(f.modalidad==="turno"?"por turno":"por hora"));
 const datosDia=(f:Borrador,dia:string)=>f.datos[dia]||{};
 const controlesPersona=(f:Pick<Borrador,"id"|"nombre"|"modalidad">,desdeResumen=false)=>{
  if(!puedeEditar||!semanaCerrada)return null;
  const activa=editando&&personaEnEdicion===f.id;
  return <div className="mhs-control-persona">
   {activa?<>
     <span className="mhs-persona-editando">Editando esta persona</span>
     {desdeResumen&&<button type="button" className="mhs-persona-ir-horarios"
       onClick={()=>{setPestana("semana");setResumenDetalle(false);}}>
       <CalendarDays size={15}/> Editar horarios
     </button>}
     <button type="button" className="mhs-editar-persona"
       aria-label={"Finalizar edición de "+cabecera(f)}
       disabled={guardando||pendientes.includes(f.id)}
       onClick={()=>terminarEdicionPersona(f.id)}><CheckCircle2 size={15}/> Listo</button>
   </>:<button type="button" className="mhs-editar-persona"
     aria-label={"Modificar colaborador "+cabecera(f)}
     disabled={guardando||pendientes.length>0}
     onClick={()=>empezarEdicionPersona(f.id)}><Pencil size={15}/> Modificar</button>}
  </div>;
 };
 const estadoBotones=(f:Borrador)=><div className="mhs-opciones-colaborador">
   <div className={"mhs-estado mhs-estado-"+f.estado}>
     <span className="mhs-luz-estado" aria-hidden="true"/>
     {editarPersona(f.id)&&!semanaCerrada
       ?<select aria-label={"Estado de "+cabecera(f)} value={f.estado}
         onChange={e=>cambiarEstado(f,e.target.value as Estado)}>
         {ESTADOS.map(estado=><option key={estado} value={estado}>
           {estado==="activo"?"Activo":estado==="refuerzo"?"Refuerzo":"Inactivo"}
         </option>)}
       </select>
       :<span className="mhs-estado-seleccionado">
         {f.estado==="activo"?"Activo":f.estado==="refuerzo"?"Refuerzo":"Inactivo"}
       </span>}
   </div>
   {f.estado==="inactivo"&&<label className="mhs-inactivo-desde">
     <span>Inactivo desde</span>
     <input type="date" aria-label={"Inactivo desde · "+cabecera(f)}
       max={fechaAR(new Date())} value={f.inactivo_desde||""}
       disabled={!editarPersona(f.id)||semanaCerrada}
       onChange={e=>cambiarInactivoDesde(f,e.target.value)}/>
     {!f.inactivo_desde&&<small>Fecha pendiente de completar</small>}
   </label>}
   <div className="mhs-extra-opciones" role="group" aria-label={"Opciones de "+cabecera(f)}>
     <label><input type="checkbox"
       aria-label={"Habilitar feriado · "+cabecera(f)}
       checked={feriadoHabilitado(f.datos,semana,feriados)}
       disabled={!editarPersona(f.id)}
       onChange={e=>cambiarOpcion(f,"feriado",e.target.checked)}/> Feriado</label>
     <label><input type="checkbox"
       aria-label={"Habilitar vacaciones · "+cabecera(f)}
       checked={vacacionesHabilitadas(f.datos,semana)}
       disabled={!editarPersona(f.id)}
       onChange={e=>cambiarOpcion(f,"vacaciones",e.target.checked)}/> Vacaciones</label>
   </div>
 </div>;
 // Criterio único para planilla, móvil y resumen.
 const feriadoDelDia=(f:Borrador,dia:string)=>
   fechasFeriadoColaborador(f.datos,semana,feriados).includes(dia);
 const resumenCorto=(f:Borrador,r:ReturnType<typeof resumenPersona>)=>{
   if(r.errores)return "Total semanal: revisar";
   if(f.modalidad==="turno")return "Total semanal: "+formatoTurnos(r.turnos);
   const off=minutosOffSemana(f.datos,semana);
   return "Total semanal: "+formatoHoras(r.horas+r.horasFeriado+off)+" h"+
     (off>0?" (incl. "+formatoHoras(off)+" h OFF)":"");
 };
 const inputsDia=(f:Borrador,dia:string)=> {
   const d=datosDia(f,dia),verificar=evaluarDia(d,enRevision);
   const conMañana=Boolean(d.tm_e||d.tm_s),conTarde=Boolean(d.tt_e||d.tt_s);
   const conHorario=conMañana||conTarde;
   const marcadoFeriado=feriadoDelDia(f,dia);
   return <div className={"mhs-cuatro"+(verificar.errores.length?" mhs-error":"")+
     (marcadoFeriado?" mhs-cuatro--feriado":"")}>
     {(editarPersona(f.id)||Boolean(d.descanso))&&
       <div className="mhs-descansos">
         {editarPersona(f.id)
           ?<select aria-label={"Descanso · "+cabecera(f)+" · "+fechaCorta(dia)}
             title="Descanso del día" value={d.descanso||""}
             onChange={e=>cambiarDescanso(f,dia,e.target.value as ""|"off"|"medio_off")}>
             <option value="">Descanso</option>
             <option value="off">OFF</option>
             <option value="medio_off">Medio OFF</option>
           </select>
           :<span className="mhs-descanso-valor" aria-label={"Descanso · "+cabecera(f)+" · "+fechaCorta(dia)}>
             {d.descanso==="off"?"OFF":"Medio OFF"}
           </span>}
       </div>}
     {CAMPOS.map(([campo,label])=><label key={campo}>
       <span>{label}</span>
       <input aria-label={label+" · "+cabecera(f)+" · "+fechaCorta(dia)} type="time" step={60}
         disabled={!editarPersona(f.id)||d.descanso==="off"||
           (d.descanso==="medio_off"&&
             (campo.startsWith("tm_")?conTarde:conMañana))}
         aria-invalid={verificar.campos.includes(campo)}
         value={d[campo]||""} onChange={e=>cambiarDia(f.id,dia,campo,e.target.value)}/>
     </label>)}
     {feriadoHabilitado(f.datos,semana,feriados)&&
       <label className={"mhs-dia-extra mhs-dia-extra--feriado"+
         (marcadoFeriado?" mhs-dia-extra--marcado":"")}><input type="checkbox"
         aria-label={"Feriado · "+cabecera(f)+" · "+fechaCorta(dia)}
         checked={marcadoFeriado} disabled={!editarPersona(f.id)}
         onChange={e=>cambiarDia(f.id,dia,"feriado",e.target.checked)}/>
         <span>Feriado</span>{marcadoFeriado&&<strong className="mhs-feriado-marcado">MARCADO</strong>}
       </label>}
     {vacacionesHabilitadas(f.datos,semana)&&
       <label className="mhs-dia-extra"><input type="checkbox"
         aria-label={"Vacaciones · "+cabecera(f)+" · "+fechaCorta(dia)}
         checked={d.vacaciones_dia===true}
         disabled={!editarPersona(f.id)}
         onChange={e=>cambiarDia(f.id,dia,"vacaciones_dia",e.target.checked)}/>Vacaciones</label>}
     {f.modalidad==="hora"&&
       <div className="mhs-horas-dia" aria-label={"Horas del día · "+cabecera(f)+" · "+fechaCorta(dia)}>
         {verificar.errores.length?"Horas del día: revisar":verificar.horas>0
           ?"Horas del día: "+formatoHoras(verificar.horas)+" h"
           :d.descanso==="off"?"Horas del día: "+formatoHoras(minutosOffDia(d))+" h · OFF"
           :conHorario?"Horas del día: pendiente":"Horas del día: —"}
       </div>}
     {verificar.errores.length>0&&<small className="mhs-revisar">{verificar.errores.join(" ")}</small>}
   </div>;
 };
 const textoGuardado=error||(cerrandoSemana?"Finalizando semana…":guardando?"Guardando…":
   pendientes.length>0?"Cambios pendientes…":mensaje);
 const estadoGuardado=(enLinea=false)=>textoGuardado&&
   <div className={"mhs-guardado-flotante"+(enLinea?" mhs-guardado-en-linea":"")+
     (error?" mhs-guardado-flotante--error":"")}
     role={error?"alert":"status"} aria-live={error?"assertive":"polite"}>
     {!error&&mensaje&&!guardando&&!pendientes.length&&<CheckCircle2 size={18} aria-hidden="true"/>}
     {textoGuardado}
   </div>;
 return <section className="mhs" aria-label="Planilla semanal de colaboradores de Munro">
   <nav className="mhs-pestanas" aria-label="Vistas de Horarios">
     {([["semana","Semana actual"],["resumen","Resumen semanal"]] as const)
       .map(([id,label])=><button key={id} type="button" aria-current={pestana===id?"page":undefined}
         onClick={()=>{if(id==="semana"&&!seleccionarSemana(semanaActual()))return;setPestana(id);setResumenDetalle(false);}}>{label}</button>)}
   </nav>
   {(!avisoManual||!(pestana==="semana"||resumenDetalle))&&estadoGuardado()}
    {cargando&&<p role="status">Cargando Horarios de Munro…</p>}
   {!cargando&&planilla&&<>
     {(pestana==="semana"||resumenDetalle)&&<div className="mhs-toolbar">
       <div className="mhs-semana">
         {pestana==="semana"&&<button type="button" aria-label="Semana anterior" onClick={()=>seleccionarSemana(sumarDias(semana,-7))}><ChevronLeft size={18}/></button>}
         <span><CalendarDays size={18}/> Semana del {semanaLabel(semana)}</span>
         {pestana==="semana"&&<button type="button" aria-label="Semana siguiente" disabled={semana>=limiteFuturo()}
           onClick={()=>seleccionarSemana(sumarDias(semana,7))}><ChevronRight size={18}/></button>}
       </div>
       {planilla.puede_editar&&<div className="mhs-acciones">
         {(!semanaCerrada||editando)&&<button type="button" className="mhs-primario mhs-guardar"
           disabled={guardando||cerrandoSemana} onClick={()=>void guardar(true)}>
           <CheckCircle2 size={18}/> {guardando?"Guardando…":"Guardar"}
         </button>}
         {pestana==="semana"&&!semanaCerrada&&<button type="button" className="mhs-cierre-semanal" disabled={guardando||cerrandoSemana||pendientes.length>0||semana>=semanaActual(momento)}
           onClick={()=>void finalizarSemana()}><CheckCircle2 size={18}/> Semana finalizada</button>}
         {pestana==="semana"&&!semanaCerrada&&semana>=semanaActual(momento)&&
           <small className="mhs-ayuda">La semana está vigente. El cierre se habilita el lunes {fechaCorta(sumarDias(semana,7))}.</small>}
         {semanaCerrada&&<span className="mhs-cerrada-chip"><CheckCircle2 size={17}/> Semana finalizada · correcciones auditadas</span>}
          
       </div>}
       {avisoManual&&estadoGuardado(true)}
     </div>}
     {enRevision&&(pestana==="semana"||resumenDetalle)&&<p className="mhs-alerta" role="status">
       Revisión semanal desde el domingo a las 23:40 (hora argentina).
       {faltantes.length>0?" Pendientes: "+faltantes.join(", ")+".":" Todos los turnos están revisados."}
     </p>}
     {pestana==="semana"&&<>
       {semanaCerrada&&<p className="mhs-exito" role="status">Semana archivada: podés corregir los horarios con Modificar. Los cambios quedan registrados.</p>}
       <details className="mhs-ayuda-detalle"><summary>Cómo cargar los horarios</summary><p className="mhs-ayuda">Tres colaboradores por turno y cinco por hora. Cargá los nombres y horarios cuando quieras.
         Cada entrada o cambio se guarda automáticamente. También podés presionar Guardar y esperar el mensaje Guardado exitoso. OFF indica franco completo sin horarios;
         Medio OFF permite trabajar solo una franja. Para colaboradores por hora, cada OFF completo figura como 4:30 h en la planilla y en el total semanal.
         En Resumen semanal, las horas trabajadas y el ajuste OFF remunerado se mantienen separados.</p></details>
       <div className="mhs-movil-dias" role="group" aria-label="Día a mostrar">
         {dias.map((dia,i)=><button key={dia} type="button" aria-pressed={diaSeleccionado===i}
            onClick={()=>setDiaSeleccionado(i)}><b>{DIAS[i]}</b><span>{fechaCorta(dia)}</span></button>)}
       </div>
       <div className="mhs-tabla-navegacion" aria-label="Semana completa visible">
         <strong>Semana completa · lunes a domingo</strong>
         <span>Cuatro filas por colaborador · siete días visibles.</span>
       </div>
       <div className="mhs-tabla-wrap" role="region" aria-label="Horarios de lunes a domingo, semana completa visible; desplazamiento vertical">
         <table className="mhs-tabla">
           <colgroup>
             <col style={{width:"30%"}}/>
             {dias.map(dia=><col key={dia} style={{width:"10%"}}/>)}
           </colgroup>
           <thead><tr><th scope="col">Colaborador</th>{dias.map((dia,i)=><th key={dia} scope="col">{DIAS[i]}<small>{fechaCorta(dia)}</small></th>)}</tr></thead>
           <tbody>{filas.map(f=>{
             const r=resumenPersona(f.modalidad,f.datos,semana,momento,feriados);
             return <tr key={f.id} className={f.estado==="inactivo"?"mhs-inactivo":""}>
               <th scope="row"><div className="mhs-matriz-colaborador"><div className="mhs-colaborador">
                 <span className="mhs-modalidad">{f.modalidad==="turno"?"Por turno":"Por hora"}</span>
                 {editarPersona(f.id)&&!semanaCerrada?<input type="text" maxLength={80} placeholder={"Nombre · "+cabecera(f)}
                   value={f.nombre} onChange={e=>cambiar(f.id,prev=>({...prev,nombre:e.target.value}))}
                   aria-label={"Nombre del colaborador "+f.id}/>:<strong>{cabecera(f)}</strong>}
                 <span className="mhs-total-nombre">{resumenCorto(f,r)}</span>
                 {r.pendientes>0&&<small className="mhs-pendientes">{r.pendientes} horarios pendientes</small>}
                 {estadoBotones(f)}
                 {controlesPersona(f)}
               </div>
                 <div className="mhs-matriz-etiquetas" aria-hidden="true">
                   {CAMPOS.map(([campo,label])=><span key={campo}>{label}</span>)}
                 </div>
               </div></th>
               {dias.map(dia=><td key={dia} className={feriadoDelDia(f,dia)?"mhs-celda-feriado":undefined}>
                 {inputsDia(f,dia)}</td>)}
             </tr>;
           })}</tbody>
         </table>
       </div>
       <div className="mhs-movil-buscar">
         <label htmlFor="mhs-buscar-colaborador">Buscar colaborador</label>
         <input id="mhs-buscar-colaborador" type="search" autoComplete="off"
           placeholder="Escribí un nombre…" value={busquedaMovil}
           onChange={e=>setBusquedaMovil(e.target.value)}/>
       </div>
       <div className="mhs-movil-lista">{filas.filter(f=>f.nombre.toLocaleLowerCase("es-AR").includes(busquedaMovil.trim().toLocaleLowerCase("es-AR"))).map(f=>{
         const dia=dias[diaSeleccionado],r=resumenPersona(f.modalidad,f.datos,semana,momento,feriados);
         const d=datosDia(f,dia);
         const turnos=[
           d.tm_e&&d.tm_s?"Mañana "+d.tm_e+"–"+d.tm_s:"",
           d.tt_e&&d.tt_s?"Noche "+d.tt_e+"–"+d.tt_s:""
         ].filter(Boolean).join(" · ");
         const abierta=personaMovilAbierta===f.id||(editando&&personaEnEdicion===f.id);
         const marcadoFeriado=feriadoDelDia(f,dia);
         return <article className={"mhs-card"+(abierta?" mhs-card--abierta":" mhs-card--cerrada")+
           (marcadoFeriado?" mhs-card--feriado":"")} key={f.id}>
           <header>
             <div className="mhs-card-identidad">
               <h3>{cabecera(f)}</h3>
               <div className="mhs-card-etiquetas"><span className="mhs-modalidad">{f.modalidad==="hora"?"Por hora":"Por turno"}</span>
                 <span className={"mhs-card-estado mhs-card-estado--"+f.estado}>{f.estado==="activo"?"Activo":f.estado==="refuerzo"?"Refuerzo":"Inactivo"}</span>
               </div>
               {marcadoFeriado&&<span className="mhs-card-feriado">FERIADO · {fechaCorta(dia)}</span>}
               {!abierta&&<small className="mhs-card-turnos">{turnos||"Sin horario en el día seleccionado"}</small>}
             </div>
             <div className="mhs-card-resumen">
               <span className="mhs-total-nombre">{resumenCorto(f,r)}</span>
               <button type="button" className="mhs-card-expandir" aria-expanded={abierta}
                 aria-label={(abierta?"Ocultar":"Ver")+" horarios de "+cabecera(f)}
                 disabled={editando&&personaEnEdicion===f.id}
                 onClick={()=>setPersonaMovilAbierta(abierta?null:f.id)}>
                  {editando&&personaEnEdicion===f.id?"Editando":abierta?"Ocultar":"Ver horarios"}
                </button>
             </div>
           </header>
           {abierta&&<div className="mhs-card-detalle">
             {estadoBotones(f)}
             {controlesPersona(f)}
             {inputsDia(f,dia)}
           </div>}
         </article>;
       })}
       {filas.filter(f=>f.nombre.toLocaleLowerCase("es-AR").includes(busquedaMovil.trim().toLocaleLowerCase("es-AR"))).length===0&&
         <p className="mhs-ayuda">No hay colaboradores que coincidan con la búsqueda.</p>}
       </div>
       {puedeEditar&&!semanaCerrada&&<div className="mhs-agregar">
         {!agregando?<button type="button" onClick={()=>setAgregando(true)}><Plus size={17}/> Agregar colaborador por hora</button>:
         <form onSubmit={e=>{e.preventDefault();void agregar();}}>
           <label>Nombre del nuevo colaborador (siempre por hora)
             <input value={nombreNuevo} maxLength={80} onChange={e=>setNombreNuevo(e.target.value)} required/></label>
           <button type="submit" disabled={guardando}>Agregar</button>
           <button type="button" onClick={()=>{setAgregando(false);setNombreNuevo("");}}>Cancelar</button>
         </form>}
       </div>}
     </>}
     {pestana==="resumen"&&!resumenDetalle&&<section className="mhs-resumen-semanas" aria-label="Semanas del resumen">
       <h2>Resumen semanal</h2>
       <div className="mhs-lista-semanas">
       {semanasResumen.map(inicio=><button key={inicio} type="button" className="mhs-semana-item"
          aria-label={"Abrir resumen de la semana del "+semanaLabel(inicio)}
          onClick={()=>{if(seleccionarSemana(inicio))setResumenDetalle(true);}}>
          <CalendarDays size={19} aria-hidden="true"/>
          <span>Semana del {semanaLabel(inicio)}</span>
          <ChevronRight size={19} aria-hidden="true"/>
        </button>)}
       </div>
       {puedeEditar&&<MunroEmployeeLinks personas={filas} />}
     </section>}
     {pestana==="resumen"&&resumenDetalle&&<div className="mhs-resumen">
       <button type="button" className="mhs-volver-semanas" onClick={()=>setResumenDetalle(false)}>
         <ChevronLeft size={18}/> Volver a semanas
       </button>
       <section className="mhs-feriados-semana" aria-label="Resumen individual por colaborador">
         <div className="mhs-feriados-cabeza">
           <strong>Resumen individual por colaborador</strong>
           <small>Los datos corresponden a la semana seleccionada. Abrí un colaborador para consultar su detalle.</small>
         </div>
       </section>
       {filasResumen.map(f=>{
         const r=f.resumen, porHora=f.modalidad==="hora";
         return <details className="mhs-colab" key={semana+":"+f.id}>
           <summary><span className="mhs-colab-nombre">{f.nombre}</span>
             <span className="mhs-modalidad">{porHora?"Por hora":"Por turno"}</span></summary>
           {controlesPersona(f,true)}
            {tablaDias(f.modalidad,f.datos,semana,feriados,enRevision)}
           {liquidacion(f.modalidad,r,
             <input aria-label={"OFF de "+f.nombre} value={f.datos[semana]?.off??(porHora?"4:30":"1")}
               disabled={!editarPersona(f.id)} inputMode="text"
               onChange={e=>cambiarDia(f.id,semana,"off",e.target.value)}/>,
             vacacionesHabilitadas(f.datos,semana)
               ?<input aria-label={"Vacaciones de "+f.nombre} value={f.datos[semana]?.vacaciones??(porHora?"0:00":"0")}
                 disabled={!editarPersona(f.id)} inputMode="text"
                 onChange={e=>cambiarDia(f.id,semana,"vacaciones",e.target.value)}/>:null,
             editarPersona(f.id)?<input aria-label={"Observación manual de "+f.nombre}
               placeholder="Aclaración opcional" maxLength={200}
               value={f.datos[semana]?.observaciones||""}
               onChange={e=>cambiarDia(f.id,semana,"observaciones",e.target.value)}/>:null,
             feriadoHabilitado(f.datos,semana,feriados))}
         </details>;
       })}
       {filasResumen.length===0&&<p>Primero completá los nombres en Semana actual. El resumen se calculará automáticamente.</p>}
       <p>Criterio de liquidación: Trabajado + OFF + Vacaciones + adicional de Feriado.
         OFF inicial: 1 turno o 4:30 horas (modificable). Vacaciones y feriados son opcionales.
         El feriado suma exclusivamente lo trabajado en los días seleccionados.</p>
       <details className="mhs-archivo-anterior">
         <summary>Historial anterior conservado</summary>
         <div className="mhs-archivo-contenido">
           <ScheduleHistory embebido soloArchivo />
         </div>
       </details>
     </div>}
   </>}
 </section>;
}
