// Sincronizza i blocchi dati dell'anteprima v2 con dati reali e verificabili.
// Uso: node anteprima-design-v2/tools/sync-dati.mjs   (opzionale: ANTEPRIMA_OGGI=2026-07-01)
//
// Fonti, tutte in sola lettura:
//   - ../../events-data.js            calendario di MyAvezzano (lo stesso file del sito live)
//   - paesi-wikidata.json             coordinate (P625) e quote (P2044) dei comuni, con Q-id Wikidata
//   - PIAZZA                          punto di ripresa su Commons di File:Cattedrale_Avezzano.jpg
// Riscrive in anteprima-design-v2/index.html solo le parti tra <!-- dati:NOME:inizio --> e
// <!-- dati:NOME:fine -->. Non tocca nessun file del sito live. È idempotente.

import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const cartella = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const radice = path.resolve(cartella, "..");
const fileHtml = path.join(cartella, "index.html");
const LIVE = "https://myavezzano.vercel.app";
const VISIBILI = 10;

// Centro di Piazza Risorgimento: coordinate GPS di ripresa di File:Cattedrale_Avezzano.jpg
// (Valemdc77, CC BY-SA 4.0). File:Piazza_Risorgimento_di_Avezzano.jpg riporta {{Location|42.03528|13.42626}}.
const PIAZZA = { lat: 42.03527, lng: 13.42624 };
const TAPPE = ["Avezzano", "Tagliacozzo", "Celano"];

const escape = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c]));
const num = (n, d = 1) => n.toLocaleString("it-IT", { minimumFractionDigits: d, maximumFractionDigits: d });
const slug = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");

function oggiRoma(data = new Date()) {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(data);
  const v = (t) => p.find((x) => x.type === t).value;
  return `${v("year")}-${v("month")}-${v("day")}`;
}

const rad = (g) => (g * Math.PI) / 180;
function distanzaKm(a, b) {
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}
function rotta(a, b) {
  const y = Math.sin(rad(b.lng - a.lng)) * Math.cos(rad(b.lat));
  const x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lng - a.lng));
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}
const punti = ["nord", "nord-est", "est", "sud-est", "sud", "sud-ovest", "ovest", "nord-ovest"];
const direzione = (g) => punti[Math.round(g / 45) % 8];
const coord = (p) => `${num(p.lat, 3)}° N, ${num(p.lng, 3)}° E`;

const giorno = (iso) => new Date(`${iso}T12:00:00Z`);
const fmt = (o) => new Intl.DateTimeFormat("it-IT", { timeZone: "UTC", ...o });
const dataLunga = (iso) => fmt({ day: "numeric", month: "long", year: "numeric" }).format(giorno(iso));
const mese = (iso) => fmt({ month: "short" }).format(giorno(iso)).replace(".", "");

function sostituisci(html, nome, contenuto) {
  const re = new RegExp(`(<!-- dati:${nome}:inizio -->)[\\s\\S]*?(\\s*<!-- dati:${nome}:fine -->)`);
  if (!re.test(html)) throw new Error(`Blocco dati mancante: ${nome}`);
  return html.replace(re, (_, a, b) => `${a}\n${contenuto}${b}`);
}

async function caricaEventi() {
  const sorgente = await readFile(path.join(radice, "events-data.js"), "utf8");
  const contesto = { window: {} };
  vm.createContext(contesto);
  vm.runInContext(sorgente, contesto);
  return Object.values(contesto.window.MYAVEZZANO_EVENTS)
    .filter((e) => e && e.id && e.title && /^\d{4}-\d{2}-\d{2}$/.test(e.date))
    .sort((a, b) => a.date.localeCompare(b.date) || String(a.time).localeCompare(String(b.time)) || a.title.localeCompare(b.title));
}

function gruppo(evento) {
  return TAPPE.includes(evento.area) || evento.area === "Alba Fucens" ? slug(evento.area) : "altri";
}

