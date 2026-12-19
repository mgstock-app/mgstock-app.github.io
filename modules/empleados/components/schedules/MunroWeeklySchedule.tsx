"use client";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, Pencil, Plus, CheckCircle2 } from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { acumular, diferencias, reconciliar, prepararGuardado, leerBorradores, escribirBorradores, valor, claveCambio, type Borradores, type Cambio } from "@/features/schedules/munro-drafts";
import { rpc } from "@/features/access/api";
import { ScheduleHistory } from "./ScheduleHistory";
import { MunroEmployeeLinks } from "./MunroEmployeeLinks";
import { MunroMonthlySummary } from "./MunroMonthlySummary";
import {
 diasSemana,evaluarDia,franjaSinTrabajoConfirmada,fechaAR,fechaCorta,fechasFeriadoColaborador,feriadoHabilitado,vacacionesHabilitadas,formatoHoras,minutosOffDia,minutosOffSemana,revisarSemana,revisarFranjas,resumenPersona,resumenLiquidacion,semanaActual,semanaPendiente,estadoSemanaSinCerrar,INICIO_CIERRE_OBLIGATORIO,
 sumarDias,type Estado,type Modalidad,type Persona,type Planilla,type Registro,type SemanaHorarios,type CampoHora,
} from "@/features/schedules/munro-model";
import "./munro-weekly.css";
import "./munro-weekly-polish.css";
import "./munro-weekly-matrix.css";

