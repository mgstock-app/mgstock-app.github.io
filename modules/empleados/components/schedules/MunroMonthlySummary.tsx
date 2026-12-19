"use client";

import {useEffect,useMemo,useState} from "react";
import {ChevronLeft,ChevronRight,Folder} from "lucide-react";
import {rpc} from "@/features/access/api";
import {formatoHoras,fechaCorta} from "@/features/schedules/munro-model";
import {calcularResumenMensual,type DatosMensuales} from "@/features/schedules/munro-monthly";
import type {HojaArchivada} from "@/utils/schedule-history";
import {Grid} from "./ScheduleArchiveTable";
import archiveStyles from "./ScheduleHistory.module.css";
import "./munro-monthly.css";

const fechaMes=new Intl.DateTimeFormat("es-AR",{month:"long",year:"numeric",timeZone:"UTC"});
const nombreMes=(mes:string)=>fechaMes.format(new Date(mes+"T12:00:00Z"));
const duracion=(min:number)=>formatoHoras(min)+" h";
const cantidadTurnos=(n:number)=>n+(n===1?" turno":" turnos");

function PlanillaAnterior(){
 const [hoja,setHoja]=useState<HojaArchivada|null|undefined>(undefined);
 const [error,setError]=useState(false);
 const [intento,setIntento]=useState(0);
 useEffect(()=>{
  let activo=true;
  void rpc<HojaArchivada|null>("rm_munro_mensual_planilla_anterior").then(r=>{
   if(activo)setHoja(r);
  },()=>{if(activo)setError(true);});
  return()=>{activo=false;};
 },[intento]);
 if(error)return <p role="alert">No se pudo abrir la planilla archivada.{" "}
  <button type="button" onClick={()=>{setError(false);setIntento(x=>x+1);}}>Reintentar</button></p>;
 if(hoja===undefined)return <p role="status">Cargando la planilla archivada…</p>;
 if(hoja===null)return <p>No se encontró una copia visible de esta planilla en el historial.</p>;
 return <div role="region" aria-label="Planilla archivada del 2 al 8 de noviembre"
   className={`${archiveStyles.tabla} ${archiveStyles.semanaScrollable}`}>
  <Grid hoja={hoja} nombre="Semana del 2 al 8 de noviembre de 2026"/>
 </div>;
}

