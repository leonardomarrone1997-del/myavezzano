/* Service worker dell'anteprima di design v3 di MyAvezzano.
 *
 * Isolamento:
 *  - il file sta in /anteprima-design-v3/ ed è registrato con scope "./": per le regole dei
 *    service worker non può controllare pagine fuori da questa cartella. Il sito live (scope "/",
 *    con il suo service-worker.js) e le anteprime v2 non vengono né controllati né intercettati;
 *  - nel fetch rispondiamo solo a GET dello stesso origin dentro la cartella: tutto il resto
 *    (sito live, schede evento, Apple Maps, Commons) passa alla rete senza essere toccato;
 *  - all'attivazione cancelliamo solo le cache con il nostro prefisso, mai quelle di altri.
 *
 * Strategie:
 *  - HTML (navigazioni): prima la rete (4 s), la copia salvata solo offline;
 *  - dati/*.json, CSS, JS e manifest: copia salvata subito, aggiornata in background
 *    (stale-while-revalidate), così l'app si apre anche senza rete;
 *  - foto, icone e font: dalla cache se presenti.
 * Notifiche: nessun push dal server. Il worker mostra solo la notifica di prova che la pagina
 * chiede con registration.showNotification e, al tocco, apre l'anteprima su #notifiche.
 */
const VERSIONE = "v3-2026-12-18-1";
const PREFISSO = "myavezzano-anteprima-v3-";
const CACHE = PREFISSO + VERSIONE;
const AMBITO = new URL("./", self.location).pathname; // "/anteprima-design-v3/"

const GUSCIO = [
  "./",
  "./v3.css",
  "./v3.js",
  "./manifest.webmanifest",
  "./dati/attivita.json",
  "./dati/eventi.json",
  "./dati/paesi.json",
  "./dati/demo-coupon.json",
  "./dati/demo-notifiche.json",
  "./dati/foto.json",
  "./fonts/fraunces-latin-opsz.woff2",
  "./fonts/inter-latin-wght.woff2",
  "./icone/segno.svg",
  "./icone/apple-touch-icon.png",
  "./icone/icona-192.png",
  "./foto/avezzano-piazza-testata-640.avif",
  "./foto/avezzano-piazza-testata-640.webp",
  "./foto/avezzano-piazza-testata-640.jpg"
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

async function copiaPoiAggiorna(event, request) {
  const cache = await caches.open(CACHE);
  const salvata = await cache.match(request, { ignoreSearch: true });
  const dallaRete = fetch(request).then((r) => {
    if (r.ok && r.type === "basic") cache.put(request, r.clone());
    return r;
  });
  if (salvata) {
    event.waitUntil(dallaRete.catch(() => {}));
    return salvata;
  }
  return dallaRete;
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
  if (!nellAmbito(url)) return; // sito live, altre anteprime e domini esterni: nessun intervento

  if (request.mode === "navigate") {
    event.respondWith(paginaPrimaLaRete(request));
  } else if (/\.(json|css|js|webmanifest)$/.test(url.pathname)) {
    event.respondWith(copiaPoiAggiorna(event, request));
  } else if (/\.(avif|webp|jpg|png|svg|woff2)$/.test(url.pathname)) {
    event.respondWith(primaLaCache(request));
  }
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const destinazione = new URL("./#notifiche", self.location).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: false }).then((finestre) => {
      const aperta = finestre.find((f) => new URL(f.url).pathname.startsWith(AMBITO));
      if (aperta) return aperta.navigate(destinazione).then((f) => (f || aperta).focus());
      return self.clients.openWindow(destinazione);
    })
  );
});
