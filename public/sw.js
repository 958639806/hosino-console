const VERSION = new URL(location.href).searchParams.get("v") || "dev";
const CACHE = "hosino-assets-" + VERSION;
// Only trusted, public, revisioned files belonging to this build go into its cache.
const STATIC = new Set(["/api.js?v=2026.12.29","/app.css?v=2026.12.29","/app.js?v=2026.12.29","/call-audio.js?v=2026.12.29","/call-processor.js?v=2026.12.29","/companion.css?v=2026.12.29","/companion.js?v=2026.12.29","/conversation-lab.css?v=2026.12.29","/conversation-lab.js?v=2026.12.29","/cred-adapter.js?v=2026.12.29","/desk-six.css?v=2026.12.29","/desk-six.js?v=2026.12.29","/group-scenes.css?v=2026.12.29","/group-scenes.js?v=2026.12.29","/heartbeat-view.css?v=2026.12.29","/heartbeat-view.js?v=2026.12.29","/icon.svg?v=2026.12.29","/icons.css?v=2026.12.29","/icons.js?v=2026.12.29","/life-links.css?v=2026.12.29","/md.js?v=2026.12.29","/memory-constellation.css?v=2026.12.29","/memory-constellation.js?v=2026.12.29","/memory-sky.css?v=2026.12.29","/memory-sky.js?v=2026.12.29","/memsearch-adapter.js?v=2026.12.29","/model-collapse.js?v=2026.12.29","/monitoring.js?v=2026.12.29","/nook-cat.js?v=2026.12.29","/nook-pixels.js?v=2026.12.29","/nook-room.js?v=2026.12.29","/nook.css?v=2026.12.29","/nook.js?v=2026.12.29","/persona-compare.css?v=2026.12.29","/persona-compare.js?v=2026.12.29","/persona-rehearsal-language.js?v=2026.12.29","/persona-rehearsal-rules.js?v=2026.12.29","/persona-rehearsal.css?v=2026.12.29","/persona-rehearsal.js?v=2026.12.29","/plugin-center.js?v=2026.12.29","/promise-book.css?v=2026.12.29","/promise-book.js?v=2026.12.29","/promise-summary.js?v=2026.12.29","/purpose-search.js?v=2026.12.29","/qq-why.css?v=2026.12.29","/qq-why.js?v=2026.12.29","/rd/charts.js?v=2026.12.29","/rd/conversation.js?v=2026.12.29","/rd/life.js?v=2026.12.29","/rd/shell.js?v=2026.12.29","/rd/signals.js?v=2026.12.29","/rd/studio.css?v=2026.12.29","/rd/style.css?v=2026.12.29","/reply-performance.css?v=2026.12.29","/reply-performance.js?v=2026.12.29","/reply-trace.css?v=2026.12.29","/reply-trace.js?v=2026.12.29","/server-status-card.js?v=2026.12.29","/service-trends.css?v=2026.12.29","/service-trends.js?v=2026.12.29","/setting-changes.js?v=2026.12.29","/settings-health.css?v=2026.12.29","/settings-health.js?v=2026.12.29","/sky-edges.js?v=2026.12.29","/social-growth.css?v=2026.12.29","/social-growth.js?v=2026.12.29","/sub2api-status-card.js?v=2026.12.29","/theme.js?v=2026.12.29","/today-mood.js?v=2026.12.29","/trial-shelf.js?v=2026.12.29","/usage-detail.css?v=2026.12.29","/usage-detail.js?v=2026.12.29","/voice-preview.js?v=2026.12.29","/weekly-letter.css?v=2026.12.29","/weekly-letter.js?v=2026.12.29"]);
self.addEventListener("install", event => event.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  await cache.addAll(["/", "/offline.html"].map(url => new Request(url, {cache:"reload"})));
  await self.skipWaiting();
})()));
self.addEventListener("activate", event => event.waitUntil((async () => {
  const names = await caches.keys();
  await Promise.all(names.filter(k => /^hosino-(?:assets-|20\d\d\.|dev$)/.test(k) && k !== CACHE).map(k => caches.delete(k)));
  await self.clients.claim();
})()));
self.addEventListener("fetch", event => {
  const req = event.request, url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== location.origin || /^\/api(?:\/|$)/.test(url.pathname)) return;
  const nav = req.mode === "navigate";
  if (!nav && !STATIC.has(url.pathname+url.search)) return;
  const result = (async () => {
    const cache = await caches.open(CACHE).catch(() => null);
    const match = key => cache?.match(key).catch(() => undefined);
    if (!nav) {
      const hit = await match(req);
      if (hit) return {response:hit};
    }
    let response;
    try { response = await fetch(req, nav ? {cache:"no-cache"} : undefined); }
    catch (error) {
      const hit = nav && (await match("/") || await match("/offline.html"));
      if (hit) return {response:hit};
      throw error;
    }
    const home = ["/","/index.html"].includes(url.pathname) && /^text\/html\b/i.test(response.headers.get("content-type") || "");
    const save = cache && response.ok && response.status === 200 && !response.redirected && (!nav || home);
    return {response, saved:save ? cache.put(nav ? "/" : req, response.clone()).catch(() => {}) : undefined};
  })();
  event.respondWith(result.then(x => x.response));
  event.waitUntil(result.then(x => x.saved).catch(() => {}));
});
