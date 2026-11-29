// Backend del acceso de sucursal. Ninguna contraseña ni clave service_role va al navegador.
import { createClient } from "npm:@supabase/supabase-js@2.118.0";
const URL_SB = Deno.env.get("SUPABASE_URL") ?? "";
const ANON = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ALIAS = /^[a-z0-9][a-z0-9._-]{2,39}$/;
const EMAIL_SUFFIX = "@accesos.gestlok.invalid";
const ORIGINS = new Set(["https://gestlok.com.ar", "https://www.gestlok.com.ar", "https://mgstock-app.github.io", "https://gestlok-prueba.vercel.app", "https://gestlok-testing.vercel.app"]);
const noSession = { persistSession:false, autoRefreshToken:false, detectSessionInUrl:false };
const str = (v: unknown) => typeof v === "string" ? v : "";
const options = (req: Request) => ({
  "Access-Control-Allow-Origin":ORIGINS.has(req.headers.get("origin") || "") ? req.headers.get("origin")! : "https://gestlok.com.ar",
  "Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods":"POST, OPTIONS",
  "Cache-Control":"no-store", "Vary":"Origin", "Content-Type":"application/json"
});
const json=(req:Request,body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:options(req)});
Deno.serve(async (req:Request) => {
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:options(req)});
 if(req.method!=="POST")return json(req,{error:"Método inválido"},405);
 if(req.headers.get("origin")&&!ORIGINS.has(req.headers.get("origin")!))return json(req,{error:"Origen inválido"},403);
 try {
   const raw=await req.text();
   if(raw.length>12000)return json(req,{error:"Solicitud inválida"},400);
   const b=JSON.parse(raw);
   const admin=createClient(URL_SB,SERVICE,{auth:noSession});
   if(b.action==="qr_start"){
     const r=await admin.rpc("gestlok_chat_local_qr_start");
     if(r.error)return json(req,{error:"No se pudo crear el QR. Intentá en dos minutos."},429);
     return json(req,r.data);
   }
   if(b.action==="qr_claim"){
     if(!UUID.test(str(b.id))||!(/^[a-f0-9]{64}$/.test(str(b.secret))))return json(req,{state:"invalid"});
     const r=await admin.rpc("gestlok_chat_local_qr_claim",{p_id:b.id,p_secret:b.secret});
     if(r.error)return json(req,{state:"invalid"});
     if(r.data?.state!=="approved")return json(req,{state:r.data?.state==="pending"?"pending":"invalid"});
     // El permiso y el consumo se resolvieron de manera atómica en la base.
     const {data,error}=await admin.auth.admin.generateLink({type:"magiclink",email:r.data.email});
     if(error||data?.user?.id!==r.data.user_id||!data?.properties?.hashed_token)return json(req,{state:"invalid"});
     return json(req,{state:"approved",token_hash:data.properties.hashed_token,plan:r.data.plan});
   }
   // Todas las altas y cambios de contraseña son exclusivos de la creadora verificada.
   const jwt=req.headers.get("Authorization")?.replace(/^Bearer\s+/i,"") || "";
   if(!jwt)return json(req,{error:"Iniciá sesión como administradora"},401);
   const userClient=createClient(URL_SB,ANON,{auth:noSession,global:{headers:{Authorization:"Bearer "+jwt}}});
   const {data:who,error:authError}=await userClient.auth.getUser(jwt);
   if(authError||!who.user)return json(req,{error:"Sesión inválida"},401);
   const author=await userClient.rpc("gestlok_chat_local_account_admin",{p_accion:"listar"});
   if(author.error||!Array.isArray(author.data))return json(req,{error:"Solo la creadora puede administrar accesos"},403);
   const pw=str(b.password);
   if(pw.length<10||pw.length>72||new TextEncoder().encode(pw).length>72)return json(req,{error:"Usá una contraseña de 10 a 72 bytes."},400);
   if(b.action==="reset_password"){
     if(!UUID.test(str(b.user_id)))return json(req,{error:"Cuenta inválida"},400);
     const t=await userClient.rpc("gestlok_chat_local_account_admin",{p_accion:"reset_password",p_user:b.user_id});
     if(t.error||t.data?.user_id!==b.user_id)return json(req,{error:"Cuenta no autorizada"},403);
     const r=await admin.auth.admin.updateUserById(b.user_id,{password:pw});
     if(r.error)return json(req,{error:"No se pudo actualizar la contraseña"},400);
     return json(req,{ok:true});
   }
   const brandCreate=b.action==="create_company_local";
   if(b.action!=="create"&&!brandCreate)return json(req,{error:"Acción inválida"},400);
   const phone=str(b.phone).trim()||null;
   if(brandCreate&&(!UUID.test(str(b.company_id))||str(b.owner_name).trim().length<2||str(b.owner_name).trim().length>100||
     str(b.local_name).trim().length<2||str(b.local_name).trim().length>80||(b.phone!=null&&typeof b.phone!=="string")||(phone!==null&&!/^\+[1-9][0-9]{7,14}$/.test(phone))))return json(req,{error:"Revisá el dueño, nombre y WhatsApp del local."},400);
   const username=str(b.username).trim().toLowerCase();
   if(!ALIAS.test(username)||!["chat","wai"].includes(b.plan))return json(req,{error:"Usuario o plan inválido."},400);
   if(author.data.some((x:Record<string,unknown>)=>x.username===username||(b.tenant&&b.local_id&&x.tenant_id===b.tenant&&x.local_id===b.local_id)))return json(req,{error:"El usuario o el local ya tiene un acceso administrado. Editalo desde Locales."},409);
   const created=await admin.auth.admin.createUser({email:username+EMAIL_SUFFIX,password:pw,email_confirm:true,app_metadata:{gestlok_local_managed:true}});
   if(created.error||!created.data?.user)return json(req,{error:"No se pudo crear el usuario. Elegí un nombre único y una contraseña válida."},400);
   const id=created.data.user.id;
   const r=brandCreate?await userClient.rpc("gestlok_chat_wai_admin_alta",{p_empresa:b.company_id,p_user:id,p_username:username,
     p_nombre_local:str(b.local_name).trim(),p_dueno:str(b.owner_name).trim(),p_numero:phone,p_plan:b.plan,p_rubro:str(b.rubro)||"gastronomia"}):
     await userClient.rpc("gestlok_chat_local_account_admin",{p_accion:"crear",p_user:id,p_username:username,
     p_tenant:str(b.tenant)||null,p_local:str(b.local_id)||null,p_empresa:str(b.company)||null,
     p_nombre_local:str(b.local_name)||null,p_plan:b.plan,p_rubro:str(b.rubro)||"gastronomia",
     p_email:typeof b.email==="string"?b.email:null,p_numero:typeof b.phone==="string"?b.phone:null});
   if(r.error||!r.data?.ok){
     // Solo limpiar el usuario recién creado cuando el servidor confirma que el alta no se guardó.
     const check=await userClient.rpc("gestlok_chat_local_account_admin",{p_accion:"listar"});
     if(!check.error&&Array.isArray(check.data)&&!check.data.some((x:Record<string,unknown>)=>x.user_id===id))await admin.auth.admin.deleteUser(id);
     return json(req,{error:r.error?.code==="23505"?"El local, usuario o número ya está asignado.":r.error?.code==="22023"?"Revisá los datos del local y el número.":"No se pudo completar el alta. Revisá el listado antes de reintentar."},400);
   }
   return json(req,r.data);
 }catch{
   return json(req,{error:"No se pudo completar la solicitud."},400);
 }
});
