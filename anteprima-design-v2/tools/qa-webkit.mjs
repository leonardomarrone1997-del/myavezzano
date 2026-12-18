// QA dell'anteprima v2 in WebKit (motore di Safari) con viewport iPhone.
// Uso:
//   PLAYWRIGHT_BROWSERS_PATH=<cartella con webkit> node anteprima-design-v2/tools/qa-webkit.mjs [url] [cartella-screenshot]
// Prerequisiti: Playwright con WebKit installato e la pagina servita in locale, per esempio
//   python3 -m http.server 4310 --bind 127.0.0.1   (dalla radice del repository)
//
// Controlli: overflow orizzontale, barra in basso dentro lo schermo e sopra la zona sicura,
// target touch >= 44px, input >= 16px, errori in console, richieste fuori dall'origine,
// manifest valido e con scope limitato, service worker registrato con scope della sola anteprima,
// modalità standalone simulata, fogli modali (hub ed evento) e tastiera; come controlli secondari
// desktop 1440/1024, riflusso a 320 px, zoom pagina 200% e testo al 200%.
// Le zone sicure non sono emulate da WebKit headless: le simuliamo assegnando le variabili CSS
// --sicuro-alto/--sicuro-basso (in produzione arrivano da env(safe-area-inset-*)).

import { createRequire } from "node:module";
import { mkdir } from "node:fs/promises";

const require = createRequire(import.meta.url);
const playwrightPath = process.env.PLAYWRIGHT_MODULE || "/opt/node-tools/node_modules/playwright/index.js";
const { webkit, chromium } = require(playwrightPath);

const URL_BASE = process.argv[2] || "http://127.0.0.1:4310/anteprima-design-v2/";
const CARTELLA = process.argv[3] || "qa-screenshot";
const ORIGINE = new URL(URL_BASE).origin;
const DSF = Number(process.env.QA_DSF || 1);

const IPHONE_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1";
const PROFILI = [
  { nome: "iphone-390x844", w: 390, h: 844, alto: 47, basso: 34 },
  { nome: "iphone-393x852", w: 393, h: 852, alto: 59, basso: 34 },
  { nome: "iphone-430x932", w: 430, h: 932, alto: 59, basso: 34 },
  { nome: "android-360x780", w: 360, h: 780, alto: 0, basso: 0, secondario: true },
  { nome: "iphone-orizzontale-844x390", w: 844, h: 390, alto: 0, basso: 21, sx: 47, dx: 47, secondario: true }
];

const risultati = [];
const esito = (profilo, controllo, ok, dettaglio = "") => {
  risultati.push({ profilo, controllo, ok, dettaglio });
  console.log(`${ok ? "OK  " : "FAIL"} [${profilo}] ${controllo}${dettaglio ? ` — ${dettaglio}` : ""}`);
};

async function zoneSicure(page, p) {
  await page.addStyleTag({ content: `:root{--sicuro-alto:${p.alto}px;--sicuro-basso:${p.basso}px;--sicuro-sx:${p.sx || 0}px;--sicuro-dx:${p.dx || 0}px}` });
  // su iPhone env() vale già al primo disegno: qui la zona sicura arriva dopo, quindi
  // facciamo rifare a v2.js la misura dei palchi come dopo una rotazione
  await page.evaluate(() => window.dispatchEvent(new Event("resize")));
}

async function scattaA(page, p, nome, y) {
  await page.evaluate((top) => window.scrollTo(0, top), y);
  await page.waitForTimeout(450);
  await page.screenshot({ path: `${CARTELLA}/${p.nome}-${nome}.png` });
}

