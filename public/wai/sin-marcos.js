/* GESTLOK WAI · protección contra clickjacking (QA S1, 29/11/2026).
 * GitHub Pages no permite enviar X-Frame-Options ni CSP frame-ancestors, así que se hace desde la página:
 * si otro sitio intenta mostrar el panel dentro de un iframe, no se dibuja nada y se abre fuera del marco.
 * Las páginas del mismo sitio (por ejemplo, la vista dividida de prueba) siguen pudiendo mostrarlo. */
(function () {
  var ajeno = false;
  try { ajeno = window.top !== window.self && window.top.location.origin !== window.location.origin; }
  catch (e) { ajeno = true; }
  if (!ajeno) return;
  document.documentElement.style.setProperty('display', 'none', 'important');
  try { window.top.location.replace(window.location.href); } catch (e) { /* el marco lo impide: la página queda en blanco */ }
})();