function rigaEvento(e, { nascosto = false, indent = "              " } = {}) {
  const fine = e.endDate && e.endDate !== e.date ? e.endDate : e.date;
  const quando = e.endDate && e.endDate !== e.date ? `fino al ${fmt({ day: "numeric", month: "short" }).format(giorno(e.endDate)).replace(".", "")}` : fmt({ weekday: "long" }).format(giorno(e.date));
  return `${indent}<li class="evento" data-id="${escape(e.id)}" data-gruppo="${gruppo(e)}" data-area="${escape(e.area)}" data-fine="${fine}"${e.featured ? " data-evidenza" : ""}${nascosto ? " hidden" : ""}>
${indent}  <a class="evento__riga" href="${LIVE}/eventi/${encodeURIComponent(e.id)}.html" rel="nofollow" data-apri-evento="${escape(e.id)}">
${indent}    <time class="evento__data" datetime="${e.date}"><span class="evento__giorno">${fmt({ day: "numeric" }).format(giorno(e.date))}</span><span class="evento__mese">${mese(e.date)}</span></time>
${indent}    <span class="evento__corpo"><span class="evento__titolo">${escape(e.title)}</span><span class="evento__meta">${escape(e.area)}, ${escape(String(e.category || "").toLowerCase())}, ${escape(quando)}</span></span>
${indent}  </a>
${indent}</li>`;
}

function hud(voci, indent = "            ") {
  return voci.map(([t, d]) => `${indent}<div><dt>${t}</dt><dd>${d}</dd></div>`).join("\n");
}

