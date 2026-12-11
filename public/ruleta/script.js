// Ruleta Mi Gusto. El enlace contiene una invitación única de Gestlok.
(() => {
  'use strict';
  const API = 'https://vgsepaaewbctjsjcpeta.supabase.co/functions/v1/ruleta-invitacion';
  const invitacion = new URLSearchParams(location.hash.slice(1)).get('invite');
  const locales = {munro: 'Mi Gusto Munro', torcuato: 'Mi Gusto Don Torcuato'};
  const premios = ['5% OFF', '1 giro más', '10% OFF', '1 giro más', '15% OFF', '1 giro más', '1 lata de regalo', '1 giro más'];
  const girar = document.getElementById('girar');
  const rueda = document.querySelector('.ruleta');
  const resultado = document.getElementById('resultado');
  const nombreLocal = document.getElementById('nombre-local');
  let rotacion = 0, girando = false;

  async function api(accion) {
    const res = await fetch(API, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({accion, invitacion})
    });
    const data = await res.json();
    if (!res.ok || data.error) throw new Error(data.error || 'No se pudo conectar con la ruleta.');
    if (!Object.hasOwn(locales, data.sucursal)) throw new Error('Sucursal inválida.');
    nombreLocal.textContent = locales[data.sucursal];
    return data;
  }

  function mostrarPremio(data) {
    girar.disabled = true;
    resultado.textContent = '¡Ganaste ' + premios[data.premio_id - 1] + '! ' +
      (data.usado ? 'Cupón utilizado.' : 'Tu código: ' + data.codigo);
  }

  function mostrarError(error) {
    resultado.textContent = error.message + ' Volvé a abrir el enlace para consultar tu premio.';
    girar.disabled = true;
  }

  async function estado() {
    const data = await api('estado');
    if (data.codigo) mostrarPremio(data);
    else girar.disabled = false;
  }

  girar.disabled = true;
  if (!invitacion || !/^[a-f0-9]{64}$/.test(invitacion)) {
    resultado.textContent = 'Pedí tu enlace individual al equipo de Mi Gusto.';
    return;
  }

  girar.addEventListener('click', async () => {
    if (girando || girar.disabled) return;
    girando = true;
    girar.disabled = true;
    resultado.textContent = '';
    try {
      const data = await api('girar');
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
      } else mostrarPremio(data);
    } catch (error) {
      try {
        await estado();
        if (!girar.disabled) resultado.textContent = 'No se completó el giro. Intentá otra vez.';
      } catch { mostrarError(error); }
    } finally { girando = false; }
  });

  estado().catch(mostrarError);
})();
