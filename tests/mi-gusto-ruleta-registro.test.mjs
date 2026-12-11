import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
const read = p => readFileSync(new URL('../'+p, import.meta.url), 'utf8');
const hash = t => createHash('sha256').update(t).digest('hex');
test('Registro de cliente sin exposición pública, por sucursal y sin alterar premios previos', async () => {
 const db = new PGlite();
 try {
  await db.exec(`create role anon; create role authenticated; create role service_role;
    create schema auth; create schema gestlok_resenas_private;
    create function auth.uid() returns uuid language sql as $$select '11111111-1111-4111-8111-111111111111'::uuid$$;
    create function gestlok_resenas_private.authorized(p text) returns boolean language sql as $$select p=any(string_to_array(current_setting('test.local',true),','))$$;`);
  await db.exec(read('supabase/migrations/20261210050000_mi_gusto_ruleta_invitaciones.sql'));
  await db.exec(read('supabase/migrations/20261211140000_mi_gusto_ruleta_sin_login.sql'));
  const scalar = async (q,args=[]) => (await db.query(q,args)).rows[0]?.v;
  const access = (a,t,d={}) => scalar('select public.gestlok_ruleta_access($1,$2::jsonb) v',[a,JSON.stringify({token_hash:hash(t),...d})]);
  const invite = local => scalar('select public.gestlok_ruleta_invite($1) v',[local]);
  const spin = async t => { for (let n=0;n<50;n++) { const r=await access('girar',t); if (r.codigo) return r; } throw Error('no prize'); };
  await db.exec("select set_config('test.local','munro,torcuato',false)");
  const old = await invite('munro');
  const oldPrize = await spin(old);
  await db.exec(read('supabase/migrations/20261211154925_mi_gusto_ruleta_registro_cliente.sql'));
  await db.exec(read('supabase/migrations/20261211162305_mi_gusto_ruleta_registro_obligatorio.sql'));
  assert.equal((await access('estado',old)).codigo,oldPrize.codigo);
  assert.equal((await access('girar',old)).codigo,oldPrize.codigo);
  await assert.rejects(access('registrar',old,{nombre:'Persona Prueba',telefono:'1100000000'}),/ya utilizada/);
  const m = await invite('munro'), t = await invite('torcuato');
  for (const [token,local] of [[m,'munro'],[t,'torcuato']]) {
   assert.equal((await access('estado',token)).registrado,false);
   await assert.rejects(access('girar',token),/Completá tus datos antes de girar/);
   await assert.rejects(access('registrar',token,{nombre:'A',telefono:'1100000000'}),/Datos inválidos/);
   await assert.rejects(access('registrar',token,{nombre:'Persona Prueba',telefono:'ABC1234567890'}),/Datos inválidos/);
   await assert.rejects(access('registrar',token,{nombre:'Persona Prueba',telefono:1100000000}),/Datos inválidos/);
   const result = await access('registrar',token,{nombre:' Persona  Prueba ',telefono:'11 0000-0000'});
   assert.deepEqual(result,{sucursal:local,registrado:true});
   assert.deepEqual(await access('registrar',token,{nombre:'Persona Prueba',telefono:'1100000000'}),result);
   await assert.rejects(access('registrar',token,{nombre:'Otra Persona',telefono:'1100000000'}),/ya registrada/);
   const prize = await spin(token);
   assert.equal((await access('estado',token)).codigo,prize.codigo);
   assert.equal((await access('girar',token)).codigo,prize.codigo);
   assert.equal(Object.hasOwn(prize,'telefono'),false);
  }
  await db.exec("select set_config('test.local','munro',false)");
  const rows = await scalar("select public.gestlok_ruleta_list('munro') v");
  assert.equal(rows.length,2);
  assert.ok(rows.some(r=>r.nombre==='Persona Prueba' && r.telefono==='1100000000'));
  assert.ok(rows.some(r=>r.code===oldPrize.codigo && r.nombre===null));
  await assert.rejects(scalar("select public.gestlok_ruleta_list('torcuato') v"),/Acceso denegado/);
  await db.exec('set role anon');
  await assert.rejects(access('registrar',m,{nombre:'Persona Prueba',telefono:'1100000000'}),/permission denied/);
  await assert.rejects(scalar("select public.gestlok_ruleta_list('munro') v"),/permission denied/);
 } finally { await db.close(); }
});
