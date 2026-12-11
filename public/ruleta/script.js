// Ruleta Mi Gusto. El enlace contiene una invitación única de Gestlok.
(() => {
  'use strict';
  const API = 'https://vgsepaaewbctjsjcpeta.supabase.co/functions/v1/ruleta-invitacion';
  const invitacion = new URLSearchParams(location.hash.slice(1)).get('invite');
  const locales = {
    munro: {nombre: 'Mi Gusto Munro', whatsapp: '5491171446654'},
    torcuato: {nombre: 'Mi Gusto Don Torcuato', whatsapp: '5491176617182'}
  };
  const premios = ['5% OFF', '1 giro más', '10% OFF', '1 giro más', '15% OFF', '1 giro más', '1 lata de regalo', '1 giro más'];
  const girar = document.getElementById('girar');
  const rueda = document.querySelector('.ruleta');
  const resultado = document.getElementById('resultado');
  const nombreLocal = document.getElementById('nombre-local');
  const nombre = document.getElementById('nombre');
  const telefono = document.getElementById('telefono');
  const formulario = document.getElementById('datos-cliente');
  const participar = document.getElementById('participar');
  const marco = document.getElementById('marco-ruleta');
  const cartel = document.getElementById('premio-cartel');
  const tituloPremio = document.getElementById('premio-titulo');
  const nombrePremio = document.getElementById('premio-nombre');
  const detallePremio = document.getElementById('premio-detalle');
  const codigoPremio = document.getElementById('premio-codigo');
  const whatsapp = document.getElementById('premio-whatsapp');
  let rotacion = 0, girando = false, registrando = false;

  async function api(accion, datos = {}) {
    const res = await fetch(API, {
      method: 'POST',
      // El servidor lee JSON desde el texto. Evita una solicitud CORS previa.
      headers: {'Content-Type': 'text/plain;charset=UTF-8'},
      body: JSON.stringify({...datos, accion, invitacion})
    });
    const data = await res.json();
    if (!res.ok || data.error) throw new Error(data.error || 'No se pudo conectar con la ruleta.');
    if (!Object.hasOwn(locales, data.sucursal)) throw new Error('Sucursal inválida.');
    nombreLocal.textContent = locales[data.sucursal].nombre;
    return data;
  }

  function mostrarPremio(data) {
    const premio = premios[Number(data.premio_id) - 1];
    if (!premio || !data.codigo || premio === '1 giro más') throw new Error('Resultado inválido.');
    formulario.hidden = true;
    participar.disabled = true;
    girar.disabled = true;
    // La pantalla final reemplaza el juego una vez confirmado el premio.
    marco.hidden = true;
    girar.hidden = true;
    tituloPremio.textContent = data.usado ? 'PREMIO UTILIZADO' : '¡GANASTE!';
    nombrePremio.textContent = premio;
    detallePremio.textContent = data.usado ? 'Este cupón ya fue canjeado.' : 'en tu próximo pedido';
    codigoPremio.textContent = data.codigo;
    whatsapp.hidden = Boolean(data.usado);
    if (data.usado) {
      whatsapp.removeAttribute('href');
    } else {
      const local = locales[data.sucursal];
      const mensaje = '¡Hola, ' + local.nombre + '! Gané ' + premio +
        ' en la ruleta. Mi código es ' + data.codigo + '. Quiero canjear mi premio. ¡Gracias!';
      whatsapp.href = 'https://wa.me/' + local.whatsapp + '?text=' + encodeURIComponent(mensaje);
    }
    resultado.textContent = '¡Ganaste ' + premio + '! ' +
      (data.usado ? 'Cupón utilizado.' : 'Tu código: ' + data.codigo);
    resultado.classList.add('solo-lectores');
    cartel.hidden = false;
    tituloPremio.focus();
  }

  function mostrarError(error) {
    resultado.textContent = error.message + ' Volvé a abrir el enlace para consultar tu premio.';
    girar.disabled = true;
  }

  function aplicarEstado(data) {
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

  async function estado() {
    aplicarEstado(await api('estado'));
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
    participar.textContent = 'Guardando…';
    resultado.textContent = 'Guardando tus datos…';
    try {
      const datosCliente = {nombre: nombreCliente, telefono: telefonoCliente};
      const data = await api('registrar', datosCliente);
      aplicarEstado(data);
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
      participar.textContent = 'Participar';
    }
  });

  // Comenzamos el movimiento al tocar el botón, sin esperar a Supabase.
  // El servidor sigue decidiendo el premio; la rueda solo se detiene al confirmarlo.
  const ciclo = 650;
  function iniciarMovimiento() {
    rueda.style.transition = 'none';
    return rueda.animate([
      {transform: 'rotate(' + rotacion + 'deg)'},
      {transform: 'rotate(' + (rotacion + 360) + 'deg)'}
    ], {duration: ciclo, iterations: Infinity, easing: 'linear'});
  }

  function detenerMovimiento(animacion) {
    if (!animacion) return;
    rotacion += ((Number(animacion.currentTime) || 0) % ciclo) / ciclo * 360;
    rueda.style.transform = 'rotate(' + rotacion + 'deg)';
    animacion.cancel();
  }

  girar.addEventListener('click', async () => {
    if (girando || girar.disabled) return;
    girando = true;
    girar.disabled = true;
    girar.textContent = 'Girando…';
    resultado.textContent = '¡Mucha suerte!';
    let animacion;
    try {
      animacion = iniciarMovimiento();
      const data = await api('girar');
      const index = Number(data.premio_id) - 1;
      if (!Number.isInteger(index) || index < 0 || index > 7) throw new Error('Resultado inválido.');
      detenerMovimiento(animacion);
      animacion = null;
      const destino = (360 - (22.5 + index * 45)) % 360;
      rotacion += 360 * 2 + (destino - rotacion % 360 + 360) % 360;
      // Fijar el ángulo actual antes de iniciar la frenada.
      void rueda.offsetWidth;
      rueda.style.transition = 'transform 1.8s cubic-bezier(.13,.63,.18,1)';
      rueda.style.transform = 'rotate(' + rotacion + 'deg)';
      await new Promise(resolve => setTimeout(resolve, 1850));
      if (data.giro_extra) {
        resultado.textContent = '¡Un giro más!';
        girar.disabled = false;
      } else mostrarPremio(data);
    } catch (error) {
      detenerMovimiento(animacion);
      try {
        await estado();
        if (!girar.disabled) resultado.textContent = 'No se completó el giro. Intentá otra vez.';
      } catch { mostrarError(error); }
    } finally {
      girando = false;
      girar.textContent = 'Girar Ruleta';
    }
  });

  estado().catch(mostrarError);
})();
