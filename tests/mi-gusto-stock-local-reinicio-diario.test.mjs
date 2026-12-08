import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';

const sql = readFileSync(new URL('../supabase/migrations/20261208153411_mi_gusto_stock_local_reinicio_diario.sql',import.meta.url),'utf8');
const tenant = 'cb0dc04a-9a13-434f-a3d0-47f1d8f39670';
const other = '00000000-0000-0000-0000-000000000001';

test('reinicio diario: archiva ambas sucursales, respeta cierre manual y cargas nuevas, no toca otras hojas ni empresas',async()=>{
  const db = new PGlite();
  try {
    await db.exec(`
      create schema gestlok_platform;
      create schema gestlok_munro_conteo_private;
      create schema gestlok_torcuato_conteo_private;
      create role anon; create role authenticated;
      create table gestlok_munro_conteo_private.shifts(day date,status text,finished_at timestamptz,updated_at timestamptz,cierre_automatico boolean);
      create table gestlok_torcuato_conteo_private.shifts (like gestlok_munro_conteo_private.shifts including all);
      create table public.docs(col text,id text,data jsonb,updated_at timestamptz,updated_by text,tenant_id uuid,primary key(col,id));
    `);
    await db.exec(sql);
    const add=(col,id,data,at='2026-12-08 03:49:59+00',t=tenant)=>db.query('insert into public.docs values ($1,$2,$3,$4,null,$5)',[col,id,JSON.stringify(data),at,t]);
    const get=async(col,id)=>(await db.query('select data from public.docs where col=$1 and id=$2',[col,id])).rows[0].data;
    const close=async(at)=>(await db.query('select gestlok_platform.mi_gusto_cierre_automatico($1::timestamp) r',[at])).rows[0].r;
    for(const l of ['munro','torcuato']){
      await add(l+'/hojas','h',{tipo:'ingreso',nombre:'Stock Local'});
      await add(l+'/fabrica','old',{hoja:'h',nombre:'Jamón',bloque:2,orden:5,local:0,fabrica:1.5,sinStock:true,nota:'nota anterior',notaPor:'persona',notaFecha:123});
      await add(l+'/fabrica','new',{hoja:'h',nombre:'Queso',local:7,fabrica:0},'2026-12-08 03:50:00+00');
      await add(l+'/fabrica','other',{hoja:'otra',local:8,fabrica:1});
      await add(l+'/fabrica','tenant-other',{hoja:'h',local:9},'2026-12-07 00:00+00',other);
    }
    const manual={tipo:'fabrica',hoja:'h',fechaOperativa:'2026-12-07',turnoCerrado:true,filas:[{pid:'old',local:2,fabrica:3}],autor:'gerente'};
    await add('torcuato/conteos','cierre-h-2026-12-07',manual);
    assert.deepEqual((await close('2026-12-08 00:49:59')).stock_local_reiniciado,[]);
    const r=await close('2026-12-08 12:00:00');
    assert.deepEqual(r.stock_local_reiniciado,[{local:'munro',filas:1},{local:'torcuato',filas:1}]);
    for(const l of ['munro','torcuato']){
      const old=await get(l+'/fabrica','old');
      for(const k of ['local','fabrica','nota','notaPor','notaFecha','actualizado'])assert.equal(old[k],null);
      assert.equal(old.sinStock,false);
      assert.equal(old.nombre,'Jamón'); assert.equal(old.bloque,2); assert.equal(old.orden,5);
      assert.equal((await get(l+'/fabrica','new')).local,7);
      assert.equal((await get(l+'/fabrica','other')).local,8);
      assert.equal((await get(l+'/fabrica','tenant-other')).local,9);
      const h=await get(l+'/conteos','cierre-h-2026-12-07');
      assert.equal(h.reinicioPlanilla.length,1);
      assert.equal(h.reinicioPlanilla[0].data.nota,'nota anterior');
      assert.equal(h.reinicioPlanilla[0].data.local,0);
      if(l==='munro'){
        assert.equal(h.cierreAutomatico,true);
        assert.deepEqual(h.filas.map(f=>[f.pid,f.local,f.fabrica]),[['old',0,1.5]]);
      }else{
        const {reinicioPlanilla,...original}=h;
        assert.deepEqual(original,manual);
      }
    }
    assert.deepEqual((await close('2026-12-08 12:15:00')).stock_local_reiniciado,[]);
    assert.equal((await get('munro/conteos','cierre-h-2026-12-07')).reinicioPlanilla.length,1);
  }finally{await db.close();}
});
