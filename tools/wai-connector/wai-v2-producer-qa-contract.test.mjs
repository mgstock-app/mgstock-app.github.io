import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
const S='gestlok_chat_private',id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),token='a'.repeat(64),hash=c=>c.repeat(64);
const file=n=>readFile(new URL(n,import.meta.url),'utf8');
test('synthetic inbound -> direct local link -> dedup queue -> owner-only claim, manual buttons and consent',async()=>{
 const db=new PGlite();
 try{
  await db.exec('create schema '+S+'; create role anon; create role authenticated;');
  for(const t of ['wai_piloto_entorno','wai_piloto_consumo','wai_respaldo_control'])await db.exec('create table '+S+'.'+t+'(id boolean primary key,habilitado boolean); insert into '+S+'.'+t+' values(true,false);');
  await db.exec('create table '+S+'.wai_piloto_ambito_v2(id boolean primary key,hasta timestamptz); insert into '+S+'.wai_piloto_ambito_v2 values(true,null);');
  for(const f of ['wai-v2-relevo-contract.sql','wai-v2-comercial-contract.sql','wai-v2-producer-qa-contract.sql'])await db.exec(await file('./'+f));
  const q=async (s,p=[])=> (await db.query(s,p)).rows;
  const val=async(s,p=[])=> (await q(s,p))[0].v;
  await q('select '+S+".wai_v2_comercial_config_global(true,clock_timestamp()+interval '1 hour')");
  let scope;
  for(const n of [10,20]){
   const tester='12025559'+String(n).padStart(3,'0'),num='12025550'+String(n).padStart(3,'0');
   await q('insert into '+S+'.wai_v2_relevo_lineas values($1,$2,true)',[id(n),id(n+1)]);
   await q('insert into '+S+".wai_v2_relevo_equipos values($1,$2,'central',encode(sha256(convert_to($3,'UTF8')),'hex'),true,true)",[id(n),id(n+2),token]);
   await q('select '+S+".wai_v2_comercial_config_local($1,$2,$3,true,clock_timestamp()+interval '1 hour')",[id(n),id(n+1),num]);
   await q('insert into '+S+'.wai_v2_policy_qa_local values($1,$2,true,$3,$4,$5,$6)',[id(n),tester,'Hola https://web'+n+'.example.com','Pedido https://pedido'+n+'.example.com','Retira '+n,'Publicidad '+n]);
   await q('insert into '+S+'.wai_v2_policy_qa_contacto(sucursal_id) values($1)',[id(n)]);
   await q('insert into '+S+'.wai_v2_policy_qa_manual values($1,$2)',[id(n),id(n+9)]);
   const req={sucursal:id(n),linea:id(n+1),equipo:id(n+2),instancia:id(n+3),token,accion:'solicitar',generacion:null};
   const c=(x)=>val('select '+S+'.wai_v2_comercial_control_lote($1::jsonb) v',[JSON.stringify([x])]);
   const r=await c(req);const g=r[id(n)].generacion;
   await c({...req,accion:'renovar',generacion:g,ping_ok:true,numero:num});
   if(n===10)scope=[id(n),id(n+1),id(n+2),id(n+3),g,token];
  }
  const inbound=(event,text='Hola y el pedido',contact='12025559010',date="clock_timestamp()")=>val('select '+S+'.wai_v2_producer_qa_recibir($1,$2,$3,$4,$5,$6,$7,$8,$9,'+date+') v',[...scope,hash(event),contact,text]);
  const op=(name,data)=>val('select '+S+'.wai_v2_producer_qa_operacion($1,$2,$3,$4,$5,$6,$7,$8::jsonb) v',[...scope,name,JSON.stringify(data)]);
  const manual=(actor,event,tipo)=>val('select '+S+'.wai_v2_producer_qa_manual($1,$2,$3,$4,$5) v',[id(10),actor,hash(event),'12025559010',tipo]);
  assert.equal(await inbound('1','Hola','12025559020'),null);
  assert.equal(await inbound('2','Hola','12025559010',"clock_timestamp()-interval '3 minutes'"),null);
  assert.equal((await inbound('3')).tipo,'pedido');
  assert.equal((await inbound('3')).estado,'duplicado');
  const job=await op('tomar',{peticion:id(99)});assert.equal(job.estado,'reservado');assert.equal(job.texto,'Pedido https://pedido10.example.com');
  assert.equal((await op('resultado',{trabajo_id:job.trabajo_id,reserva:job.reserva,estado:'enviado'})).estado,'registrado');
  assert.equal((await inbound('4','Hola')).tipo,'enlace_web');assert.equal((await inbound('5','Hola')).estado,'sin_respuesta');
  assert.equal((await inbound('6','no me deja hacer un pedido')).estado,'humano');
  assert.equal((await inbound('7','pedido')).estado,'humano');
  assert.equal(await manual(id(29),'8','aviso_retira'),null);
  assert.equal((await manual(id(19),'8','aviso_retira')).estado,'encolado');
  assert.equal((await manual(id(19),'8','aviso_retira')).estado,'duplicado');
  assert.equal(await manual(id(19),'9','publicidad'),null);
  await q('update '+S+'.wai_v2_policy_qa_contacto set consentimiento_publicidad=true where sucursal_id=$1',[id(10)]);
  assert.equal((await manual(id(19),'9','publicidad')).estado,'encolado');
  await q('update '+S+'.wai_v2_policy_qa_contacto set excluido=true where sucursal_id=$1',[id(10)]);
  assert.equal(await manual(id(19),'a','aviso_retira'),null);
  assert.equal((await inbound('a','pedido')).estado,'excluido');
  assert.equal((await op('tomar',{peticion:id(100)})).estado,'sin_trabajo');
  assert.equal(Number(await val('select count(*) v from '+S+".wai_v2_comercial_trabajos where sucursal_id=$1 and estado='pendiente'",[id(10)])),0);
  assert.equal(Number(await val('select count(*) v from '+S+'.wai_v2_comercial_trabajos where sucursal_id=$1',[id(20)])),0);
 }finally{await db.close();}
});
