import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
const S='gestlok_chat_private',id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),token='a'.repeat(64);
const file=n=>readFile(new URL(n,import.meta.url),'utf8');
test('separate one-off pairing authorizes only exact test device, no QR storage or automatic business activation',async()=>{
 const db=new PGlite();
 try{
  await db.exec('create schema '+S+';create role anon;create role authenticated;create role service_role;');
  for(const t of ['wai_piloto_entorno','wai_piloto_consumo','wai_respaldo_control'])await db.exec('create table '+S+'.'+t+'(id boolean primary key,habilitado boolean); insert into '+S+'.'+t+' values(true,false);');
  await db.exec('create table '+S+'.wai_piloto_ambito_v2(id boolean primary key,hasta timestamptz); insert into '+S+'.wai_piloto_ambito_v2 values(true,null);');
  for(const f of ['wai-v2-relevo-contract.sql','wai-v2-comercial-contract.sql','wai-v2-device-lifecycle-contract.sql','wai-v2-central-registry-contract.sql','wai-v2-producer-qa-contract.sql','wai-v2-gateway-qa.sql','wai-v2-pairing-qa.sql'])await db.exec(await file('./'+f));
  const q=async(s,p=[])=> (await db.query(s,p)).rows,val=async(s,p=[])=> (await q(s,p))[0].v;
  await q('insert into '+S+'.wai_v2_relevo_lineas values($1,$2,true)',[id(1),id(2)]);
  await q('insert into '+S+".wai_v2_relevo_equipos values($1,$2,'pc',encode(sha256(convert_to($3,'UTF8')),'hex'),true,false)",[id(1),id(3),token]);
  await q('select '+S+".wai_v2_comercial_config_local($1,$2,$3,false,null)",[id(1),id(2),'12025550111']);
  const pair=(action,order=null,number=null,device=id(3))=>val('select public.gestlok_chat_wai_v2_qa_gateway_parear($1,$2,$3,$4,$5,$6,$7,$8) v',[id(1),id(2),device,id(4),token,action,order,number]);
  assert.equal(await pair('solicitar'),null);
  await q('update '+S+".wai_v2_gateway_qa set sucursal_id=$1,equipo_id=$2,desde=clock_timestamp(),hasta=clock_timestamp()+interval '4 minutes' where id",[id(1),id(3)]);
  assert.equal(await pair('solicitar',null,null,id(55)),null);
  const grant=await pair('solicitar');assert.equal(grant.estado,'autorizado');assert.equal(grant.numero,'12025550111');assert.equal((await pair('solicitar')).orden,grant.orden);
  assert.equal(await pair('confirmar',grant.orden,'12025550222'),null);
  assert.equal((await pair('confirmar',grant.orden,'12025550111')).estado,'confirmado');
  assert.equal(await pair('solicitar'),null);
  assert.equal(await val('select preparado v from '+S+'.wai_v2_relevo_equipos where equipo_id=$1',[id(3)]),true);
  assert.equal(await val('select activo v from '+S+'.wai_v2_comercial_global where id'),false);
  assert.equal(await val("select has_function_privilege('authenticated','public.gestlok_chat_wai_v2_qa_gateway_parear(uuid,uuid,uuid,uuid,text,text,uuid,text)','EXECUTE') v"),false);
 }finally{await db.close();}
});
