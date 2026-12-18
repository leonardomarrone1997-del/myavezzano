/* Service worker dell'anteprima di design v2 di MyAvezzano.
 *
 * Isolamento:
 *  - il file sta in /anteprima-design-v2/ ed è registrato con scope "./": per le regole dei
 *    service worker non può controllare pagine fuori da questa cartella, quindi il sito live
 *    (scope "/" con il suo service-worker.js) non viene né controllato né intercettato;
 *  - nel fetch rispondiamo solo a GET dello stesso origin dentro la cartella: tutto il resto
 *    (sito live, schede evento, OpenStreetMap, Commons) passa alla rete senza essere toccato;
 *  - all'attivazione cancelliamo solo le cache con il nostro prefisso, mai quelle del sito live.
 *
 * Strategie:
 *  - HTML (navigazioni): prima la rete, con 4 s di attesa; la copia salvata serve solo offline
 *    e viene sostituita a ogni visita online (niente HTML vecchio per sempre);
 *  - CSS, JS e manifest: copia salvata subito, aggiornata in background;
 *  - foto, icone e font: dalla cache se presenti (file con nome stabile, legati alla versione).
 * Aggiornamento: il nuovo worker aspetta; la pagina mostra "Aggiorna" e solo allora
 * gli chiede di subentrare (messaggio SALTA_ATTESA), così nessuna pagina aperta si rompe.
 */
const VERSIONE = "v2-2026-12-18-1";
const PREFISSO = "myavezzano-anteprima-v2-";
const CACHE = PREFISSO + VERSIONE;
const AMBITO = new URL("./", self.location).pathname; // "/anteprima-design-v2/"

const GUSCIO = [
  "./",
  "./v2.css",
  "./v2.js",
  "./manifest.webmanifest",
  "./fonts/fraunces-latin-opsz.woff2",
  "./fonts/inter-latin-wght.woff2",
  "./icone/segno.svg",
  "./icone/apple-touch-icon.png",
  "./icone/icona-192.png",
  "./foto/marsica-aerea-1x1-640.avif",
  "./foto/marsica-aerea-1x1-854.avif",
  "./foto/marsica-aerea-1x1-640.webp",
  "./foto/marsica-aerea-1x1-640.jpg"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(GUSCIO.map((url) => new Request(url, { cache: "reload" }))))
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((chiavi) => Promise.all(chiavi.filter((k) => k.startsWith(PREFISSO) && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.tipo === "SALTA_ATTESA") self.skipWaiting();
});

function nellAmbito(url) {
  return url.origin === self.location.origin && url.pathname.startsWith(AMBITO) && !url.pathname.endsWith("/sw.js");
}

function conTimeout(promessa, ms) {
  return new Promise((risolvi, rifiuta) => {
    const t = setTimeout(() => rifiuta(new Error("timeout")), ms);
    promessa.then((r) => { clearTimeout(t); risolvi(r); }, (e) => { clearTimeout(t); rifiuta(e); });
  });
}

async function paginaPrimaLaRete(request) {
  const cache = await caches.open(CACHE);
  try {
    const risposta = await conTimeout(fetch(request), 4000);
    if (risposta.ok && risposta.type === "basic") cache.put("./", risposta.clone());
    return risposta;
  } catch (errore) {
    return (await cache.match(request, { ignoreSearch: true })) || (await cache.match("./")) ||
      new Response("<!doctype html><meta charset=utf-8><title>Offline</title><p>Anteprima non disponibile offline: aprila una volta con la rete.</p>", { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } });
  }
}

async function copiaPoiAggiorna(request) {
  const cache = await caches.open(CACHE);
  const salvata = await cache.match(request);
  const dallaRete = fetch(request).then((r) => {
    if (r.ok && r.type === "basic") cache.put(request, r.clone());
    return r;
  }).catch(() => salvata);
  return salvata || dallaRete;
}

async function primaLaCache(request) {
  const cache = await caches.open(CACHE);
  const salvata = await cache.match(request);
  if (salvata) return salvata;
  const risposta = await fetch(request);
  if (risposta.ok && risposta.type === "basic") cache.put(request, risposta.clone());
  return risposta;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (!nellAmbito(url)) return; // sito live e domini esterni: nessun intervento

  if (request.mode === "navigate") {
    event.respondWith(paginaPrimaLaRete(request));
  } else if (/\.(css|js|webmanifest)$/.test(url.pathname)) {
    event.respondWith(copiaPoiAggiorna(request));
  } else if (/\.(avif|webp|jpg|png|svg|woff2)$/.test(url.pathname)) {
    event.respondWith(primaLaCache(request));
  }
});
