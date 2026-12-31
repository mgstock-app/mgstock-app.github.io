/* GESTLOK Chat · conexión pública. La clave anon se puede publicar: el chat solo habla con la función segura
 * «gestlok-chat», que valida todo y es la única que entra a la base. */
window.GESTLOK_CHAT_CONFIG = {
  // Pausa operativa reversible de WAI y notificaciones; no afecta datos.
  serviciosPausados: true,
  waiPanelLecturaMunro: true, // La tabla privada impone acceso y ventana; nunca activa el motor.
  waiComercial: true, // Panel nuevo; sin habilitar WhatsApp.
  waiComercialActivacion: false,
  waiComercialVinculoSimple: true,
  waiComercialAutoArranque: true, // Solo con autorización individual de arranque y corte general.
  waiComercialOrganizacion: true, // Sólo panel organizado; no activa WhatsApp.
  waiComercialBotonesNativos: true, // Preferencia por local; no activa WhatsApp ni las respuestas por sí sola.
  waiComercialMenuWhatsapp: true, // Preferencia por local; estado del motor y del menú siguen OFF en base.
  waiPiloto: null, // Ventana independiente; no activa push ni otros servicios.
  url: 'https://vgsepaaewbctjsjcpeta.supabase.co',
  funcion: 'https://vgsepaaewbctjsjcpeta.supabase.co/functions/v1/gestlok-chat',
  key: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZnc2VwYWFld2JjdGpzamNwZXRhIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTI1NDEwNjEsImV4cCI6MjEwODExNzA2MX0.WFeUP95DJAOOsiZ5BbBvqT1QURmA5KJLDjlDpwuU838'
};
