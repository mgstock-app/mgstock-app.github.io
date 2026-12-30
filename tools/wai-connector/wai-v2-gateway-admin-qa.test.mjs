import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
const S='gestlok_chat_private',id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),token='a'.repeat(64);
const file=n=>readFile(new URL(n,import.meta.url),'utf8');
test('admin JWT scope actual helper contract: creator only retire, wrong user/local cannot mutate',async()=>{
 const db=new PGlite();
 try{
  await db.exec('create schema '+S+';create schema auth;create schema gestlok_platform;create role anon;create role authenticated;create role service_role;');
  await db.exec("create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;"+
    "create function "+S+".es_creadora_chat() returns boolean language sql stable as $$select auth.uid()='"+id(99)+"'::uuid$$;"+
    "create function gestlok_platform.require_admin() returns uuid language sql stable as $$select case when auth.uid()='"+id(99)+"'::uuid then auth.uid() else null end$$;"+
    "create function "+S+".nivel(uuid) returns text language sql stable as $$select case when auth.uid()='"+id(98)+"'::uuid and $1='"+id(1)+"'::uuid then 'gestionar' else null end$$;"+
    "create function "+S+".wai_portal_nivel(uuid) returns text language sql stable as $$select null::text$$;");
  for(const t of ['wai_piloto_entorno','wai_piloto_consumo','wai_respaldo_control'])await db.exec('create table '+S+'.'+t+'(id boolean primary key,habilitado boolean); insert into '+S+'.'+t+' values(true,false);');
  await db.exec('create table '+S+'.wai_piloto_ambito_v2(id boolean primary key,hasta timestamptz); insert into '+S+'.wai_piloto_ambito_v2 values(true,null);');
  for(const f of ['wai-v2-relevo-contract.sql','wai-v2-comercial-contract.sql','wai-v2-device-lifecycle-contract.sql','wai-v2-central-registry-contract.sql','wai-v2-producer-qa-contract.sql','wai-v2-gateway-qa.sql','wai-v2-gateway-admin-qa.sql'])await db.exec(await file('./'+f));
  const q=async(s,p=[])=> (await db.query(s,p)).rows;const val=async(s,p=[])=> (await q(s,p))[0].v;
  await q('insert into '+S+'.wai_v2_relevo_lineas values($1,$2,true)',[id(1),id(2)]);
  await q('insert into '+S+".wai_v2_relevo_equipos values($1,$2,'pc',encode(sha256(convert_to($3,'UTF8')),'hex'),true,true)",[id(1),id(3),token]);
  await q('select '+S+".wai_v2_comercial_config_local($1,$2,$3,false,null)",[id(1),id(2),'12025550111']);
  await q('insert into '+S+'.wai_v2_policy_qa_local values($1,$2,true,$3,$4,$5,$6)',[id(1),'12025550199','Hola','Pedido','Aviso','Publicidad']);
  await q('insert into '+S+'.wai_v2_policy_qa_contacto(sucursal_id) values($1)',[id(1)]);
  await q('insert into '+S+'.wai_v2_policy_qa_manual values($1,$2)',[id(1),id(98)]);
  await q('update '+S+".wai_v2_gateway_qa set sucursal_id=$1,equipo_id=$2,desde=clock_timestamp(),hasta=clock_timestamp()+interval '4 minutes' where id",[id(1),id(3)]);
  const user=n=>q("select set_config('request.jwt.claim.sub',$1,false)",[id(n)]);
  const permiso=(s,e,accion)=>val('select public.gestlok_chat_wai_v2_qa_admin_permiso($1,$2,$3) v',[s,e,accion]);
  const retirar=(e=id(3),confirm=true)=>val('select public.gestlok_chat_wai_v2_qa_admin_retirar($1,$2,$3,$4,$5) v',[id(1),e,id(20),'desinstalar',confirm]);
  await user(98);assert.equal(await permiso(id(1),null,'aviso_retira'),true);assert.equal(await permiso(id(1),id(3),'desinstalar'),false);assert.equal(await retirar(),null);
  await user(97);assert.equal(await permiso(id(1),null,'aviso_retira'),false);
  await user(99);assert.equal(await permiso(id(1),id(3),'desinstalar'),true);assert.equal(await permiso(id(2),id(3),'desinstalar'),false);
  assert.equal(await retirar(id(88)),null);assert.equal(await retirar(id(3),false),null);assert.equal((await retirar()).estado,'solicitado');
  assert.equal(await val('select autorizado v from '+S+'.wai_v2_relevo_equipos where equipo_id=$1',[id(3)]),false);
  assert.equal(await val("select has_function_privilege('anon','public.gestlok_chat_wai_v2_qa_admin_retirar(uuid,uuid,uuid,text,boolean)','EXECUTE') v"),false);
 }finally{await db.close();}
});
