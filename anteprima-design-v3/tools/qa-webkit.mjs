// QA dell'anteprima v3 in WebKit (motore di Safari) con viewport iPhone.
// Uso:
//   PLAYWRIGHT_BROWSERS_PATH=<cartella con webkit> node anteprima-design-v3/tools/qa-webkit.mjs [url] [cartella-screenshot]
// Prerequisiti: Playwright con WebKit e la pagina servita in locale, per esempio
//   python3 -m http.server 4310 --bind 127.0.0.1   (dalla radice del repository)
//
// Controlli per ogni profilo: overflow orizzontale in tutte le viste, barra in basso agganciata al
// bordo, target touch >= 44 px, campi >= 16 px, errori in console, richieste fuori dall'origine.
// Controlli funzionali (iPhone 390x844): paese globale ricordato dopo il ricaricamento, ricerca,
// filtri, coupon salva/usa/riscatta, preferiti, centro notifiche e badge, preferenze, data di prova,
// fogli (Esc e trascinamento), manifest e service worker.
// Secondari: desktop 1440/1024, riflusso 320, zoom pagina 200%, testo 200%.
// Chromium: la home del sito live non è controllata dal worker della v3; shell offline.
// Le zone sicure non sono emulate da WebKit headless: le simuliamo con le variabili CSS
// --sicuro-alto/--sicuro-basso (in produzione arrivano da env(safe-area-inset-*)).

import { createRequire } from "node:module";
import { mkdir } from "node:fs/promises";

const require = createRequire(import.meta.url);
const playwrightPath = process.env.PLAYWRIGHT_MODULE || "/opt/node-tools/node_modules/playwright/index.js";
const { webkit, chromium } = require(playwrightPath);

const URL_BASE = process.argv[2] || "http://127.0.0.1:4310/anteprima-design-v3/";
const CARTELLA = process.argv[3] || "qa-screenshot";
const ORIGINE = new URL(URL_BASE).origin;
const DSF = Number(process.env.QA_DSF || 1);
const VISTE = ["home", "attivita", "coupon", "eventi", "notifiche"];

const IPHONE_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1";
const PROFILI = [
  { nome: "iphone-390x844", w: 390, h: 844, alto: 47, basso: 34, funzionale: true },
  { nome: "iphone-393x852", w: 393, h: 852, alto: 59, basso: 34 },
  { nome: "iphone-430x932", w: 430, h: 932, alto: 59, basso: 34 },
  { nome: "android-360x780", w: 360, h: 780, alto: 0, basso: 0 },
  { nome: "iphone-orizzontale-844x390", w: 844, h: 390, alto: 0, basso: 21, sx: 47, dx: 47 }
];

const risultati = [];
const esito = (profilo, controllo, ok, dettaglio = "") => {
  risultati.push({ profilo, controllo, ok, dettaglio });
  console.log(`${ok ? "OK  " : "FAIL"} [${profilo}] ${controllo}${dettaglio ? ` — ${dettaglio}` : ""}`);
};

async function zoneSicure(page, p) {
  await page.addStyleTag({ content: `:root{--sicuro-alto:${p.alto}px;--sicuro-basso:${p.basso}px;--sicuro-sx:${p.sx || 0}px;--sicuro-dx:${p.dx || 0}px}` });
}

const pausa = (page, ms = 350) => page.waitForTimeout(ms);
async function vista(page, nome) {
  await page.evaluate((n) => { location.hash = n; }, nome);
  await pausa(page);
}

