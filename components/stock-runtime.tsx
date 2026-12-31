"use client";

import { useEffect, useState } from "react";

// React owns the host; the preserved controller owns its table DOM.
let startup: Promise<void> | undefined;
const basePath = process.env.NEXT_PUBLIC_BASE_PATH || "";
function load(src: string) {
  return new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = basePath + src;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error(`No se pudo cargar ${src}`));
    document.body.appendChild(script);
  });
}
// Fetch independent, frequently used scripts in parallel while preserving their
// existing sequential execution order and module initialization dependencies.
function preloadStartupScripts(visitor: boolean) {
  const common = [
    "/vendor/supabase.js", "/stock/config.js?rev=pausa-20261222",
    "/stock/gestlok-offline.js?rev=offline-20261027-pausa-ahorro-20261222",
    "/stock/gestlok-commerce.js", "/stock/mi-gusto-conteo-morning.js?rev=recuperar-noche-20261117-pendientes-20261214",
    "/stock/mi-gusto-conteo.js?rev=torcuato-cuatro-turnos-20261130-excepcion-consumo5-categoria-activa-20261212-cierre-0200-20261215-movil-20261220-pausa-ahorro-20261222-buscar-20261227-debajo-decomiso-teclado",
    "/stock/gestlok-owner-areas.js?rev=munro-staff-sidebar-20261113-wai-duena-20261215",
    "/stock/gestlok-form-draft-guard.js?rev=sin-sugerencias-20261101",
    "/stock/gestlok-back.js?rev=atras-20261227",
    "/stock/app.js?rev=stock-local-cierre-0050-20261123-reinicio-20261208-cierre-0200-20261215-buscar-20261227-atras-ahorro-coincidencias-teclado",
  ];
  const privateScripts = [
    "/chat/access.js?v=20261128waivincular1",
    "/stock/gestlok-registration.js?rev=gerentes-20261123",
    "/stock/auth.js?rev=auth-employee-portal-20261208-pausa-ahorro-20261222-visibilidad-20261227",
    "/stock/gestlok-logout.js?rev=logout-profile-menu-20261107",
    "/stock/gestlok-pilot.js?rev=zayro-creadora-operativa-20261108",
    "/stock/gestlok-cami-monthly.js?rev=cami-monthly-20261106",
    "/stock/gestlok-zayro-admin.js?rev=zayro-diseno-tienda-20261109",
    "/stock/gestlok-tiendanube.js?rev=zayro-tiendanube-20261110",
    "/stock/gestlok-scanner-menu.js?rev=zayro-creadora-operativa-20261108",
    "/stock/gestlok-invites.js?rev=invite-google-20261107",
    "/stock/gestlok-molino.js?rev=pedidosya-20261109",
    // Solo descarga anticipada: cada módulo sigue EJECUTÁNDOSE en su orden original.
    "/stock/gestlok-updates.js?rev=avisos-solo-por-solicitud-20261113",
    "/stock/gestlok-push.js?rev=hq-push-20261125-pausa-ahorro-20261222",
    "/stock/munro-daily.js",
    "/stock/mi-gusto-cierre-online.js?rev=pya-simbolico-20261123-editar-cierre-20261127-comandas-20261213",
    "/stock/gestlok-chat-central.js?rev=chat-wai-accesos-20261128b-sin-central-mi-gusto-20261130-wai-atajo-local-20261214-wai-web-medianoche-visual-pausa-ahorro-20261222-wai-web-acceso",
    "/stock/gestlok-caja-diaria.js?rev=caja-integrada-20261104",
    "/stock/gestlok-creator-support.js?rev=creadora-permisos-20261108",
    "/stock/gestlok-contacto-web.js?rev=contacto-web-20261122",
    "/stock/gestlok-creator-home.js?rev=wai-integrado-20261128-pausa-ahorro-20261222-creadora-v2-20261231",
    "/stock/gestlok-role-switcher.js?rev=roles-logout-profile-20261107",
  ];
  for (const src of visitor ? common : [...common, ...privateScripts]) {
    const link = document.createElement("link");
    link.rel = "preload";
    link.as = "script";
    link.href = basePath + src;
    document.head.appendChild(link);
  }
}

