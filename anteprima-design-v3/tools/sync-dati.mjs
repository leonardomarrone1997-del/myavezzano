// Genera i dati REALI dell'anteprima v3 leggendo i file del sito live, in sola lettura.
// Uso: node anteprima-design-v3/tools/sync-dati.mjs
//
// Fonti:
//   ../../app.js          attività (userSubmittedBusinesses, marsicaFoodVenues, luoghi di mapPlaces),
//                         paesi coperti (coverageTowns) e coordinate dei centri (townCoordinates)
//   ../../events-data.js  calendario eventi (MYAVEZZANO_EVENTS e MYAVEZZANO_ARCHIVED_EVENTS)
//   ../../anteprima-design-v2/tools/paesi-wikidata.json   Q-id e quote Wikidata (verificate per la v2)
//
// Scrive solo in anteprima-design-v3/dati/: attivita.json, eventi.json, paesi.json.
// I file demo (demo-coupon.json, demo-notifiche.json) sono scritti a mano e NON vengono toccati.
// Non scarica nulla dalla rete e non tocca nessun file del sito live. È idempotente.

import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const cartella = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const radice = path.resolve(cartella, "..");
const LIVE = "https://myavezzano.vercel.app";

// Schede che nel repo sono dimostrative e quindi NON vanno mostrate come attività reali:
// - "businesses" (place-0..2): il repo stesso le marca "Scheda locale dimostrativa";
// - quattro voci di mapPlaces con stati promozionali inventati ("Evento stasera", "Prova gratuita",
//   "Apre sabato", "Live music") e senza indirizzo o telefono verificabili.
const ESCLUSE_PER_NOME = new Set(["Moon Club", "FitLab Avezzano", "Bakery Marsica", "Pub La Marsica"]);

// Le categorie del repo restano nel campo categoria_repo; per i filtri le raggruppo.
const GRUPPI = {
  Ristorante: "Mangiare e bere",
  Bar: "Mangiare e bere",
  Gelateria: "Mangiare e bere",
  Pub: "Mangiare e bere",
  Abbigliamento: "Negozi",
  "Shopping mall": "Negozi",
  Servizio: "Servizi",
  Eventi: "Luoghi di eventi"
};

const slug = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/['’]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");

function telefono(grezzo) {
  if (!grezzo) return null;
  const cifre = String(grezzo).replace(/[^\d+]/g, "");
  const nazionale = cifre.replace(/^\+39/, "");
  let leggibile;
  if (/^3\d{8,9}$/.test(nazionale)) leggibile = `${nazionale.slice(0, 3)} ${nazionale.slice(3)}`;
  else if (/^0863\d+$/.test(nazionale)) leggibile = `0863 ${nazionale.slice(4)}`;
  else leggibile = nazionale;
  return { link: `+39${nazionale}`, testo: `+39 ${leggibile}` };
}

async function caricaApp() {
  const sorgente = await readFile(path.join(radice, "app.js"), "utf8");
  const righe = sorgente.split("\n");
  // I dati delle attività stanno in cima al file, prima di "const AVEZZANO_CENTER".
  const fine = righe.findIndex((r) => r.startsWith("const AVEZZANO_CENTER"));
  if (fine < 0) throw new Error("app.js: non trovo la fine del blocco dati (const AVEZZANO_CENTER)");
  const blocco = righe.slice(0, fine).join("\n");
  const paesi = sorgente.match(/const coverageTowns = (\[[^\]]+\]);/);
  const coordinate = sorgente.match(/const townCoordinates = (\{[\s\S]*?\n\});/);
  if (!paesi || !coordinate) throw new Error("app.js: coverageTowns o townCoordinates non trovati");
  const contesto = {};
  vm.createContext(contesto);
  vm.runInContext(`${blocco}
    globalThis.__dati = { businesses, userSubmittedBusinesses, marsicaFoodVenues, mapPlaces,
      coverageTowns: ${paesi[1]}, townCoordinates: ${coordinate[1]} };`, contesto);
  return contesto.__dati;
}

async function caricaEventi() {
  const sorgente = await readFile(path.join(radice, "events-data.js"), "utf8");
  const contesto = { window: {} };
  vm.createContext(contesto);
  vm.runInContext(sorgente, contesto);
  return {
    attivi: Object.values(contesto.window.MYAVEZZANO_EVENTS || {}),
    archiviati: Object.values(contesto.window.MYAVEZZANO_ARCHIVED_EVENTS || {})
  };
}

function paeseDi(luogo, paesiNoti) {
  if (luogo.area && paesiNoti.includes(luogo.area)) return luogo.area;
  if (/Alba Fucens/.test(luogo.address || "")) return "Alba Fucens";
  const trovato = paesiNoti.find((p) => (luogo.address || "").endsWith(p));
  return trovato || "Avezzano";
}

// mapPlaces contiene copie degli oggetti (con l'id aggiunto): confronto per nome.
function fonteDi(luogo, dati) {
  if (dati.userSubmittedBusinesses.some((b) => b.name === luogo.name)) return "app.js › userSubmittedBusinesses";
  if (dati.marsicaFoodVenues.some((b) => b.name === luogo.name)) return "app.js › marsicaFoodVenues";
  return "app.js › mapPlaces (luoghi)";
}