// Misure comuni: overflow, barra, target touch, campi
async function misura(page) {
  return page.evaluate(() => {
    const de = document.documentElement;
    const tab = document.querySelector(".schede").getBoundingClientRect();
    const voci = [...document.querySelectorAll(".schede__voce")].map((v) => { const r = v.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; });
    const selettori = ".chip, .tasto, .tasto-icona, .riga__apri, .notifica, .paese-pill, .campanella, .marchio, .scelta, .interruttore, .azione, .segmenti button, .filtri-tasto, .blocco__tutti, .link-pulsante, .tasto-indietro, .paese-card, .ticket, .piede a";
    const piccoli = [...document.querySelectorAll(selettori)]
      .filter((el) => el.offsetParent !== null && !el.closest("[hidden]") && !el.closest("dialog:not([open])"))
      .map((el) => { const r = el.getBoundingClientRect(); return { w: r.width, h: r.height, testo: (el.getAttribute("aria-label") || el.textContent).trim().replace(/\s+/g, " ").slice(0, 28) }; })
      .filter((x) => x.h > 0 && (x.h < 43.5 || x.w < 43.5));
    const campi = [...document.querySelectorAll("input")].filter((i) => i.offsetParent !== null).map((i) => parseFloat(getComputedStyle(i).fontSize));
    return {
      sw: de.scrollWidth, cw: de.clientWidth,
      tabBottom: Math.round(tab.bottom), innerH: window.innerHeight, voci, piccoli, campi,
      standalone: de.classList.contains("standalone")
    };
  });
}

async function scatta(page, p, nome, y = 0) {
  await page.evaluate((top) => window.scrollTo(0, top), y);
  await pausa(page, 400);
  await page.screenshot({ path: `${CARTELLA}/${p.nome}-${nome}.png` });
}

async function apriContesto(browser, p, { standalone = false, sw = "block" } = {}) {
  const contesto = await browser.newContext({
    viewport: { width: p.w, height: p.h },
    deviceScaleFactor: DSF,
    isMobile: true,
    hasTouch: true,
    userAgent: IPHONE_UA,
    reducedMotion: "reduce",
    serviceWorkers: sw
  });
  if (standalone) await contesto.addInitScript(() => { Object.defineProperty(window.navigator, "standalone", { get: () => true }); });
  return contesto;
}

async function provaProfilo(browser, p, { standalone = false } = {}) {
  const contesto = await apriContesto(browser, p, { standalone, sw: p.funzionale && !standalone ? "allow" : "block" });
  const page = await contesto.newPage();
  const errori = [];
  const esterne = [];
  page.on("console", (m) => { if (m.type() === "error") errori.push(m.text()); });
  page.on("pageerror", (e) => errori.push(String(e)));
  page.on("request", (r) => { if (!r.url().startsWith(ORIGINE) && !r.url().startsWith("data:")) esterne.push(r.url()); });
  const etichetta = p.nome + (standalone ? "-standalone" : "");

  await page.goto(`${URL_BASE}#home`, { waitUntil: "networkidle" });
  await zoneSicure(page, p);
  await page.waitForSelector("[data-home-attivita] .riga");
  await pausa(page, 500);

  const problemi = { overflow: [], piccoli: [], campi: [], barra: [] };
  for (const v of VISTE) {
    await vista(page, v);
    for (const y of [0, 900]) {
      await page.evaluate((top) => window.scrollTo(0, top), y);
      await pausa(page, 120);
      const m = await misura(page);
      if (m.sw > m.cw) problemi.overflow.push(`${v}@${y}: ${m.sw}/${m.cw}`);
      if (m.tabBottom !== m.innerH) problemi.barra.push(`${v}@${y}: ${m.tabBottom}/${m.innerH}`);
      m.piccoli.forEach((x) => problemi.piccoli.push(`${v}: ${x.testo} ${Math.round(x.w)}x${Math.round(x.h)}`));
      m.campi.filter((f) => f < 16).forEach((f) => problemi.campi.push(`${v}: ${f}px`));
      if (y === 0) {
        if (!m.voci.every(([w, h]) => w >= 44 && h >= 44)) problemi.barra.push(`voci ${JSON.stringify(m.voci)}`);
        if (standalone) esito(etichetta, `standalone rilevato (${v})`, m.standalone);
      }
    }
  }
  esito(etichetta, "nessun overflow orizzontale in 5 viste (in alto e dopo lo scroll)", problemi.overflow.length === 0, problemi.overflow.join("; "));
  esito(etichetta, "barra in basso agganciata al bordo e voci >= 44 px", problemi.barra.length === 0, problemi.barra.join("; "));
  esito(etichetta, "target touch >= 44 px", problemi.piccoli.length === 0, [...new Set(problemi.piccoli)].slice(0, 12).join("; "));
  esito(etichetta, "campi di testo >= 16 px (niente zoom di Safari)", problemi.campi.length === 0, problemi.campi.join("; "));

  // Prima schermata della Home: cosa si vede senza scorrere
  await vista(page, "home");
  await page.evaluate(() => window.scrollTo(0, 0));
  await pausa(page, 200);
  const primaSchermata = await page.evaluate(() => {
    const limite = document.querySelector(".schede").getBoundingClientRect().top;
    const visibile = (sel) => { const el = document.querySelector(sel); if (!el) return false; const r = el.getBoundingClientRect(); return r.top >= 0 && r.top < limite && r.height > 0; };
    return {
      paese: visibile("[data-testata] [data-apri-paesi]"),
      ricerca: visibile("[data-apri-cerca]"),
      campanella: visibile("[data-campanella]"),
      badge: !document.querySelector("[data-campanella] .badge").hidden,
      azioniRapide: visibile(".chip--rapida"),
      coupon: visibile("[data-home-coupon] .ticket"),
      attivita: visibile("#t-home-attivita")
    };
  });
  if (p.h > p.w) {
    esito(etichetta, "prima schermata: paese, ricerca, campanella con badge, azioni rapide (coupon/attività/eventi), coupon, attività", Object.values(primaSchermata).every(Boolean), JSON.stringify(primaSchermata));
  } else {
    // In orizzontale (390 px di altezza) la regola dei 5 secondi vale per i comandi: paese, ricerca, campanella e badge.
    const comandi = { paese: primaSchermata.paese, ricerca: primaSchermata.ricerca, campanella: primaSchermata.campanella, badge: primaSchermata.badge };
    esito(etichetta, "prima schermata in orizzontale: paese, ricerca, campanella con badge (il resto a uno scroll)", Object.values(comandi).every(Boolean), JSON.stringify(primaSchermata));
  }

  if (!standalone) {
    await scatta(page, p, "01-home");
    if (p.funzionale || p.nome.startsWith("iphone-430") || p.nome.startsWith("android") || p.nome.includes("orizzontale")) {
      await scatta(page, p, "02-home-giu", Math.round(p.h * 0.75));
    }
  } else {
    await scatta(page, p, "01-home-standalone");
  }

  if (p.funzionale && !standalone) await provaFunzioni(page, p, etichetta);

  esito(etichetta, "nessun errore in console", errori.length === 0, errori.join(" | "));
  esito(etichetta, "nessuna richiesta verso altri domini", esterne.length === 0, [...new Set(esterne)].join(", "));
  await contesto.close();
}

