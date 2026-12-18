/* MyAvezzano · anteprima di design v3 — l'app quotidiana della Marsica.
   Nessuna dipendenza, nessun tracciamento, nessuna richiesta verso servizi esterni:
   i dati arrivano da file JSON locali (dati/), le scelte restano in localStorage. */
(() => {
  "use strict";

  const doc = document.documentElement;
  const $ = (sel, ctx) => (ctx || document).querySelector(sel);
  const $$ = (sel, ctx) => Array.from((ctx || document).querySelectorAll(sel));
  const riduciMovimento = window.matchMedia("(prefers-reduced-motion: reduce)");
  const CARTELLA = "/anteprima-design-v3/";
  const PREFISSO = "myavezzano-anteprima-v3-";
  const DATA_PROVA = "2026-07-24"; // un venerdì dentro la stagione del calendario reale
  const TUTTI = "tutti";

  /* ---------------------------------------------------------------------
     Memoria locale (può mancare: Safari privato, iframe isolati)
     --------------------------------------------------------------------- */
  function leggi(chiave, predefinito) {
    try {
      const v = window.localStorage.getItem(PREFISSO + chiave);
      return v === null ? predefinito : JSON.parse(v);
    } catch (e) {
      return predefinito;
    }
  }
  function scrivi(chiave, valore) {
    try { window.localStorage.setItem(PREFISSO + chiave, JSON.stringify(valore)); } catch (e) { /* niente memoria: va bene lo stesso */ }
  }
  function azzeraMemoria() {
    try {
      Object.keys(window.localStorage).filter((k) => k.startsWith(PREFISSO)).forEach((k) => window.localStorage.removeItem(k));
    } catch (e) { /* niente da azzerare */ }
  }

  /* ---------------------------------------------------------------------
     Ambiente: PWA installata, iPhone, tastiera, rete
     --------------------------------------------------------------------- */
  const standalone = window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  doc.classList.toggle("standalone", standalone);
  doc.classList.toggle("ios", ios);

  function aggiornaViewport() {
    const vv = window.visualViewport;
    if (!vv) return;
    const tastiera = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
    doc.style.setProperty("--vv", `${vv.height}px`);
    doc.style.setProperty("--tastiera", `${tastiera > 80 ? tastiera : 0}px`);
  }
  if (window.visualViewport) {
    window.visualViewport.addEventListener("resize", aggiornaViewport);
    window.visualViewport.addEventListener("scroll", aggiornaViewport);
    aggiornaViewport();
  }

  const avvisoRete = $("[data-offline]");
  const aggiornaRete = () => { if (avvisoRete) avvisoRete.hidden = navigator.onLine !== false; };
  window.addEventListener("online", aggiornaRete);
  window.addEventListener("offline", aggiornaRete);
  aggiornaRete();

  /* ---------------------------------------------------------------------
     Stato
     --------------------------------------------------------------------- */
  const stato = {
    paese: leggi("paese", "Avezzano"),
    preferiti: leggi("preferiti", []),
    couponSalvati: leggi("coupon-salvati", []),
    couponUsati: leggi("coupon-usati", {}),
    eventiSalvati: leggi("eventi-salvati", []),
    promemoria: leggi("promemoria", []),
    lette: leggi("notifiche-lette", []),
    prefCategorie: leggi("pref-categorie", { coupon: true, eventi: true, attivita: true }),
    prefPaesi: leggi("pref-paesi", null),
    dataProva: leggi("data-prova", false),
    ordine: leggi("ordine-attivita", "vicine"),
    periodo: leggi("periodo", null),
    soloPreferiti: false,
    categoria: { attivita: "tutte", coupon: "tutte", eventi: "tutte" },
    cerca: { attivita: "", coupon: "", eventi: "" },
    statoCoupon: "validi",
    catNotifiche: "tutte",
    posizione: null, // solo in memoria, mai salvata né inviata
    codiceVisibile: null
  };

  const dati = { attivita: [], eventi: [], paesi: [], coupon: [], notificheDemo: [], foto: [], ultimoEvento: null, primoEvento: null };
  let pronto = false;

  /* ---------------------------------------------------------------------
     Utilità
     --------------------------------------------------------------------- */
  const esc = (v) => String(v == null ? "" : v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c]));
  const normalizza = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const icona = (id) => `<svg aria-hidden="true"><use href="#i-${id}" /></svg>`;

  function oggiReale() {
    try {
      const p = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
      const v = (t) => p.find((x) => x.type === t).value;
      return `${v("year")}-${v("month")}-${v("day")}`;
    } catch (e) {
      return new Date().toISOString().slice(0, 10);
    }
  }
  const oggi = () => (stato.dataProva ? DATA_PROVA : oggiReale());
  const giorno = (iso) => new Date(`${iso}T12:00:00Z`);
  function piuGiorni(iso, n) {
    const d = giorno(iso);
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  }
  const fmt = (o, iso) => new Intl.DateTimeFormat("it-IT", { timeZone: "UTC", ...o }).format(giorno(iso));
  const primo = (testo) => testo.replace(/(^|\s)1 (?=[a-z])/, "$11° "); // "1° settembre"
  const dataLunga = (iso) => primo(fmt({ day: "numeric", month: "long", year: "numeric" }, iso));
  const dataConGiorno = (iso) => primo(fmt({ weekday: "long", day: "numeric", month: "long", year: "numeric" }, iso));
  const dataBreve = (iso) => fmt({ weekday: "short", day: "numeric", month: "short" }, iso).replace(/\./g, "");
  const meseBreve = (iso) => fmt({ month: "short" }, iso).replace(".", "");
  const meseAnno = (iso) => {
    const s = fmt({ month: "long", year: "numeric" }, iso);
    return s.charAt(0).toUpperCase() + s.slice(1);
  };
  // domenica della settimana di "iso" (se iso è domenica, è iso stesso)
  const domenica = (iso) => piuGiorni(iso, (7 - giorno(iso).getUTCDay()) % 7);

  const nomePaese = (p = stato.paese) => (p === TUTTI ? "Tutta la Marsica" : p);
  const conPreposizione = (p = stato.paese) => {
    if (p === TUTTI) return "nella Marsica";
    return /^[Aa]/.test(p) ? `ad ${p}` : `a ${p}`;
  };
  const plurale = (n, uno, molti) => `${n} ${n === 1 ? uno : molti}`;

  const rad = (g) => (g * Math.PI) / 180;
  function km(a, b) {
    const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
    return 2 * 6371 * Math.asin(Math.sqrt(h));
  }
  function distanzaLeggibile(valore) {
    if (valore < 1) return `${Math.max(50, Math.round((valore * 1000) / 50) * 50)} m`;
    return `${valore.toLocaleString("it-IT", { maximumFractionDigits: 1 })} km`;
  }
  const paeseDati = (nome) => dati.paesi.find((p) => p.nome === nome);
  function riferimento() {
    if (stato.ordine === "me" && stato.posizione) return { punto: stato.posizione, etichetta: "dalla tua posizione" };
    const nome = stato.paese === TUTTI ? "Avezzano" : stato.paese;
    const p = paeseDati(nome);
    return p ? { punto: p, etichetta: `dal centro di ${nome}` } : null;
  }
  const distanzaDa = (a, rif) => (rif && Number.isFinite(a.lat) && Number.isFinite(a.lng) ? km(rif.punto, a) : null);

  const NOMI_CATEGORIA = { "Shopping mall": "Centro commerciale", Eventi: "Luogo di eventi" };
  const categoriaLeggibile = (a) => NOMI_CATEGORIA[a.categoria_repo] || a.categoria_repo;

  function iniziali(nome) {
    const parole = nome.replace(/['’]/g, " ").split(/\s+/).filter((w) => w && !/^(di|del|della|dei|e|la|il|lo|le|al|d|l|srl)$/i.test(w));
    const scelte = (parole.length ? parole : [nome]).slice(0, 2).map((w) => w.charAt(0).toUpperCase());
    return scelte.join("");
  }

  let timerToast = 0;
  function mostraToast(testo) {
    const t = $("[data-toast]");
    if (!t) return;
    t.textContent = testo;
    t.hidden = false;
    clearTimeout(timerToast);
    timerToast = setTimeout(() => { t.hidden = true; }, 2600);
  }

  /* ---------------------------------------------------------------------
     Foto locali (dati/foto.json, generato da tools/prepara-foto.py)
     --------------------------------------------------------------------- */
  const fotoPerId = (id) => dati.foto.find((f) => f.id === id);
  function srcset(foto, variante, ext) {
    return foto.varianti[variante].file.map((f) => `foto/${foto.id}-${variante}-${f.larghezza}.${ext} ${f.larghezza}w`).join(", ");
  }
  function picture(foto, variante, sizes, alt = "", extra = "") {
    const primo = foto.varianti[variante].file[0];
    return `<picture>
      <source type="image/avif" srcset="${srcset(foto, variante, "avif")}" sizes="${sizes}">
      <source type="image/webp" srcset="${srcset(foto, variante, "webp")}" sizes="${sizes}">
      <img src="foto/${foto.id}-${variante}-${primo.larghezza}.jpg" srcset="${srcset(foto, variante, "jpg")}" sizes="${sizes}" width="${primo.larghezza}" height="${primo.altezza}" alt="${esc(alt)}" decoding="async" ${extra}>
    </picture>`;
  }
  const fotoDelPaese = (nome = stato.paese) => {
    if (nome === TUTTI) return fotoPerId("marsica-aerea");
    const p = paeseDati(nome);
    return p && p.foto ? fotoPerId(p.foto) : null;
  };

  /* ---------------------------------------------------------------------
     Selettori sui dati
     --------------------------------------------------------------------- */
  const nelPaese = (x) => stato.paese === TUTTI || x.paese === stato.paese;
  const corrisponde = (testo, campi) => {
    const q = normalizza(testo).trim();
    if (!q) return true;
    const pagliaio = normalizza(campi.filter(Boolean).join(" "));
    return q.split(/\s+/).every((parola) => pagliaio.includes(parola));
  };

  function statoCoupon(c) {
    if (stato.couponUsati[c.id]) return "usato";
    if (c.scadenza < oggiReale()) return "scaduto";
    return "valido";
  }
  const couponSalvato = (c) => stato.couponSalvati.includes(c.id);
  const giorniAllaScadenza = (c) => Math.round((giorno(c.scadenza) - giorno(oggiReale())) / 86400000);

  const sovrapposto = (e, inizio, fine) => e.data <= fine && (e.fine || e.data) >= inizio;
  const inArchivio = () => !dati.eventi.some((e) => !e.archivio && (e.fine || e.data) >= oggi());

  function attivitaFiltrate({ paese = true, categoria = stato.categoria.attivita, cerca = stato.cerca.attivita } = {}) {
    const rif = riferimento();
    const lista = dati.attivita
      .filter((a) => !paese || nelPaese(a))
      .filter((a) => categoria === "tutte" || a.categoria === categoria)
      .filter((a) => !stato.soloPreferiti || stato.preferiti.includes(a.id))
      .filter((a) => corrisponde(cerca, [a.nome, a.categoria, a.categoria_repo, a.paese, a.indirizzo, a.descrizione]))
      .map((a) => ({ a, d: distanzaDa(a, rif) }));
    if (stato.ordine === "az") lista.sort((x, y) => x.a.nome.localeCompare(y.a.nome, "it"));
    else lista.sort((x, y) => (x.d ?? 9e9) - (y.d ?? 9e9) || x.a.nome.localeCompare(y.a.nome, "it"));
    return lista;
  }

  function couponFiltrati({ paese = true, categoria = stato.categoria.coupon, cerca = stato.cerca.coupon, filtro = stato.statoCoupon } = {}) {
    return dati.coupon
      .filter((c) => !paese || nelPaese(c))
      .filter((c) => categoria === "tutte" || c.categoria === categoria)
      .filter((c) => corrisponde(cerca, [c.titolo, c.esercente, c.categoria, c.paese, c.condizioni]))
      .filter((c) => {
        const s = statoCoupon(c);
        if (filtro === "validi") return s === "valido";
        if (filtro === "salvati") return couponSalvato(c) && s !== "usato";
        if (filtro === "usati") return s === "usato";
        if (filtro === "scaduti") return s === "scaduto";
        return true;
      })
      .sort((a, b) => Number(couponSalvato(b)) - Number(couponSalvato(a)) || a.scadenza.localeCompare(b.scadenza));
  }

  function eventiFiltrati({ paese = true, categoria = stato.categoria.eventi, cerca = stato.cerca.eventi, periodo = stato.periodo } = {}) {
    const g = oggi();
    return dati.eventi
      .filter((e) => !paese || nelPaese(e))
      .filter((e) => categoria === "tutte" || e.categoria === categoria)
      .filter((e) => corrisponde(cerca, [e.titolo, e.luogo, e.paese, e.categoria, e.descrizione]))
      .filter((e) => {
        if (periodo === "oggi") return !e.archivio && sovrapposto(e, g, g);
        if (periodo === "settimana") return !e.archivio && sovrapposto(e, g, piuGiorni(g, 6));
        if (periodo === "weekend") return !e.archivio && sovrapposto(e, g, domenica(g));
        if (periodo === "salvati") return stato.eventiSalvati.includes(e.id);
        return true;
      });
  }

  function conta(lista) {
    return lista.reduce((m, x) => { m[x.paese] = (m[x.paese] || 0) + 1; return m; }, {});
  }

  /* ---------------------------------------------------------------------
     Notifiche: reali (dal calendario, calcolate qui) e demo (file separato)
     --------------------------------------------------------------------- */
  function paesiSeguiti() {
    if (stato.prefPaesi === TUTTI) return null;
    if (Array.isArray(stato.prefPaesi)) return stato.prefPaesi;
    return stato.paese === TUTTI ? null : [stato.paese];
  }

  function notificheReali() {
    const lista = [];
    const g = oggi();
    const reale = oggiReale();
    const seguiti = paesiSeguiti();
    const inSeguiti = (e) => seguiti === null || seguiti.includes(e.paese);
    if (!stato.dataProva && dati.ultimoEvento && dati.ultimoEvento < reale) {
      lista.push({
        id: `cal-archivio-${dati.ultimoEvento}`,
        categoria: "eventi",
        titolo: "Il calendario 2026 è in archivio",
        testo: `L'ultimo evento caricato è del ${dataLunga(dati.ultimoEvento)}. Le nuove date compariranno qui quando il calendario verrà aggiornato.`,
        quando: `${reale}T09:00:00`,
        paese: null,
        azione: { tipo: "vai", valore: "eventi" }
      });
    }
    const chiaveSeguiti = seguiti === null ? "tutti" : seguiti.slice().sort().join("|");
    const diOggi = dati.eventi.filter((e) => !e.archivio && sovrapposto(e, g, g) && inSeguiti(e));
    if (diOggi.length) {
      lista.push({
        id: `cal-oggi-${g}-${chiaveSeguiti}`,
        categoria: "eventi",
        titolo: diOggi.length === 1 ? `Oggi: ${diOggi[0].titolo}` : `Oggi ${diOggi.length} eventi nei paesi che segui`,
        testo: diOggi.slice(0, 3).map((e) => `${e.titolo} (${e.paese}${e.ora ? `, ${e.ora}` : ""})`).join("; ") + (diOggi.length > 3 ? `; e altri ${diOggi.length - 3}` : ""),
        quando: `${g}T08:00:00`,
        paese: null,
        azione: { tipo: "periodo", valore: "oggi" }
      });
    }
    const giornoSett = giorno(g).getUTCDay();
    if (giornoSett >= 1 && giornoSett <= 4) {
      const venerdi = piuGiorni(g, 5 - giornoSett);
      const weekend = dati.eventi.filter((e) => !e.archivio && sovrapposto(e, venerdi, domenica(g)) && inSeguiti(e));
      if (weekend.length) {
        lista.push({
          id: `cal-weekend-${venerdi}-${chiaveSeguiti}`,
          categoria: "eventi",
          titolo: `Nel weekend: ${plurale(weekend.length, "evento", "eventi")} nei paesi che segui`,
          testo: weekend.slice(0, 3).map((e) => e.titolo).join("; "),
          quando: `${g}T08:01:00`,
          paese: null,
          azione: { tipo: "periodo", valore: "settimana" }
        });
      }
    }
    stato.eventiSalvati.forEach((id) => {
      const e = dati.eventi.find((x) => x.id === id);
      if (!e || e.archivio || !stato.promemoria.includes(id)) return;
      if (e.data === piuGiorni(g, 1)) {
        lista.push({ id: `prom-${id}-${e.data}`, categoria: "eventi", titolo: `Domani: ${e.titolo}`, testo: `Promemoria che hai chiesto. ${[e.ora, e.luogo].filter(Boolean).join(", ")}.`, quando: `${g}T18:00:00`, paese: null, azione: { tipo: "evento", valore: id } });
      } else if (e.data === g) {
        lista.push({ id: `prom-oggi-${id}-${e.data}`, categoria: "eventi", titolo: `Oggi: ${e.titolo}`, testo: `Hai salvato questo evento. ${[e.ora, e.luogo].filter(Boolean).join(", ")}.`, quando: `${g}T08:02:00`, paese: null, azione: { tipo: "evento", valore: id } });
      }
    });
    return lista.map((n) => ({ ...n, demo: false }));
  }

  function notificheDemo() {
    return dati.notificheDemo.map((n) => ({
      ...n,
      azione: n.collegamento ? { tipo: n.collegamento.tipo, valore: n.collegamento.id } : null,
      demo: true
    }));
  }

  function visibile(n) {
    if (!stato.prefCategorie[n.categoria]) return false;
    const seguiti = paesiSeguiti();
    return !n.paese || seguiti === null || seguiti.includes(n.paese);
  }
  const letta = (n) => stato.lette.includes(n.id);
  const ordinaNotifiche = (a, b) => String(b.quando).localeCompare(String(a.quando));
  function tutteLeNotifiche() {
    return [...notificheReali(), ...notificheDemo()].filter(visibile).sort(ordinaNotifiche);
  }

  function quandoLeggibile(iso) {
    const d = String(iso).slice(0, 10);
    const ora = String(iso).slice(11, 16);
    const g = stato.dataProva && d === DATA_PROVA ? DATA_PROVA : oggiReale();
    if (d === g) return `Oggi, ${ora}`;
    if (d === piuGiorni(g, -1)) return `Ieri, ${ora}`;
    return dataBreve(d);
  }

  /* ---------------------------------------------------------------------
     Pezzi di interfaccia
     --------------------------------------------------------------------- */
  function vuoto(titolo, testo, azione = "") {
    return `<div class="vuoto">${icona("anelli")}<p class="vuoto__titolo">${titolo}</p>${testo ? `<p>${testo}</p>` : ""}${azione}</div>`;
  }

  function rigaAttivita({ a, d }, rif) {
    const preferita = stato.preferiti.includes(a.id);
    const meta = [categoriaLeggibile(a)];
    const indirizzo = a.indirizzo ? a.indirizzo.replace(new RegExp(`,\\s*${a.paese}$`), "") : "";
    if ((stato.paese === TUTTI || a.paese !== stato.paese) && !indirizzo.includes(a.paese)) meta.push(a.paese);
    if (indirizzo) meta.push(indirizzo);
    if (d !== null && rif) meta.push(distanzaLeggibile(d));
    return `<li><div class="riga">
      <button class="riga__apri" type="button" data-azione="apri-attivita" data-id="${esc(a.id)}">
        <span class="iniziali" data-cat="${esc(a.categoria)}" aria-hidden="true">${esc(iniziali(a.nome))}</span>
        <span class="riga__testo">
          <span class="riga__nome">${esc(a.nome)}</span>
          <span class="riga__meta">${esc(meta.join(", "))}</span>
          ${a.da_verificare ? '<span class="riga__avviso">Informazioni da verificare</span>' : ""}
        </span>
      </button>
      <button class="tasto-icona" type="button" data-azione="preferito" data-id="${esc(a.id)}" aria-pressed="${preferita}" aria-label="${preferita ? "Togli dai preferiti" : "Aggiungi ai preferiti"}: ${esc(a.nome)}">${icona("cuore")}</button>
    </div></li>`;
  }

  function ticket(c, { interattivo = true } = {}) {
    const s = statoCoupon(c);
    const salvato = couponSalvato(c);
    const giorni = giorniAllaScadenza(c);
    let scade;
    if (s === "scaduto") scade = `Scaduto il ${fmt({ day: "numeric", month: "short" }, c.scadenza).replace(".", "")}`;
    else if (giorni === 0) scade = "Scade oggi";
    else if (giorni <= 14) scade = `Scade tra ${plurale(giorni, "giorno", "giorni")}`;
    else scade = `Fino al ${fmt({ day: "numeric", month: "short" }, c.scadenza).replace(".", "")}`;
    const parola = !/\d/.test(c.sconto);
    const tag = interattivo ? "button" : "div";
    const attributi = interattivo ? `type="button" data-azione="apri-coupon" data-id="${esc(c.id)}" aria-label="${esc(`${c.titolo}, ${c.sconto}, ${c.esercente}, ${c.paese}. ${scade}. Esempio dimostrativo.`)}"` : "";
    return `<div class="ticket-ombra" role="listitem"><${tag} class="ticket" data-cat="${esc(c.categoria)}" data-stato="${s}" ${attributi}>
      <span class="ticket__matrice" aria-hidden="true">${icona("biglietto")}<span class="ticket__sconto${parola ? " ticket__sconto--parola" : ""}">${esc(c.sconto)}</span></span>
      <span class="ticket__corpo" ${interattivo ? 'aria-hidden="true"' : ""}>
        <span class="ticket__titolo">${esc(c.titolo)}</span>
        <span class="ticket__esercente">${esc(c.esercente)}</span>
        <span class="ticket__meta">
          <span class="etichetta-demo">Esempio</span>
          <span>${esc(c.paese)}</span>
          <span class="${s === "valido" && giorni <= 14 ? "ticket__scade--presto" : ""}">${esc(scade)}</span>
          ${salvato && s !== "usato" ? `<span class="ticket__stato">${icona("segnalibro")}Salvato</span>` : ""}
        </span>
      </span>
      ${s === "usato" ? '<span class="ticket__timbro" aria-hidden="true">Usato</span>' : ""}
      ${s === "scaduto" ? '<span class="ticket__timbro" aria-hidden="true">Scaduto</span>' : ""}
    </${tag}></div>`;
  }

  function rigaEvento(e, { mostraPaese = stato.paese === TUTTI } = {}) {
    const salvato = stato.eventiSalvati.includes(e.id);
    const g = oggi();
    const concluso = stato.dataProva && (e.fine || e.data) < g;
    const inCorso = !e.archivio && sovrapposto(e, g, g);
    const quando = e.fine ? `${dataBreve(e.data)} – ${dataBreve(e.fine)}` : dataBreve(e.data);
    const meta = [quando, e.ora, e.luogo && mostraPaese && !e.luogo.includes(e.paese) ? `${e.luogo}, ${e.paese}` : e.luogo || e.paese].filter(Boolean);
    return `<li><div class="riga${concluso ? " riga--concluso" : ""}">
      <button class="riga__apri" type="button" data-azione="apri-evento" data-id="${esc(e.id)}">
        <span class="data-evento" aria-hidden="true"><span class="data-evento__giorno">${Number(e.data.slice(8, 10))}</span><span class="data-evento__mese">${esc(meseBreve(e.data))}</span></span>
        <span class="riga__testo">
          <span class="riga__nome">${esc(e.titolo)} ${inCorso && stato.dataProva ? '<span class="pill-piccola pill-piccola--oggi">Oggi</span>' : ""}${concluso ? '<span class="pill-piccola">Concluso</span>' : ""}${e.archivio ? '<span class="pill-piccola">Archivio</span>' : ""}</span>
          <span class="riga__meta">${esc(meta.join(", "))}</span>
        </span>
      </button>
      <button class="tasto-icona" type="button" data-azione="salva-evento" data-id="${esc(e.id)}" aria-pressed="${salvato}" aria-label="${salvato ? "Togli dai salvati" : "Salva"}: ${esc(e.titolo)}">${icona("segnalibro")}</button>
    </div></li>`;
  }

  function rigaNotifica(n) {
    const nuova = !letta(n);
    const ic = n.categoria === "coupon" ? "biglietto" : n.categoria === "eventi" ? "calendario" : "bottega";
    const cat = n.categoria === "attivita" ? "Attività" : n.categoria === "coupon" ? "Coupon" : "Eventi";
    return `<li><button class="notifica${nuova ? " notifica--nuova" : ""}" type="button" data-cat="${esc(n.categoria)}" data-azione="apri-notifica" data-id="${esc(n.id)}">
      <span class="notifica__icona" aria-hidden="true">${icona(ic)}</span>
      <span class="notifica__testo">
        <span class="notifica__titolo">${nuova ? '<span class="visualmente-nascosto">Non letta: </span>' : ""}${esc(n.titolo)}</span>
        <span class="notifica__corpo">${esc(n.testo)}</span>
        <span class="notifica__quando">${n.demo ? '<span class="etichetta-demo">Demo anteprima</span> ' : ""}${esc(cat)}, ${esc(quandoLeggibile(n.quando))}</span>
      </span>
    </button></li>`;
  }

  function avvisoCalendario({ compatto = false } = {}) {
    if (stato.dataProva) {
      return `<div class="data-prova"><span>Data di prova: <strong>${esc(dataConGiorno(DATA_PROVA))}</strong></span><button class="link-pulsante" type="button" data-azione="data-prova" data-valore="no">Torna a oggi</button></div>`;
    }
    if (!inArchivio()) return "";
    return `<div class="avviso-calendario">
      <p class="avviso-calendario__titolo">Calendario 2026 in archivio</p>
      <p>Oggi è ${esc(dataLunga(oggiReale()))} e l'ultimo evento caricato è del ${esc(dataLunga(dati.ultimoEvento))}.${compatto ? "" : " Le schede restano consultabili qui sotto."} Per vedere come funziona la stagione, prova con una data di luglio.</p>
      <button class="tasto tasto--chiaro" type="button" data-azione="data-prova" data-valore="si">Prova con il 24 luglio 2026</button>
    </div>`;
  }

  function chipPaesi(sezione) {
    const contatori = {
      attivita: () => conta(attivitaFiltrate({ paese: false }).map((x) => x.a)),
      coupon: () => conta(couponFiltrati({ paese: false })),
      eventi: () => conta(eventiFiltrati({ paese: false }))
    }[sezione]();
    const totale = Object.values(contatori).reduce((s, n) => s + n, 0);
    const voci = [{ nome: TUTTI, n: totale }, ...dati.paesi.map((p) => ({ nome: p.nome, n: contatori[p.nome] || 0 }))];
    return voci.map((v) => `<button type="button" class="chip${v.n ? "" : " chip--vuoto"}" data-azione="paese-chip" data-paese="${esc(v.nome)}" aria-pressed="${stato.paese === v.nome}">${esc(nomePaese(v.nome))} <span class="chip__conta">${v.n}</span></button>`).join("");
  }

  function chipCategorie(sezione) {
    let lista;
    if (sezione === "attivita") lista = attivitaFiltrate({ categoria: "tutte" }).map((x) => x.a);
    else if (sezione === "coupon") lista = couponFiltrati({ categoria: "tutte" });
    else lista = eventiFiltrati({ categoria: "tutte" });
    const conteggi = lista.reduce((m, x) => { m[x.categoria] = (m[x.categoria] || 0) + 1; return m; }, {});
    const nomi = Object.keys(conteggi).sort((a, b) => conteggi[b] - conteggi[a] || a.localeCompare(b, "it"));
    if (stato.categoria[sezione] !== "tutte" && !nomi.includes(stato.categoria[sezione])) nomi.unshift(stato.categoria[sezione]);
    return [`<button type="button" class="chip" data-azione="categoria" data-sezione="${sezione}" data-valore="tutte" aria-pressed="${stato.categoria[sezione] === "tutte"}">Tutte</button>`,
      ...nomi.map((n) => `<button type="button" class="chip" data-azione="categoria" data-sezione="${sezione}" data-valore="${esc(n)}" aria-pressed="${stato.categoria[sezione] === n}">${esc(n)} <span class="chip__conta">${conteggi[n] || 0}</span></button>`)].join("");
  }

  function centraChipAttivo(contenitore) {
    const attivo = contenitore && $('[aria-pressed="true"]', contenitore);
    if (!attivo) return;
    const sinistra = attivo.offsetLeft - contenitore.offsetLeft;
    if (sinistra < contenitore.scrollLeft || sinistra + attivo.offsetWidth > contenitore.scrollLeft + contenitore.clientWidth) {
      contenitore.scrollLeft = Math.max(0, sinistra - 24);
    }
  }

  /* ---------------------------------------------------------------------
     Paese selezionato: testate, nomi, titoli
     --------------------------------------------------------------------- */
  function renderPaese() {
    $$("[data-paese-nome]").forEach((el) => { el.textContent = nomePaese(); });
    $$("[data-paese-prep]").forEach((el) => { el.textContent = conPreposizione(); });
    const titoloAtt = $("[data-titolo-home-attivita]");
    if (titoloAtt) titoloAtt.textContent = stato.paese === TUTTI ? "Attività nella Marsica" : `Attività ${conPreposizione()}`;
    const foto = fotoDelPaese();
    const testata = $("[data-testata]");
    const contenitore = $("[data-foto-testata]");
    if (testata && contenitore) {
      testata.classList.toggle("testata--motivo", !foto);
      contenitore.innerHTML = foto ? picture(foto, "testata", "(min-width: 600px) 560px, 100vw", "", 'fetchpriority="high"') : "";
    }
    $$("[data-banda]").forEach((banda) => {
      banda.classList.toggle("banda--motivo", !foto);
      banda.innerHTML = foto ? `<div class="banda__foto">${picture(foto, "testata", "(min-width: 600px) 560px, 100vw", "", 'loading="lazy"')}</div>` : "";
    });
  }

  /* ---------------------------------------------------------------------
     Home
     --------------------------------------------------------------------- */
  function renderHome() {
    const categorie = attivitaFiltrate({ categoria: "tutte", cerca: "" }).reduce((m, { a }) => { m[a.categoria] = (m[a.categoria] || 0) + 1; return m; }, {});
    const nav = $("[data-categorie-home]");
    const nomiCat = Object.keys(categorie).sort((a, b) => categorie[b] - categorie[a]);
    // Azioni rapide: a colpo d'occhio quanti coupon, attività ed eventi ci sono qui, poi le categorie
    const nCoupon = couponFiltrati({ categoria: "tutte", cerca: "", filtro: "validi" }).length;
    const nAttivita = attivitaFiltrate({ categoria: "tutte", cerca: "" }).length;
    const archivio = !stato.dataProva && inArchivio();
    const nWeekend = archivio ? 0 : eventiFiltrati({ categoria: "tutte", cerca: "", periodo: "weekend" }).length;
    const rapide = [
      `<a class="chip chip--rapida" href="#coupon">${icona("biglietto")}${plurale(nCoupon, "coupon", "coupon")}</a>`,
      `<a class="chip chip--rapida" href="#attivita" data-azione="categoria-home" data-valore="tutte">${icona("bottega")}${plurale(nAttivita, "attività", "attività")}</a>`,
      archivio
        ? `<a class="chip chip--rapida" href="#eventi">${icona("calendario")}Eventi in archivio</a>`
        : `<a class="chip chip--rapida" href="#eventi" data-azione="periodo-home">${icona("calendario")}${nWeekend ? `${plurale(nWeekend, "evento", "eventi")} fino a domenica` : "Nessun evento fino a domenica"}</a>`
    ];
    nav.innerHTML = rapide.join("") + nomiCat.map((n) => `<a class="chip" href="#attivita" data-azione="categoria-home" data-valore="${esc(n)}">${esc(n)} <span class="chip__conta">${categorie[n]}</span></a>`).join("");

    // Coupon per te
    const coupon = couponFiltrati({ categoria: "tutte", cerca: "", filtro: "validi" });
    $("[data-home-coupon]").innerHTML = coupon.length
      ? coupon.map((c) => ticket(c)).join("")
      : `<div role="listitem" style="grid-column: 1 / -1">${vuoto(`Nessun coupon d'esempio ${conPreposizione()}`, "I coupon degli esercenti di questo paese compariranno qui.", '<button class="tasto tasto--secondario" type="button" data-azione="scegli-paese" data-paese="tutti">Vedi tutta la Marsica</button>')}</div>`;

    // Attività
    const rif = riferimento();
    let attivita = attivitaFiltrate({ categoria: "tutte", cerca: "" });
    attivita.sort((x, y) => Number(stato.preferiti.includes(y.a.id)) - Number(stato.preferiti.includes(x.a.id)));
    const elenco = $("[data-home-attivita]");
    if (attivita.length) {
      elenco.innerHTML = attivita.slice(0, 3).map((x) => rigaAttivita(x, rif)).join("");
    } else {
      const p = paeseDati(stato.paese);
      const vicine = dati.attivita.map((a) => ({ a, d: p ? km(p, a) : null })).sort((x, y) => x.d - y.d).slice(0, 3);
      elenco.innerHTML = `<li>${vuoto(`Nessuna attività di ${esc(nomePaese())} è ancora su MyAvezzano`, `Le più vicine al centro di ${esc(nomePaese())}:`)}</li>` + vicine.map((x) => rigaAttivita(x, { punto: p })).join("");
    }

    // Eventi oggi e nel weekend
    const box = $("[data-home-eventi]");
    if (!stato.dataProva && inArchivio()) {
      box.innerHTML = avvisoCalendario({ compatto: true });
    } else {
      const eventi = eventiFiltrati({ categoria: "tutte", cerca: "", periodo: "weekend" });
      const testa = avvisoCalendario();
      box.innerHTML = testa + (eventi.length
        ? `<ul class="elenco">${eventi.slice(0, 4).map((e) => rigaEvento(e)).join("")}</ul>${eventi.length > 4 ? `<a class="blocco__tutti" href="#eventi" data-azione="periodo-home">Altri ${eventi.length - 4} eventi fino a domenica</a>` : ""}`
        : vuoto(`Nessun evento ${conPreposizione()} fino a domenica`, "Guarda i paesi vicini o tutto il calendario.", '<a class="tasto tasto--secondario" href="#eventi">Apri il calendario</a>'));
    }

    // Paesi della Marsica
    const nAtt = conta(dati.attivita);
    const nEv = conta(dati.eventi.filter((e) => !e.archivio));
    const nCou = conta(dati.coupon.filter((c) => statoCoupon(c) === "valido"));
    const carta = (nome) => {
      const foto = fotoDelPaese(nome);
      const a = nome === TUTTI ? dati.attivita.length : nAtt[nome] || 0;
      const e = nome === TUTTI ? dati.eventi.filter((x) => !x.archivio).length : nEv[nome] || 0;
      const c = nome === TUTTI ? dati.coupon.filter((x) => statoCoupon(x) === "valido").length : nCou[nome] || 0;
      const righe = [a ? plurale(a, "attività", "attività") : "Nessuna attività", e ? plurale(e, "evento 2026", "eventi 2026") : null, c ? plurale(c, "coupon d'esempio", "coupon d'esempio") : null].filter(Boolean);
      const visuale = foto
        ? `<span class="paese-card__foto">${picture(foto, "scheda", "116px", "", 'loading="lazy"')}</span>`
        : `<span class="paese-card__foto paese-card__foto--motivo" aria-hidden="true">${esc(nome.charAt(0))}</span>`;
      return `<button class="paese-card" type="button" role="listitem" data-azione="scegli-paese" data-paese="${esc(nome)}" aria-pressed="${stato.paese === nome}">
        ${visuale}
        <span class="paese-card__nome">${esc(nomePaese(nome))}</span>
        <span class="paese-card__conti">${righe.map(esc).join("<br>")}</span>
      </button>`;
    };
    const corsia = $("[data-home-paesi]");
    corsia.innerHTML = [TUTTI, ...dati.paesi.map((p) => p.nome)].map(carta).join("");

    // Ultime notifiche
    const notifiche = tutteLeNotifiche().sort((a, b) => Number(letta(a)) - Number(letta(b)) || ordinaNotifiche(a, b)).slice(0, 3);
    $("[data-home-notifiche]").innerHTML = notifiche.length ? notifiche.map(rigaNotifica).join("") : `<li>${vuoto("Nessuna notifica", "Scegli in Notifiche cosa vuoi ricevere.")}</li>`;
  }

  /* ---------------------------------------------------------------------
     Sezioni
     --------------------------------------------------------------------- */
  function renderAttivita() {
    $('[data-chip-paesi="attivita"]').innerHTML = chipPaesi("attivita");
    $('[data-chip-categorie="attivita"]').innerHTML = chipCategorie("attivita");
    const rif = riferimento();
    const lista = attivitaFiltrate();
    const ordine = stato.ordine === "az" ? "in ordine alfabetico" : rif ? `per distanza in linea d'aria ${rif.etichetta}` : "";
    $('[data-riassunto="attivita"]').textContent = `${plurale(lista.length, "attività", "attività")} ${conPreposizione()}${stato.soloPreferiti ? " tra le preferite" : ""}, ${ordine}. Orari non ancora collegati.`;
    const el = $('[data-elenco="attivita"]');
    if (lista.length) {
      el.innerHTML = lista.map((x) => rigaAttivita(x, rif)).join("");
    } else if (stato.cerca.attivita || stato.categoria.attivita !== "tutte" || stato.soloPreferiti) {
      el.innerHTML = `<li>${vuoto("Nessuna attività con questi filtri", "Prova a togliere un filtro o a cercare in tutta la Marsica.", '<button class="tasto tasto--secondario" type="button" data-azione="azzera-filtri" data-sezione="attivita">Togli i filtri</button>')}</li>`;
    } else {
      el.innerHTML = `<li>${vuoto(`Nessuna attività di ${esc(nomePaese())} è ancora su MyAvezzano`, "Quando un'attività del paese si iscrive, la trovi qui.", '<button class="tasto tasto--secondario" type="button" data-azione="scegli-paese" data-paese="tutti">Vedi tutta la Marsica</button>')}</li>`;
    }
    centraChipAttivo($('[data-chip-paesi="attivita"]'));
  }

  function renderCoupon() {
    $('[data-chip-paesi="coupon"]').innerHTML = chipPaesi("coupon");
    $('[data-chip-categorie="coupon"]').innerHTML = chipCategorie("coupon");
    ["validi", "salvati", "usati", "scaduti"].forEach((f) => {
      const n = couponFiltrati({ filtro: f }).length;
      const el = $(`[data-conta-stato="${f}"]`);
      if (el) el.textContent = n;
    });
    $$('[data-segmenti="coupon"] [data-stato]').forEach((b) => b.setAttribute("aria-selected", String(b.dataset.stato === stato.statoCoupon)));
    const lista = couponFiltrati();
    const nomi = { validi: "validi", salvati: "salvati", usati: "usati", scaduti: "scaduti" };
    $('[data-riassunto="coupon"]').textContent = `${plurale(lista.length, "coupon d'esempio", "coupon d'esempio")} ${nomi[stato.statoCoupon]} ${conPreposizione()}.`;
    const el = $('[data-elenco="coupon"]');
    if (lista.length) {
      el.innerHTML = lista.map((c) => ticket(c)).join("");
    } else {
      const testi = {
        validi: ["Nessun coupon valido qui", "Gli esercenti del paese non hanno ancora coupon. Prova tutta la Marsica."],
        salvati: ["Non hai salvato coupon", "Apri un coupon e tocca «Salva» per ritrovarlo qui."],
        usati: ["Nessun coupon usato", "Quando mostri un coupon alla cassa e lo segni come usato, compare qui."],
        scaduti: ["Nessun coupon scaduto", ""]
      }[stato.statoCoupon];
      el.innerHTML = `<div role="listitem">${vuoto(testi[0], testi[1], stato.paese !== TUTTI ? '<button class="tasto tasto--secondario" type="button" data-azione="scegli-paese" data-paese="tutti">Vedi tutta la Marsica</button>' : "")}</div>`;
    }
    centraChipAttivo($('[data-chip-paesi="coupon"]'));
  }

  function renderEventi() {
    $("[data-stato-calendario]").innerHTML = avvisoCalendario();
    $('[data-chip-paesi="eventi"]').innerHTML = chipPaesi("eventi");
    $('[data-chip-categorie="eventi"]').innerHTML = chipCategorie("eventi");
    $$('[data-segmenti="eventi"] [data-periodo]').forEach((b) => b.setAttribute("aria-selected", String(b.dataset.periodo === stato.periodo)));
    const lista = eventiFiltrati();
    const g = oggi();
    const periodi = { oggi: `oggi, ${dataBreve(g)}`, settimana: `dal ${dataBreve(g)} al ${dataBreve(piuGiorni(g, 6))}`, calendario: "nel calendario 2026", salvati: "salvati" };
    $('[data-riassunto="eventi"]').textContent = `${plurale(lista.length, "evento", "eventi")} ${conPreposizione()} ${periodi[stato.periodo]}.`;
    const el = $('[data-elenco="eventi"]');
    if (!lista.length) {
      let titolo = `Nessun evento ${conPreposizione()} in questo periodo`;
      let testo = "Prova un paese vicino o tutto il calendario.";
      if (stato.periodo === "salvati") { titolo = "Non hai salvato eventi"; testo = "Tocca il segnalibro accanto a un evento per ritrovarlo qui e ricevere il promemoria."; }
      else if ((stato.periodo === "oggi" || stato.periodo === "settimana") && inArchivio()) { titolo = "Nessun evento caricato per queste date"; testo = `Il calendario 2026 finisce il ${dataLunga(dati.ultimoEvento)}.`; }
      el.innerHTML = vuoto(titolo, testo, stato.periodo !== "calendario" ? '<button class="tasto tasto--secondario" type="button" data-azione="periodo" data-valore="calendario">Apri il calendario</button>' : "");
      return;
    }
    if (stato.periodo === "calendario") {
      const gruppi = [];
      lista.forEach((e) => {
        const chiave = e.data.slice(0, 7);
        const ultimo = gruppi[gruppi.length - 1];
        if (!ultimo || ultimo.chiave !== chiave) gruppi.push({ chiave, eventi: [e] });
        else ultimo.eventi.push(e);
      });
      el.innerHTML = gruppi.map((gr) => `<section aria-label="${esc(meseAnno(`${gr.chiave}-01`))}"><h2 class="mese-titolo">${esc(meseAnno(`${gr.chiave}-01`))}</h2><ul class="elenco">${gr.eventi.map((e) => rigaEvento(e)).join("")}</ul></section>`).join("");
    } else {
      el.innerHTML = `<ul class="elenco">${lista.map((e) => rigaEvento(e)).join("")}</ul>`;
    }
    centraChipAttivo($('[data-chip-paesi="eventi"]'));
  }

  function renderNotifiche() {
    const tutte = tutteLeNotifiche();
    const filtro = (n) => stato.catNotifiche === "tutte" || n.categoria === stato.catNotifiche;
    const reali = tutte.filter((n) => !n.demo && filtro(n));
    const demo = tutte.filter((n) => n.demo && filtro(n));
    $('[data-notifiche="reali"]').innerHTML = reali.length ? reali.map(rigaNotifica).join("") : `<li>${vuoto("Niente di nuovo dal calendario", stato.prefCategorie.eventi ? "Quando ci sono eventi oggi o nel weekend nei paesi che segui, li trovi qui." : "Hai spento gli avvisi sugli eventi.")}</li>`;
    $('[data-notifiche="demo"]').innerHTML = demo.length ? demo.map(rigaNotifica).join("") : `<li>${vuoto("Nessuna notifica d'esempio con queste preferenze", "")}</li>`;
    $$("[data-cat-notifica]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.catNotifica === stato.catNotifiche)));

    const nomiCat = { coupon: ["Coupon", "Nuovi coupon e scadenze di quelli salvati"], eventi: ["Eventi", "Eventi di oggi e del weekend, promemoria degli eventi salvati"], attivita: ["Attività", "Novità dalle attività che segui"] };
    $("[data-pref-categorie]").innerHTML = Object.keys(nomiCat).map((k) => interruttore(`pref-categoria`, k, nomiCat[k][0], nomiCat[k][1], Boolean(stato.prefCategorie[k]))).join("");
    const seguiti = paesiSeguiti();
    const notaDefault = stato.prefPaesi === null ? "Finché non scegli, segui il paese selezionato in alto." : "";
    $("[data-pref-paesi]").innerHTML = interruttore("pref-tutti-paesi", TUTTI, "Tutta la Marsica", notaDefault, seguiti === null)
      + dati.paesi.map((p) => interruttore("pref-paese", p.nome, p.nome, "", seguiti === null || seguiti.includes(p.nome), seguiti === null)).join("");
    renderPermesso();
  }

  function interruttore(azione, valore, etichetta, nota, acceso, disattivo = false) {
    return `<button type="button" class="interruttore" role="switch" aria-checked="${acceso}" data-azione="${azione}" data-valore="${esc(valore)}"${disattivo ? ' aria-disabled="true"' : ""}>
      <span class="interruttore__testo"><span>${esc(etichetta)}</span>${nota ? `<span class="interruttore__nota">${esc(nota)}</span>` : ""}</span>
      <span class="interruttore__traccia" aria-hidden="true"></span>
    </button>`;
  }

  function renderPermesso() {
    const box = $("[data-permesso]");
    if (!box) return;
    const supportato = "Notification" in window;
    const permesso = supportato ? Notification.permission : "assente";
    const guidaIos = `<ol><li>In Safari tocca il tasto Condividi.</li><li>Scegli «Aggiungi alla schermata Home».</li><li>Apri MyAvezzano dall'icona sulla Home e torna qui.</li></ol><p>Serve iOS 16.4 o successivo. Le notifiche arrivano solo se dai il permesso.</p>`;
    let html;
    if (ios && !standalone) {
      html = `<p class="permesso__titolo">Su iPhone le notifiche partono dall'app sulla Home</p><p>Safari non consente notifiche alle pagine aperte nel browser. Per riceverle:</p>${guidaIos}`;
    } else if (!supportato) {
      html = `<p class="permesso__titolo">Notifiche non disponibili qui</p><p>Questo browser, o la finestra in cui è aperta l'anteprima, non permette le notifiche web. Il centro notifiche qui sopra funziona lo stesso.</p>`;
    } else if (permesso === "granted") {
      html = `<p class="permesso__titolo">Notifiche consentite su questo dispositivo</p><p>Non c'è ancora un server che le invii: la prova parte da questo dispositivo ed è solo una demo dell'anteprima.</p><button class="tasto tasto--secondario" type="button" data-azione="notifica-prova">${icona("campana")}Invia una notifica di prova</button>`;
    } else if (permesso === "denied") {
      html = `<p class="permesso__titolo">Hai bloccato le notifiche</p><p>Per riattivarle apri le impostazioni del dispositivo, poi Notifiche e scegli MyAvezzano.</p>`;
    } else {
      html = `<p class="permesso__titolo">Avvisi su questo dispositivo</p><p>Ti chiediamo il permesso solo quando tocchi il pulsante. Puoi cambiarlo quando vuoi.</p><button class="tasto" type="button" data-azione="permesso-notifiche">${icona("campana")}Attiva le notifiche</button>`;
    }
    box.innerHTML = html;
  }

  function aggiornaBadge() {
    const n = tutteLeNotifiche().filter((x) => !letta(x)).length;
    $$("[data-badge]").forEach((b) => {
      b.hidden = n === 0;
      b.textContent = n > 9 ? "9+" : String(n);
    });
    const campanella = $("[data-campanella]");
    if (campanella) campanella.setAttribute("aria-label", n ? `Notifiche, ${plurale(n, "non letta", "non lette")}` : "Notifiche, nessuna nuova");
    const voce = $('[data-scheda="notifiche"]');
    if (voce) voce.setAttribute("aria-label", n ? `Notifiche, ${plurale(n, "non letta", "non lette")}` : "Notifiche");
    try {
      if (standalone && "setAppBadge" in navigator) {
        if (n) navigator.setAppBadge(n).catch(() => {});
        else navigator.clearAppBadge().catch(() => {});
      }
    } catch (e) { /* Badging API non disponibile */ }
  }

  function renderTutto() {
    if (!pronto) return;
    renderPaese();
    renderHome();
    renderAttivita();
    renderCoupon();
    renderEventi();
    renderNotifiche();
    aggiornaBadge();
    if (foglio.open && foglioCorrente) foglioCorrente();
  }

  /* ---------------------------------------------------------------------
     Navigazione tra le viste (hash semplice: #home, #attivita, ...)
     --------------------------------------------------------------------- */
  const VISTE = ["home", "attivita", "coupon", "eventi", "notifiche"];
  const scrollPerVista = {};
  let vistaAttiva = null;
  let vistaPrecedente = null;

  function mostraVista(nome, { daUtente = false } = {}) {
    if (!VISTE.includes(nome)) return;
    if (vistaAttiva === nome) return;
    if (vistaAttiva) scrollPerVista[vistaAttiva] = window.scrollY;
    vistaPrecedente = vistaAttiva;
    vistaAttiva = nome;
    $$("[data-vista]").forEach((v) => { v.hidden = v.dataset.vista !== nome; });
    $$("[data-scheda]").forEach((s) => {
      if (s.dataset.scheda === nome) s.setAttribute("aria-current", "page");
      else s.removeAttribute("aria-current");
    });
    window.scrollTo(0, scrollPerVista[nome] || 0);
    const titoli = { home: "MyAvezzano · anteprima di design v3" };
    document.title = titoli[nome] || `${$(`[data-vista="${nome}"] h1`).textContent} · MyAvezzano anteprima v3`;
    if (daUtente) {
      const h1 = $(`[data-vista="${nome}"] h1`);
      if (h1) {
        if (!h1.hasAttribute("tabindex")) h1.setAttribute("tabindex", "-1");
        h1.focus({ preventScroll: true });
      }
    }
  }

  function leggiHash() {
    const h = decodeURIComponent(location.hash.replace(/^#/, ""));
    return VISTE.includes(h) ? h : null;
  }

  window.addEventListener("hashchange", () => {
    const v = leggiHash();
    if (v) mostraVista(v, { daUtente: true });
  });

  function vai(nome) {
    if (location.hash !== `#${nome}`) location.hash = nome;
    else mostraVista(nome, { daUtente: true });
  }

  /* ---------------------------------------------------------------------
     Fogli: <dialog> nativo, chiusura con tasto, sfondo, Esc o trascinando
     --------------------------------------------------------------------- */
  const foglio = $("#foglio");
  const foglioCerca = $("#foglio-cerca");
  let foglioCorrente = null;
  let ultimoFocus = null;

  function apriDialog(d, origine) {
    if (!d) return;
    if (!d.open) {
      ultimoFocus = origine || document.activeElement;
      if (typeof d.showModal === "function") d.showModal();
      else d.setAttribute("open", "");
    }
    doc.classList.add("foglio-aperto");
  }

  function chiudiDialog(d, { subito = false } = {}) {
    if (!d || !d.open) return Promise.resolve();
    return new Promise((risolvi) => {
      const fine = () => {
        d.classList.remove("in-chiusura");
        d.style.transform = "";
        if (typeof d.close === "function") d.close();
        else d.removeAttribute("open");
        risolvi();
      };
      if (subito || riduciMovimento.matches) { fine(); return; }
      d.classList.add("in-chiusura");
      setTimeout(fine, 200);
    });
  }

  function apriFoglio(titolo, costruisci, origine) {
    foglioCorrente = () => {
      const corpo = $("[data-foglio-corpo]", foglio);
      const scroll = corpo.scrollTop;
      $("#foglio-titolo").textContent = typeof titolo === "function" ? titolo() : titolo;
      corpo.innerHTML = costruisci();
      corpo.scrollTop = scroll;
    };
    const corpo = $("[data-foglio-corpo]", foglio);
    foglioCorrente();
    corpo.scrollTop = 0;
    apriDialog(foglio, origine);
  }

  [foglio, foglioCerca].forEach((d) => {
    if (!d) return;
    d.addEventListener("close", () => {
      if (d === foglio) foglioCorrente = null;
      if (!foglio.open && !foglioCerca.open) doc.classList.remove("foglio-aperto");
      stato.codiceVisibile = null;
      if (ultimoFocus && document.contains(ultimoFocus) && typeof ultimoFocus.focus === "function") ultimoFocus.focus({ preventScroll: true });
    });
    d.addEventListener("click", (e) => {
      if (e.target !== d) return;
      const r = d.getBoundingClientRect();
      if (e.clientY < r.top || e.clientY > r.bottom || e.clientX < r.left || e.clientX > r.right) chiudiDialog(d);
    });
    d.addEventListener("cancel", (e) => { e.preventDefault(); chiudiDialog(d); });
    $$("[data-chiudi-foglio]", d).forEach((b) => b.addEventListener("click", () => chiudiDialog(d)));

    const testa = $("[data-trascina]", d);
    if (!testa || !window.PointerEvent) return;
    let inizioY = null;
    let ultimoY = 0;
    let ultimoT = 0;
    let velocita = 0;
    testa.addEventListener("pointerdown", (e) => {
      if (e.target.closest("button")) return;
      inizioY = e.clientY; ultimoY = e.clientY; ultimoT = e.timeStamp; velocita = 0;
      testa.setPointerCapture(e.pointerId);
      d.style.transition = "none";
    });
    testa.addEventListener("pointermove", (e) => {
      if (inizioY === null) return;
      const dy = Math.max(0, e.clientY - inizioY);
      velocita = (e.clientY - ultimoY) / Math.max(1, e.timeStamp - ultimoT);
      ultimoY = e.clientY; ultimoT = e.timeStamp;
      d.style.transform = `translateY(${dy}px)`;
    });
    const rilascia = (e) => {
      if (inizioY === null) return;
      const dy = Math.max(0, e.clientY - inizioY);
      inizioY = null;
      d.style.transition = riduciMovimento.matches ? "none" : "transform .2s ease";
      if (dy > 110 || velocita > 0.6) {
        d.style.transform = "translateY(100%)";
        setTimeout(() => { d.style.transition = ""; chiudiDialog(d, { subito: true }); }, riduciMovimento.matches ? 0 : 180);
      } else {
        d.style.transform = "";
        setTimeout(() => { d.style.transition = ""; }, 220);
      }
    };
    testa.addEventListener("pointerup", rilascia);
    testa.addEventListener("pointercancel", rilascia);
  });

  /* ---------- Contenuti dei fogli ---------- */
  function foglioAttivita(id, origine) {
    const a = dati.attivita.find((x) => x.id === id);
    if (!a) return;
    apriFoglio(a.nome, () => {
      const rif = riferimento();
      const d = distanzaDa(a, rif);
      const preferita = stato.preferiti.includes(a.id);
      const indicazioni = `https://maps.apple.com/?daddr=${a.lat},${a.lng}&q=${encodeURIComponent(a.nome)}`;
      const collegati = dati.coupon.filter((c) => c.attivita_id === a.id);
      const esempi = dati.coupon.filter((c) => !c.attivita_id && c.categoria === a.categoria && c.paese === a.paese && statoCoupon(c) === "valido");
      return `<div class="dettaglio">
        <div class="dettaglio__apertura">
          <span class="iniziali iniziali--grandi" data-cat="${esc(a.categoria)}" aria-hidden="true">${esc(iniziali(a.nome))}</span>
          <div>
            <p class="dettaglio__meta">${esc(categoriaLeggibile(a))}, ${esc(a.paese)}</p>
            ${d !== null ? `<p class="dettaglio__meta">${esc(distanzaLeggibile(d))} in linea d'aria ${esc(rif.etichetta)}</p>` : ""}
          </div>
        </div>
        ${a.descrizione ? `<p class="dettaglio__descrizione">${esc(a.descrizione)}</p>` : ""}
        ${a.da_verificare ? '<p class="riga__avviso">Scheda informativa: dati da verificare con il gestore.</p>' : ""}
        <div class="azioni">
          ${a.telefono ? `<a class="azione" href="tel:${esc(a.telefono.link)}">${icona("telefono")}Chiama</a>` : `<span class="azione" aria-disabled="true">${icona("telefono")}Nessun telefono</span>`}
          <a class="azione" href="${esc(indicazioni)}" target="_blank" rel="noopener">${icona("rotta")}Indicazioni</a>
          <button class="azione" type="button" data-azione="preferito" data-id="${esc(a.id)}" aria-pressed="${preferita}">${icona("cuore")}${preferita ? "Preferita" : "Preferiti"}</button>
        </div>
        <dl class="scheda-dati">
          <div><dt>Indirizzo</dt><dd>${esc(a.indirizzo || `${a.paese} (indirizzo non indicato)`)}</dd></div>
          <div><dt>Telefono</dt><dd>${a.telefono ? esc(a.telefono.testo) : "Non indicato"}</dd></div>
          ${a.sito ? `<div><dt>Sito</dt><dd><a href="${esc(a.sito)}" target="_blank" rel="noopener nofollow">${esc(a.sito.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, ""))}</a></dd></div>` : ""}
          <div><dt>Orari</dt><dd>Non ancora collegati</dd></div>
          <div><dt>Fonte</dt><dd>Elenco attività del sito MyAvezzano</dd></div>
        </dl>
        <section>
          <h3 class="sotto-titolo">Coupon collegati</h3>
          ${collegati.length ? `<div class="pila-ticket" role="list" style="padding:0;margin-top:.75rem">${collegati.map((c) => ticket(c)).join("")}</div>` : `<p class="paragrafo" style="margin:.375rem 0 .75rem">Nessun coupon collegato a questa attività.${esempi.length ? " Ecco come apparirebbe, con un esempio della stessa categoria:" : ""}</p>`}
          ${!collegati.length && esempi.length ? `<div class="pila-ticket" role="list" style="padding:0">${esempi.slice(0, 1).map((c) => ticket(c)).join("")}</div>` : ""}
        </section>
      </div>`;
    }, origine);
  }

  function foglioEvento(id, origine) {
    const e = dati.eventi.find((x) => x.id === id);
    if (!e) return;
    apriFoglio(e.titolo, () => {
      const salvato = stato.eventiSalvati.includes(e.id);
      const promemoria = stato.promemoria.includes(e.id);
      const quando = e.fine ? `Dal ${dataConGiorno(e.data)} al ${dataConGiorno(e.fine)}` : dataConGiorno(e.data);
      const concluso = (e.fine || e.data) < oggi();
      return `<div class="dettaglio">
        <div class="dettaglio__apertura">
          <span class="data-evento" aria-hidden="true"><span class="data-evento__giorno">${Number(e.data.slice(8, 10))}</span><span class="data-evento__mese">${esc(meseBreve(e.data))}</span></span>
          <div>
            <p class="dettaglio__meta">${esc(quando)}${e.ora ? `, ${esc(e.ora)}` : ""}</p>
            <p class="dettaglio__meta">${esc(e.luogo || e.paese)}</p>
          </div>
        </div>
        ${concluso ? `<p class="riga__avviso">${e.archivio ? "Evento in archivio." : "Evento concluso rispetto alla data in uso."}</p>` : ""}
        ${e.descrizione ? `<p class="dettaglio__descrizione">${esc(e.descrizione)}</p>` : ""}
        <dl class="scheda-dati">
          <div><dt>Paese</dt><dd>${esc(e.paese)}</dd></div>
          <div><dt>Categoria</dt><dd>${esc(e.categoria)}</dd></div>
          ${e.prezzo ? `<div><dt>Ingresso</dt><dd>${esc(e.prezzo)}</dd></div>` : ""}
          <div><dt>Fonte</dt><dd>Calendario di MyAvezzano${e.aggiornato ? `, aggiornato il ${esc(dataLunga(e.aggiornato))}` : ""}</dd></div>
        </dl>
        <div class="pulsantiera">
          <button class="tasto tasto--largo${salvato ? " tasto--secondario" : ""}" type="button" data-azione="salva-evento" data-id="${esc(e.id)}" aria-pressed="${salvato}">${icona("segnalibro")}${salvato ? "Salvato: tocca per togliere" : "Salva evento"}</button>
          ${interruttore("promemoria", e.id, "Promemoria il giorno prima", salvato ? "Arriva nel centro notifiche di questa app." : "Salva l'evento per attivarlo.", promemoria && salvato, !salvato)}
          <a class="tasto tasto--secondario tasto--largo" href="${esc(e.scheda)}" target="_blank" rel="noopener nofollow">${icona("esterno")}Apri la scheda sul sito</a>
        </div>
      </div>`;
    }, origine);
  }

  function qrDimostrativo(seme) {
    let h = 2166136261;
    for (const ch of seme) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
    const n = 21;
    let rett = "";
    const finder = (x, y) => (x < 7 && y < 7) || (x >= n - 7 && y < 7) || (x < 7 && y >= n - 7);
    for (let y = 0; y < n; y += 1) {
      for (let x = 0; x < n; x += 1) {
        if (finder(x, y)) continue;
        h = Math.imul(h ^ (x * 31 + y), 2654435761) >>> 0;
        if (h % 100 < 46) rett += `<rect x="${x}" y="${y}" width="1" height="1"/>`;
      }
    }
    const occhio = (x, y) => `<rect x="${x}" y="${y}" width="7" height="7" fill="#1C2226"/><rect x="${x + 1}" y="${y + 1}" width="5" height="5" fill="#FFFDF8"/><rect x="${x + 2}" y="${y + 2}" width="3" height="3" fill="#1C2226"/>`;
    return `<svg viewBox="-1 -1 23 23" role="img" aria-label="QR dimostrativo, non è un codice valido"><rect x="-1" y="-1" width="23" height="23" fill="#FFFDF8"/><g fill="#1C2226" opacity=".9">${rett}</g>${occhio(0, 0)}${occhio(n - 7, 0)}${occhio(0, n - 7)}</svg>`;
  }

  function foglioCoupon(id, origine) {
    const c = dati.coupon.find((x) => x.id === id);
    if (!c) return;
    apriFoglio(() => `${c.titolo} (esempio)`, () => {
      const s = statoCoupon(c);
      const salvato = couponSalvato(c);
      let azioni = "";
      if (s === "valido" && stato.codiceVisibile === c.id) {
        azioni = `<div class="riscatto">
          <div class="riscatto__qr">${qrDimostrativo(c.id)}<span>DEMO</span></div>
          <p class="riscatto__codice">${esc(c.codice)}</p>
          <p class="riscatto__avviso">Codice dimostrativo: non vale alla cassa.</p>
          <p class="paragrafo">Nell'app vera qui comparirà il codice da mostrare all'esercente.</p>
        </div>
        <div class="pulsantiera">
          <button class="tasto tasto--largo" type="button" data-azione="segna-usato" data-id="${esc(c.id)}">${icona("spunta")}Segna come usato</button>
          <button class="tasto tasto--secondario tasto--largo" type="button" data-azione="nascondi-codice">Non ora</button>
        </div>`;
      } else if (s === "valido") {
        azioni = `<div class="pulsantiera">
          <button class="tasto tasto--largo" type="button" data-azione="mostra-codice" data-id="${esc(c.id)}">${icona("biglietto")}Usa ora</button>
          <button class="tasto tasto--secondario tasto--largo" type="button" data-azione="salva-coupon" data-id="${esc(c.id)}" aria-pressed="${salvato}">${icona("segnalibro")}${salvato ? "Salvato: tocca per togliere" : "Salva per dopo"}</button>
        </div>`;
      } else if (s === "usato") {
        azioni = `<p class="paragrafo">Segnato come usato il ${esc(dataLunga(stato.couponUsati[c.id]))}.</p>
          <div class="pulsantiera"><button class="tasto tasto--secondario tasto--largo" type="button" data-azione="ripristina-coupon" data-id="${esc(c.id)}">Rimetti tra i validi (solo anteprima)</button></div>`;
      } else {
        azioni = `<p class="paragrafo">Questo coupon è scaduto il ${esc(dataLunga(c.scadenza))}.</p>`;
      }
      return `<div class="dettaglio">
        <div class="pila-ticket" style="padding:0" role="list">${ticket(c, { interattivo: false })}</div>
        <p class="avviso-demo" style="margin:0"><span class="etichetta-demo">Esempio</span> Esercente, sconto e codice sono dimostrativi: nessun coupon reale è ancora collegato.</p>
        <p class="condizioni">${esc(c.condizioni)}</p>
        <dl class="scheda-dati">
          <div><dt>Esercente</dt><dd>${esc(c.esercente)}</dd></div>
          <div><dt>Paese</dt><dd>${esc(c.paese)}</dd></div>
          <div><dt>Validità</dt><dd>Dal ${esc(dataLunga(c.valido_dal))} al ${esc(dataLunga(c.scadenza))}</dd></div>
        </dl>
        ${azioni}
      </div>`;
    }, origine);
  }

  function foglioPaesi(origine) {
    apriFoglio("Scegli il paese", () => {
      const nAtt = conta(dati.attivita);
      const nEv = conta(dati.eventi.filter((e) => !e.archivio));
      const nCou = conta(dati.coupon.filter((c) => statoCoupon(c) === "valido"));
      const riga = (nome, nota) => `<button class="scelta" type="button" role="radio" aria-checked="${stato.paese === nome}" data-azione="scegli-paese" data-paese="${esc(nome)}" data-chiudi="si">
        <span><span class="scelta__nome">${esc(nomePaese(nome))}</span><span class="scelta__nota">${esc(nota)}</span></span>${icona("spunta")}</button>`;
      const nota = (a, e, c, extra) => [a ? plurale(a, "attività", "attività") : "nessuna attività", e ? plurale(e, "evento", "eventi") : "nessun evento", c ? plurale(c, "coupon d'esempio", "coupon d'esempio") : null, extra].filter(Boolean).join(", ");
      return `<p class="paragrafo">Il paese filtra Home, attività, coupon ed eventi e resta ricordato su questo dispositivo.</p>
        <div role="radiogroup" aria-label="Paese">
          ${riga(TUTTI, nota(dati.attivita.length, dati.eventi.filter((e) => !e.archivio).length, dati.coupon.filter((c) => statoCoupon(c) === "valido").length))}
          ${dati.paesi.map((p) => riga(p.nome, nota(nAtt[p.nome] || 0, nEv[p.nome] || 0, nCou[p.nome] || 0, p.nome === "Avezzano" ? null : `${distanzaLeggibile(p.km_da_avezzano)} da Avezzano`))).join("")}
        </div>
        <p class="paragrafo" style="margin-top:1rem">Elenco dei paesi coperti dal sito MyAvezzano. Alba Fucens è una frazione di Massa d'Albe.</p>`;
    }, origine);
  }

  function foglioOrdina(origine) {
    apriFoglio("Ordina le attività", () => {
      const nome = stato.paese === TUTTI ? "Avezzano" : stato.paese;
      const riga = (valore, titolo, nota) => `<button class="scelta" type="button" role="radio" aria-checked="${stato.ordine === valore}" data-azione="ordina" data-valore="${valore}"><span><span class="scelta__nome">${esc(titolo)}</span>${nota ? `<span class="scelta__nota">${esc(nota)}</span>` : ""}</span>${icona("spunta")}</button>`;
      return `<div role="radiogroup" aria-label="Ordine">
          ${riga("vicine", `Più vicine al centro di ${nome}`, "Distanza in linea d'aria dalle coordinate del sito")}
          ${riga("me", "Più vicine a me", stato.posizione ? "Posizione usata solo su questo dispositivo, non salvata" : "Chiede la posizione solo quando tocchi qui")}
          ${riga("az", "Dalla A alla Z", "")}
        </div>
        <div style="margin-top:1rem">${interruttore("solo-preferiti", "si", "Solo le mie preferite", `${plurale(stato.preferiti.length, "attività salvata", "attività salvate")}`, stato.soloPreferiti)}</div>`;
    }, origine);
  }

  function foglioImpostazioni(origine) {
    apriFoglio("Impostazioni anteprima", () => `
      <div class="dettaglio">
        <section>
          <h3 class="sotto-titolo">Calendario</h3>
          ${interruttore("data-prova", stato.dataProva ? "no" : "si", "Usa la data di prova", `Il calendario caricato va dal ${dataLunga(dati.primoEvento)} al ${dataLunga(dati.ultimoEvento)}. Con la data di prova l'app fa come se oggi fosse ${dataConGiorno(DATA_PROVA)}.`, stato.dataProva)}
        </section>
        <section>
          <h3 class="sotto-titolo">Dati reali e dati d'esempio</h3>
          <ul class="legenda" style="margin-top:.5rem">
            <li><span class="pill-reale">Reali</span><span>${plurale(dati.attivita.length, "attività", "attività")}, ${plurale(dati.eventi.length, "evento", "eventi")} e ${plurale(dati.paesi.length, "paese", "paesi")}: gli stessi dati del sito MyAvezzano.</span></li>
            <li><span class="etichetta-demo">Esempio</span><span>I ${dati.coupon.length} coupon: nessun coupon reale è ancora collegato.</span></li>
            <li><span class="etichetta-demo">Demo anteprima</span><span>Le notifiche di coupon e attività. Quelle sugli eventi sono calcolate dal calendario reale.</span></li>
          </ul>
        </section>
        <section>
          <h3 class="sotto-titolo">Sull'iPhone</h3>
          <p class="paragrafo">${standalone ? "Stai usando l'anteprima installata sulla schermata Home." : "Per provarla come app: in Safari tocca Condividi, poi «Aggiungi alla schermata Home»."}</p>
        </section>
        <section class="pulsantiera">
          <button class="tasto tasto--secondario tasto--largo" type="button" data-azione="azzera">Azzera le scelte salvate su questo dispositivo</button>
        </section>
        <p class="paragrafo">Anteprima di design v3 di MyAvezzano. Non è il sito live: nessun dato viene inviato.</p>
      </div>`, origine);
  }

  /* ---------- Ricerca globale ---------- */
  const campoCerca = $("#campo-cerca");
  function renderRicerca() {
    const q = campoCerca.value;
    const corpo = $("[data-cerca-risultati]");
    $("[data-cerca-ambito]").textContent = stato.paese === TUTTI ? "In tutta la Marsica." : `Prima i risultati ${conPreposizione()}, poi il resto della Marsica.`;
    if (!q.trim()) {
      const suggerimenti = ["pizzeria", "abbigliamento", "teatro", "Tagliacozzo", "musica", "colazione"];
      corpo.innerHTML = `<p class="paragrafo" style="margin-top:.75rem">Cerca per nome, categoria, via o paese.</p>
        <div class="corsia" style="margin-top:.5rem;flex-wrap:wrap;overflow:visible">${suggerimenti.map((s) => `<button class="chip" type="button" data-azione="suggerimento" data-valore="${esc(s)}">${esc(s)}</button>`).join("")}</div>`;
      return;
    }
    const primaQui = (x) => (stato.paese === TUTTI || x.paese === stato.paese ? 0 : 1);
    const att = dati.attivita.filter((a) => corrisponde(q, [a.nome, a.categoria, a.categoria_repo, a.paese, a.indirizzo, a.descrizione])).sort((a, b) => primaQui(a) - primaQui(b));
    const cou = dati.coupon.filter((c) => corrisponde(q, [c.titolo, c.esercente, c.categoria, c.paese])).sort((a, b) => primaQui(a) - primaQui(b));
    const ev = dati.eventi.filter((e) => corrisponde(q, [e.titolo, e.luogo, e.paese, e.categoria, e.descrizione])).sort((a, b) => primaQui(a) - primaQui(b) || Number(a.archivio) - Number(b.archivio));
    if (!att.length && !cou.length && !ev.length) {
      corpo.innerHTML = `<div style="margin-top:.75rem">${vuoto(`Nessun risultato per «${esc(q.trim())}»`, "Controlla l'ortografia o prova una parola più corta.")}</div>`;
      return;
    }
    const rif = riferimento();
    corpo.innerHTML = [
      att.length ? `<section class="risultati-gruppo"><h3>Attività (${att.length})</h3><ul class="elenco">${att.slice(0, 8).map((a) => rigaAttivita({ a, d: distanzaDa(a, rif) }, rif)).join("")}</ul></section>` : "",
      cou.length ? `<section class="risultati-gruppo"><h3>Coupon d'esempio (${cou.length})</h3><div class="pila-ticket" role="list" style="padding:.5rem 0 0">${cou.slice(0, 4).map((c) => ticket(c)).join("")}</div></section>` : "",
      ev.length ? `<section class="risultati-gruppo"><h3>Eventi (${ev.length})</h3><ul class="elenco">${ev.slice(0, 8).map((e) => rigaEvento(e, { mostraPaese: true })).join("")}</ul></section>` : ""
    ].join("");
  }
  if (campoCerca) campoCerca.addEventListener("input", renderRicerca);

  function apriRicerca(origine) {
    renderRicerca();
    apriDialog(foglioCerca, origine);
    // il focus nello stesso tocco apre la tastiera anche su iPhone
    campoCerca.focus({ preventScroll: true });
  }

  /* ---------------------------------------------------------------------
     Azioni (delega degli eventi)
     --------------------------------------------------------------------- */
  function salva() {
    scrivi("paese", stato.paese);
    scrivi("preferiti", stato.preferiti);
    scrivi("coupon-salvati", stato.couponSalvati);
    scrivi("coupon-usati", stato.couponUsati);
    scrivi("eventi-salvati", stato.eventiSalvati);
    scrivi("promemoria", stato.promemoria);
    scrivi("notifiche-lette", stato.lette);
    scrivi("pref-categorie", stato.prefCategorie);
    scrivi("pref-paesi", stato.prefPaesi);
    scrivi("data-prova", stato.dataProva);
    scrivi("ordine-attivita", stato.ordine === "me" ? "vicine" : stato.ordine);
    scrivi("periodo", stato.periodo);
  }

  const alterna = (lista, id) => (lista.includes(id) ? lista.filter((x) => x !== id) : [...lista, id]);

  async function apriDaRicerca(fn, id) {
    if (foglioCerca.open) await chiudiDialog(foglioCerca, { subito: true });
    fn(id);
  }

  function eseguiNotifica(n) {
    if (!n.azione) return;
    const { tipo, valore } = n.azione;
    if (tipo === "coupon") foglioCoupon(valore);
    else if (tipo === "evento") foglioEvento(valore);
    else if (tipo === "attivita") foglioAttivita(valore);
    else if (tipo === "vai") vai(valore);
    else if (tipo === "periodo") { stato.periodo = valore; salva(); renderEventi(); vai("eventi"); }
  }

  function chiediPosizione() {
    if (!("geolocation" in navigator)) { mostraToast("Posizione non disponibile su questo dispositivo."); return; }
    navigator.geolocation.getCurrentPosition((p) => {
      stato.posizione = { lat: p.coords.latitude, lng: p.coords.longitude };
      stato.ordine = "me";
      renderTutto();
      mostraToast("Ordino dalla tua posizione. Non viene salvata.");
    }, () => {
      stato.ordine = "vicine";
      renderTutto();
      mostraToast("Posizione non concessa: ordino dal centro del paese.");
    }, { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 });
  }

  function chiediPermesso() {
    if (!("Notification" in window)) return;
    const dopo = (esito) => {
      renderPermesso();
      mostraToast(esito === "granted" ? "Notifiche attivate." : "Notifiche non attivate.");
    };
    try {
      const r = Notification.requestPermission(dopo);
      if (r && typeof r.then === "function") r.then(dopo).catch(() => dopo("default"));
    } catch (e) {
      dopo("default");
    }
  }

  async function notificaProva() {
    const titolo = "MyAvezzano · prova (demo anteprima)";
    const opzioni = { body: "Così arriverà un avviso di coupon o eventi. Nessun server l'ha inviato: parte da questo dispositivo.", icon: "icone/icona-192.png", badge: "icone/icona-192.png", tag: "prova-anteprima-v3", lang: "it" };
    try {
      const reg = "serviceWorker" in navigator ? await navigator.serviceWorker.getRegistration() : null;
      if (reg && reg.showNotification) await reg.showNotification(titolo, opzioni);
      else new Notification(titolo, opzioni); // eslint-disable-line no-new
      mostraToast("Notifica di prova inviata.");
    } catch (e) {
      mostraToast("Il browser non ha mostrato la notifica di prova.");
    }
  }

  document.addEventListener("click", (e) => {
    const apriPaesi = e.target.closest("[data-apri-paesi]");
    if (apriPaesi) { foglioPaesi(apriPaesi); return; }
    const apriCerca = e.target.closest("[data-apri-cerca]");
    if (apriCerca) { apriRicerca(apriCerca); return; }
    const apriImp = e.target.closest("[data-apri-impostazioni]");
    if (apriImp) { foglioImpostazioni(apriImp); return; }
    const apriFiltri = e.target.closest("[data-apri-filtri]");
    if (apriFiltri) { foglioOrdina(apriFiltri); return; }
    const indietro = e.target.closest("[data-indietro]");
    if (indietro && vistaPrecedente) { e.preventDefault(); vai(vistaPrecedente); return; }
    const segmentoCoupon = e.target.closest('[data-segmenti="coupon"] [data-stato]');
    if (segmentoCoupon) { stato.statoCoupon = segmentoCoupon.dataset.stato; renderCoupon(); return; }
    const segmentoEventi = e.target.closest('[data-segmenti="eventi"] [data-periodo]');
    if (segmentoEventi) { stato.periodo = segmentoEventi.dataset.periodo; salva(); renderEventi(); return; }
    const catNotifica = e.target.closest("[data-cat-notifica]");
    if (catNotifica) { stato.catNotifiche = catNotifica.dataset.catNotifica; renderNotifiche(); return; }
    if (e.target.closest("[data-segna-lette]")) {
      const tutte = tutteLeNotifiche().map((n) => n.id);
      stato.lette = Array.from(new Set([...stato.lette, ...tutte]));
      salva(); renderTutto(); mostraToast("Tutte le notifiche sono segnate come lette.");
      return;
    }

    const el = e.target.closest("[data-azione]");
    if (!el || el.getAttribute("aria-disabled") === "true") return;
    const { azione, id, valore } = el.dataset;
    const daRicerca = foglioCerca.open && foglioCerca.contains(el);
    switch (azione) {
      case "apri-attivita":
        if (daRicerca) apriDaRicerca(foglioAttivita, id); else foglioAttivita(id, el);
        break;
      case "apri-evento":
        if (daRicerca) apriDaRicerca(foglioEvento, id); else foglioEvento(id, el);
        break;
      case "apri-coupon":
        stato.codiceVisibile = null;
        if (daRicerca) apriDaRicerca(foglioCoupon, id); else foglioCoupon(id, el);
        break;
      case "preferito": {
        const prima = stato.preferiti.includes(id);
        stato.preferiti = alterna(stato.preferiti, id);
        salva(); renderTutto(); if (daRicerca) renderRicerca();
        mostraToast(prima ? "Tolta dai preferiti." : "Aggiunta ai preferiti.");
        break;
      }
      case "salva-evento": {
        const prima = stato.eventiSalvati.includes(id);
        stato.eventiSalvati = alterna(stato.eventiSalvati, id);
        if (prima) stato.promemoria = stato.promemoria.filter((x) => x !== id);
        salva(); renderTutto(); if (daRicerca) renderRicerca();
        mostraToast(prima ? "Evento tolto dai salvati." : "Evento salvato. Puoi attivare il promemoria nella scheda.");
        break;
      }
      case "promemoria":
        stato.promemoria = alterna(stato.promemoria, valore);
        salva(); renderTutto();
        mostraToast(stato.promemoria.includes(valore) ? "Promemoria attivo: lo trovi nelle notifiche il giorno prima." : "Promemoria tolto.");
        break;
      case "salva-coupon": {
        const prima = stato.couponSalvati.includes(id);
        stato.couponSalvati = alterna(stato.couponSalvati, id);
        salva(); renderTutto();
        mostraToast(prima ? "Coupon tolto dai salvati." : "Coupon salvato.");
        break;
      }
      case "mostra-codice":
        stato.codiceVisibile = id;
        if (foglioCorrente) foglioCorrente();
        break;
      case "nascondi-codice":
        stato.codiceVisibile = null;
        if (foglioCorrente) foglioCorrente();
        break;
      case "segna-usato":
        stato.couponUsati = { ...stato.couponUsati, [id]: oggiReale() };
        stato.codiceVisibile = null;
        salva(); renderTutto();
        mostraToast("Coupon segnato come usato.");
        break;
      case "ripristina-coupon": {
        const copia = { ...stato.couponUsati };
        delete copia[id];
        stato.couponUsati = copia;
        salva(); renderTutto();
        break;
      }
      case "scegli-paese":
      case "paese-chip":
        stato.paese = el.dataset.paese;
        salva();
        renderTutto();
        if (el.dataset.chiudi) chiudiDialog(foglio);
        if (azione === "scegli-paese" && vistaAttiva === "home" && !el.dataset.chiudi) mostraToast(`Ora vedi ${nomePaese()}.`);
        break;
      case "categoria":
        stato.categoria[el.dataset.sezione] = valore;
        renderTutto();
        break;
      case "categoria-home":
        stato.categoria.attivita = valore;
        stato.cerca.attivita = "";
        $('[data-cerca-sezione="attivita"]').value = "";
        renderAttivita();
        break;
      case "periodo":
        stato.periodo = valore; salva(); renderEventi();
        break;
      case "periodo-home":
        stato.periodo = "settimana"; salva(); renderEventi();
        break;
      case "azzera-filtri":
        stato.categoria[el.dataset.sezione] = "tutte";
        stato.cerca[el.dataset.sezione] = "";
        stato.soloPreferiti = false;
        $(`[data-cerca-sezione="${el.dataset.sezione}"]`).value = "";
        renderTutto();
        break;
      case "ordina":
        if (valore === "me") { chiediPosizione(); break; }
        stato.ordine = valore; salva(); renderTutto();
        break;
      case "solo-preferiti":
        stato.soloPreferiti = !stato.soloPreferiti; renderTutto();
        break;
      case "data-prova":
        stato.dataProva = valore === "si";
        stato.periodo = stato.dataProva ? "settimana" : "calendario";
        salva(); renderTutto();
        mostraToast(stato.dataProva ? "Data di prova: 24 luglio 2026." : "Torni alla data di oggi.");
        break;
      case "apri-notifica": {
        const n = [...notificheReali(), ...notificheDemo()].find((x) => x.id === id);
        if (!n) break;
        if (!stato.lette.includes(n.id)) stato.lette = [...stato.lette, n.id];
        salva(); renderTutto();
        eseguiNotifica(n);
        break;
      }
      case "pref-categoria":
        stato.prefCategorie = { ...stato.prefCategorie, [valore]: !stato.prefCategorie[valore] };
        salva(); renderTutto();
        break;
      case "pref-tutti-paesi":
        stato.prefPaesi = paesiSeguiti() === null ? (stato.paese === TUTTI ? ["Avezzano"] : [stato.paese]) : TUTTI;
        salva(); renderTutto();
        break;
      case "pref-paese": {
        const attuali = paesiSeguiti() || [];
        stato.prefPaesi = alterna(attuali, valore);
        salva(); renderTutto();
        break;
      }
      case "permesso-notifiche":
        chiediPermesso();
        break;
      case "notifica-prova":
        notificaProva();
        break;
      case "suggerimento":
        campoCerca.value = valore;
        renderRicerca();
        campoCerca.focus({ preventScroll: true });
        break;
      case "chiudi-e-vai":
        e.preventDefault();
        chiudiDialog(foglio, { subito: true }).then(() => vai(valore));
        break;
      case "azzera":
        // eslint-disable-next-line no-alert
        if (window.confirm("Azzerare paese, preferiti, coupon ed eventi salvati e notifiche lette su questo dispositivo?")) {
          azzeraMemoria();
          location.reload();
        }
        break;
      default:
        break;
    }
  });

  // Ricerca dentro le sezioni
  $$("[data-cerca-sezione]").forEach((input) => {
    input.addEventListener("input", () => {
      const sezione = input.dataset.cercaSezione;
      stato.cerca[sezione] = input.value;
      if (sezione === "attivita") renderAttivita();
      else if (sezione === "coupon") renderCoupon();
      else renderEventi();
    });
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") input.blur(); });
  });

  /* ---------------------------------------------------------------------
     Caricamento dei dati
     --------------------------------------------------------------------- */
  function mostraCaricamento() {
    const scheletro = '<div class="caricamento" role="status"><span class="visualmente-nascosto">Caricamento dei dati</span><span></span><span></span><span></span></div>';
    const metti = (selettori, involucro) => selettori.forEach((s) => { const el = $(s); if (el) el.innerHTML = involucro(scheletro); });
    metti(["[data-home-attivita]", '[data-elenco="attivita"]', "[data-home-notifiche]"], (x) => `<li>${x}</li>`);
    metti(['[data-elenco="eventi"]', "[data-home-eventi]"], (x) => x);
    metti(["[data-home-coupon]", '[data-elenco="coupon"]'], (x) => `<div role="listitem" style="grid-column:1/-1">${x}</div>`);
  }

  function mostraErrore() {
    const html = vuoto("Non riesco a caricare i dati dell'anteprima", "Controlla la connessione e riprova. Se l'hai aperta dal disco, servila con un piccolo server locale (vedi README).", '<button class="tasto" type="button" data-riprova>Riprova</button>');
    ["[data-home-attivita]", '[data-elenco="attivita"]'].forEach((s) => { const el = $(s); if (el) el.innerHTML = `<li>${html.replace('class="vuoto"', 'class="vuoto vuoto--errore"')}</li>`; });
    ["[data-home-coupon]", '[data-elenco="coupon"]', '[data-elenco="eventi"]', "[data-home-eventi]"].forEach((s) => { const el = $(s); if (el) el.innerHTML = `<div role="listitem" style="grid-column:1/-1">${html.replace('class="vuoto"', 'class="vuoto vuoto--errore"')}</div>`; });
  }

  document.addEventListener("click", (e) => { if (e.target.closest("[data-riprova]")) carica(); });

  async function carica() {
    mostraCaricamento();
    const file = ["attivita", "eventi", "paesi", "demo-coupon", "demo-notifiche", "foto"];
    try {
      const risposte = await Promise.all(file.map((f) => fetch(`dati/${f}.json`, { cache: "no-cache" }).then((r) => {
        if (!r.ok) throw new Error(`${f}: ${r.status}`);
        return r.json();
      })));
      const [att, ev, pa, cou, not, fo] = risposte;
      dati.attivita = att.attivita;
      dati.eventi = ev.eventi;
      dati.primoEvento = ev.primo_evento;
      dati.ultimoEvento = ev.ultimo_evento;
      dati.paesi = pa.paesi;
      dati.coupon = cou.coupon.map((c) => ({ ...c, demo: true }));
      dati.notificheDemo = not.notifiche;
      dati.foto = fo.foto;
      if (stato.paese !== TUTTI && !dati.paesi.some((p) => p.nome === stato.paese)) stato.paese = "Avezzano";
      if (!["oggi", "settimana", "calendario", "salvati"].includes(stato.periodo)) stato.periodo = inArchivio() && !stato.dataProva ? "calendario" : "settimana";
      pronto = true;
      renderTutto();
    } catch (errore) {
      mostraErrore();
    }
  }

  /* ---------------------------------------------------------------------
     Service worker: solo nella cartella dell'anteprima (scope "./")
     --------------------------------------------------------------------- */
  if ("serviceWorker" in navigator && window.isSecureContext && location.pathname.startsWith(CARTELLA)) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("sw.js", { scope: "./", updateViaCache: "none" }).then((reg) => {
        const proponi = (nuovo) => {
          const t = $("[data-toast]");
          if (!t) return;
          t.innerHTML = 'Nuova versione dell\'anteprima pronta. <button class="link-pulsante" type="button" style="color:#F1E5CF" data-aggiorna>Aggiorna</button>';
          t.hidden = false;
          clearTimeout(timerToast);
          $("[data-aggiorna]", t).addEventListener("click", () => nuovo.postMessage({ tipo: "SALTA_ATTESA" }));
        };
        if (reg.waiting && navigator.serviceWorker.controller) proponi(reg.waiting);
        reg.addEventListener("updatefound", () => {
          const nuovo = reg.installing;
          if (!nuovo) return;
          nuovo.addEventListener("statechange", () => {
            if (nuovo.state === "installed" && navigator.serviceWorker.controller) proponi(nuovo);
          });
        });
      }).catch(() => { /* senza service worker l'anteprima funziona online */ });
      let ricaricata = false;
      navigator.serviceWorker.addEventListener("controllerchange", () => {
        if (ricaricata) return;
        ricaricata = true;
        location.reload();
      });
    });
  }

  /* ---------------------------------------------------------------------
     Avvio
     --------------------------------------------------------------------- */
  mostraVista(leggiHash() || "home");
  carica();
})();
