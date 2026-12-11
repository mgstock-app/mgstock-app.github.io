/* El fragmento no viaja al servidor web ni en Referer. El destino siempre es la ruleta propia. */
(async () => {
  'use strict';
  const token = location.hash.slice(1);
  const status = document.getElementById('estado');
  if (!/^[A-Za-z0-9_-]{21}[AQgw]$/.test(token)) {
    status.textContent = 'Enlace incompleto. Pedí tu invitación al equipo de Mi Gusto.';
    return;
  }
  try {
    const bytes = new TextEncoder().encode('gestlok-ruleta-link-v1:' + token);
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    const hex = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
    location.replace('/ruleta/index.html#invite=' + hex);
  } catch {
    status.textContent = 'No pudimos abrir la ruleta. Volvé a abrir el enlace en tu navegador.';
  }
})();