export function MunroMonthlySummary({meses}:{meses:string[]}){
 const [mes,setMes]=useState<string|null>(null);
 const [persona,setPersona]=useState<number|null>(null);
 const [verPlanilla,setVerPlanilla]=useState(false);
 const [datos,setDatos]=useState<DatosMensuales|null>(null);
 const [error,setError]=useState("");
 const [intento,setIntento]=useState(0);
 useEffect(()=>{
  if(!mes)return;
  let activo=true;
  void rpc<DatosMensuales>("rm_munro_resumen_mensual",{p_mes:mes}).then(r=>{
   if(activo)setDatos(r);
  },()=>{
   if(activo)setError("No se pudo cargar este mes. Probá de nuevo o volvé a ingresar.");
  });
  return()=>{activo=false;};
 },[mes,intento]);
 const resumen=useMemo(()=>datos?.mes===mes?calcularResumenMensual(datos):[],[datos,mes]);
 const seleccionado=resumen.find(r=>r.id===persona);
 const porTurno=seleccionado?.modalidad==="turno";
 const cantidad=porTurno?cantidadTurnos:duracion;
 const abrir=(periodo:string|null)=>{setDatos(null);setError("");setPersona(null);setVerPlanilla(false);setMes(periodo);};
 return <section className="mhs-mensual" aria-label="Resumen mensual privado">
  <header><h2>Resumen mensual</h2><small>Privado · Staff Munro · solo horarios guardados</small></header>
  {!mes&&<div className="mhs-lista-semanas" aria-label="Carpetas por mes">
   {meses.map(m=><button key={m} type="button" className="mhs-semana-item" onClick={()=>abrir(m)}>
    <Folder size={18} aria-hidden="true"/><span>{nombreMes(m)}</span><ChevronRight size={18} aria-hidden="true"/>
   </button>)}
  </div>}
  {mes&&<>
   <button type="button" className="mhs-volver-semanas" onClick={()=>seleccionado?setPersona(null):abrir(null)}>
    <ChevronLeft size={18} aria-hidden="true"/>{seleccionado?"Volver a colaboradores":"Volver a meses"}
   </button>
   <h3>{nombreMes(mes)}</h3>
   {mes==="2026-11-01"&&!seleccionado&&<section aria-label="Historial anterior de noviembre">
    <p>El total mensual de noviembre no incluye esta planilla anterior.</p>
    <button type="button" className="mhs-semana-item" aria-expanded={verPlanilla} onClick={()=>setVerPlanilla(v=>!v)}>
     <Folder size={18} aria-hidden="true"/><span>{verPlanilla?"Ocultar planilla":"Ver planilla"} del 2 al 8 de noviembre</span>
    </button>
    {verPlanilla&&<PlanillaAnterior/>}
   </section>}
   {error?<div role="alert"><p>{error}</p><button type="button" onClick={()=>{setError("");setIntento(i=>i+1);}}>Reintentar</button></div>
    :datos?.mes!==mes?<p role="status">Cargando horarios del mes…</p>
    :!seleccionado?<div className="mhs-lista-semanas" aria-label="Carpetas por colaborador">
      {resumen.length===0&&<p>No hay planillas nativas guardadas para este mes.</p>}
      {resumen.map(r=><button type="button" key={r.id} className="mhs-semana-item" onClick={()=>setPersona(r.id)}>
       <Folder size={18} aria-hidden="true"/><span>{r.nombre}</span><ChevronRight size={18} aria-hidden="true"/>
      </button>)}
    </div>:<article className="mhs-mensual-ficha">
     <h4>{seleccionado.nombre}</h4>
     {seleccionado.total===null?<p className="mhs-alerta" role="status">Este mes tiene semanas por horas y por turnos. Revisá el detalle: no se suman unidades distintas.</p>:<>
     <dl className="mhs-mensual-totales">
      <div><dt>{porTurno?"Turnos trabajados en el mes":"Horas trabajadas mensual"}</dt><dd>{cantidad(porTurno?seleccionado.turnos:seleccionado.horas)}</dd></div>
      <div><dt>OFF mensual (fijo)</dt><dd>{cantidad(seleccionado.off)}</dd></div>
      <div><dt>Feriados (adicional)</dt><dd>{cantidad(seleccionado.adicionalFeriado)}</dd></div>
      <div><dt>{porTurno?"Total turnos":"Total horas"}</dt><dd>{cantidad(seleccionado.total)}</dd></div>
     </dl>
     <p>{porTurno?"Los turnos trabajados incluyen los feriados trabajados.":"Las horas trabajadas incluyen los feriados trabajados."} La fila Feriados agrega el adicional una sola vez.</p>
     </>}
     {(seleccionado.pendientes>0||seleccionado.sinPlanilla>0)&&<p className="mhs-alerta">
      <strong>Total parcial.</strong> {seleccionado.pendientes>0&&`Días para revisar: ${seleccionado.pendientes}. `}
      {seleccionado.sinPlanilla>0&&`Semanas sin planilla de este colaborador: ${seleccionado.sinPlanilla}.`}
     </p>}
     <ul className="mhs-mensual-dias" aria-label="Detalle por fecha trabajada">
      {seleccionado.dias.map(d=>{const porDia=d.modalidad==="turno",formato=porDia?cantidadTurnos:duracion,trabajado=porDia?d.turnos:d.horas;return <li key={d.fecha}>
       <time dateTime={d.fecha}>{fechaCorta(d.fecha)}</time>
       <span>{d.estado}</span>
       <span>{trabajado>0?formato(trabajado):d.revisar?"Por completar":"—"}{d.adicional>0&&` + ${formato(d.adicional)}`}</span>
      </li>;})}
     </ul>
    </article>}
  </>}
 </section>;
}
