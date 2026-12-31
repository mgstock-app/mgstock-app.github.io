import assert from 'node:assert/strict';import{readFile,access}from'node:fs/promises';import{fileURLToPath}from'node:url';import{dirname,resolve,basename}from'node:path';
const root=new URL('../tools/wai-connector/',import.meta.url);
const t=await readFile(new URL('PREPARAR-WAI-V2-COMERCIAL.sh',root),'utf8');
const w=await readFile(new URL('windows/v2-commercial-build.mjs',root),'utf8');
const termux=t.match(/FILES=\(\n([\s\S]*?)\n\)/)[1].trim().split(/\s+/);
const win=Array.from(w.match(/const allow=\[(.*?)\]/)[1].matchAll(/'([^']+)'/g),x=>x[1]);
for(const [pkg,entry] of [[termux,'v2-commercial-cli.mjs'],[win,'v2-commercial-cli.mjs']]){
 const visited=new Set();async function walk(f){if(visited.has(f))return;visited.add(f);assert(pkg.includes(f),'Missing package dependency '+f);const s=await readFile(new URL(f,root),'utf8');for(const m of s.matchAll(/(?:from\s*|import\s*\()\s*['"]\.\/([^'"]+)['"]/g))await walk(m[1]);}await walk(entry);
 for(const f of ['v2-wa-commercial.mjs','v2-commercial-media.mjs','v2-native-menu-candidate.mjs','v2-commercial-poll-menu.mjs'])assert(visited.has(f),f+' must be reachable');
}
assert(t.includes('FILES+=(v2-commercial-poll-menu.test.mjs v2-commercial-media-category.test.mjs)'));assert(t.includes('node --test v2-commercial-poll-menu.test.mjs v2-commercial-media-category.test.mjs'));
await access(new URL('v2-commercial-media-category.test.mjs',root));
assert(t.includes('COMERCIAL_PREPARADO_NO_ACTIVO'));assert(t.includes('nativeButtons:true,pollMenus:true'));
assert(w.includes('NO ACTIVO'));assert(w.includes('pollMenus:true'));
assert(!t.includes('node "$TMP/v2-commercial-cli.mjs" --ejecutar'));
console.log('Termux and Windows package closure / no auto-run passed');
const qa=await readFile(new URL('../.github/workflows/wai-v2-commercial-windows.yml',import.meta.url),'utf8');
const release=await readFile(new URL('../.github/workflows/wai-v2-windows-release.yml',import.meta.url),'utf8');
assert(w.includes("if(polls)allow.push('v2-commercial-poll-menu.test.mjs','v2-commercial-media-category.test.mjs')"));
for(const workflow of [qa,release]){
 assert(workflow.includes('windows-v2-commercial-payload --polls'));
 assert(workflow.includes("$release.pollMenus -ne $true"));
 assert(workflow.includes("$env:WAI_POLL_BAILEYS='baileys'"));
 assert(workflow.includes('& $node --test v2-commercial-poll-menu.test.mjs v2-commercial-media-category.test.mjs'));
 assert(workflow.includes("throw 'Afectó instalación anterior'"));
 assert(workflow.includes("throw 'Motor activo'"));
}
assert(qa.includes('$r.ready=$false'));assert(qa.includes('NO-DISTRIBUIR'));assert(!qa.includes('gh release create'));
assert(release.includes('branches: [main]'));assert(!release.includes('pull_request:'));
assert(release.includes('wai-v2-comercial-polls-${GITHUB_SHA:0:12}'));assert(release.includes('sha256sum -c SHA256SUMS.txt'));assert(release.includes('No se reemplaza.'));
