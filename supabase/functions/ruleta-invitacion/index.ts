import { createRemoteJWKSet, jwtVerify } from "npm:jose@6.1.3";

const url = Deno.env.get("SUPABASE_URL")!;
const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const clientId = "206358004149-7obj39cpk0nk654impc4luek4ri87jun.apps.googleusercontent.com";
const origins = new Set(["https://gestlok.com.ar", "https://www.gestlok.com.ar", "https://mgstock-app.github.io"]);
const jwks = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));
const googleIssuer = ["https://accounts.google.com", "accounts.google.com"];
const tokenRegex = /^[a-f0-9]{64}$/;
function token() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), n => n.toString(16).padStart(2,"0")).join("");
}
async function hash(value:string) {
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))), n=>n.toString(16).padStart(2,"0")).join("");
}
async function rpc(accion:string, datos:object) {
  const r=await fetch(url+"/rest/v1/rpc/gestlok_ruleta_access",{
    method:"POST",
    headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json"},
    body:JSON.stringify({p_accion:accion,p_datos:datos})
  });
  if(!r.ok) {
    const error = await r.json().catch(()=>null);
    const safe = ["Enlace inválido","Invitación ya utilizada","Ya participaste en esta sucursal","Sesión vencida","Demasiadas solicitudes","Enlace o sesión inválida","Desafío utilizado"];
    throw new Error(safe.includes(error?.message)?error.message:"Operación rechazada");
  }
  return await r.json();
}
Deno.serve(async(req)=>{
  const origin=req.headers.get("Origin");
  const headers:Record<string,string>={
    "Access-Control-Allow-Methods":"POST, OPTIONS",
    "Access-Control-Allow-Headers":"content-type",
    "Content-Type":"application/json",
    "Cache-Control":"no-store",
    "Vary":"Origin"
  };
  if(origin && origins.has(origin)) headers["Access-Control-Allow-Origin"]=origin;
  const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers});
  if(origin && !origins.has(origin)) return reply({error:"Origen inválido"},403);
  if(req.method==="OPTIONS") return new Response(null,{headers});
  if(req.method!=="POST") return reply({error:"Método inválido"},405);
  try {
    const raw=await req.text();
    if(raw.length>20000) return reply({error:"Solicitud demasiado grande"},413);
    const d=JSON.parse(raw);
    if(d.accion==="config" || d.accion==="google") {
      if(d.accion==="config") {
        if(typeof d.invitacion!=="string" || !tokenRegex.test(d.invitacion)) return reply({error:"Enlace inválido"},400);
        const nonce=token();
        const result=await rpc("desafio",{nonce_hash:await hash(nonce),token_hash:await hash(d.invitacion)});
        return reply({...result,ok:true,client_id:clientId,nonce});
      }
      if(typeof d.credential!=="string" || d.credential.length>10000) return reply({error:"Credencial inválida"},400);
      let claims;
      try {
        ({payload:claims}=await jwtVerify(d.credential,jwks,{
          issuer:googleIssuer,audience:clientId,algorithms:["RS256"],requiredClaims:["sub","exp","iat","email","email_verified","nonce"],maxTokenAge:"10 minutes"
        }));
      } catch {return reply({error:"No se pudo validar la cuenta de Google"},401);}
      const email=typeof claims.email==="string"?claims.email.trim().toLowerCase():"";
      if(claims.email_verified!==true || !claims.sub || typeof claims.nonce!=="string" || !tokenRegex.test(claims.nonce) || (!(email.endsWith("@gmail.com")) && typeof claims.hd!=="string")) return reply({error:"La cuenta no tiene un correo verificable"},401);
      const sesion=token();
      const resultado=await rpc("confirmar",{nonce_hash:await hash(claims.nonce),google_sub:claims.sub,email,token_hash:await hash(sesion)});
      return reply({...resultado,sesion});
    }
    if(["estado","girar"].includes(d.accion)) {
      if(typeof d.sesion!=="string" || !tokenRegex.test(d.sesion)) return reply({error:"Sesión inválida"},401);
      return reply(await rpc(d.accion,{token_hash:await hash(d.sesion)}));
    }
    return reply({error:"Acción inválida"},400);
  } catch (error) {
    const safe=["Enlace inválido","Invitación ya utilizada","Ya participaste en esta sucursal","Sesión vencida","Demasiadas solicitudes","Enlace o sesión inválida","Desafío utilizado"];
    return reply({error:error instanceof Error && safe.includes(error.message)?error.message:"No se pudo completar la operación"},400);
  }
});
