/* Monitoreo WAI: solo errores del código de la aplicación, sin datos del comercio. */
(function () {
  "use strict";
  if (location.protocol !== "https:" || location.hostname !== "gestlok.com.ar" ||
      !["/wai/", "/wai", "/wai/index.html"].includes(location.pathname)) return;
  const paths = new Set([
    "/chat/config.js", "/chat/access.js", "/chat/panel/panel.js",
    "/chat/wai/wai.js", "/wai/instalar.js", "/wai/sentry.js"
  ]);
  const types = new Set(["Error", "TypeError", "ReferenceError", "SyntaxError",
    "RangeError", "URIError", "EvalError", "AggregateError", "DOMException"]);
  function sourcePath(filename) {
    if (typeof filename !== "string") return null;
    try {
      const url = new URL(filename, location.origin);
      return url.origin === location.origin && paths.has(url.pathname) ? url.pathname : null;
    } catch (_) { return null; }
  }
  function integer(value) {
    return Number.isSafeInteger(value) && value >= 0 ? value : undefined;
  }
  const signals = new Set(["web_control_unavailable", "web_control_slow", "web_start_failed",
    "enabled_line_offline", "central_signal_missing", "delivery_delayed", "delivery_uncertain", "health_unavailable"]);
  const last = new Map(); let recent = [];
  window.GestlokWaiMonitor = function (code) {
    if (!signals.has(code) || !window.Sentry?.captureEvent) return;
    const t = Date.now(); recent = recent.filter(n => t - n < 3600000);
    if (t - (last.get(code) ?? -Infinity) < 1800000 || recent.length >= 4) return;
    last.set(code, t); recent.push(t);
    try { window.Sentry.captureEvent({ message: "GESTLOK WAI: " + code, tags: { wai_signal: code } }); } catch (_) {}
  };
  function sanitize(event, hint) {
    // Lista positiva: no copiar mensajes, URLs completas, DOM, usuarios,
    // breadcrumbs, solicitudes, respuestas, datos adicionales ni adjuntos.
    if (hint) hint.attachments = [];
    const signal = event.tags?.wai_signal;
    if (signals.has(signal)) return {
      event_id: /^[a-f0-9]{32}$/i.test(event.event_id || "") ? event.event_id : undefined,
      timestamp: Number.isFinite(event.timestamp) ? event.timestamp : undefined,
      platform: "javascript", level: "error", environment: "production",
      message: "GESTLOK WAI: " + signal,
      tags: { app: "gestlok-wai-web", component: "web", wai_signal: signal },
      fingerprint: ["gestlok-wai-web", signal]
    };
    const exceptions = [];
    for (const exception of (event.exception && event.exception.values || []).slice(-3)) {
      const frames = [];
      for (const frame of (exception.stacktrace && exception.stacktrace.frames || []).slice(-30)) {
        const filename = sourcePath(frame.filename);
        if (filename) frames.push({ filename, lineno: integer(frame.lineno),
          colno: integer(frame.colno), in_app: true });
      }
      if (!frames.length) continue;
      const type = types.has(exception.type) ? exception.type : "Error";
      exceptions.push({ type, value: "GESTLOK WAI: " + type,
        stacktrace: { frames } });
    }
    if (!exceptions.length) return null;
    const last = exceptions[exceptions.length - 1];
    const frame = last.stacktrace.frames[last.stacktrace.frames.length - 1];
    return {
      event_id: /^[a-f0-9]{32}$/i.test(event.event_id || "") ? event.event_id : undefined,
      timestamp: Number.isFinite(event.timestamp) ? event.timestamp : undefined,
      platform: "javascript", level: "error", environment: "production",
      tags: { app: "gestlok-wai-web" },
      fingerprint: ["gestlok-wai-web", last.type, frame.filename, String(frame.lineno || 0)],
      exception: { values: exceptions }
    };
  }
  window.sentryOnLoad = function () {
    window.Sentry.init({
      environment: "production",
      sendDefaultPii: false, sendClientReports: false, maxBreadcrumbs: 0,
      autoSessionTracking: false, enableLogs: false, tracesSampleRate: 0,
      replaysSessionSampleRate: 0, replaysOnErrorSampleRate: 0, profilesSampleRate: 0,
      integrations: defaults => defaults.filter(item =>
        ["GlobalHandlers", "Dedupe", "InboundFilters", "BrowserApiErrors"].includes(item.name)),
      beforeBreadcrumb: () => null,
      beforeSend: sanitize,
      beforeSendTransaction: () => null,
      beforeSendLog: () => null
    });
  };
  // Carga asíncrona: WAI debe seguir funcionando si el CDN está caído/bloqueado.
  const loader = document.createElement("script");
  loader.src = "https://js.sentry-cdn.com/872775421f951f6552777748792a304d.min.js";
  loader.crossOrigin = "anonymous";
  loader.referrerPolicy = "no-referrer";
  loader.async = true;
  document.head.appendChild(loader);
}());
