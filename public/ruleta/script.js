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
  const nombre = document.getElementById('nombre');
  const telefono = document.getElementById('telefono');
  const formulario = document.getElementById('datos-cliente');
  const participar = document.getElementById('participar');
  let rotacion = 0, girando = false, registrando = false;

  async function api(accion, datos = {}) {
    const res = await fetch(API, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({...datos, accion, invitacion})
    });
    const data = await res.json();
    if (!res.ok || data.error) throw new Error(data.error || 'No se pudo conectar con la ruleta.');
    if (!Object.hasOwn(locales, data.sucursal)) throw new Error('Sucursal inválida.');
    nombreLocal.textContent = locales[data.sucursal];
    return data;
  }

  function mostrarPremio(data) {
    formulario.hidden = true;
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
    if (data.codigo) {
      mostrarPremio(data);
    } else if (data.registrado === true) {
      formulario.hidden = true;
      participar.disabled = true;
      girar.disabled = false;
      resultado.textContent = '';
    } else {
      formulario.hidden = false;
      participar.disabled = registrando;
      girar.disabled = true;
      resultado.textContent = 'Completá tus datos para participar.';
    }
  }

  girar.disabled = true;
  if (!invitacion || !/^[a-f0-9]{64}$/.test(invitacion)) {
    resultado.textContent = 'Pedí tu enlace individual al equipo de Mi Gusto.';
    return;
  }

  // Validar y registrar antes de permitir el giro.
  formulario.addEventListener('submit', async evento => {
    evento.preventDefault();
    if (registrando || participar.disabled) return;
    const nombreCliente = nombre.value.trim();
    const telefonoCliente = telefono.value.trim();
    const digitos = telefonoCliente.replace(/\D/g, '');
    if (nombreCliente.length < 3 || nombreCliente.length > 120 || !/\p{L}/u.test(nombreCliente)) {
      resultado.textContent = 'Ingresá un nombre válido.';
      nombre.focus();
      return;
    }
    if (!/^\+?[0-9 .()-]+$/.test(telefonoCliente) || digitos.length < 10 || digitos.length > 15) {
      resultado.textContent = 'Ingresá un teléfono válido.';
      telefono.focus();
      return;
    }
    registrando = true;
    participar.disabled = true;
    resultado.textContent = 'Guardando tus datos…';
    try {
      const datosCliente = {nombre: nombreCliente, telefono: telefonoCliente};
      await api('registrar', datosCliente);
      await estado();
    } catch (error) {
      girar.disabled = true;
      resultado.textContent = error.message;
      // Si la respuesta se perdió, el estado permite recuperar el registro confirmado.
      try {
        const mensaje = resultado.textContent;
        await estado();
        if (!formulario.hidden) resultado.textContent = mensaje;
      } catch { /* El cliente podrá reintentar. */ }
    } finally {
      registrando = false;
      participar.disabled = formulario.hidden;
    }
  });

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
