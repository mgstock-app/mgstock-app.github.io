// Borrador por cuenta, colaborador y semana: solo las celdas editadas.
// Los cambios de otros equipos no se sobrescriben: comparar valor original y nuevo.
import { evaluarDia, type Persona, type SemanaHorarios, type DiaHorarios } from "./munro-model";
export type FilaHorario=Persona & {datos:SemanaHorarios;version:number};
export type Valor=string|boolean|null;
export type Cambio={dia:string;campo:string;antes:Valor;despues:Valor};
export type Borradores=Record<number,Cambio[]>;
const igual=(a:unknown,b:unknown)=>(a??null)===(b??null);
export function valor(f:FilaHorario,c:Cambio):Valor {
 const v=c.dia?(f.datos[c.dia] as Record<string,unknown>|undefined)?.[c.campo]:(f as unknown as Record<string,unknown>)[c.campo];
 return typeof v==="string"||typeof v==="boolean"?v:null;
}
export function aplicar(f:FilaHorario,c:Cambio):FilaHorario{
 if(!c.dia)return {...f,[c.campo]:c.despues};
 const d={...f.datos[c.dia]} as Record<string,unknown>;
 if(c.despues===null)delete d[c.campo];else d[c.campo]=c.despues;
 return {...f,datos:{...f.datos,[c.dia]:d as DiaHorarios}};
}
export function diferencias(antes:FilaHorario,despues:FilaHorario):Cambio[]{
 const cambios:Cambio[]=[];
 const anotar=(dia:string,campo:string)=>{
  const c:Cambio={dia,campo,antes:null,despues:null};
  c.antes=valor(antes,c);c.despues=valor(despues,c);
  if(!igual(c.antes,c.despues))cambios.push(c);
 };
 for(const campo of ["nombre","estado","inactivo_desde"])anotar("",campo);
 for(const dia of new Set([...Object.keys(antes.datos),...Object.keys(despues.datos)]))
  for(const campo of new Set([...Object.keys(antes.datos[dia]||{}),...Object.keys(despues.datos[dia]||{})]))anotar(dia,campo);
 return cambios;
}
export const claveCambio=(c:Cambio)=>c.dia+"|"+c.campo;
export function acumular(prev:Cambio[],nuevos:Cambio[]):Cambio[]{
 const map=new Map(prev.map(c=>[claveCambio(c),c]));
 for(const c of nuevos){
  const old=map.get(claveCambio(c));const next={...c,antes:old?old.antes:c.antes};
  if(igual(next.antes,next.despues))map.delete(claveCambio(c));else map.set(claveCambio(c),next);
 }
 return [...map.values()];
}
export function reconciliar(servidor:FilaHorario,cambios:Cambio[]){
 let fila=servidor;const pendientes:Cambio[]=[],conflictos:Cambio[]=[];
 for(const c of cambios){
  const actual=valor(servidor,c);
  if(igual(actual,c.despues))continue;
  pendientes.push(c);
  if(!igual(actual,c.antes)){conflictos.push(c);continue;}
  fila=aplicar(fila,c);
 }
 return {fila,pendientes,conflictos};
}
// Los días inválidos no bloquean los otros días. Una entrada o salida aislada
// válida se guarda inmediatamente, incluso durante la revisión del domingo.
export function prepararGuardado(base:FilaHorario,cambios:Cambio[],validar:(f:FilaHorario)=>boolean){
 let candidato=base;const enviados:Cambio[]=[];
 const grupos=new Map<string,Cambio[]>();
 for(const c of cambios){
  // Cambios semanales/estado se prueban juntos para preservar sus invariantes.
  const k=c.dia&&["tm_e","tm_s","tt_e","tt_s","tm_no_trabaja","tt_no_trabaja"].includes(c.campo)?c.dia:"ajustes";
  grupos.set(k,[...(grupos.get(k)||[]),c]);
 }
 const intentar=(cs:Cambio[])=>{
  const nuevo=cs.reduce(aplicar,candidato);
  if(!validar(nuevo))return false;
  candidato=nuevo;enviados.push(...cs);return true;
 };
 // Si la versión completa es válida, enviar en una llamada.
 if(intentar(cambios))return {candidato,enviados};
 for(const cs of grupos.values()){
  if(intentar(cs))continue;
  if(cs[0].dia&&cs.every(c=>["tm_e","tm_s","tt_e","tt_s","tm_no_trabaja","tt_no_trabaja"].includes(c.campo)))
   for(const prefijo of ["tm_","tt_"]){
    const turno=cs.filter(c=>c.campo.startsWith(prefijo));
    if(turno.length&&evaluarDia(turno.reduce(aplicar,candidato).datos[cs[0].dia],false).errores.length===0)intentar(turno);
   }
 }
 return {candidato,enviados};
}
export function leerBorradores(clave:string):Borradores {
 try {
  const x=JSON.parse(localStorage.getItem(clave)||"{}");
  if(!x||typeof x!=="object"||Array.isArray(x))return {};
  const r:Borradores={};
  for(const [id,lista] of Object.entries(x)){
   if(!/^[1-9][0-9]*$/.test(id)||!Array.isArray(lista))continue;
   const validos=lista.filter((c):c is Cambio=>Boolean(c&&typeof c==="object"&&typeof c.dia==="string"&&typeof c.campo==="string"&&
    (c.dia?(/^\d{4}-\d{2}-\d{2}$/.test(c.dia)&&["tm_e","tm_s","tt_e","tt_s","tm_no_trabaja","tt_no_trabaja","feriado","vacaciones_dia","feriados_habilitados","vacaciones_habilitadas","inactivo_desde","off","vacaciones","observaciones","descanso"].includes(c.campo)):["nombre","estado","inactivo_desde"].includes(c.campo))&&
    [c.antes,c.despues].every(v=>v===null||typeof v==="boolean"||typeof v==="string")));
   if(validos.length)r[Number(id)]=validos;
  }
  return r;
 }catch{return {};}
}
export function escribirBorradores(clave:string,b:Borradores):boolean{
 try{if(Object.keys(b).length)localStorage.setItem(clave,JSON.stringify(b));else localStorage.removeItem(clave);return true;}catch{return false;}
}
