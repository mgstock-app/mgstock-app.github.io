import {diasSemana,evaluarDia,revisarFranjas,type DiaHorarios} from "./munro-model";
export const OFF_MENSUAL_MINUTOS=18*60;
export type FilaMensual={id:number;nombre:string;semana:string;cerrada:boolean;inactivo_desde:string|null;dias:Record<string,DiaHorarios>;feriados:string[];feriados_habilitados:boolean|null};
export type DatosMensuales={mes:string;hoy:string;filas:FilaMensual[]};

type DiaMensual={fecha:string;horas:number;adicional:number;estado:string;revisar:boolean};
type ResumenMensual={id:number;nombre:string;dias:DiaMensual[];horas:number;adicionalFeriado:number;off:number;total:number;pendientes:number;sinPlanilla:number};

export function calcularResumenMensual({mes,hoy,filas}:DatosMensuales):ResumenMensual[]{
 const grupos=new Map<number,{nombre:string;ultima:string;dias:Map<string,DiaMensual>;semanas:Set<string>}>();
 const prefijo=mes.slice(0,7);
 const semanasDelMes=new Set<string>();
 for(const f of filas){
  let p=grupos.get(f.id);
  if(!p){p={nombre:f.nombre,ultima:f.semana,dias:new Map(),semanas:new Set()};grupos.set(f.id,p);}
  if(f.semana>=p.ultima){p.nombre=f.nombre;p.ultima=f.semana;}
  const fechas=diasSemana(f.semana).filter(x=>x.slice(0,7)===prefijo&&x<=hoy);
  if(fechas.length>0){semanasDelMes.add(f.semana);p.semanas.add(f.semana);}
  for(const fecha of fechas){
   if(f.inactivo_desde&&fecha>=f.inactivo_desde&&!f.dias[fecha])continue;
   const d=f.dias[fecha]||{};
   const {horas,errores}=evaluarDia(d,true);
   const pendiente=errores.length>0||revisarFranjas(d).some(t=>t.estado!=="ok"&&t.estado!=="completo");
   const feriado=f.feriados_habilitados===false?false:f.feriados_habilitados===true
    ?d.feriado===true:d.feriado===true||(d.feriado!==false&&f.feriados.includes(fecha));
   const adicional=feriado?horas:0;
   const estado=pendiente?"Pendiente":adicional>0?"Feriado trabajado":horas>0?"Trabajado":d.vacaciones_dia?"Vacaciones":d.descanso==="off"?"OFF":"No trabaja";
   p.dias.set(fecha,{fecha,horas,adicional,estado,revisar:pendiente});
  }
 }
 return [...grupos.entries()].map(([id,p])=>{
  const dias=[...p.dias.values()].sort((a,b)=>a.fecha.localeCompare(b.fecha));
  const horas=dias.reduce((t,d)=>t+d.horas,0);
  const adicionalFeriado=dias.reduce((t,d)=>t+d.adicional,0);
  const pendientes=dias.filter(d=>d.revisar).length;
  return {id,nombre:p.nombre,dias,horas,adicionalFeriado,off:OFF_MENSUAL_MINUTOS,total:horas+OFF_MENSUAL_MINUTOS+adicionalFeriado,pendientes,
   sinPlanilla:[...semanasDelMes].filter(s=>!p.semanas.has(s)).length};
 }).sort((a,b)=>a.nombre.localeCompare(b.nombre,"es-AR")||a.id-b.id);
}
