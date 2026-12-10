// Ruleta Mi Gusto — inicio de sesión con Google (invitación privada).
// Reemplaza el script anterior. Conservá index.html y style.css.
(() => {
  'use strict';
  const API = 'https://vgsepaaewbctjsjcpeta.supabase.co/functions/v1/ruleta-invitacion';
  const invitacion = new URLSearchParams(location.hash.slice(1)).get('invite');
  let local;
  const locales = {
    munro: { nombre: 'Mi Gusto Munro' },
    torcuato: { nombre: 'Mi Gusto Don Torcuato' }
  };
  const premios = ['5% OFF', '1 giro más', '10% OFF', '1 giro más', '15% OFF', '1 giro más', '1 lata de regalo', '1 giro más'];
  const $ = id => document.getElementById(id);
  const girar = $('girar');
  const rueda = document.querySelector('.ruleta');
  const resultado = $('resultado');
  const verificar = $('verificar');
  const email = $('email');
  const nombreLocal = $('nombre-local');
  if (!girar || !rueda || !resultado || !verificar || !email || !nombreLocal) {
    alert('Falta un elemento del HTML de la ruleta. Revisá los IDs.');
    return;
  }
  girar.disabled = true;
  email.style.display = 'none';
  verificar.style.display = 'none';
  const acceso = document.createElement('div');
  acceso.id = 'acceso-google';
  acceso.style.cssText = 'display:flex;justify-content:center;margin:16px auto;min-height:40px';
  verificar.before(acceso);
  const aviso = document.createElement('p');
  aviso.setAttribute('role', 'status');
  aviso.style.cssText = 'font-size:13px;margin:12px auto;max-width:320px';
  acceso.after(aviso);
  if (!invitacion || !/^[a-f0-9]{64}$/.test(invitacion)) {
    nombreLocal.textContent='Enlace inválido';
    aviso.textContent='Pedí tu invitación al equipo de Mi Gusto.';
    return;
  }
  const storageKey = 'ruleta-invitacion:' + invitacion;
  let sesion = sessionStorage.getItem(storageKey);
  let rotacion = 0, girando = false, autenticando = false;

  async function api(accion, datos = {}) {
    const res = await fetch(API, {
      method: 'POST', headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({accion, ...datos})
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.error) {
      const error = new Error(data.error || 'No se pudo conectar con la ruleta.');
      error.codigo = data.codigo;
      throw error;
    }
    return data;
  }
  function mostrarBloqueo(error) {
    if (error.codigo !== 'YA_PARTICIPASTE_OTRO_LOCAL') return false;
    girar.disabled = true;
    acceso.style.display = 'none';
    aviso.textContent = error.message;
    return true;
  }
  function mostrarPremio(data) {
    girar.disabled = true;
    resultado.textContent = '¡Ganaste ' + premios[data.premio_id - 1] + '! ' + (data.usado ? 'Cupón utilizado.' : 'Tu código: ' + data.codigo);
  }
  async function estado() {
    const data = await api('estado', {sesion});
    if (!local && data.sucursal) local = data.sucursal;
    if (local) nombreLocal.textContent = locales[local].nombre;
    acceso.style.display = 'none';
    aviso.textContent = 'Cuenta verificada.';
    if (data.codigo) {
      mostrarPremio(data);
    } else {
      girar.disabled = false;
    }
  }
  function cargarGoogle() {
    if (window.google?.accounts?.id) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.onload = resolve;
      script.onerror = () => reject(new Error('No se pudo cargar Google.'));
      document.head.append(script);
    });
  }
  async function iniciarGoogle() {
    girar.disabled = true;
    aviso.textContent = 'Cargando acceso con Google...';
    try {
      const [config] = await Promise.all([api('config', {invitacion}), cargarGoogle()]);
      if (!window.google?.accounts?.id) throw new Error('Google no está disponible.');
      local = config.sucursal;
      nombreLocal.textContent = locales[local].nombre;
      acceso.replaceChildren();
      acceso.style.display = 'flex';
      google.accounts.id.initialize({
        client_id: config.client_id,
        nonce: config.nonce,
        callback: confirmarGoogle,
        auto_select: false
      });
      google.accounts.id.renderButton(acceso, {theme:'outline', size:'large', text:'continue_with', shape:'pill', locale:'es', width:260});
      aviso.textContent = 'Ingresá con Google para participar. No se enviará ningún correo.';
    } catch (error) {
      aviso.textContent = error.message;
      const reintentar = document.createElement('button');
      reintentar.type = 'button';
      reintentar.textContent = 'Reintentar';
      reintentar.addEventListener('click', iniciarGoogle, {once:true});
      acceso.replaceChildren(reintentar);
      acceso.style.display = 'flex';
    }
  }
  async function confirmarGoogle(response) {
    if (autenticando) return;
    autenticando = true;
    aviso.textContent = 'Verificando tu cuenta...';
    try {
      const data = await api('google', {credential:response.credential});
      if (data.sucursal !== local || !data.sesion) throw new Error('Sesión inválida.');
      sesion = data.sesion;
      sessionStorage.setItem(storageKey, sesion);
      await estado();
    } catch (error) {
      sessionStorage.removeItem(storageKey);
      sesion = null;
      if (!mostrarBloqueo(error)) {
        acceso.style.display = 'flex';
        aviso.textContent = error.message + '. Volvé a cargar la página para reintentar.';
      }
    } finally { autenticando = false; }
  }
  girar.addEventListener('click', async () => {
    if (!sesion || girando || girar.disabled) return;
    girando = true; girar.disabled = true;
    try {
      const data = await api('girar', {sesion});
      const index = Number(data.premio_id) - 1;
      if (!Number.isInteger(index) || index < 0 || index > 7) throw new Error('Resultado inválido.');
      const destino = (360 - (22.5 + index * 45)) % 360;
      rotacion += 360 * 5 + (destino - rotacion % 360 + 360) % 360;
      rueda.style.transition = 'transform 4s cubic-bezier(.12,.72,.12,1)';
      rueda.style.transform = 'rotate(' + rotacion + 'deg)';
      await new Promise(resolve => setTimeout(resolve, 4100));
      if (data.giro_extra) {
        resultado.textContent = '¡Un giro más!';
        girar.disabled = false;
      } else {
        mostrarPremio(data);
      }
    } catch (error) {
      resultado.textContent = error.message;
      // Consultar el estado antes de permitir otro giro.
      try { await estado(); } catch { girar.disabled = true; }
    } finally { girando = false; }
  });
  if (sesion) {
    estado().catch(error => {
      sessionStorage.removeItem(storageKey); sesion = null;
      if (!mostrarBloqueo(error)) iniciarGoogle();
    });
  } else {
    iniciarGoogle();
  }
})();
