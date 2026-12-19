import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {cartaMarcaHabilitada,hojasCartaMarca} from '../public/chat/carta-marca.mjs';
const a='7e570000-0000-4000-8000-000000000001/1-7e570000-0000-4000-8000-000000000002.webp';
const b='7e570000-0000-4000-8000-000000000001/2-7e570000-0000-4000-8000-000000000003.webp';
const s={slug:'otro-local',carta_visual_activa:true,carta_visual_hojas:[{titulo:'Sabores',path:a,promo:false},{titulo:'Promos',path:b,promo:true},{titulo:'No autorizado',path:'../privado.webp'}]};
test('Carta opcional activa por local, sin demo, conserva herencia y permite prueba',()=>{
 assert.equal(cartaMarcaHabilitada('produccion',{slug:s.slug},s.slug),false);
 assert.equal(cartaMarcaHabilitada('produccion',s,s.slug),true);
 assert.equal(cartaMarcaHabilitada('prueba',s,s.slug),true);
 assert.equal(cartaMarcaHabilitada('produccion',s,'otra'),false);
 assert.equal(cartaMarcaHabilitada('produccion',s,s.slug,true),false);
 assert.equal(cartaMarcaHabilitada('produccion',{slug:s.slug,carta_visual_marca:'mi-gusto',carta_visual_activa:false},s.slug),false);
 assert.equal(hojasCartaMarca('todo',{slug:s.slug,carta_visual_marca:'mi-gusto'}).length,5);
});
test('Imágenes de Storage dedicado, ordenadas, promo separada y ninguna imagen al desactivar',()=>{
 const base='https://irqeitzbfyerxcrogkyh.supabase.co';
 const h=hojasCartaMarca('todo',s,base);assert.deepEqual(h.map(x=>x.id),[a,b]);
 assert.equal(h[0].url,base+'/storage/v1/object/public/gestlok-chat-carta-visual/'+a);
 assert.deepEqual(hojasCartaMarca('promos',s,base).map(x=>x.id),[b]);
 assert.deepEqual(hojasCartaMarca('todo',{...s,carta_visual_activa:false},base),[]);
 assert.deepEqual(hojasCartaMarca('todo',s,'https://external.example'),[]);
});
test('Editor preserva imágenes previas y no reemplaza archivos publicados',()=>{
 const panel=readFileSync('public/chat/panel/panel.js','utf8'),chat=readFileSync('public/chat/chat.js','utf8');
 assert.match(panel,/WAI_SLUG\?null:bloqueCartaVisual\(a,editable\)/);
 assert.match(panel,/id\+'\/'\+row\.slot\+'-'\+crypto\.randomUUID\(\)/);
 assert.match(panel,/gestlok-chat-carta-visual'\)\.upload\(path,blob,\{upsert:false/);
 assert.match(panel,/p_revision:config\.revision/);
 assert.match(chat,/if\(!hojas\.length\)return abrirCarta\(\{soloVer:true\}\)/);
});