type Borrador = Persona & {datos:SemanaHorarios;version:number};
type Pestaña = "semana"|"resumen"|"mensual";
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
 const {user}=useAuth();
 const accesoMensualId=user?.user_id;
 const [accesoMensual,setAccesoMensual]=useState<{id:string;meses:string[]}|null>(null);
 useEffect(()=>{
  if(!accesoMensualId)return;
  let activo=true;
  void rpc<{meses:string[]}|null>("rm_munro_resumen_mensual",{p_mes:null}).then(x=>{
   if(activo)setAccesoMensual(x&&Array.isArray(x.meses)?{id:accesoMensualId,meses:x.meses}:null);
  },()=>{if(activo)setAccesoMensual(null);});
  return()=>{activo=false;};
 },[accesoMensualId]);
 const carpetasMensuales=accesoMensual?.id===accesoMensualId?accesoMensual?.meses:undefined;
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
 const personaDestinoHorarios=useRef<number|null>(null);

 const claveBorrador=user?.user_id?"gestlok:staff:munro:"+user.user_id+":"+semana:"";
 const baseServidor=useRef<Record<number,Borrador>>({});
 const filasActuales=useRef<Borrador[]>([]);
 const borradores=useRef<Borradores>({});
 const [conflictos,setConflictos]=useState<Record<number,Cambio[]>>({});
 const [historialCambios,setHistorialCambios]=useState<{id:number;items:{fecha:string;autor:string;version:number;antes:SemanaHorarios;despues:SemanaHorarios}[];cargando:boolean}|null>(null);
 const [filtroPendientes,setFiltroPendientes]=useState(false);
 const historialSolicitud=useRef(0);
 const persistir=useCallback(()=>{
  if(claveBorrador&&!escribirBorradores(claveBorrador,borradores.current))
    setError("No se pudo guardar una copia en este dispositivo. Mantené abierta la pantalla hasta confirmar el guardado.");
 },[claveBorrador]);
 const actualizarServidor=useCallback((actual:Borrador[],recuperar=false,editable=true)=>{
  if(!editable){borradores.current={};filasActuales.current=actual;setFilas(actual);setPendientes([]);setConflictos({});return;}
  if(recuperar)borradores.current=claveBorrador?leerBorradores(claveBorrador):{};
  const conflictosNuevos:Record<number,Cambio[]>={};
  const nuevas=actual.map(f=>{
    baseServidor.current[f.id]=f;
    const r=reconciliar(f,borradores.current[f.id]||[]);
    if(r.pendientes.length)borradores.current[f.id]=r.pendientes;
    else delete borradores.current[f.id];
    if(r.conflictos.length)conflictosNuevos[f.id]=r.conflictos;
    return r.fila;
  });
  filasActuales.current=nuevas;
  setFilas(prev=>JSON.stringify(prev)===JSON.stringify(nuevas)?prev:nuevas);
  setPendientes(Object.keys(borradores.current).map(Number));
  setConflictos(conflictosNuevos);
  if(Object.keys(conflictosNuevos).length)setError("Hay horarios modificados en otro dispositivo. Revisá el conflicto antes de guardar.");
  if(recuperar||Object.keys(borradores.current).length)persistir();
 },[claveBorrador,persistir]);

 const semanaCerrada=planilla?.semana_cerrada===true;
 const cierrePendiente=!semanaCerrada&&semanaPendiente(semana);
 const consultaDueño=user?.role==="owner"||user?.role==="admin"||!planilla?.puede_editar;
 const ocultarResumen=consultaDueño&&cierrePendiente;
 const puedeEditar=planilla?.puede_editar===true; // Con permiso, una semana cerrada admite correcciones auditadas.
 const dias=useMemo(()=>diasSemana(semana),[semana]);
 const enRevision=revisarSemana(semana,momento);

 const cargar=useCallback(async()=>{
   if(!claveBorrador)return;
   setCargando(true);setError("");
   try{
     const p=await rpc<Planilla>("rm_munro_horarios_obtener",{p_semana:semana});
     const actual=p.personas.map(persona=>{
       const registro=p.planillas.find(x=>x.id===persona.id);
       return {...persona,...(p.semana_cerrada&&registro?{nombre:registro.nombre,modalidad:registro.modalidad,estado:registro.estado||persona.estado,inactivo_desde:registro.inactivo_desde??persona.inactivo_desde}:{}),datos:registro?.datos||{},version:registro?.version||0};
     });
     setPlanilla(p);baseServidor.current={};actualizarServidor(actual,true,p.puede_editar);setEditando(false);setPersonaEnEdicion(null);setPersonaMovilAbierta(null);
     revisiones.current=Object.fromEntries(Object.keys(borradores.current).map(id=>[id,1]));intentoAutomatico.current="";setAvisoManual(false);
     setFeriados(p.feriados||[]);
     if(p.semana_cerrada&&Object.keys(borradores.current).length){
       const id=actual.find(f=>borradores.current[f.id]?.length)?.id;
       if(id!=null){setEditando(true);setPersonaEnEdicion(id);}
     }
     return p;
   }catch(e){setError(aviso(e));}
   finally{setCargando(false);}
 },[semana,claveBorrador,actualizarServidor]);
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
    const nuevas=p.personas.map(persona=>{
      const r=p.planillas.find(x=>x.id===persona.id);
      return {...persona,...(p.semana_cerrada&&r?{nombre:r.nombre,modalidad:r.modalidad,estado:r.estado||persona.estado,inactivo_desde:r.inactivo_desde??persona.inactivo_desde}:{}),datos:r?.datos||{},version:r?.version||0};
     });
    actualizarServidor(nuevas,false,p.puede_editar);
    setFeriados(prev=>JSON.stringify(prev)===JSON.stringify(p.feriados||[])?prev:p.feriados||[]);
   }catch{/* Mantener pantalla y campos actuales si falla la conexión. */}
  },15000);
  return()=>{activo=false;window.clearInterval(timer);};
 },[semana,editando,pendientes.length,guardando,actualizarServidor]);
 // Cambiar de vista conservando la semana y el colaborador elegidos en el resumen.
 const abrirHorariosDesdeResumen=(id?:number)=>{
  if(!puedeEditar)return;
  if(id!==undefined){
   personaDestinoHorarios.current=id;
   setPersonaMovilAbierta(id);
   setBusquedaMovil("");
  }
  setPestana("semana");setResumenDetalle(false);
 };
 useEffect(()=>{
  if(pestana!=="semana"||cargando||personaDestinoHorarios.current===null)return;
  const id=personaDestinoHorarios.current;
  personaDestinoHorarios.current=null;
  const destino=Array.from(document.querySelectorAll<HTMLElement>(`[data-mhs-persona="${id}"]`))
   .find(el=>el.getClientRects().length>0);
  destino?.scrollIntoView({block:"start"});
 },[pestana,cargando]);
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
   if(conflictos[id]?.length){setError("Resolvé primero los cambios en conflicto de este colaborador.");return;}
   revisiones.current[id]=(revisiones.current[id]||0)+1;
   revisionLocal.current+=1;
   fallosAutomaticos.current=0;
   const previo=filasActuales.current.find(f=>f.id===id);
   if(!previo)return;
   const siguiente=updater(previo);
   borradores.current[id]=acumular(borradores.current[id]||[],diferencias(previo,siguiente));
   if(!borradores.current[id].length)delete borradores.current[id];
   filasActuales.current=filasActuales.current.map(f=>f.id===id?siguiente:f);
   setFilas(filasActuales.current);
   setPendientes(Object.keys(borradores.current).map(Number));
   setAvisoManual(false);setMensaje("");setError("");
   persistir();
 };
 const cambiarDia=(id:number,dia:string,campo:string,valor:string|boolean)=>{
   cambiar(id,f=>{
     const d={...(f.datos[dia]||{}),[campo]:valor};
     if(valor&&["tm_e","tm_s","tt_e","tt_s"].includes(campo))
       d[campo.startsWith("tm_")?"tm_no_trabaja":"tt_no_trabaja"]=false;
     return {...f,datos:{...f.datos,[dia]:d}};
   });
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
 const cambiarAusencia=(f:Borrador,dia:string)=>{
   if(!editarPersona(f.id))return;
   const actual=f.datos[dia]||{};
   if(actual.descanso!=="ausente"){
     if(actual.tm_e||actual.tm_s||actual.tt_e||actual.tt_s){
       setError("Quitá las entradas y salidas antes de marcar Ausente.");return;
     }
     if(actual.descanso||actual.vacaciones_dia){
       setError("Quitá el descanso o las vacaciones antes de marcar Ausente.");return;
     }
   }else if(actual.ausencia_observacion&&!window.confirm("¿Quitar la ausencia y su observación?"))return;
   cambiar(f.id,prev=>{
     const d={...prev.datos[dia]};
     if(d.descanso==="ausente"){delete d.descanso;delete d.ausencia_observacion;}
     else d.descanso="ausente";
     return {...prev,datos:{...prev.datos,[dia]:d}};
   });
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
  historialSolicitud.current++;setHistorialCambios(null);setFiltroPendientes(false);setDiaSeleccionado(0);setPersonaMovilAbierta(null);setBusquedaMovil("");setAvisoManual(false);setMensaje("");setError("");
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
  const validos:{fila:Borrador;enviados:Cambio[]}[]=[];
  let primerError="";
  const validar=(f:Borrador)=>{
   if(f.estado==="inactivo"&&(!f.inactivo_desde||f.inactivo_desde>fechaAR(new Date())))return false;
   if(!f.nombre.trim()&&Object.keys(f.datos).length)return false;
   return dias.every(fecha=>!evaluarDia(f.datos[fecha]||{},semanaCerrada).errores.length)
    &&!resumenLiquidacion(f.modalidad,f.datos,semana,feriados,momento,semanaCerrada).errores.length;
  };
  for(const f of objetivos){
   if(conflictos[f.id]?.length){if(!primerError)primerError=f.nombre+": revisá los cambios de otro dispositivo.";continue;}
   const base=baseServidor.current[f.id];
   if(!base)continue;
   const cambios=borradores.current[f.id]||[];
   const {candidato,enviados}=prepararGuardado(base,cambios,validar);
   if(enviados.length)validos.push({fila:candidato,enviados});
   if(enviados.length<cambios.length&&!primerError)primerError=(f.nombre||"Colaborador "+f.id)+": corregí los campos marcados. Los demás cambios válidos se guardan.";
  }
  if(!validos.length){
   if(primerError)setError(primerError+" · No guardado hasta corregirlo.");
   return;
  }
  guardadoEnCurso.current=true;
  setGuardando(true);setMensaje("");setError(primerError?primerError+" · Falta guardar esta fila.":"");
  let huboFallo=false;
  let primerFallo="";
  let cierreDetectado=false;
  try{
   for(const {fila:f,enviados} of validos){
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
     const base={...f,version:resultado.version};
     baseServidor.current[f.id]=base;
     const actual=filasActuales.current.find(x=>x.id===f.id);
     if(actual){
       const editada={...actual,version:resultado.version};
       // Recalcular desde lo confirmado, incluso si se editó durante la llamada.
       borradores.current[f.id]=diferencias(base,editada);
       if(!borradores.current[f.id].length)delete borradores.current[f.id];
       filasActuales.current=filasActuales.current.map(x=>x.id===f.id?editada:x);
       setFilas(filasActuales.current);
       setPendientes(Object.keys(borradores.current).map(Number));
       persistir();
     }
     void enviados;
    }catch(e){
     huboFallo=true;
     if(!primerFallo)primerFallo=(f.nombre||"Colaborador "+f.id)+": "+aviso(e);
     // El servidor puede haber archivado mientras descansaba un borrador local.
     // Reabrir la vista del archivo, recuperar el borrador y conservar su auditoría.
     if(!semanaCerrada&&/semana.*(?:cerrada|finalizada)/i.test(aviso(e))){
       cierreDetectado=true;break;
     }
     // Al detectar una versión nueva, recuperar cambios ajenos sin pisar celdas.
     if(/otra persona|otro dispositivo|otro equipo/i.test(aviso(e))){
       try{
        const p=await rpc<Planilla>("rm_munro_horarios_obtener",{p_semana:semana});
        const remote=p.planillas.find(r=>r.id===f.id),persona=p.personas.find(r=>r.id===f.id);
        if(persona){
         const b={...persona,...(p.semana_cerrada&&remote?{nombre:remote.nombre,modalidad:remote.modalidad,estado:remote.estado||persona.estado,inactivo_desde:remote.inactivo_desde??persona.inactivo_desde}:{}),datos:remote?.datos||{},version:remote?.version||0};
         baseServidor.current[f.id]=b;
         const r=reconciliar(b,borradores.current[f.id]||[]);
         if(r.pendientes.length)borradores.current[f.id]=r.pendientes;else delete borradores.current[f.id];
         filasActuales.current=filasActuales.current.map(x=>x.id===f.id?r.fila:x);
         setFilas(filasActuales.current);setPendientes(Object.keys(borradores.current).map(Number));
         setConflictos(prev=>({...prev,[f.id]:r.conflictos}));persistir();
        }
       }catch{/* El borrador local sigue intacto. */}
     }
     // No bloquear el guardado de los demás colaboradores ante un error individual.
    }
   }
   if(cierreDetectado){
    const p=await cargar();
    if(p?.semana_cerrada){
     setMensaje("Semana archivada automáticamente. Revisá los cambios recuperados en Historial.");
     return;
    }
   }
   if(huboFallo){
    fallosAutomaticos.current+=1;
    const volverAIntentar=fallosAutomaticos.current<3;
    setError(primerFallo+(volverAIntentar?" · Cambios sin guardar. Se reintentará automáticamente.":" · Cambios sin guardar. Presioná Guardar para reintentar."));
   }else if(!primerError&&objetivos.every(f=>revisiones.current[f.id]===revisionesEnviadas[f.id])&&!Object.keys(borradores.current).length){
    fallosAutomaticos.current=0;
    setMensaje(semanaCerrada?"Guardado exitoso · Corrección guardada en el historial.":manual?"Guardado exitoso · Se guardó con éxito.":"Guardado exitoso · Guardado automáticamente.");
   }
  }finally{
   guardadoEnCurso.current=false;
   setGuardando(false);
  }
 },[puedeEditar,semanaCerrada,editando,filas,pendientes,dias,semana,feriados,momento,conflictos,persistir,cargar]);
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
  const volver=()=>{fallosAutomaticos.current=0;intentoAutomatico.current="";setReintento(n=>n+1);if(!planilla)void cargar();};
  window.addEventListener("online",volver);
  return()=>window.removeEventListener("online",volver);
 },[planilla,cargar]);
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
   if(semana>=INICIO_CIERRE_OBLIGATORIO&&pendientesRevision.length){
     setError("Revisá los horarios faltantes o marcá No trabaja antes de finalizar la semana.");return;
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
     revisiones.current=Object.fromEntries(Object.keys(borradores.current).map(id=>[id,1]));intentoAutomatico.current="";setAvisoManual(false);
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
  semanaActual(momento),...(planilla?.cierres||[]),...(planilla?.semanas_pendientes||[]),...registros.map(grupo=>grupo[0].semana)
 ])].filter(inicio=>inicio<=semanaActual(momento)).sort((a,b)=>b.localeCompare(a));
 const fuentesResumen=filas; // Actualizar en pantalla el total apenas se corrigen horarios.
 const filasResumen=fuentesResumen.filter(f=>f.nombre.trim()).map(f=>({
   ...f,resumen:resumenLiquidacion(f.modalidad,f.datos,semana,feriados,momento)
 }));
 const pendientesRevision=filas.flatMap(f=>!f.nombre.trim()?[]:dias.flatMap(fecha=>{
   if(f.estado==="inactivo"&&(!f.inactivo_desde||fecha>=f.inactivo_desde))return [];
   return revisarFranjas(f.datos[fecha]||{}).filter(x=>x.estado!=="ok"&&x.estado!=="completo")
    .map(x=>({id:f.id,nombre:f.nombre,fecha,...x}));
 }));
 const faltantes=[...new Set(pendientesRevision.map(x=>x.nombre))];
 const semanaListaLocal=filas.some(f=>f.nombre.trim()&&f.version>0)&&pendientesRevision.length===0&&!pendientes.length
   &&filas.every(f=>Object.values(f.datos).every(d=>revisarFranjas(d).every(x=>x.estado!=="falta entrada"&&x.estado!=="falta salida")));
 const listasCierre=planilla?.semanas_listas_cierre||[];
 const estadoCierre=estadoSemanaSinCerrar(semana,semanaActual(momento),
   semanaListaLocal?[...listasCierre,semana]:listasCierre.filter(s=>s!==semana));

 const resolverConflicto=(id:number,c:Cambio,usarLocal:boolean)=>{
   if(guardando)return;
   const b=baseServidor.current[id],actual=filasActuales.current.find(f=>f.id===id);
   if(!b||!actual)return;
   const restantes=(borradores.current[id]||[]).filter(x=>claveCambio(x)!==claveCambio(c));
   if(usarLocal)restantes.push({...c,antes:valor(b,c)});
   if(restantes.length)borradores.current[id]=restantes;else delete borradores.current[id];
   const r=reconciliar(b,restantes);
   filasActuales.current=filasActuales.current.map(f=>f.id===id?r.fila:f);
   setFilas(filasActuales.current);setPendientes(Object.keys(borradores.current).map(Number));
   setConflictos(prev=>({...prev,[id]:r.conflictos}));
   revisiones.current[id]=(revisiones.current[id]||0)+1;revisionLocal.current++;
   setError("");persistir();setReintento(n=>n+1);
 };
 const verCambios=async(id:number)=>{
   const solicitud=++historialSolicitud.current;
   setHistorialCambios({id,items:[],cargando:true});
   try{
     const items=await rpc<{fecha:string;autor:string;version:number;antes:SemanaHorarios;despues:SemanaHorarios}[]>("rm_munro_horarios_cambios",{p_persona:id,p_semana:semana});
     if(historialSolicitud.current===solicitud)setHistorialCambios({id,items,cargando:false});
   }catch(e){if(historialSolicitud.current===solicitud){setHistorialCambios(null);setError(aviso(e));}}
 };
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
         d.descanso==="off"?"OFF":d.descanso==="medio_off"?"Medio OFF":d.descanso==="ausente"?"Ausente":"",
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
         :cierrePendiente?estadoCierre:r.pendientes>0?"Pendiente":r.total===null?"Revisar":<strong>{cantidad(modalidad,r.total)}</strong>}</dd></div>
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
       onClick={()=>abrirHorariosDesdeResumen(f.id)}>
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
   if(ocultarResumen)return estadoCierre;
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
   const revision=revisarFranjas(d);
   const ausente=d.descanso==="ausente";
   const etiqueta=cabecera(f)+" · "+fechaCorta(dia);
   return <div className={"mhs-cuatro"+(verificar.errores.length?" mhs-error":"")+
     (marcadoFeriado?" mhs-cuatro--feriado":"")}>
     {!ausente&&(editarPersona(f.id)||Boolean(d.descanso))&&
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
     {CAMPOS.map(([campo,label])=>ausente||franjaSinTrabajoConfirmada(d,campo.startsWith("tm_")?"tm":"tt")
       ?<span key={campo} className="mhs-hora-oculta" data-campo-hora={campo} aria-hidden="true"/>
       :<label key={campo} data-campo-hora={campo}>
       <span>{label}</span>
       <input aria-label={label+" · "+cabecera(f)+" · "+fechaCorta(dia)} type="time" step={60}
         disabled={!editarPersona(f.id)||d.descanso==="off"||
           (d.descanso==="medio_off"&&
             (campo.startsWith("tm_")?conTarde:conMañana))}
         aria-invalid={verificar.campos.includes(campo)}
         value={d[campo]||""} onChange={e=>cambiarDia(f.id,dia,campo,e.target.value)}/>
     </label>)}
     {(editarPersona(f.id)||d.tm_no_trabaja||d.tt_no_trabaja||enRevision)&&d.descanso!=="off"&&!ausente&&!d.vacaciones_dia&&
       <div className="mhs-revision-franjas">
         {(["tm","tt"] as const).map((prefijo,i)=>{
           const campo=prefijo==="tm"?"tm_no_trabaja":"tt_no_trabaja";
           const estado=revision[i].estado;
           const vacio=!(d[(prefijo+"_e") as CampoHora]||d[(prefijo+"_s") as CampoHora]);
           return <div key={prefijo} className={"mhs-franja "+(estado==="ok"||estado==="completo"?"mhs-franja-ok":enRevision?"mhs-franja-pendiente":"")}>
             {enRevision&&<small>{i===0?"Mañana":"Noche"}: {estado==="ok"?"OK":estado}</small>}
             {vacio&&editarPersona(f.id)&&<button type="button" aria-pressed={d[campo]===true}
               aria-label={(i===0?"Mañana":"Noche")+" · No trabaja · "+cabecera(f)+" · "+fechaCorta(dia)}
               onClick={()=>cambiarDia(f.id,dia,campo,d[campo]!==true)}>
               {d[campo]?(i===0?"TM":"TT")+" · ✓ OK":(i===0?"TM":"TT")+" · No trabaja"}</button>}
             {!enRevision&&!editarPersona(f.id)&&franjaSinTrabajoConfirmada(d,prefijo)&&
               <small>{i===0?"Mañana":"Noche"}: No trabaja · ✓ OK</small>}
           </div>;
         })}
       </div>}
     {(editarPersona(f.id)||ausente)&&<div className="mhs-ausencia">
       {editarPersona(f.id)?<button type="button" aria-pressed={ausente}
         aria-label={"Ausente · "+etiqueta} onClick={()=>cambiarAusencia(f,dia)}>{ausente?"✓ Ausente":"Ausente"}</button>:<strong>Ausente</strong>}
       {ausente&&editarPersona(f.id)&&<label>
         <span>Observación (opcional)</span>
         <textarea aria-label={"Observación de ausencia · "+etiqueta} value={d.ausencia_observacion||""} rows={2} maxLength={300}
           onChange={e=>cambiarDia(f.id,dia,"ausencia_observacion",e.target.value)}/>
       </label>}
       {ausente&&puedeEditar&&!editarPersona(f.id)&&d.ausencia_observacion&&<small>Observación: {d.ausencia_observacion}</small>}
     </div>}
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
         disabled={!editarPersona(f.id)||ausente}
         onChange={e=>cambiarDia(f.id,dia,"vacaciones_dia",e.target.checked)}/>Vacaciones</label>}
     {f.modalidad==="hora"&&
       <div className="mhs-horas-dia" aria-label={"Horas del día · "+cabecera(f)+" · "+fechaCorta(dia)}>
         {verificar.errores.length?"Horas del día: revisar":verificar.horas>0
           ?"Horas del día: "+formatoHoras(verificar.horas)+" h"
           :d.descanso==="off"?"Horas del día: "+formatoHoras(minutosOffDia(d))+" h · OFF"
           :ausente?"Horas del día: 0:00 h · Ausente":conHorario?"Horas del día: pendiente":"Horas del día: —"}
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
     {carpetasMensuales&&<button type="button" aria-current={pestana==="mensual"?"page":undefined}
       onClick={()=>{setResumenDetalle(false);setPestana("mensual");}}>Resumen mensual</button>}
   </nav>
   {pestana==="mensual"&&carpetasMensuales&&<MunroMonthlySummary key={accesoMensualId} meses={carpetasMensuales}/>}
   {pestana!=="mensual"&&(!avisoManual||!(pestana==="semana"||resumenDetalle))&&estadoGuardado()}
    {pestana!=="mensual"&&cargando&&<p role="status">Cargando Horarios de Munro…</p>}
   {pestana!=="mensual"&&!cargando&&planilla&&<>
     {(pestana==="semana"||resumenDetalle)&&<div className="mhs-toolbar">
       <div className="mhs-semana">
         {pestana==="semana"&&<button type="button" aria-label="Semana anterior" onClick={()=>seleccionarSemana(sumarDias(semana,-7))}><ChevronLeft size={18}/></button>}
         <span><CalendarDays size={18}/> Semana del {semanaLabel(semana)}</span>
         {pestana==="semana"&&<button type="button" aria-label="Semana siguiente" disabled={semana>=limiteFuturo()}
           onClick={()=>seleccionarSemana(sumarDias(semana,7))}><ChevronRight size={18}/></button>}
       </div>
       {planilla.puede_editar&&<div className="mhs-acciones">
         {pestana==="resumen"&&resumenDetalle&&!semanaCerrada&&<button type="button"
           className="mhs-primario" onClick={()=>abrirHorariosDesdeResumen()}>
           <Pencil size={17}/> Editar horarios
         </button>}
         {(!semanaCerrada||editando)&&<button type="button" className="mhs-primario mhs-guardar"
           disabled={guardando||cerrandoSemana} onClick={()=>void guardar(true)}>
           <CheckCircle2 size={18}/> {guardando?"Guardando…":"Guardar"}
         </button>}
         {pestana==="semana"&&!semanaCerrada&&<button type="button" className="mhs-cierre-semanal" disabled={guardando||cerrandoSemana||pendientes.length>0||(semana>=INICIO_CIERRE_OBLIGATORIO&&pendientesRevision.length>0)||semana>=semanaActual(momento)}
           onClick={()=>void finalizarSemana()}><CheckCircle2 size={18}/> Semana finalizada</button>}
         {pestana==="semana"&&!semanaCerrada&&semana>=semanaActual(momento)&&
           <small className="mhs-ayuda">La semana está vigente. El cierre se habilita el lunes {fechaCorta(sumarDias(semana,7))}.</small>}
         {semanaCerrada&&<span className="mhs-cerrada-chip"><CheckCircle2 size={17}/> Semana finalizada · correcciones auditadas</span>}
          
       </div>}
       {avisoManual&&estadoGuardado(true)}
     </div>}
     {cierrePendiente&&pestana==="semana"&&<p className="mhs-alerta" role="status"><strong>{estadoCierre}</strong> · El cierre se realiza automáticamente al terminar la semana y completar sus turnos.</p>}
     {enRevision&&(pestana==="semana"||resumenDetalle)&&<p className="mhs-alerta" role="status">
       Revisión semanal desde el domingo a las 19:30 (hora argentina).
       {faltantes.length>0?" Pendientes: "+faltantes.join(", ")+".":" Todos los turnos están revisados."}
     </p>}
     {enRevision&&!semanaCerrada&&pestana==="semana"&&<section className="mhs-revision-panel" aria-label="Revisión de turnos">
       <strong>{pendientesRevision.length?pendientesRevision.length+" franjas pendientes":"✓ Todos los horarios revisados"}</strong>
       <p>El turno noche del domingo puede estar en curso. Cargá su salida cuando termine. Marcá No trabaja si la franja vacía es correcta.</p>
       {pendientesRevision.length>0&&<button type="button" onClick={()=>setFiltroPendientes(v=>!v)}>{filtroPendientes?"Ocultar detalle":"Ver faltantes por colaborador"}</button>}
       {filtroPendientes&&<ul>{pendientesRevision.map(x=><li key={x.id+x.fecha+x.turno}><button type="button" onClick={()=>{setDiaSeleccionado(dias.indexOf(x.fecha));setPersonaMovilAbierta(x.id);document.getElementById("mhs-celda-"+x.id+"-"+x.fecha)?.scrollIntoView({block:"center"});}}>{x.nombre} · {fechaCorta(x.fecha)} · {x.turno}: {x.estado}</button></li>)}</ul>}
     </section>}
     {Object.entries(conflictos).filter(([,cs])=>cs.length).map(([id,cs])=><section key={id} className="mhs-revision-panel" role="alert">
       <strong>{filas.find(f=>f.id===Number(id))?.nombre} · cambios en otro equipo</strong>
       {cs.map(c=><div className="mhs-conflicto" key={claveCambio(c)}>
         <span>{c.dia?fechaCorta(c.dia)+" · ":""}{c.campo}: servidor {String(filas.find(f=>f.id===Number(id)) ? valor(filas.find(f=>f.id===Number(id))!,c)??"vacío" : "vacío")} · borrador {String(c.despues??"vacío")}</span>
         <button type="button" disabled={guardando} onClick={()=>resolverConflicto(Number(id),c,false)}>Conservar servidor</button>
         <button type="button" disabled={guardando} onClick={()=>resolverConflicto(Number(id),c,true)}>Usar mi cambio</button>
       </div>)}
     </section>)}
     {historialCambios&&<section className="mhs-revision-panel" aria-label="Historial de cambios">
       <strong>Historial de cambios · {filas.find(f=>f.id===historialCambios.id)?.nombre}</strong>
       <button type="button" onClick={()=>{historialSolicitud.current++;setHistorialCambios(null);}}>Cerrar</button>
       {historialCambios.cargando?<p>Cargando…</p>:historialCambios.items.length===0?<p>Sin cambios registrados.</p>:historialCambios.items.map((a,i)=>{
         const f=filas.find(x=>x.id===historialCambios.id);
         if(!f)return null;
         const cambios=diferencias({...f,datos:a.antes},{...f,datos:a.despues}).filter(c=>c.dia&&["tm_e","tm_s","tt_e","tt_s","tm_no_trabaja","tt_no_trabaja"].includes(c.campo));
         if(!cambios.length)return null;
         return <div key={a.fecha+i} className="mhs-auditoria"><b>{new Date(a.fecha).toLocaleString("es-AR",{timeZone:"America/Argentina/Buenos_Aires"})} · {a.autor}</b>
           {cambios.map(c=><div key={claveCambio(c)} className="mhs-conflicto"><span>{fechaCorta(c.dia)} · {c.campo}: {String(c.antes??"vacío")} → {String(c.despues??"vacío")}</span>
             {c.antes!==null&&c.antes!==""&&editarPersona(f.id)&&<button type="button" disabled={guardando} onClick={()=>{if(window.confirm("¿Recuperar únicamente este dato anterior?"))cambiarDia(f.id,c.dia,c.campo,c.antes as string|boolean);}}>Recuperar</button>}</div>)}
         </div>;
       })}
     </section>}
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
             return <tr key={f.id} data-mhs-persona={f.id} className={f.estado==="inactivo"?"mhs-inactivo":""}>
               <th scope="row"><div className="mhs-matriz-colaborador"><div className="mhs-colaborador">
                 <span className="mhs-modalidad">{f.modalidad==="turno"?"Por turno":"Por hora"}</span>
                 {editarPersona(f.id)&&!semanaCerrada?<input type="text" maxLength={80} placeholder={"Nombre · "+cabecera(f)}
                   value={f.nombre} onChange={e=>cambiar(f.id,prev=>({...prev,nombre:e.target.value}))}
                   aria-label={"Nombre del colaborador "+f.id}/>:<strong>{cabecera(f)}</strong>}
                 <span className="mhs-total-nombre">{resumenCorto(f,r)}</span>
                 {r.pendientes>0&&<small className="mhs-pendientes">{r.pendientes} horarios pendientes</small>}
                 {estadoBotones(f)}
                 {controlesPersona(f)}
                 {puedeEditar&&<button type="button" className="mhs-historial-cambios" onClick={()=>void verCambios(f.id)}>Historial de cambios</button>}
               </div>
                 <div className="mhs-matriz-etiquetas" aria-hidden="true">
                   {CAMPOS.map(([campo,label])=><span key={campo}>{label}</span>)}
                 </div>
               </div></th>
               {dias.map(dia=><td key={dia} id={"mhs-celda-"+f.id+"-"+dia} className={feriadoDelDia(f,dia)?"mhs-celda-feriado":undefined}>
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
         return <article data-mhs-persona={f.id} className={"mhs-card"+(abierta?" mhs-card--abierta":" mhs-card--cerrada")+
           (marcadoFeriado?" mhs-card--feriado":"")} key={f.id}>
           <header>
             <div className="mhs-card-identidad">
               <h3>{cabecera(f)}</h3>
               <div className="mhs-card-etiquetas"><span className="mhs-modalidad">{f.modalidad==="hora"?"Por hora":"Por turno"}</span>
                 <span className={"mhs-card-estado mhs-card-estado--"+f.estado}>{f.estado==="activo"?"Activo":f.estado==="refuerzo"?"Refuerzo":"Inactivo"}</span>
               </div>
               {marcadoFeriado&&<span className="mhs-card-feriado">FERIADO · {fechaCorta(dia)}</span>}
               {!abierta&&<small className="mhs-card-turnos">{d.descanso==="ausente"?"Ausente":turnos||"Sin horario en el día seleccionado"}</small>}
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
                 {puedeEditar&&<button type="button" className="mhs-historial-cambios" onClick={()=>void verCambios(f.id)}>Historial de cambios</button>}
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
          <span>Semana del {semanaLabel(inicio)}
            {semanaPendiente(inicio,planilla.cierres)&&<small className="mhs-semana-pendiente">{inicio===semana?estadoCierre:estadoSemanaSinCerrar(inicio,semanaActual(momento),listasCierre)}</small>}
          </span>
          <ChevronRight size={19} aria-hidden="true"/>
        </button>)}
       </div>
       {puedeEditar&&<MunroEmployeeLinks personas={filas} />}
     </section>}
     {pestana==="resumen"&&resumenDetalle&&<div className="mhs-resumen">
       <button type="button" className="mhs-volver-semanas" onClick={()=>setResumenDetalle(false)}>
         <ChevronLeft size={18}/> Volver a semanas
       </button>
       {cierrePendiente&&<p className="mhs-alerta" role="status"><strong>{estadoCierre}</strong> · El resumen definitivo estará disponible tras el cierre automático.</p>}
       {!ocultarResumen&&<>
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
           {puedeEditar&&!semanaCerrada&&<div className="mhs-control-persona">
             <button type="button" className="mhs-persona-ir-horarios"
               aria-label={"Editar horarios de "+f.nombre} onClick={()=>abrirHorariosDesdeResumen(f.id)}>
               <Pencil size={15}/> Editar horarios
             </button>
           </div>}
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
       </>}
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