async function provaProfilo(browser, p, { standalone = false } = {}) {
  const contesto = await browser.newContext({
    viewport: { width: p.w, height: p.h },
    deviceScaleFactor: DSF,
    isMobile: true,
    hasTouch: true,
    userAgent: IPHONE_UA,
    reducedMotion: "reduce",
    serviceWorkers: "allow"
  });
  if (standalone) await contesto.addInitScript(() => { Object.defineProperty(window.navigator, "standalone", { get: () => true }); });
  const page = await contesto.newPage();
  const errori = [];
  const esterne = [];
  page.on("console", (m) => { if (m.type() === "error") errori.push(m.text()); });
  page.on("pageerror", (e) => errori.push(String(e)));
  page.on("request", (r) => { if (!r.url().startsWith(ORIGINE) && !r.url().startsWith("data:")) esterne.push(r.url()); });
  const etichetta = p.nome + (standalone ? "-standalone" : "");

  await page.goto(URL_BASE, { waitUntil: "networkidle" });
  await zoneSicure(page, p);
  await page.waitForTimeout(600);

  const misure = await page.evaluate(() => {
    const de = document.documentElement;
    const tab = document.querySelector(".schede").getBoundingClientRect();
    const voci = [...document.querySelectorAll(".schede__voce")].map((v) => { const r = v.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; });
    const input = getComputedStyle(document.querySelector("#campo-ricerca")).fontSize;
    const tocchi = [...document.querySelectorAll(".chip, .azione, .evento__riga, .voce, .tasto-chiudi, .paese, .tappe a")]
      .filter((el) => el.offsetParent !== null)
      .map((el) => { const r = el.getBoundingClientRect(); return { h: r.height, testo: el.textContent.trim().slice(0, 30) }; })
      .filter((x) => x.h > 0 && x.h < 44);
    return {
      scrollW: de.scrollWidth, clientW: de.clientWidth, altezza: de.scrollHeight,
      tabBottom: Math.round(tab.bottom), tabTop: Math.round(tab.top), innerH: window.innerHeight,
      paddingTab: getComputedStyle(document.querySelector(".schede")).paddingBottom,
      voci, input, tocchi,
      standalone: document.documentElement.classList.contains("standalone"),
      hudSottoTitolo: (() => {
        const titolo = document.querySelector(".decollo__titolo").getBoundingClientRect();
        const hud = document.querySelector(".palco--decollo > .hud").getBoundingClientRect();
        const palco = document.querySelector(".palco--decollo").getBoundingClientRect();
        return hud.top >= titolo.bottom - 1 && hud.bottom <= palco.bottom + 1;
      })(),
      installaVisibile: !document.querySelector("[data-installa]").hidden
    };
  });
  esito(etichetta, "nessun overflow orizzontale", misure.scrollW <= misure.clientW, `${misure.scrollW}/${misure.clientW}`);
  esito(etichetta, "barra in basso agganciata al bordo", misure.tabBottom === misure.innerH, `bottom ${misure.tabBottom} / innerHeight ${misure.innerH}, padding zona sicura ${misure.paddingTab}`);
  esito(etichetta, "voci della barra >= 44px", misure.voci.every(([w, h]) => w >= 44 && h >= 44), JSON.stringify(misure.voci));
  esito(etichetta, "input di ricerca >= 16px", parseFloat(misure.input) >= 16, misure.input);
  esito(etichetta, "dati di volo dell'apertura sotto il titolo, dentro il palco", misure.hudSottoTitolo);
  esito(etichetta, "target touch >= 44px", misure.tocchi.length === 0, misure.tocchi.map((t) => `${t.testo}:${Math.round(t.h)}`).join(", "));
  if (standalone) {
    esito(etichetta, "modalità standalone rilevata, guida installazione nascosta", misure.standalone && !misure.installaVisibile);
  } else {
    esito(etichetta, "guida installazione iOS visibile in Safari", misure.installaVisibile);
  }

  // Screenshot delle tappe: posizioni calcolate sugli elementi reali
  const posizioni = await page.evaluate(() => {
    const y = (sel, extra = 0) => { const el = document.querySelector(sel); return el ? Math.round(el.getBoundingClientRect().top + window.scrollY + extra) : 0; };
    const h = window.innerHeight;
    return {
      "01-hero": 0,
      "02-foglio-apertura": y("#volo .foglio", -h * 0.45),
      "03-avezzano-mirino": y("#avezzano"),
      "04-piazza-arco": y("#avezzano") + h,
      "05-foglio-avezzano": y("#avezzano .foglio", -h * 0.5),
      "06-rotta": y(".rotta", -h * 0.15),
      "07-tagliacozzo": y("#tagliacozzo"),
      "08-celano": y("#celano"),
      "09-calendario": y("#eventi"),
      "10-servizi": y("#servizi"),
      "11-crediti": y("#crediti")
    };
  });
  const elenco = p.secondario ? ["01-hero", "04-piazza-arco", "09-calendario"] : Object.keys(posizioni);
  for (const nome of elenco) await scattaA(page, p, standalone ? `${nome}-standalone` : nome, posizioni[nome]);

  const dopoScroll = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, tab: Math.round(document.querySelector(".schede").getBoundingClientRect().bottom), ih: window.innerHeight }));
  esito(etichetta, "barra raggiungibile dopo lo scroll", dopoScroll.tab === dopoScroll.ih, `${dopoScroll.tab}/${dopoScroll.ih}`);

  if (!p.secondario && !standalone) {
    // Foglio hub con ricerca
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.click(".schede__hub");
    await page.waitForTimeout(400);
    await page.fill("#campo-ricerca", "tagliacozzo teatro");
    await page.waitForTimeout(200);
    const hub = await page.evaluate(() => {
      const d = document.querySelector("#foglio-hub");
      const r = d.getBoundingClientRect();
      return { aperto: d.open, top: Math.round(r.top), bottom: Math.round(r.bottom), ih: window.innerHeight, risultati: document.querySelectorAll(".risultato").length, scrollBloccato: document.documentElement.classList.contains("foglio-aperto") };
    });
    esito(etichetta, "foglio hub aperto, sopra la zona sicura, con risultati", hub.aperto && hub.top >= p.alto && hub.bottom <= hub.ih && hub.risultati > 0, JSON.stringify(hub));
    await page.screenshot({ path: `${CARTELLA}/${p.nome}-12-hub-ricerca.png` });
    await page.fill("#campo-ricerca", "");
    await page.evaluate(() => document.querySelector("#foglio-hub .foglio-modale__corpo").scrollTo(0, 420));
    await page.waitForTimeout(200);
    await page.screenshot({ path: `${CARTELLA}/${p.nome}-13-hub-mappa.png` });
    await page.keyboard.press("Escape");
    await page.waitForTimeout(400);
    const chiuso = await page.evaluate(() => !document.querySelector("#foglio-hub").open && !document.documentElement.classList.contains("foglio-aperto"));
    esito(etichetta, "Esc chiude il foglio e sblocca lo scroll", chiuso);

    // Foglio evento dal calendario
    await page.evaluate(() => document.querySelector("#eventi").scrollIntoView());
    await page.waitForTimeout(300);
    await page.click('.chip[data-filtro="tagliacozzo"]');
    const filtrati = await page.evaluate(() => [...document.querySelectorAll("[data-lista-eventi] .evento")].filter((r) => !r.hidden).length);
    esito(etichetta, "filtro Tagliacozzo mostra 10 righe per pagina", filtrati === 10, String(filtrati));
    await page.click("[data-lista-eventi] .evento:not([hidden]) .evento__riga");
    await page.waitForTimeout(400);
    const ev = await page.evaluate(() => ({ aperto: document.querySelector("#foglio-evento").open, titolo: document.querySelector("[data-evento-titolo]").textContent, link: document.querySelector("[data-evento-link]").href }));
    esito(etichetta, "tocco su evento apre il foglio di dettaglio", ev.aperto && ev.titolo.length > 0 && ev.link.includes("/eventi/"), `${ev.titolo} → ${ev.link}`);
    await page.screenshot({ path: `${CARTELLA}/${p.nome}-14-foglio-evento.png` });
    await page.click("#foglio-evento [data-chiudi-foglio]");
    await page.waitForTimeout(400);

    // Manifest e service worker (solo una volta)
    if (p.nome === "iphone-390x844") {
      const manifest = await page.evaluate(async () => {
        const href = document.querySelector('link[rel="manifest"]').href;
        const m = await (await fetch(href)).json();
        const base = new URL(href);
        return { scope: new URL(m.scope, base).pathname, start: new URL(m.start_url, base).pathname, id: m.id, display: m.display, icone: m.icons.map((i) => `${i.sizes} ${i.purpose}`), apple: !!document.querySelector('link[rel="apple-touch-icon"]'), capable: document.querySelector('meta[name="apple-mobile-web-app-capable"]').content, barra: document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]').content, viewport: document.querySelector('meta[name="viewport"]').content };
      });
      const okManifest = manifest.scope === "/anteprima-design-v2/" && manifest.start === "/anteprima-design-v2/" && manifest.id === "/anteprima-design-v2/" && manifest.display === "standalone" && manifest.icone.includes("512x512 maskable") && manifest.icone.includes("192x192 any") && manifest.apple && manifest.viewport.includes("viewport-fit=cover");
      esito(etichetta, "manifest con scope/start_url/id limitati alla v2 e icone complete", okManifest, JSON.stringify(manifest));
      const sw = await page.evaluate(async () => {
        if (!("serviceWorker" in navigator)) return { supportato: false };
        const reg = await Promise.race([navigator.serviceWorker.ready, new Promise((r) => setTimeout(() => r(null), 6000))]);
        const regs = await navigator.serviceWorker.getRegistrations();
        return { supportato: true, scope: reg && reg.scope, tutte: regs.map((r) => r.scope), cache: await caches.keys() };
      });
      esito(etichetta, "service worker registrato solo con scope /anteprima-design-v2/", sw.supportato ? (sw.scope || "").endsWith("/anteprima-design-v2/") && sw.tutte.every((s) => s.endsWith("/anteprima-design-v2/")) : true, JSON.stringify(sw));
    }
  }

  esito(etichetta, "nessun errore in console", errori.length === 0, errori.join(" | "));
  esito(etichetta, "nessuna richiesta verso altri domini", esterne.length === 0, esterne.join(", "));
  await contesto.close();
}

