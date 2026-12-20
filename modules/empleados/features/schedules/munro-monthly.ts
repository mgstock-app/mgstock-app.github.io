import {diasSemana,evaluarDia,revisarFranjas,INICIO_CIERRE_OBLIGATORIO,type DiaHorarios,type Modalidad} from "./munro-model";
export const OFF_MENSUAL_MINUTOS=18*60;
export const OFF_MENSUAL_TURNOS=4;
export type FilaMensual={id:number;nombre:string;modalidad?:Modalidad;semana:string;cerrada:boolean;inactivo_desde:string|null;dias:Record<string,DiaHorarios>;feriados:string[];feriados_habilitados:boolean|null};
export type DatosMensuales={mes:string;hoy:string;filas:FilaMensual[]};

type DiaMensual={fecha:string;modalidad:Modalidad;horas:number;turnos:number;adicional:number;estado:string;revisar:boolean};
type ResumenMensual={id:number;nombre:string;dias:DiaMensual[];modalidad:Modalidad|"mixta";horas:number;turnos:number;adicionalFeriado:number;off:number;total:number|null;pendientes:number;sinPlanilla:number};

export function calcularResumenMensual({mes,hoy,filas}:DatosMensuales):ResumenMensual[]{
 const grupos=new Map<number,{nombre:string;ultima:string;dias:Map<string,DiaMensual>;semanas:Set<string>;modalidades:Set<Modalidad>}>();
 const prefijo=mes.slice(0,7);
 const semanasDelMes=new Set<string>();
 for(const f of filas){
  let p=grupos.get(f.id);
  if(!p){p={nombre:f.nombre,ultima:f.semana,dias:new Map(),semanas:new Set(),modalidades:new Set()};grupos.set(f.id,p);}
  if(f.semana>=p.ultima){p.nombre=f.nombre;p.ultima=f.semana;}
  const fechas=diasSemana(f.semana).filter(x=>x.slice(0,7)===prefijo&&x<=hoy);
  if(fechas.length>0){semanasDelMes.add(f.semana);p.semanas.add(f.semana);}
  const modalidad:Modalidad=f.modalidad==="turno"?"turno":"hora";
  for(const fecha of fechas){
   if(f.inactivo_desde&&fecha>=f.inactivo_desde&&!f.dias[fecha])continue;
   p.modalidades.add(modalidad);
   const d=f.dias[fecha]||{};
   const {horas,turnos,errores}=evaluarDia(d,true);
   const franjas=revisarFranjas(d);
   // Las planillas históricas no exigían OK para los turnos vacíos. No pedir
   // confirmaciones retroactivas ni inventar trabajo; los horarios inválidos
   // o incompletos siempre se revisan, incluso si la semana está cerrada.
   const exigeOK=f.semana>=INICIO_CIERRE_OBLIGATORIO;
   const sinConfirmar=franjas.some(t=>t.estado==="sin cargar");
   const pendiente=errores.length>0||(exigeOK&&sinConfirmar);
   const feriado=f.feriados_habilitados===false?false:f.feriados_habilitados===true
    ?d.feriado===true:d.feriado===true||(d.feriado!==false&&f.feriados.includes(fecha));
   const adicional=feriado?(modalidad==="turno"?turnos:horas):0;
   const estado=pendiente?"Pendiente":adicional>0?"Feriado trabajado":d.descanso==="ausente"?"Ausente":d.vacaciones_dia?"Vacaciones":d.descanso==="off"?"OFF":d.descanso==="medio_off"&&turnos>0?"Medio OFF":turnos>0?"Trabajado":sinConfirmar?"Sin turno registrado":"No trabaja";
   p.dias.set(fecha,{fecha,modalidad,horas,turnos,adicional,estado,revisar:pendiente});
  }
 }
 return [...grupos.entries()].map(([id,p]):ResumenMensual=>{
  const dias=[...p.dias.values()].sort((a,b)=>a.fecha.localeCompare(b.fecha));
  const horas=dias.reduce((t,d)=>t+d.horas,0);
  const turnos=dias.reduce((t,d)=>t+d.turnos,0);
  const modalidad=p.modalidades.size>1?"mixta":p.modalidades.has("turno")?"turno":"hora";
  const adicionalFeriado=modalidad==="mixta"?0:dias.reduce((t,d)=>t+d.adicional,0);
  const off=modalidad==="mixta"?0:modalidad==="turno"?OFF_MENSUAL_TURNOS:OFF_MENSUAL_MINUTOS;
  const total=modalidad==="mixta"?null:(modalidad==="turno"?turnos:horas)+off+adicionalFeriado;
  const pendientes=dias.filter(d=>d.revisar).length;
  return {id,nombre:p.nombre,dias,modalidad,horas,turnos,adicionalFeriado,off,total,pendientes,
   sinPlanilla:[...semanasDelMes].filter(s=>!p.semanas.has(s)).length};
 }).sort((a,b)=>a.nombre.localeCompare(b.nombre,"es-AR")||a.id-b.id);
}
