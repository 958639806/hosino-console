const VERSION = new URL(location.href).searchParams.get("v") || "dev";
const CACHE = "hosino-assets-" + VERSION;
// Only trusted, public, revisioned files belonging to this build go into its cache.
const STATIC = new Set(["/api.js?v=2026.12.26","/app.css?v=2026.12.26","/app.js?v=2026.12.26","/call-audio.js?v=2026.12.26","/call-processor.js?v=2026.12.26","/companion.css?v=2026.12.26","/companion.js?v=2026.12.26","/conversation-lab.css?v=2026.12.26","/conversation-lab.js?v=2026.12.26","/cred-adapter.js?v=2026.12.26","/icon.svg?v=2026.12.26","/icons.css?v=2026.12.26","/icons.js?v=2026.12.26","/md.js?v=2026.12.26","/memory-constellation.css?v=2026.12.26","/memory-constellation.js?v=2026.12.26","/memory-sky.css?v=2026.12.26","/memory-sky.js?v=2026.12.26","/memsearch-adapter.js?v=2026.12.26","/model-collapse.js?v=2026.12.26","/monitoring.js?v=2026.12.26","/nook-cat.js?v=2026.12.26","/nook-pixels.js?v=2026.12.26","/nook-room.js?v=2026.12.26","/nook.css?v=2026.12.26","/nook.js?v=2026.12.26","/plugin-center.js?v=2026.12.26","/rd/charts.js?v=2026.12.26","/rd/conversation.js?v=2026.12.26","/rd/life.js?v=2026.12.26","/rd/shell.js?v=2026.12.26","/rd/signals.js?v=2026.12.26","/rd/studio.css?v=2026.12.26","/rd/style.css?v=2026.12.26","/server-status-card.js?v=2026.12.26","/sky-edges.js?v=2026.12.26","/sub2api-status-card.js?v=2026.12.26","/theme.js?v=2026.12.26","/today-mood.js?v=2026.12.26","/usage-detail.css?v=2026.12.26","/usage-detail.js?v=2026.12.26"]);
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