// Controlli secondari: desktop, riflusso a 320 px, zoom pagina 200% (aA di Safari: il viewport
// CSS si dimezza) e testo al 200% (approssima Dynamic Type "Testo più grande").
async function provaSecondari(browser) {
  const casi = [
    { nome: "desktop-1440x900", w: 1440, h: 900, mobile: false, scatti: ["", "avezzano", "eventi"] },
    { nome: "desktop-1024x768", w: 1024, h: 768, mobile: false, scatti: [""] },
    { nome: "riflusso-320x568", w: 320, h: 568, mobile: true, scatti: [] },
    { nome: "zoom200-iphone-390", w: 195, h: 422, mobile: true, scatti: [""] },
    { nome: "testo200-iphone-390", w: 390, h: 844, mobile: true, css: "html{font-size:200% !important}", scatti: ["", "eventi"] }
  ];
  for (const c of casi) {
    const contesto = await browser.newContext({ viewport: { width: c.w, height: c.h }, deviceScaleFactor: DSF, isMobile: c.mobile, hasTouch: c.mobile, reducedMotion: "reduce", serviceWorkers: "block" });
    const page = await contesto.newPage();
    const errori = [];
    page.on("pageerror", (e) => errori.push(String(e)));
    await page.goto(URL_BASE, { waitUntil: "networkidle" });
    if (c.css) await page.addStyleTag({ content: c.css });
    await page.waitForTimeout(500);
    const m = await page.evaluate(() => {
      const titolo = document.querySelector(".decollo__titolo").getBoundingClientRect();
      const hud = document.querySelector(".palco--decollo > .hud").getBoundingClientRect();
      const palco = document.querySelector(".palco--decollo").getBoundingClientRect();
      const tagliati = [...document.querySelectorAll(".palco")].filter((p) => !p.classList.contains("palco--libero") && p.scrollHeight > p.clientHeight + 2).length;
      return { sw: document.documentElement.scrollWidth, iw: window.innerWidth, hud: hud.top >= titolo.bottom - 1 && hud.bottom <= palco.bottom + 1, tagliati, liberi: document.querySelectorAll(".palco--libero").length };
    });
    esito(c.nome, "nessun overflow orizzontale", m.sw <= m.iw, `${m.sw}/${m.iw}`);
    esito(c.nome, "nessun palco con contenuto tagliato", m.tagliati === 0 && m.hud, `palchi liberi: ${m.liberi}`);
    for (const id of c.scatti) {
      await page.evaluate((id) => { if (id) document.getElementById(id).scrollIntoView({ block: "start" }); else window.scrollTo(0, 0); }, id);
      await page.waitForTimeout(450);
      await page.screenshot({ path: `${CARTELLA}/${c.nome}-${id || "apertura"}.png` });
    }
    esito(c.nome, "nessun errore in console", errori.length === 0, errori.join(" | "));
    await contesto.close();
  }
}

