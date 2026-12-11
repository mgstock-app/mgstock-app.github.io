const url = Deno.env.get("SUPABASE_URL")!;
const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const origins = new Set(["https://gestlok.com.ar", "https://www.gestlok.com.ar", "https://mgstock-app.github.io", "http://127.0.0.1:5500", "http://localhost:5500"]);
const tokenRegex = /^[a-f0-9]{64}$/;

async function hash(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async req => {
  const origin = req.headers.get("Origin");
  const headers: Record<string,string> = {
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "content-type",
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
    "Vary": "Origin"
  };
  if (origin && origins.has(origin)) headers["Access-Control-Allow-Origin"] = origin;
  const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), {status, headers});
  if (origin && !origins.has(origin)) return reply({error: "Origen inválido"}, 403);
  if (req.method === "OPTIONS") return new Response(null, {headers});
  if (req.method !== "POST") return reply({error: "Método inválido"}, 405);
  try {
    const raw = await req.text();
    if (raw.length > 2000) return reply({error: "Solicitud demasiado grande"}, 413);
    const d = JSON.parse(raw);
    if (!["estado", "girar", "registrar"].includes(d?.accion)) return reply({error: "Acción inválida"}, 400);
    if (typeof d.invitacion !== "string" || !tokenRegex.test(d.invitacion)) return reply({error: "Enlace inválido"}, 400);
    const datos: Record<string,string> = {token_hash:await hash(d.invitacion)};
    if (d.accion === "registrar") {
      if (typeof d.nombre !== "string" || typeof d.telefono !== "string") return reply({error: "Datos inválidos"}, 400);
      datos.nombre = d.nombre;
      datos.telefono = d.telefono;
    }
    const res = await fetch(url + "/rest/v1/rpc/gestlok_ruleta_access", {
      method: "POST",
      headers: {apikey:key, Authorization:"Bearer "+key, "Content-Type":"application/json"},
      body: JSON.stringify({p_accion:d.accion, p_datos:datos})
    });
    const data = await res.json();
    if (!res.ok) return reply({error: ["Enlace inválido", "Datos inválidos", "Invitación ya registrada", "Invitación ya utilizada", "Completá tus datos antes de girar"].includes(data?.message) ? data.message : "No se pudo completar la operación"}, 400);
    return reply(data);
  } catch {
    return reply({error: "No se pudo conectar con la ruleta"}, 400);
  }
});
