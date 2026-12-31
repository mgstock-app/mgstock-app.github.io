import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const FIXTURE="create schema gestlok_chat_private;create schema storage;\ncreate role anon;create role authenticated;\ncreate table gestlok_chat_private.wai_carta_paginas(sucursal_id uuid,clave text,titulo text,imagen_url text,orden int,activa bool,categorias text[],productos_nombres text[]);\ncreate table storage.buckets(id text primary key,public bool);\ncreate table storage.objects(bucket_id text,name text,metadata jsonb);\ncreate table gestlok_chat_private.fotos_qa_local(id uuid primary key,activa bool,filas jsonb);\ncreate function gestlok_chat_private.wai_v2_menu_normalizar(t text) returns text language sql immutable as $$ select btrim(regexp_replace(lower(translate(coalesce(t,''),'áéíóúÁÉÍÓÚüÜñÑ','aeiouaeiouuunN')),'[^a-z0-9]+',' ','g')) $$;\ncreate function gestlok_chat_private.wai_v2_menu_habilitado(s uuid) returns boolean language sql as $$select coalesce((select activa from gestlok_chat_private.fotos_qa_local where id=s),false)$$;\ncreate function gestlok_chat_private.wai_v2_menu_filas_snapshot(s uuid) returns jsonb language sql as $$select filas from gestlok_chat_private.fotos_qa_local where id=s and activa$$;\n\ncreate table gestlok_chat_private.wai_v2_menu_whatsapp_config(sucursal_id uuid primary key,activa bool,botones_nativos bool);\n";
const SQL=await readFile(new URL('../tools/wai-connector/wai-v2-whatsapp-fotos.sql',import.meta.url),'utf8');
import {PGlite} from '@electric-sql/pglite';import assert from 'node:assert/strict';
const db=new PGlite();
await db.exec(FIXTURE);await db.exec(SQL);
const a='11111111-1111-1111-1111-111111111111',b='22222222-2222-2222-2222-222222222222',c='33333333-3333-3333-3333-333333333333';
const prefix='https://vgsepaaewbctjsjcpeta.supabase.co/storage/v1/object/public/gestlok-chat-cartas/';
const object=a+'/44444444-4444-4444-4444-444444444444.png',url=prefix+object;
const staticUrl='https://gestlok.com.ar/chat/carta-wai/pizzas-family.jpg';
const filas=JSON.stringify([{categoria:'Pizzas grandes',co:1,po:1,nombre:'Muzzarella',precio:100,disponible:true},{categoria:'Pizzas grandes',co:1,po:2,nombre:'Jamón',precio:200,disponible:false},{categoria:'Pizzas grandes',co:1,po:3,nombre:'Excluido',precio:300,disponible:true}]);
for(const s of [a,b,c]){
 await db.query('insert into gestlok_chat_private.fotos_qa_local values($1,$2,$3)',[s,s!==c,filas]);
 await db.query('insert into gestlok_chat_private.wai_v2_menu_whatsapp_config(sucursal_id,activa,botones_nativos) values($1,true,true)',[s]);}
 assert.equal((await db.query('select fotos from gestlok_chat_private.wai_v2_menu_whatsapp_config where sucursal_id=$1',[a])).rows[0].fotos,false);
 await db.query('update gestlok_chat_private.wai_v2_menu_whatsapp_config set fotos=true where sucursal_id in ($1,$2)',[a,b]);
