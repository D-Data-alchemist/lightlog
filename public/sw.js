// Lets the page open with no network. Reports are kept by the page itself, in IndexedDB.
const CACHE = "lightlog-v1";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== location.origin || url.pathname.startsWith("/api/")) return;

  // Built files have a hash in their name, so a saved copy is always right.
  const fixed = url.pathname.startsWith("/_next/static/");
  event.respondWith(fixed ? cacheFirst(request) : networkFirst(request));
});

async function cacheFirst(request) {
  return (await caches.match(request)) ?? save(request, await fetch(request));
}

async function networkFirst(request) {
  try {
    return await save(request, await fetch(request));
  } catch (error) {
    const copy = await caches.match(request);
    if (copy) return copy;
    throw error;
  }
}

async function save(request, response) {
  if (response.ok) (await caches.open(CACHE)).put(request, response.clone());
  return response;
}