async function controlloScopeChromium() {
  // Chromium espone le registrazioni: verifichiamo che una pagina del sito live NON sia controllata.
  const browser = await chromium.launch();
  const contesto = await browser.newContext();
  const page = await contesto.newPage();
  await page.goto(URL_BASE, { waitUntil: "networkidle" });
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload({ waitUntil: "networkidle" });
  const controllataV2 = await page.evaluate(() => !!navigator.serviceWorker.controller);
  const live = await contesto.newPage();
  await live.goto(ORIGINE + "/robots.txt").catch(() => {});
  await live.goto(ORIGINE + "/", { waitUntil: "domcontentloaded" }).catch(() => {});
  const controllataLive = await live.evaluate(() => navigator.serviceWorker && navigator.serviceWorker.controller ? navigator.serviceWorker.controller.scriptURL : null);
  esito("chromium", "la v2 è controllata dal proprio service worker", controllataV2);
  esito("chromium", "la home del sito (fuori scope) non è controllata dal worker della v2", !controllataLive || !controllataLive.includes("anteprima-design-v2"), String(controllataLive));
  // offline: la shell della v2 si apre dalla cache
  await contesto.setOffline(true);
  await page.reload({ waitUntil: "domcontentloaded" });
  const offline = await page.evaluate(() => ({ titolo: document.title, avviso: !document.querySelector("[data-offline]").hidden }));
  esito("chromium", "offline: la shell dell'anteprima si apre dalla cache", offline.titolo.includes("Un volo sulla Marsica"), JSON.stringify(offline));
  await contesto.setOffline(false);
  await browser.close();
}

await mkdir(CARTELLA, { recursive: true });
const browser = await webkit.launch();
console.log("WebKit", browser.version());
for (const p of PROFILI) await provaProfilo(browser, p);
await provaProfilo(browser, PROFILI[1], { standalone: true });
await provaSecondari(browser);
await browser.close();
if (process.env.QA_CHROMIUM !== "0") {
  try { await controlloScopeChromium(); } catch (e) { esito("chromium", "controllo scope", false, String(e)); }
}
const falliti = risultati.filter((r) => !r.ok);
console.log(`\n${risultati.length - falliti.length}/${risultati.length} controlli superati`);
process.exitCode = falliti.length ? 1 : 0;
