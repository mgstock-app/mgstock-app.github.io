/* GESTLOK Chat · conexión pública. La clave anon se puede publicar: el chat solo habla con la función segura
 * «gestlok-chat», que valida todo y es la única que entra a la base. */
window.GESTLOK_CHAT_CONFIG = {
  // Pausa operativa reversible de WAI y notificaciones; no afecta datos.
  serviciosPausados: true,
  // Diagnóstico de lectura exclusivo Munro; no habilita WhatsApp ni otros servicios.
  waiPanelLecturaMunro: true,
  waiPanelLecturaMunroDesde: '2026-12-28T16:30:00Z',
  waiPanelLecturaMunroHasta: '2026-12-28T16:45:00Z',
  waiPiloto: null, // Ventana independiente; no activa push ni otros servicios.
  url: 'https://vgsepaaewbctjsjcpeta.supabase.co',
  funcion: 'https://vgsepaaewbctjsjcpeta.supabase.co/functions/v1/gestlok-chat',
  key: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZnc2VwYWFld2JjdGpzamNwZXRhIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTI1NDEwNjEsImV4cCI6MjEwODExNzA2MX0.WFeUP95DJAOOsiZ5BbBvqT1QURmA5KJLDjlDpwuU838'
};
