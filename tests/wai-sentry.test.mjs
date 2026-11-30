import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const code = readFileSync(new URL("../public/wai/sentry.js", import.meta.url), "utf8");
const html = readFileSync(new URL("../public/wai/index.html", import.meta.url), "utf8");
function simulate(host = "gestlok.com.ar", path = "/wai/", protocol = "https:") {
  const scripts = [];
  let options;
  const window = { Sentry: { init(value) { options = value; } } };
  const location = { origin: protocol + "//" + host, protocol, hostname: host, pathname: path };
  const document = { createElement: () => ({}), head: { appendChild: s => scripts.push(s) } };
  runInNewContext(code, { window, location, document, URL });
  if (window.sentryOnLoad) window.sentryOnLoad();
  return { scripts, options, window };
}
test("WAI production initializes monitoring before its application scripts, without a blocking CDN load", () => {
  assert.ok(html.indexOf('/wai/sentry.js?') < html.indexOf('/vendor/supabase.js'));
  const { scripts, options } = simulate();
  assert.equal(scripts.length, 1);
  assert.equal(scripts[0].async, true);
  assert.equal(scripts[0].referrerPolicy, "no-referrer");
  assert.match(scripts[0].src, /^https:\/\/js\.sentry-cdn\.com\/[a-f0-9]{32}\.min\.js$/);
  assert.equal(options.environment, "production");
  for (const [host, path, protocol] of [
    ["gestlok-prueba.vercel.app", "/wai/", "https:"],
    ["gestlok.com.ar", "/chat/wai/prueba/", "https:"],
    ["gestlok.com.ar", "/wai/", "http:"],
    ["localhost", "/wai/", "https:"]
  ]) assert.equal(simulate(host, path, protocol).scripts.length, 0);
});
test("WAI Sentry allowlists only app file, numeric location and safe error class", () => {
  const { options } = simulate();
  const sensitive = "private-conversation-phone-password";
  const hint = { attachments: [{ data: sensitive }] };
  const event = { event_id: "a".repeat(32), timestamp: 123, message: sensitive,
    request: { url: sensitive }, user: { email: sensitive }, extra: { password: sensitive },
    breadcrumbs: [{ message: sensitive }], contexts: { private: sensitive },
    exception: { values: [{ type: "TypeError", value: sensitive, stacktrace: { frames: [
      { filename: "https://gestlok.com.ar/chat/wai/wai.js?token=" + sensitive,
        lineno: 23, colno: 4, function: sensitive, context_line: sensitive },
      { filename: "https://evil.example/chat/wai/wai.js", lineno: 90 }
    ] } }] } };
  const clean = JSON.parse(JSON.stringify(options.beforeSend(event, hint)));
  assert.ok(!JSON.stringify(clean).includes(sensitive));
  assert.equal(hint.attachments.length, 0);
  assert.deepEqual(clean.exception.values[0], { type: "TypeError", value: "GESTLOK WAI: TypeError",
    stacktrace: { frames: [{ filename: "/chat/wai/wai.js", lineno: 23, colno: 4, in_app: true }] } });
  assert.equal(options.beforeSend({ message: sensitive }, {}), null);
  assert.equal(options.beforeSend({ exception: { values: [{ type: "Error", stacktrace: {
    frames: [{ filename: "https://evil.example/abc.js" }] } }] } }, {}), null);
  assert.equal(options.beforeBreadcrumb({}), null);
  assert.equal(options.beforeSendTransaction({}), null);
  assert.equal(options.beforeSendLog({}), null);
  assert.equal(options.sendDefaultPii, false);
  assert.equal(options.tracesSampleRate, 0);
  assert.equal(options.replaysOnErrorSampleRate, 0);
  assert.equal(options.enableLogs, false);
});

test("Operational web alerts send only fixed technical codes and throttle duplicates", () => {
  const { options, window } = simulate();
  const events = [];
  window.Sentry.captureEvent = event => events.push(event);
  window.GestlokWaiMonitor("delivery_delayed");
  window.GestlokWaiMonitor("delivery_delayed");
  window.GestlokWaiMonitor("private-phone-number");
  assert.equal(events.length, 1);
  const hint = { attachments: ["secret"] };
  const clean = JSON.parse(JSON.stringify(options.beforeSend({
    ...events[0], event_id: "a".repeat(32), user: { id: "private-phone-number" },
    request: { url: "secret" }, extra: { data: "secret" }
  }, hint)));
  assert.equal(clean.message, "GESTLOK WAI: delivery_delayed");
  assert.deepEqual(clean.tags, { app: "gestlok-wai-web", component: "web", wai_signal: "delivery_delayed" });
  assert.ok(!JSON.stringify(clean).includes("secret"));
  assert.ok(!JSON.stringify(clean).includes("private-phone"));
  assert.equal(hint.attachments.length, 0);
});