await db.exec("insert into storage.buckets values ('gestlok-chat-cartas',true)");
await db.query('insert into storage.objects values($1,$2,$3)', ['gestlok-chat-cartas',object,JSON.stringify({size:100,mimetype:'image/png'})]);
for(const [s,k,t,u,i,n] of [[a,'family','Pizzas Family',staticUrl,1,['Muzzarella','Jamón']],[a,'own','Foto propia',url,2,['Muzzarella']],[b,'cross','Foto propia',url,1,['Muzzarella']],[b,'ownstatic','Pizzas Family',staticUrl,2,['Muzzarella']],[c,'off','Foto propia',url,1,['Muzzarella']]]) await db.query("insert into gestlok_chat_private.wai_carta_paginas values($1,$2,$3,$4,$5,true,ARRAY['Pizzas grandes']::text[],$6)",[s,k,t,u,i,n]);
const respond=async(s,t)=>(await db.query('select gestlok_chat_private.wai_v2_menu_fotos_responder($1,$2) r',[s,t])).rows[0].r;
const consult=async(t,p)=>(await db.query('select gestlok_chat_private.wai_v2_menu_fotos_consulta($1,$2) r',[t,p])).rows[0].r;
let r=await respond(a,'carta');assert.deepEqual(r.categorias,['Pizzas Family','Foto propia']);assert(!r.media);
r=await respond(a,'categoria pizzas family');assert.equal(r.media.bytes,275544);assert.equal(r.media.sucursal,a);assert.match(r.texto,/Muzzarella · \$100/);assert.match(r.texto,/Jamón · Sin stock/);assert(!r.texto.includes('Excluido'));assert.match(r.media.caption,/Foto ilustrativa/);
r=await respond(b,'categoria pizzas family');assert(!r.texto.includes('Jamón'));assert.equal(r.media.sucursal,b);
r=await respond(a,'foto foto propia');assert.equal(r.media.url,url);
r=await respond(b,'foto foto propia');assert(!r.media);
await db.query("update storage.objects set metadata=$1",[JSON.stringify({size:1768389,mimetype:'image/png'})]);
r=await respond(a,'foto foto propia');assert(!r.media);
r=await respond(a,'precios pizzas family');assert(!r.media);assert.match(r.texto,/Muzzarella/);
assert.equal(await respond(c,'carta'),null);assert.equal(await respond(a,'categoria inexistente'),null);
assert.equal(await consult('Ver carta con fotos','humano'),'carta');assert.equal(await consult('Ver carta con fotos','pedido'),null);assert.equal(await consult('foto pizzas persona','humano'),null);
await db.query("update gestlok_chat_private.wai_carta_paginas set imagen_url=$1 where sucursal_id=$2 and clave='family'",[staticUrl+'?x=1',a]);assert(!(await respond(a,'categoria pizzas family')).media);
assert.equal((await db.query("select has_function_privilege('anon','gestlok_chat_private.wai_v2_menu_fotos_media(uuid,text,text)','execute') b")).rows[0].b,false);
// Exact public original and two approved stores; private WAI-only variant. No config write.
const optimized=await readFile(new URL('../public/chat/carta-wai/empanadas-sabores-20261231.jpg',import.meta.url));
assert.equal(optimized.length,394374);assert.equal(createHash('sha256').update(optimized).digest('hex'),'4754bf95a316a7940974c351fc1b73e2043e8928d21835fe9f807d1441d67db2');assert.deepEqual([...optimized.subarray(0,3)],[255,216,255]);
await db.exec(await readFile(new URL('../tools/wai-connector/wai-v2-whatsapp-fotos-optimizada.sql',import.meta.url),'utf8'));
const munro='46f2c7f2-134a-4b03-bee0-d28eb4d1a5a5',torcuato='6c910c3a-fc10-4ef9-84ab-61c7290aca6c',original='https://vgsepaaewbctjsjcpeta.supabase.co/storage/v1/object/public/gestlok-chat-cartas/46f2c7f2-134a-4b03-bee0-d28eb4d1a5a5/9747b652-486a-4d97-ba2b-9669a3405ca4.png',variant='https://gestlok.com.ar/chat/carta-wai/empanadas-sabores-20261231.jpg',objectName=original.slice(prefix.length);
await db.query('insert into storage.objects values($1,$2,$3)', ['gestlok-chat-cartas',objectName,JSON.stringify({size:1768389,mimetype:'image/png',eTag:'"0e7908e2a3d9fea85167c4e3ee0a8cbd"'})]);
for(const s of [munro,torcuato,a]){
 if(s!==a){await db.query('insert into gestlok_chat_private.fotos_qa_local values($1,true,$2)',[s,filas]);await db.query('insert into gestlok_chat_private.wai_v2_menu_whatsapp_config values($1,true,true,true)',[s]);}
 await db.query("insert into gestlok_chat_private.wai_carta_paginas values($1,'empanadas_sabores','Empanadas', $2,3,true,ARRAY['Pizzas grandes']::text[],ARRAY['Muzzarella']::text[])",[s,original]);
}
const media=async(s,k='empanadas_sabores')=>(await db.query("select gestlok_chat_private.wai_v2_menu_fotos_media($1,$2,'Precios') r",[s,k])).rows[0].r;
for(const s of [munro,torcuato]){assert.deepEqual(await media(s),{kind:'carta',sucursal:s,url:variant,bytes:394374,caption:'Precios'});assert.equal((await respond(s,'categoria empanadas')).media.url,variant);}
assert.equal(await media(a),null);assert.equal(await media(munro,'other'),null);
assert.equal((await db.query("select count(*)::int n from gestlok_chat_private.wai_carta_paginas where clave='empanadas_sabores' and imagen_url=$1",[original])).rows[0].n,3);
await db.query("update gestlok_chat_private.wai_carta_paginas set imagen_url=$1 where sucursal_id=$2 and clave='empanadas_sabores'",[staticUrl,torcuato]);assert.equal((await media(torcuato)).url,staticUrl);
await db.query("update gestlok_chat_private.wai_carta_paginas set imagen_url=$1 where sucursal_id=$2 and clave='empanadas_sabores'",[original,torcuato]);
await db.exec("update storage.buckets set public=false where id='gestlok-chat-cartas'");assert.equal(await media(munro),null);assert.equal(await media(torcuato),null);
await db.exec("update storage.buckets set public=true where id='gestlok-chat-cartas'");
await db.query("update storage.objects set metadata=$1 where name=$2",[JSON.stringify({size:1768390,mimetype:'image/png'}),objectName]);assert.equal(await media(munro),null);assert.equal(await media(torcuato),null);
await db.query("update storage.objects set metadata=$1 where name=$2",[JSON.stringify({size:1768389,mimetype:'image/png',eTag:'"changed"' }),objectName]);assert.equal(await media(munro),null);assert.equal(await media(torcuato),null);
await db.query("update storage.objects set metadata=$1 where name=$2",[JSON.stringify({size:1768389,mimetype:'image/png',eTag:'"0e7908e2a3d9fea85167c4e3ee0a8cbd"'}),objectName]);assert.equal((await media(munro)).url,variant);
await db.query("update gestlok_chat_private.wai_v2_menu_whatsapp_config set fotos=false where sucursal_id=$1",[munro]);assert.equal(await media(munro),null);
assert.equal((await db.query("select has_function_privilege('anon','gestlok_chat_private.wai_v2_menu_fotos_media(uuid,text,text)','execute') b")).rows[0].b,false);
console.log('SQL photo helper checks passed');await db.close();