export function StockRuntime() {
  const [error, setError] = useState(false);
  useEffect(() => {
    let active = true;
    // Prevent duplicate listeners and subscriptions under Strict Mode.
    startup ??= (async () => {
      preloadStartupScripts(new URLSearchParams(location.search).get("demo") === "1");
      await load("/stock/gestlok-pwa-update.js?rev=cerrar-aviso-20261118");
      await load("/vendor/supabase.js");
      await load("/stock/config.js?rev=pausa-20261222");
      // Modo sin conexión de ambas áreas: debe cargarse antes de crear el cliente de Supabase.
      await load("/stock/gestlok-offline.js?rev=offline-20261027-pausa-ahorro-20261222");
      // La demo usa EXACTAMENTE los módulos operativos de GestLok, pero nunca la
      // autenticación, las claves privilegiadas ni el backend de empresas reales.
      const visitor = new URLSearchParams(location.search).get("demo") === "1";
      if (!visitor) await load("/chat/access.js?v=20261128waivincular1");
      if (!visitor) await load("/stock/gestlok-registration.js?rev=gerentes-20261123");
      if (!visitor) await load("/stock/gestlok-invites.js?rev=invite-google-20261107");
      await load(visitor ? "/stock/gestlok-visitor-demo.js" : "/stock/auth.js?rev=auth-employee-portal-20261208-pausa-ahorro-20261222-visibilidad-20261227");
      // Perfil seguro: salida dentro de Mi perfil, también accesible para cuentas pendientes.
      if (!visitor) await load("/stock/gestlok-logout.js?rev=logout-profile-menu-20261107");
      if (!visitor) await load("/stock/gestlok-ios-install.js?rev=ios-home-screen-20261030");
      await load("/stock/gestlok-updates.js?rev=avisos-solo-por-solicitud-20261113");
      if (!visitor) await load("/stock/gestlok-push.js?rev=hq-push-20261125-pausa-ahorro-20261222");
      await load("/stock/munro-daily.js");
      await load("/stock/mi-gusto-resenas.js?rev=ruleta-juga-y-gana-20261211");
      if (!visitor) await load("/stock/mi-gusto-resenas-contactos.js?rev=ruleta-eliminar-creadora-20261211");
      if (!visitor) await load("/stock/gestlok-reclamos-internos.js?rev=reclamos-global-20261029");
      if (!visitor) await load("/stock/mi-gusto-cierre-online.js?rev=pya-simbolico-20261123-editar-cierre-20261127-comandas-20261213");
      if (!visitor) await load("/stock/mi-gusto-conteo-morning.js?rev=recuperar-noche-20261117-pendientes-20261214");
      if (!visitor) await load("/stock/mi-gusto-conteo.js?rev=torcuato-cuatro-turnos-20261130-excepcion-consumo5-categoria-activa-20261212-cierre-0200-20261215-movil-20261220-pausa-ahorro-20261222-buscar-20261227-debajo-decomiso-teclado");
      if (!visitor) await load("/stock/gestlok-chat-central.js?rev=chat-wai-accesos-20261128b-sin-central-mi-gusto-20261130-wai-atajo-local-20261214-wai-web-medianoche-visual-pausa-ahorro-20261222-wai-web-acceso");
      await load("/stock/munro-motos.js?rev=motos-autoguardado-20261113");
      await load("/stock/gestlok-commerce.js");
      if (!visitor) await load("/stock/gestlok-pilot.js?rev=zayro-creadora-operativa-20261108");
      if (!visitor) await load("/stock/gestlok-mis-productos.js?rev=cami-belisa-descarga-v2-20261113");
      if (!visitor) await load("/stock/gestlok-tiendanube.js?rev=zayro-tiendanube-20261110");
      if (!visitor) await load("/stock/gestlok-cami-monthly.js?rev=cami-monthly-20261106");
      if (!visitor) await load("/stock/gestlok-zayro-admin.js?rev=zayro-diseno-tienda-20261109");
      if (!visitor) await load("/stock/gestlok-scanner-menu.js?rev=zayro-tiendanube-20261110");
      if (!visitor) await load("/stock/gestlok-pedidos.js?rev=zayro-creadora-operativa-20261108");
      if (!visitor) await load("/stock/gestlok-precios-stock.js?rev=zayro-creadora-operativa-20261108");
      if (!visitor) await load("/stock/gestlok-future-pricing.js?rev=precios-locales-20261029");
      // PedidosYa: exclusivo de Molino Café · Acassuso (el servidor valida empresa y sucursal).
      if (!visitor) await load("/stock/gestlok-molino-pya.js?rev=pedidosya-categorias-v2-20261113");
      if (!visitor) await load("/stock/gestlok-molino.js?rev=pedidosya-20261109");
      // Caja diaria por empresa (pedido #200): el servidor decide qué empresa la ve.
      if (!visitor) await load("/stock/gestlok-caja-diaria.js?rev=caja-integrada-20261104");
      if (!visitor) await load("/stock/gestlok-scanner-invites.js");
      await load("/stock/gestlok-owner-areas.js?rev=munro-staff-sidebar-20261113-wai-duena-20261215");
      await load("/stock/gestlok-creator-mode.js?rev=creadora-inicio-20261026");
      await load("/stock/gestlok-creator-support.js?rev=creadora-permisos-20261108");
      // NFC y QR: solo la creadora. La librería de QR se carga antes del panel que la usa.
      if (!visitor) await load("/vendor/qrcode-generator.js");
      if (!visitor) await load("/stock/gestlok-nfc-qr.js?rev=nfc-chat-20261123");
      // Mensajes web (Contacto de gestlok.com.ar): solo la creadora; el servidor lo valida.
      if (!visitor) await load("/stock/gestlok-contacto-web.js?rev=contacto-web-20261122");
      await load("/stock/gestlok-creator-home.js?rev=wai-integrado-20261128-pausa-ahorro-20261222-creadora-v2-20261231");
      await load("/stock/gestlok-tienda.js");
      if (visitor) await load("/stock/gestlok-demo-horarios.js");
      await load("/stock/gestlok-demo.js");
      await load("/stock/gestlok-demo-metrics.js");
      await load("/stock/gestlok-creator.js?rev=el-molino-pendiente-20261107");
      if (!visitor) await load("/stock/gestlok-support.js?rev=burbuja-arrastrable-20261113");
      // Modo diseño: solo la creadora ve el botón; los cambios se leen por empresa.
      if (!visitor) await load("/stock/gestlok-design-mode.js?rev=modo-diseno-lateral-20261109");
      if (!visitor) await load("/stock/gestlok-role-switcher.js?rev=roles-logout-profile-20261107");
      await load("/stock/gestlok-provider-pdf.js");
      // Preservación global de entradas antes de iniciar la app.
      await load("/stock/gestlok-form-draft-guard.js?rev=sin-sugerencias-20261101");
      await load("/stock/gestlok-back.js?rev=atras-20261227");
      // Versioned URLs prevent installed PWAs from reusing older registration controllers.
      await load("/stock/app.js?rev=stock-local-cierre-0050-20261123-reinicio-20261208-cierre-0200-20261215-buscar-20261227-atras-ahorro-coincidencias-teclado");
      await load("/stock/gestlok-sidebar-polish.js?rev=white-20261028-v2");
      await load("/stock/gestlok-mobile-dock.js?rev=torcuato-conteo-atajos-20261130-wai-web");
      if (!visitor) await load("/stock/gestlok-navigation-editor.js?rev=wai-atajo-local-20261214-wai-web");
      if (visitor) await load("/stock/gestlok-demo-pagos.js?rev=pagos-online-20261029");
      if (visitor) await load("/stock/gestlok-demo-tour.js?rev=pagos-online-20261029");
    })();
    startup.catch(() => { startup = undefined; if (active) setError(true); });
    return () => { active = false; };
  }, []);
  return error ? (
    <div role="alert" style={{ position: "fixed", bottom: 16, left: 16, zIndex: 9999, background: "white", padding: 20 }}>
      No se pudo iniciar la aplicación. Revisá la conexión.{" "}
      <button onClick={() => window.location.reload()}>Reintentar</button>
    </div>
  ) : null;
}