async function provaFunzioni(page, p, etichetta) {
  // ---------- Paese globale ----------
  await page.click("[data-testata] [data-apri-paesi]");
  await pausa(page);
  const foglioPaesi = await page.evaluate(() => {
    const d = document.querySelector("#foglio");
    const r = d.getBoundingClientRect();
    return { aperto: d.open, voci: d.querySelectorAll('[data-azione="scegli-paese"]').length, top: Math.round(r.top), bottom: Math.round(r.bottom), ih: window.innerHeight, focusSulTitolo: document.activeElement && document.activeElement.id === "foglio-titolo" };
  });
  esito(etichetta, "foglio paesi: Tutta la Marsica + 20 paesi, dentro lo schermo", foglioPaesi.aperto && foglioPaesi.voci === 21 && foglioPaesi.top >= p.alto && foglioPaesi.bottom <= foglioPaesi.ih, JSON.stringify(foglioPaesi));
  await page.screenshot({ path: `${CARTELLA}/${p.nome}-03-foglio-paesi.png` });
  await page.click('#foglio [data-azione="scegli-paese"][data-paese="Celano"]');
  await pausa(page, 400);
  const celano = await page.evaluate(() => ({
    saluto: document.querySelector("#titolo-home").textContent.trim(),
    foglioChiuso: !document.querySelector("#foglio").open,
    attivitaHome: document.querySelectorAll("[data-home-attivita] .riga").length,
    foto: (document.querySelector("[data-foto-testata] img") || {}).currentSrc || ""
  }));
  esito(etichetta, "scelta paese: Home su Celano con la sua foto", celano.saluto === "Cosa cerchi oggi a Celano?" && celano.foglioChiuso && celano.foto.includes("celano-testata"), JSON.stringify(celano));
  await vista(page, "attivita");
  const attCelano = await page.evaluate(() => ({
    righe: [...document.querySelectorAll('[data-elenco="attivita"] .riga__apri')].length,
    chip: document.querySelector('[data-chip-paesi="attivita"] [aria-pressed="true"]').textContent.trim()
  }));
  esito(etichetta, "filtro paese in Attività: 4 attività di Celano, chip attivo", attCelano.righe === 4 && attCelano.chip.startsWith("Celano"), JSON.stringify(attCelano));
  await page.click('[data-chip-paesi="attivita"] [data-paese="Tagliacozzo"]');
  await pausa(page, 250);
  const nTaglia = await page.evaluate(() => document.querySelectorAll('[data-elenco="attivita"] .riga__apri').length);
  await page.reload({ waitUntil: "networkidle" });
  await zoneSicure(page, p);
  await page.waitForSelector('[data-elenco="attivita"] .riga');
  const ricordato = await page.evaluate(() => document.querySelector("[data-paese-nome]").textContent.trim());
  esito(etichetta, "chip paese cambia il paese globale e resta ricordato dopo il ricaricamento", nTaglia === 5 && ricordato === "Tagliacozzo", `righe ${nTaglia}, dopo reload: ${ricordato}`);
  await page.click('[data-chip-paesi="attivita"] [data-paese="Avezzano"]');
  await pausa(page, 250);

  // ---------- Ricerca in sezione e filtri ----------
  await page.fill('[data-cerca-sezione="attivita"]', "corradini");
  await pausa(page, 150);
  const ricercaSezione = await page.evaluate(() => document.querySelectorAll('[data-elenco="attivita"] .riga__apri').length);
  await page.fill('[data-cerca-sezione="attivita"]', "");
  await page.click('[data-chip-categorie="attivita"] [data-valore="Negozi"]');
  await pausa(page, 150);
  const negozi = await page.evaluate(() => document.querySelectorAll('[data-elenco="attivita"] .riga__apri').length);
  esito(etichetta, "ricerca in Attività («corradini» = 2) e filtro categoria (Negozi = 8)", ricercaSezione === 2 && negozi === 8, `${ricercaSezione} / ${negozi}`);
  await page.click('[data-chip-categorie="attivita"] [data-valore="tutte"]');

  // ---------- Preferiti ----------
  await page.click('[data-elenco="attivita"] [data-azione="preferito"]');
  await pausa(page, 150);
  await page.click("[data-apri-filtri]");
  await pausa(page);
  await page.click('#foglio [data-azione="solo-preferiti"]');
  await pausa(page, 200);
  await page.keyboard.press("Escape");
  await pausa(page);
  const preferiti = await page.evaluate(() => ({ righe: document.querySelectorAll('[data-elenco="attivita"] .riga__apri').length, cuore: document.querySelector('[data-elenco="attivita"] [data-azione="preferito"]').getAttribute("aria-pressed") }));
  esito(etichetta, "preferito salvato e filtro «Solo le mie preferite»", preferiti.righe === 1 && preferiti.cuore === "true", JSON.stringify(preferiti));
  await page.click("[data-apri-filtri]");
  await pausa(page);
  await page.click('#foglio [data-azione="solo-preferiti"]');
  await page.keyboard.press("Escape");
  await pausa(page);

  // ---------- Scheda attività (foglio) ----------
  await page.click('[data-elenco="attivita"] [data-azione="apri-attivita"]');
  await pausa(page);
  const scheda = await page.evaluate(() => ({ titolo: document.querySelector("#foglio-titolo").textContent, chiama: !!document.querySelector('#foglio a[href^="tel:"]') || !!document.querySelector('#foglio .azione[aria-disabled="true"]'), indicazioni: (document.querySelector('#foglio a[href^="https://maps.apple.com"]') || {}).href || "", coupon: document.querySelector("#foglio .sotto-titolo").textContent }));
  esito(etichetta, "scheda attività: Chiama, Indicazioni, Coupon collegati", scheda.chiama && scheda.indicazioni.includes("daddr=") && scheda.coupon === "Coupon collegati", JSON.stringify(scheda));
  await page.screenshot({ path: `${CARTELLA}/${p.nome}-04-scheda-attivita.png` });
  // trascinamento verso il basso dalla testata del foglio
  const testa = await page.evaluate(() => { const r = document.querySelector("#foglio .foglio__testa").getBoundingClientRect(); return { x: r.left + 40, y: r.top + 20 }; });
  await page.mouse.move(testa.x, testa.y);
  await page.mouse.down();
  await page.mouse.move(testa.x, testa.y + 80, { steps: 4 });
  await page.mouse.move(testa.x, testa.y + 220, { steps: 4 });
  await page.mouse.up();
  await pausa(page, 500);
  const trascinato = await page.evaluate(() => !document.querySelector("#foglio").open && !document.documentElement.classList.contains("foglio-aperto"));
  esito(etichetta, "foglio chiuso trascinando verso il basso, scroll sbloccato", trascinato);

  // ---------- Coupon: salva, usa, riscatto ----------
  await vista(page, "coupon");
  const primaCoupon = await page.evaluate(() => ({ validi: document.querySelector('[data-conta-stato="validi"]').textContent, ticket: document.querySelectorAll('[data-elenco="coupon"] .ticket').length, etichette: document.querySelectorAll('[data-elenco="coupon"] .etichetta-demo').length }));
  await page.click('[data-elenco="coupon"] [data-azione="apri-coupon"]');
  await pausa(page);
  await page.click('#foglio [data-azione="salva-coupon"]');
  await pausa(page, 200);
  await page.click('#foglio [data-azione="mostra-codice"]');
  await pausa(page, 200);
  const riscatto = await page.evaluate(() => ({ codice: (document.querySelector("#foglio .riscatto__codice") || {}).textContent, avviso: (document.querySelector("#foglio .riscatto__avviso") || {}).textContent }));
  await page.screenshot({ path: `${CARTELLA}/${p.nome}-05-riscatto-coupon.png` });
  await page.click('#foglio [data-azione="segna-usato"]');
  await pausa(page, 200);
  await page.keyboard.press("Escape");
  await pausa(page);
  const dopoCoupon = await page.evaluate(() => ({
    validi: document.querySelector('[data-conta-stato="validi"]').textContent,
    usati: document.querySelector('[data-conta-stato="usati"]').textContent,
    salvati: document.querySelector('[data-conta-stato="salvati"]').textContent
  }));
  esito(etichetta, "coupon: ticket etichettati «Esempio», riscatto con codice DEMO non valido, stato usato", primaCoupon.etichette === primaCoupon.ticket && /^DEMO-NON-VALIDO-\d+$/.test(riscatto.codice || "") && /non vale/.test(riscatto.avviso || "") && Number(dopoCoupon.validi) === Number(primaCoupon.validi) - 1 && dopoCoupon.usati === "1" && dopoCoupon.salvati === "0", JSON.stringify({ primaCoupon, riscatto, dopoCoupon }));
  await page.click('[data-segmenti="coupon"] [data-stato="scaduti"]');
  await page.click('[data-chip-paesi="coupon"] [data-paese="tutti"]');
  await pausa(page, 200);
  const scaduti = await page.evaluate(() => [...document.querySelectorAll('[data-elenco="coupon"] .ticket')].map((t) => t.dataset.stato));
  esito(etichetta, "coupon scaduto mostrato nella sua scheda «Scaduti»", scaduti.length === 1 && scaduti[0] === "scaduto", JSON.stringify(scaduti));
  await page.click('[data-segmenti="coupon"] [data-stato="validi"]');
  await page.click('[data-chip-paesi="coupon"] [data-paese="Avezzano"]');
  await pausa(page, 200);
  await scatta(page, p, "06-coupon");

  // ---------- Ricerca globale ----------
  await vista(page, "home");
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.click("[data-apri-cerca]");
  await pausa(page);
  const focusRicerca = await page.evaluate(() => document.activeElement && document.activeElement.id === "campo-cerca");
  await page.keyboard.type("teatro");
  await pausa(page, 200);
  const ricerca = await page.evaluate(() => ({ gruppi: [...document.querySelectorAll("[data-cerca-risultati] h3")].map((h) => h.textContent), d: (() => { const r = document.querySelector("#foglio-cerca").getBoundingClientRect(); return [Math.round(r.top), Math.round(r.bottom), window.innerHeight]; })() }));
  await page.screenshot({ path: `${CARTELLA}/${p.nome}-07-ricerca.png` });
  await page.fill("#campo-cerca", "zzzqqq");
  await pausa(page, 150);
  const vuota = await page.evaluate(() => document.querySelector("[data-cerca-risultati] .vuoto__titolo").textContent);
  esito(etichetta, "ricerca globale: focus sul campo, risultati per attività ed eventi, stato vuoto", focusRicerca && ricerca.gruppi.some((g) => g.startsWith("Attività")) && ricerca.gruppi.some((g) => g.startsWith("Eventi")) && /Nessun risultato/.test(vuota) && ricerca.d[1] <= ricerca.d[2], JSON.stringify({ focusRicerca, ...ricerca, vuota }));
  await page.fill("#campo-cerca", "Castello Orsini");
  await pausa(page, 150);
  await page.click('#foglio-cerca [data-azione="apri-attivita"]');
  await pausa(page, 500);
  const daRicerca = await page.evaluate(() => ({ cerca: document.querySelector("#foglio-cerca").open, foglio: document.querySelector("#foglio").open, titolo: document.querySelector("#foglio-titolo").textContent }));
  esito(etichetta, "un risultato apre la scheda e chiude la ricerca", !daRicerca.cerca && daRicerca.foglio && daRicerca.titolo === "Castello Orsini", JSON.stringify(daRicerca));
  await page.keyboard.press("Escape");
  await pausa(page);

  // ---------- Notifiche e badge ----------
  const badge = () => page.evaluate(() => { const b = document.querySelector("[data-campanella] .badge"); return b.hidden ? 0 : Number(b.textContent); });
  const badgeIniziale = await badge();
  await page.click("[data-campanella]");
  await pausa(page);
  const centro = await page.evaluate(() => ({ vista: !document.querySelector("#vista-notifiche").hidden, reali: document.querySelectorAll('[data-notifiche="reali"] .notifica').length, demo: document.querySelectorAll('[data-notifiche="demo"] .notifica').length, etichetteDemo: document.querySelectorAll('[data-notifiche="demo"] .etichetta-demo').length, permesso: document.querySelector("[data-permesso]").textContent.replace(/\s+/g, " ").trim().slice(0, 120) }));
  esito(etichetta, "campanella apre il centro notifiche; demo separate ed etichettate", centro.vista && centro.reali >= 1 && centro.demo >= 1 && centro.etichetteDemo === centro.demo, JSON.stringify(centro));
  esito(etichetta, "permesso notifiche: su iPhone in Safari spiega l'aggiunta alla Home, nessuna richiesta automatica", /Home/.test(centro.permesso), centro.permesso);
  await scatta(page, p, "08-notifiche");
  await page.click('[data-notifiche="demo"] [data-azione="apri-notifica"]');
  await pausa(page, 400);
  await page.keyboard.press("Escape");
  await pausa(page);
  const dopoLettura = await badge();
  await page.click('[data-azione="pref-categoria"][data-valore="coupon"]');
  await pausa(page, 200);
  const senzaCoupon = await page.evaluate(() => ({ demoCoupon: document.querySelectorAll('[data-notifiche="demo"] .notifica[data-cat="coupon"]').length }));
  const badgeSenzaCoupon = await badge();
  await page.click('[data-azione="pref-categoria"][data-valore="coupon"]');
  await pausa(page, 150);
  await page.click("[data-segna-lette]");
  await pausa(page, 200);
  const finale = await badge();
  const badgeBarra = await page.evaluate(() => document.querySelector('[data-scheda="notifiche"] .badge').hidden);
  esito(etichetta, "badge coerente: -1 dopo la lettura, preferenze filtrano, «Segna tutte come lette» lo azzera", badgeIniziale > 1 && dopoLettura === badgeIniziale - 1 && senzaCoupon.demoCoupon === 0 && badgeSenzaCoupon < dopoLettura && finale === 0 && badgeBarra, JSON.stringify({ badgeIniziale, dopoLettura, ...senzaCoupon, badgeSenzaCoupon, finale, badgeBarra }));

  // ---------- Eventi: data di prova, salvataggio, promemoria ----------
  await vista(page, "eventi");
  const archivio = await page.evaluate(() => ({ avviso: !!document.querySelector("[data-stato-calendario] .avviso-calendario"), righe: document.querySelectorAll('[data-elenco="eventi"] .riga').length }));
  esito(etichetta, "calendario reale segnalato in archivio, schede consultabili", archivio.avviso && archivio.righe > 0, JSON.stringify(archivio));
  await page.click('[data-stato-calendario] [data-azione="data-prova"]');
  await pausa(page, 300);
  const prova = await page.evaluate(() => ({ periodo: document.querySelector('[data-segmenti="eventi"] [aria-selected="true"]').dataset.periodo, righe: document.querySelectorAll('[data-elenco="eventi"] .riga').length }));
  await page.click('[data-elenco="eventi"] [data-azione="apri-evento"]');
  await pausa(page);
  await page.click('#foglio [data-azione="salva-evento"]');
  await pausa(page, 200);
  await page.click('#foglio [data-azione="promemoria"]');
  await pausa(page, 200);
  const evento = await page.evaluate(() => ({ promemoria: document.querySelector('#foglio [data-azione="promemoria"]').getAttribute("aria-checked"), link: document.querySelector('#foglio a[href*="/eventi/"]').href }));
  await page.screenshot({ path: `${CARTELLA}/${p.nome}-09-scheda-evento.png` });
  await page.keyboard.press("Escape");
  await pausa(page);
  await page.click('[data-segmenti="eventi"] [data-periodo="salvati"]');
  await pausa(page, 200);
  const salvati = await page.evaluate(() => document.querySelectorAll('[data-elenco="eventi"] .riga').length);
  esito(etichetta, "data di prova 24/7/2026: eventi della settimana, evento salvato con promemoria", prova.periodo === "settimana" && prova.righe > 0 && evento.promemoria === "true" && evento.link.includes("/eventi/") && salvati === 1, JSON.stringify({ ...prova, ...evento, salvati }));
  await page.click('[data-segmenti="eventi"] [data-periodo="settimana"]');
  await scatta(page, p, "10-eventi-data-prova");
  await vista(page, "home");
  await scatta(page, p, "11-home-data-prova", 0);
  await scatta(page, p, "12-home-data-prova-giu", Math.round(p.h * 0.75));

  // ---------- Manifest e service worker ----------
  const manifest = await page.evaluate(async () => {
    const href = document.querySelector('link[rel="manifest"]').href;
    const m = await (await fetch(href)).json();
    const base = new URL(href);
    return { scope: new URL(m.scope, base).pathname, start: new URL(m.start_url, base).pathname, id: m.id, display: m.display, icone: m.icons.map((i) => `${i.sizes} ${i.purpose}`), apple: !!document.querySelector('link[rel="apple-touch-icon"]'), robots: document.querySelector('meta[name="robots"]').content, canonical: !!document.querySelector('link[rel="canonical"]'), viewport: document.querySelector('meta[name="viewport"]').content };
  });
  esito(etichetta, "manifest con scope/start_url/id limitati alla v3; noindex e nessun canonical", manifest.scope === "/anteprima-design-v3/" && manifest.start === "/anteprima-design-v3/" && manifest.id === "/anteprima-design-v3/" && manifest.display === "standalone" && manifest.icone.includes("512x512 maskable") && manifest.apple && /noindex/.test(manifest.robots) && !manifest.canonical && manifest.viewport.includes("viewport-fit=cover"), JSON.stringify(manifest));
  const sw = await page.evaluate(async () => {
    if (!("serviceWorker" in navigator)) return { supportato: false };
    const reg = await Promise.race([navigator.serviceWorker.ready, new Promise((r) => setTimeout(() => r(null), 6000))]);
    const regs = await navigator.serviceWorker.getRegistrations();
    return { supportato: true, scope: reg && reg.scope, tutte: regs.map((r) => r.scope), cache: await caches.keys() };
  });
  esito(etichetta, "service worker registrato solo con scope /anteprima-design-v3/ e cache con prefisso v3", sw.supportato ? (sw.scope || "").endsWith("/anteprima-design-v3/") && sw.tutte.every((s) => s.endsWith("/anteprima-design-v3/")) && sw.cache.every((c) => c.startsWith("myavezzano-anteprima-v3-")) : true, JSON.stringify(sw));
}

