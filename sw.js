/* Factotum – service worker unique des deux sites (Factotum à la racine, Factotum Expo sous expo/) : coques en cache, données « réseau d'abord, cache en secours ». */
const V = "factotum-4.87";
// Le mode admin (assets/admin.js) n'est pas pré-chargé chez les visiteurs : il entre en cache à la première connexion.
const SHELL = ["./", "index.html", "expo/", "expo/index.html", "expo/manifest.webmanifest", "assets/app.js?v=4.87", "assets/expo.js?v=4.87", "assets/factotum.css?v=4.87", "assets/charte.js?v=4.87",
  "assets/fonts/schibsted-400.woff2", "assets/fonts/schibsted-500.woff2", "assets/fonts/schibsted-700.woff2", "assets/fonts/schibsted-800.woff2",
  "assets/icon.svg", "assets/manifest.webmanifest", "assets/icon-180.png", "assets/icon-192.png", "assets/expo/icon.svg", "assets/expo/icon-180.png", "assets/expo/icon-192.png",
  "data/affiche.json", "data/journal.json", "data/lieux.json", "data/dispo.json", "data/liens.json", "data/envies.json", "data/deja-vu.json", "data/radar.json", "data/versions.json"];
self.addEventListener("install", (e) => { e.waitUntil(caches.open(V).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x !== V).map((x) => caches.delete(x)))).then(() => self.clients.claim()));
});
// Réseau d'abord, mais jamais d'attente sans fin (réseau faible, métro) : passé ATTENTE, la copie en cache répond
// et le réseau continue en arrière-plan pour la prochaine ouverture. Une réponse tirée du cache porte X-Factotum-Cache (bandeau du site).
// Une fois le réseau jugé lent, les requêtes des 30 s suivantes n'attendent plus que 300 ms (sinon les attentes s'additionnent).
const ATTENTE = 3500;
let lentDepuis = 0;
const duCache = async (req, key) => {
  const hit = await (await caches.open(V)).match(key || req, { ignoreSearch: !key });
  if (!hit) return null;
  const h = new Headers(hit.headers); h.set("X-Factotum-Cache", "1");
  return new Response(hit.body, { status: hit.status, statusText: hit.statusText, headers: h });
};
const networkFirst = (e, req, key) => {
  // Requête neuve (une requête de navigation ne se recopie pas avec des options sur Safari) ; no-cache contourne le cache HTTP de GitHub Pages.
  const net = fetch(new Request(req.url, { cache: "no-cache", credentials: "same-origin" })).then(async (r) => {
    if (r.ok) await (await caches.open(V)).put(key || req, r.clone());
    return r;
  });
  e.waitUntil(net.catch(() => {}));
  return new Promise((ok, ko) => {
    let fini = false;
    const repli = (err) => duCache(req, key).then((c) => { if (c && !fini) { fini = true; ok(c); } else if (err && !fini) { fini = true; ko(err); } });
    const t = setTimeout(() => { lentDepuis = Date.now(); repli(null); }, Date.now() - lentDepuis < 30000 ? 300 : ATTENTE);
    net.then((r) => { clearTimeout(t); lentDepuis = 0; if (!fini) { fini = true; ok(r); } }, (err) => { clearTimeout(t); repli(err); });
  });
};
const staleWhileRevalidate = async (req) => {
  const c = await caches.open(V), hit = await c.match(req);
  const net = fetch(req).then((r) => { if (r.ok) c.put(req, r.clone()); return r; }).catch(() => hit);
  return hit || net;
};
self.addEventListener("fetch", (e) => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== location.origin) return;
  if (/\.(enc|ics)$/.test(url.pathname)) return; // zone privée et flux : jamais en cache
  if (url.pathname.includes("/p/")) return; // pages de partage : laissées au réseau (elles renvoient vers le site)
  if (req.mode === "navigate") return e.respondWith(networkFirst(e, req, /\/expo\/(index\.html)?$/.test(url.pathname) ? "expo/index.html" : "index.html")); // chaque site a sa coque
  if (url.pathname.includes("/data/")) return e.respondWith(networkFirst(e, req));
  e.respondWith(staleWhileRevalidate(req));
});
