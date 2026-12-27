/* GESTLOK Chat · conexión pública. La clave anon se puede publicar: el chat solo habla con la función segura
 * «gestlok-chat», que valida todo y es la única que entra a la base. */
window.GESTLOK_CHAT_CONFIG = {
  // Pausa operativa reversible de WAI y notificaciones; no afecta datos.
  serviciosPausados: true,
  waiPiloto: Object.freeze({desde:'2026-12-27T19:10:00Z',hasta:'2026-12-27T19:15:00Z',locales:Object.freeze(['mi-gusto-torcuato'])}), // Ventana independiente; no activa push ni otros servicios.
  url: 'https://vgsepaaewbctjsjcpeta.supabase.co',
  funcion: 'https://vgsepaaewbctjsjcpeta.supabase.co/functions/v1/gestlok-chat',
  key: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZnc2VwYWFld2JjdGpzamNwZXRhIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTI1NDEwNjEsImV4cCI6MjEwODExNzA2MX0.WFeUP95DJAOOsiZ5BbBvqT1QURmA5KJLDjlDpwuU838'
};