// Controlli secondari: desktop, riflusso a 320 px, zoom pagina 200%, testo al 200%
async function provaSecondari(browser) {
  const casi = [
    { nome: "desktop-1440x900", w: 1440, h: 900, mobile: false, scatti: ["home", "coupon"] },
    { nome: "desktop-1024x768", w: 1024, h: 768, mobile: false, scatti: [] },
    { nome: "riflusso-320x568", w: 320, h: 568, mobile: true, scatti: ["home"] },
    { nome: "zoom200-iphone-390", w: 195, h: 422, mobile: true, scatti: ["home"] },
    { nome: "testo200-iphone-390", w: 390, h: 844, mobile: true, css: "html{font-size:200% !important}", scatti: ["home", "attivita"] }
  ];
  for (const c of casi) {
    const contesto = await browser.newContext({ viewport: { width: c.w, height: c.h }, deviceScaleFactor: DSF, isMobile: c.mobile, hasTouch: c.mobile, reducedMotion: "reduce", serviceWorkers: "block" });
    const page = await contesto.newPage();
    const errori = [];
    page.on("pageerror", (e) => errori.push(String(e)));
    await page.goto(`${URL_BASE}#home`, { waitUntil: "networkidle" });
    if (c.css) await page.addStyleTag({ content: c.css });
    await page.waitForSelector("[data-home-attivita] .riga");
    await pausa(page, 300);
    const overflow = [];
    for (const v of VISTE) {
      await vista(page, v);
      const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: document.documentElement.clientWidth }));
      if (m.sw > m.iw) overflow.push(`${v}: ${m.sw}/${m.iw}`);
      if (c.scatti.includes(v)) {
        await page.evaluate(() => window.scrollTo(0, 0));
        await pausa(page, 250);
        await page.screenshot({ path: `${CARTELLA}/${c.nome}-${v}.png` });
      }
    }
    esito(c.nome, "nessun overflow orizzontale in 5 viste", overflow.length === 0, overflow.join("; "));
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
  const controllataV3 = await page.evaluate(() => (navigator.serviceWorker.controller ? navigator.serviceWorker.controller.scriptURL : null));
  const live = await contesto.newPage();
  await live.goto(`${ORIGINE}/`, { waitUntil: "domcontentloaded" }).catch(() => {});
  const controllataLive = await live.evaluate(() => (navigator.serviceWorker && navigator.serviceWorker.controller ? navigator.serviceWorker.controller.scriptURL : null));
  const v2 = await contesto.newPage();
  await v2.goto(`${ORIGINE}/anteprima-design-v2/`, { waitUntil: "domcontentloaded" }).catch(() => {});
  const controllataV2 = await v2.evaluate(() => (navigator.serviceWorker && navigator.serviceWorker.controller ? navigator.serviceWorker.controller.scriptURL : null));
  esito("chromium", "la v3 è controllata dal proprio service worker", String(controllataV3).endsWith("/anteprima-design-v3/sw.js"), String(controllataV3));
  esito("chromium", "la home del sito (fuori scope) non è controllata dal worker della v3", !controllataLive || !controllataLive.includes("anteprima-design-v3"), String(controllataLive));
  esito("chromium", "l'anteprima v2 non è controllata dal worker della v3", !controllataV2 || !controllataV2.includes("anteprima-design-v3"), String(controllataV2));
  await contesto.setOffline(true);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector("[data-home-attivita] .riga", { timeout: 5000 }).catch(() => {});
  const offline = await page.evaluate(() => ({ titolo: document.title, avviso: !document.querySelector("[data-offline]").hidden, attivita: document.querySelectorAll("[data-home-attivita] .riga").length }));
  esito("chromium", "offline: app e dati si aprono dalla cache, avviso offline visibile", offline.titolo.includes("anteprima") && offline.avviso && offline.attivita > 0, JSON.stringify(offline));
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