async function main() {
  const dati = await caricaApp();
  const { attivi, archiviati } = await caricaEventi();
  const wikidata = JSON.parse(await readFile(path.join(radice, "anteprima-design-v2/tools/paesi-wikidata.json"), "utf8"));
  const paesiNoti = dati.coverageTowns;

  // ---------------- Attività ----------------
  const dimostrative = new Set(dati.businesses.map((b) => b.name));
  const reali = dati.mapPlaces.filter((p) => !dimostrative.has(p.name) && !ESCLUSE_PER_NOME.has(p.name) && !/dimostrativ/i.test(p.caption || ""));
  const usati = new Set();
  const attivita = reali.map((p) => {
    let id = slug(p.name);
    while (usati.has(id)) id += "-2";
    usati.add(id);
    const paese = paeseDi(p, paesiNoti);
    const indirizzo = p.address && p.address !== paese ? p.address : null;
    return {
      id,
      nome: p.name,
      categoria: GRUPPI[p.category] || "Altro",
      categoria_repo: p.category,
      paese,
      indirizzo,
      telefono: telefono(p.phone),
      sito: p.website || null,
      lat: p.lat,
      lng: p.lng,
      descrizione: p.caption || null,
      stato_scheda: p.stats || null,
      da_verificare: /verificar/i.test(`${p.stats} ${p.caption}`),
      // Gli orari non esistono nel repo: lo stato "aperto ora" resta spento finché non vengono collegati.
      orari: null,
      // Nessuna foto: le immagini del repo per le attività sono stock Unsplash o foto di siti terzi senza licenza.
      foto: null,
      fonte: fonteDi(p, dati),
      id_repo: p.id
    };
  });

  // ---------------- Eventi ----------------
  const pulisci = (e, archivio) => ({
    id: e.id,
    titolo: e.title,
    data: e.date,
    fine: e.endDate && e.endDate !== e.date ? e.endDate : null,
    ora: e.time || null,
    luogo: e.place || null,
    paese: e.area || null,
    categoria: e.category || "Altro",
    descrizione: e.detail || null,
    prezzo: e.price || null,
    evidenza: Boolean(e.featured || e.importance),
    scheda: `${LIVE}/eventi/${encodeURIComponent(e.id)}.html`,
    fonte: e.sourceUrl || null,
    aggiornato: e.updatedAt || null,
    archivio
  });
  const eventi = [...attivi.map((e) => pulisci(e, false)), ...archiviati.map((e) => pulisci(e, true))]
    .filter((e) => e.id && e.titolo && /^\d{4}-\d{2}-\d{2}$/.test(e.data))
    .sort((a, b) => a.data.localeCompare(b.data) || String(a.ora).localeCompare(String(b.ora)) || a.titolo.localeCompare(b.titolo));
  const date = eventi.filter((e) => !e.archivio).map((e) => e.fine || e.data).sort();

  // ---------------- Paesi ----------------
  const centro = dati.townCoordinates.Avezzano;
  const rad = (g) => (g * Math.PI) / 180;
  const km = (a, b) => 2 * 6371 * Math.asin(Math.sqrt(Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2));
  const fotoPaesi = { Avezzano: "avezzano-piazza", Tagliacozzo: "tagliacozzo", Celano: "celano", "Luco dei Marsi": "luco-dei-marsi", Carsoli: "carsoli" };
  const paesi = paesiNoti.map((nome) => {
    const c = dati.townCoordinates[nome];
    const w = wikidata.find((x) => x.nome === nome);
    return {
      id: slug(nome),
      nome,
      lat: c.lat,
      lng: c.lng,
      km_da_avezzano: Math.round(km(centro, c) * 10) / 10,
      wikidata: w ? w.wikidata : null,
      nota: nome === "Alba Fucens" ? "Frazione di Massa d'Albe: nel repo è trattata come località a sé" : null,
      foto: fotoPaesi[nome] || null
    };
  }).sort((a, b) => a.km_da_avezzano - b.km_da_avezzano);

  const generato = new Date().toISOString().slice(0, 10);
  const scrivi = (nome, obj) => writeFile(path.join(cartella, "dati", nome), `${JSON.stringify(obj, null, 2)}\n`, "utf8");
  await scrivi("attivita.json", {
    nota: "Dati reali dal repository di MyAvezzano (app.js). Escluse le schede che il repo marca come dimostrative. Orari e foto non disponibili.",
    fonte: "app.js",
    generato,
    attivita
  });
  await scrivi("eventi.json", {
    nota: "Calendario reale di MyAvezzano (events-data.js), lo stesso del sito live.",
    fonte: "events-data.js",
    generato,
    primo_evento: date[0],
    ultimo_evento: date[date.length - 1],
    eventi
  });
  await scrivi("paesi.json", {
    nota: "Paesi coperti dal sito live (app.js › coverageTowns) con le coordinate dei centri usate dal live (townCoordinates). Q-id da Wikidata, verificati per la v2.",
    fonte: "app.js",
    generato,
    paesi
  });
  const perPaese = (lista) => lista.reduce((m, x) => ((m[x.paese] = (m[x.paese] || 0) + 1), m), {});
  console.log(`attività reali: ${attivita.length} (escluse ${dati.mapPlaces.length - attivita.length})`, perPaese(attivita));
  console.log(`eventi: ${eventi.length} (${eventi.filter((e) => e.archivio).length} in archivio), dal ${date[0]} al ${date[date.length - 1]}`);
  console.log(`paesi: ${paesi.length}`, paesi.map((p) => `${p.nome} ${p.km_da_avezzano}`).join(", "));
}

main().catch((errore) => {
  console.error(errore);
  process.exit(1);
});