function main(eventi, paesi) {
  const oggi = process.env.ANTEPRIMA_OGGI || oggiRoma();
  const per = Object.fromEntries(paesi.map((p) => [p.nome, p]));
  const futuri = eventi.filter((e) => (e.endDate || e.date) >= oggi);
  const archivio = futuri.length === 0;
  const conta = (area) => eventi.filter((e) => e.area === area).length;
  const comuni = [...new Set(eventi.map((e) => e.area))];
  const primo = eventi[0].date;
  const ultimo = eventi.reduce((m, e) => ((e.endDate || e.date) > m ? e.endDate || e.date : m), primo);
  const aggiornato = eventi.reduce((m, e) => (e.updatedAt && e.updatedAt > m ? e.updatedAt : m), "");
  const mancanti = comuni.filter((c) => !per[c]);
  if (mancanti.length) throw new Error(`Comuni senza dati Wikidata: ${mancanti.join(", ")}`);

  const av = per.Avezzano, tg = per.Tagliacozzo, ce = per.Celano;
  const leg1 = { km: distanzaKm(PIAZZA, tg), gradi: rotta(PIAZZA, tg) };
  const leg2 = { km: distanzaKm(tg, ce), gradi: rotta(tg, ce) };
  const ceDaPiazza = { km: distanzaKm(PIAZZA, ce), gradi: rotta(PIAZZA, ce) };
  const blocchi = {};

  blocchi.ora = [
    `              <li><strong>${eventi.length} appuntamenti</strong> in ${comuni.length} comuni, dal ${dataLunga(primo).replace(/ \d{4}$/, "")} al ${dataLunga(ultimo)}.</li>`,
    archivio
      ? `              <li>La stagione caricata è finita: in attesa delle nuove date il calendario resta consultabile come archivio.</li>`
      : `              <li><strong>${futuri.length}</strong> ancora in programma.</li>`,
    `              <li>Calendario aggiornato al ${dataLunga(aggiornato)}.</li>`
  ].join("\n");

  // HUD di ogni palco: dati Wikidata (quota, coordinate del comune) o Commons (punto di ripresa)
  blocchi["hud-decollo"] = hud([["Sotto", "Avezzano e il Fucino"], ["Quota del paese", `${av.quota_m} m`], ["Coordinate", coord(av)]]);
  blocchi["hud-avezzano"] = hud([["Tappa", "1 di 3"], ["Quota", `${av.quota_m} m s.l.m.`], ["Coordinate", coord(av)]]);
  blocchi["hud-piazza"] = hud([["Punto di ripresa", "centro della piazza"], ["Coordinate", coord(PIAZZA)], ["Direzione", "verso la cattedrale"]]);
  blocchi["hud-tagliacozzo"] = hud([["Tappa", "2 di 3"], ["Quota", `${tg.quota_m} m s.l.m.`], ["Coordinate", coord(tg)]]);
  blocchi["hud-celano"] = hud([["Tappa", "3 di 3"], ["Quota", `${ce.quota_m} m s.l.m.`], ["Coordinate", coord(ce)]]);

  const rottaBlocco = (da, a, leg) => `            <div class="rotta__bussola" style="--rotta: ${leg.gradi.toFixed(0)}deg" aria-hidden="true">
              <svg viewBox="-50 -50 100 100" focusable="false"><circle r="46" class="bussola__quadrante" /><path class="bussola__tacche" d="M0-46V-38M46 0H38M0 46V38M-46 0H-38" /><text y="-27" class="bussola__n">N</text><g class="bussola__ago"><path d="M0-34 6 0 0 8-6 0Z" /></g></svg>
            </div>
            <p class="rotta__verso">Verso <strong>${a.nome}</strong></p>
            <dl class="rotta__dati">
              <div><dt>Distanza</dt><dd>${num(leg.km)} km in linea d'aria</dd></div>
              <div><dt>Direzione</dt><dd>${direzione(leg.gradi)}, rotta ${leg.gradi.toFixed(0)}°</dd></div>
              <div><dt>Quota</dt><dd>da ${da.quota_m} a ${a.quota_m} m</dd></div>
            </dl>`;
  blocchi["rotta-1"] = rottaBlocco({ quota_m: av.quota_m }, tg, leg1);
  blocchi["rotta-2"] = rottaBlocco(tg, ce, leg2);

  // Mini rotta nel foglio d'apertura: proiezione equirettangolare locale centrata sulla piazza
  const proietta = (p, scala) => {
    const x = (p.lng - PIAZZA.lng) * Math.cos(rad(PIAZZA.lat)) * 111.32 * scala;
    const y = -(p.lat - PIAZZA.lat) * 110.57 * scala;
    return [x, y];
  };
  const s = 9; // unità SVG per km
  const [tx, ty] = proietta(tg, s), [cx, cy] = proietta(ce, s);
  // Margini per le etichette: a sinistra il nome più lungo, sotto lo spazio per il testo
  const sx = 52, dx = 34, su = 30, giu = 34;
  const y0 = Math.min(ty, cy) - su;
  blocchi["rotta-mini"] = `            <svg class="rotta-mini__svg" viewBox="${(tx - sx).toFixed(0)} ${y0.toFixed(0)} ${(cx - tx + sx + dx).toFixed(0)} ${(giu - y0).toFixed(0)}" aria-hidden="true" focusable="false">
              <path class="rotta-mini__linea" d="M0 0L${tx.toFixed(1)} ${ty.toFixed(1)}L${cx.toFixed(1)} ${cy.toFixed(1)}" />
              <g class="rotta-mini__punto rotta-mini__punto--piazza"><circle r="9" /><circle r="3.5" /><text y="27">Avezzano</text></g>
              <g class="rotta-mini__punto" transform="translate(${tx.toFixed(1)} ${ty.toFixed(1)})"><circle r="6" /><text y="23">Tagliacozzo</text></g>
              <g class="rotta-mini__punto" transform="translate(${cx.toFixed(1)} ${cy.toFixed(1)})"><circle r="6" /><text y="23">Celano</text></g>
            </svg>`;
  blocchi["tappe-elenco"] = [
    [av, "avezzano", "partenza da Piazza Risorgimento"],
    [tg, "tagliacozzo", `${num(leg1.km)} km a ${direzione(leg1.gradi)} della piazza`],
    [ce, "celano", `${num(ceDaPiazza.km)} km a ${direzione(ceDaPiazza.gradi)} della piazza`]
  ].map(([p, id, testo]) => `              <li><a href="#${id}"><span class="tappe__nome">${p.nome}</span><span class="tappe__dato">${testo}, ${p.quota_m} m</span></a></li>`).join("\n");

  // Righe evento per i fogli delle tappe (ultime tre della stagione, o prossime tre)
  for (const area of TAPPE) {
    const elenco = eventi.filter((e) => e.area === area);
    const scelti = archivio ? elenco.slice(-3) : elenco.filter((e) => (e.endDate || e.date) >= oggi).slice(0, 3);
    blocchi[`eventi-${slug(area)}`] = scelti.map((e) => rigaEvento(e, { indent: "                " })).join("\n");
    blocchi[`conta-${slug(area)}`] = `                <strong>${elenco.length}</strong> ${elenco.length === 1 ? "appuntamento" : "appuntamenti"} nel calendario${archivio ? " della stagione" : ""}`;
  }

  // Calendario completo: senza JS restano visibili i primi VISIBILI
  blocchi.eventi = eventi.map((e, i) => rigaEvento(e, { nascosto: i >= VISIBILI })).join("\n");
  const chip = (valore, etichetta, n, attivo = false) => `              <button type="button" class="chip" data-filtro="${valore}" aria-pressed="${attivo}">${etichetta} <span class="chip__n">${n}</span></button>`;
  blocchi.filtri = [
    chip("tutti", "Tutti", eventi.length, true),
    chip("evidenza", "In evidenza", eventi.filter((e) => e.featured).length),
    ...["Tagliacozzo", "Avezzano", "Alba Fucens", "Celano"].map((a) => chip(slug(a), a, conta(a))),
    chip("altri", "Altri comuni", eventi.filter((e) => gruppo(e) === "altri").length)
  ].join("\n");
  blocchi["nota-eventi"] = archivio
    ? `              Il calendario caricato va dal ${dataLunga(primo)} al ${dataLunga(ultimo)}. La stagione è finita: finché non arrivano le nuove date, gli appuntamenti restano qui come archivio.`
    : `              ${futuri.length} appuntamenti ancora in programma su ${eventi.length} caricati.`;

  // Dati evento per il foglio di dettaglio (solo campi presenti nel calendario)
  const json = eventi.map((e) => ({
    id: e.id, titolo: e.title, data: e.date, fine: e.endDate || null, ora: e.time || null, luogo: e.place || null,
    area: e.area, categoria: e.category || null, dettaglio: e.detail || null, prezzo: e.price || null, evidenza: Boolean(e.featured)
  }));
  blocchi["eventi-json"] = `    <script type="application/json" id="dati-eventi">${JSON.stringify({ oggi_generazione: oggi, archivio, live: LIVE, eventi: json }).replace(/</g, "\\u003c")}</script>`;

  // Hub: anelli ogni 10 km attorno alla piazza, comuni del calendario nella direzione reale
  const MAX = 50, R = 150, scalaHub = R / MAX;
  const anelli = [10, 20, 30, 40, 50].map((km) => `              <circle r="${(km * scalaHub).toFixed(1)}" class="hub-mappa__anello${km % 20 === 0 ? " hub-mappa__anello--forte" : ""}" />`).join("\n");
  const etichetteKm = [10, 30, 50].map((km) => `              <text x="${(km * scalaHub * Math.SQRT1_2 + 3).toFixed(1)}" y="${(km * scalaHub * Math.SQRT1_2 + 10).toFixed(1)}" class="hub-mappa__km">${km} km</text>`).join("\n");
  const dati = comuni.map((nome) => {
    const p = per[nome];
    const km = nome === "Avezzano" ? 0 : distanzaKm(PIAZZA, p);
    return { ...p, km, gradi: rotta(PIAZZA, p), n: conta(nome) };
  }).sort((a, b) => a.km - b.km);
  const puntiHub = dati.filter((p) => p.nome !== "Avezzano").map((p) => {
    const a = rad(p.gradi), r = Math.min(p.km, MAX) * scalaHub;
    const x = (Math.sin(a) * r).toFixed(1), y = (-Math.cos(a) * r).toFixed(1);
    const tappa = TAPPE.includes(p.nome);
    const lato = Math.sin(a) < 0 ? "end" : "start", dx = Math.sin(a) < 0 ? -10 : 10;
    return `              <g class="hub-mappa__paese${tappa ? " hub-mappa__paese--tappa" : ""}" transform="translate(${x} ${y})"><circle r="${tappa ? 5.5 : 3}" />${tappa ? `<text x="${dx}" y="4" text-anchor="${lato}">${p.nome}</text>` : ""}</g>`;
  }).join("\n");
  blocchi["hub-mappa"] = `            <svg class="hub-mappa__svg" viewBox="-170 -170 340 340" aria-hidden="true" focusable="false">
              <path class="hub-mappa__assi" d="M0-165V165M-165 0H165" />
${anelli}
${etichetteKm}
${puntiHub}
              <g class="hub-mappa__centro"><circle r="9" /><circle r="3.5" /></g>
              <text class="hub-mappa__nord" y="-156" x="5">N</text>
            </svg>`;
  blocchi["hub-paesi"] = dati.map((p) => `              <li><button type="button" class="paese" data-vai-area="${escape(p.nome)}"><span class="paese__nome">${p.nome}</span><span class="paese__dato">${p.km < 0.5 ? "qui" : `${num(p.km)} km, ${direzione(p.gradi)}`}</span><span class="paese__n">${p.n}</span></button></li>`).join("\n");

  return { blocchi, riepilogo: `${eventi.length} eventi${archivio ? ` (archivio al ${oggi})` : ""}, piazza→Tagliacozzo ${num(leg1.km)} km ${leg1.gradi.toFixed(0)}°, Tagliacozzo→Celano ${num(leg2.km)} km ${leg2.gradi.toFixed(0)}°, piazza→Celano ${num(ceDaPiazza.km)} km` };
}

const eventi = await caricaEventi();
const paesi = JSON.parse(await readFile(path.join(cartella, "tools", "paesi-wikidata.json"), "utf8"));
const { blocchi, riepilogo } = main(eventi, paesi);
let html = await readFile(fileHtml, "utf8");
for (const [nome, contenuto] of Object.entries(blocchi)) html = sostituisci(html, nome, contenuto);
await writeFile(fileHtml, html);
console.log(riepilogo);
