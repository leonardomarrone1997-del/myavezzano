/* MyAvezzano · anteprima di design v2 "Un volo sulla Marsica"
   Nessuna dipendenza, nessun tracciamento, nessuna richiesta verso servizi esterni. */
(function () {
  "use strict";

  var doc = document.documentElement;
  var $ = function (sel, ctx) { return (ctx || document).querySelector(sel); };
  var $$ = function (sel, ctx) { return Array.prototype.slice.call((ctx || document).querySelectorAll(sel)); };
  var riduciMovimento = window.matchMedia("(prefers-reduced-motion: reduce)");
  var CARTELLA = "/anteprima-design-v2/";

  /* ---------------------------------------------------------------------
     Ambiente: PWA installata, iPhone/iPad, risparmio dati, rete
     --------------------------------------------------------------------- */
  var standalone = window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
  var ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  doc.classList.toggle("standalone", standalone);
  doc.classList.toggle("ios", ios);

  var risparmio = navigator.connection && navigator.connection.saveData;
  if (risparmio) {
    doc.classList.add("risparmio-dati");
    // immagini non ancora caricate: chiediamo al browser la variante più leggera
    $$('img[loading="lazy"]').forEach(function (img) {
      img.sizes = "50vw";
      var picture = img.parentElement;
      if (picture && picture.tagName === "PICTURE") $$("source", picture).forEach(function (s) { s.sizes = "50vw"; });
    });
  }

  var avvisoOffline = $("[data-offline]");
  function aggiornaRete() { if (avvisoOffline) avvisoOffline.hidden = navigator.onLine !== false; }
  window.addEventListener("online", aggiornaRete);
  window.addEventListener("offline", aggiornaRete);
  aggiornaRete();

  /* Altezza visibile reale e tastiera (iOS non ridimensiona il layout viewport) */
  function aggiornaViewport() {
    var vv = window.visualViewport;
    if (!vv) return;
    var tastiera = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
    doc.style.setProperty("--vv", vv.height + "px");
    doc.style.setProperty("--tastiera", (tastiera > 80 ? tastiera : 0) + "px");
  }
  if (window.visualViewport) {
    window.visualViewport.addEventListener("resize", aggiornaViewport);
    window.visualViewport.addEventListener("scroll", aggiornaViewport);
    aggiornaViewport();
  }

  /* Testo grande (Dynamic Type), zoom pagina al 200% o schermo basso: un palco il cui
     contenuto non entra nello schermo smette di restare fermo e scorre con la pagina,
     così niente resta tagliato o coperto dal foglio. */
  var palchi = $$(".palco");
  var attesaMisura = 0;
  function misuraPalchi() {
    attesaMisura = 0;
    palchi.forEach(function (p) {
      p.classList.toggle("palco--libero", false);
      p.classList.toggle("palco--libero", p.scrollHeight > p.clientHeight + 2);
    });
  }
  function chiediMisura() { if (!attesaMisura) attesaMisura = window.requestAnimationFrame(misuraPalchi); }
  window.addEventListener("resize", chiediMisura);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(chiediMisura);
  if ("ResizeObserver" in window) {
    // sonda larga 1rem: cambia misura solo se cambia la dimensione del testo
    var sonda = document.createElement("span");
    sonda.setAttribute("aria-hidden", "true");
    sonda.style.cssText = "position:absolute;visibility:hidden;pointer-events:none;width:1rem;height:1rem;top:0;left:0";
    document.body.appendChild(sonda);
    new ResizeObserver(chiediMisura).observe(sonda);
  }
  misuraPalchi();

  /* ---------------------------------------------------------------------
     Guida all'installazione (solo Safari iOS non installato)
     --------------------------------------------------------------------- */
  var installa = $("[data-installa]");
  var statoApp = $("[data-stato-app]");
  var chiaveInstalla = "anteprima-v2-installa-nascosta";
  function leggi(chiave) { try { return window.localStorage.getItem(chiave); } catch (e) { return null; } }
  function scrivi(chiave, valore) { try { window.localStorage.setItem(chiave, valore); } catch (e) { /* modalità privata */ } }
  if (installa && ios && !standalone && !leggi(chiaveInstalla)) installa.hidden = false;
  var chiudiInstalla = $("[data-chiudi-installa]");
  if (chiudiInstalla) chiudiInstalla.addEventListener("click", function () {
    installa.hidden = true;
    scrivi(chiaveInstalla, "1");
  });
  if (statoApp && standalone) statoApp.textContent = "Stai usando l'anteprima installata sulla schermata Home. Si aggiorna da sola quando è online.";

  /* ---------------------------------------------------------------------
     Barra in basso: sezione attiva
     --------------------------------------------------------------------- */
  var schede = $$("[data-scheda]");
  function segnaScheda(nome) {
    schede.forEach(function (s) {
      if (s.getAttribute("data-scheda") === nome) s.setAttribute("aria-current", "location");
      else s.removeAttribute("aria-current");
    });
  }
  if ("IntersectionObserver" in window) {
    var osservaSezioni = new IntersectionObserver(function (voci) {
      voci.forEach(function (v) { if (v.isIntersecting) segnaScheda(v.target.getAttribute("data-sezione")); });
    }, { rootMargin: "-45% 0px -50% 0px" });
    $$("[data-sezione]").forEach(function (s) { osservaSezioni.observe(s); });

    // Bussole e onde della piazza: si muovono una volta, quando entrano in vista
    var osservaMomenti = new IntersectionObserver(function (voci) {
      voci.forEach(function (v) {
        if (v.isIntersecting) { v.target.classList.add("in-vista"); osservaMomenti.unobserve(v.target); }
      });
    }, { threshold: 0.45 });
    $$(".rotta, .palco--piazza").forEach(function (el) { osservaMomenti.observe(el); });
  } else {
    $$(".rotta, .palco--piazza").forEach(function (el) { el.classList.add("in-vista"); });
  }

  function vaiA(id) {
    var bersaglio = document.getElementById(id);
    if (!bersaglio) return;
    bersaglio.scrollIntoView({ behavior: riduciMovimento.matches ? "auto" : "smooth", block: "start" });
    if (history.replaceState) history.replaceState(null, "", "#" + id);
  }

  /* ---------------------------------------------------------------------
     Fogli modali: <dialog> nativo, chiusura con tasto, sfondo, Esc o trascinando
     --------------------------------------------------------------------- */
  var ultimoFocus = null;

  function apriFoglio(dialog, origine) {
    if (!dialog || dialog.open) return;
    ultimoFocus = origine || document.activeElement;
    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");
    doc.classList.add("foglio-aperto");
    var corpo = $(".foglio-modale__corpo", dialog);
    if (corpo) corpo.scrollTop = 0;
  }

  function chiudiFoglio(dialog) {
    if (!dialog || !dialog.open) return;
    var fine = function () {
      dialog.classList.remove("in-chiusura");
      dialog.style.transform = "";
      if (typeof dialog.close === "function") dialog.close();
      else dialog.removeAttribute("open");
    };
    if (riduciMovimento.matches) { fine(); return; }
    dialog.classList.add("in-chiusura");
    setTimeout(fine, 220);
  }

  $$(".foglio-modale").forEach(function (dialog) {
    dialog.addEventListener("close", function () {
      doc.classList.remove("foglio-aperto");
      if (ultimoFocus && typeof ultimoFocus.focus === "function") ultimoFocus.focus({ preventScroll: true });
    });
    // tocco sullo sfondo (fuori dal riquadro) chiude
    dialog.addEventListener("click", function (e) {
      if (e.target !== dialog) return;
      var r = dialog.getBoundingClientRect();
      if (e.clientY < r.top || e.clientY > r.bottom || e.clientX < r.left || e.clientX > r.right) chiudiFoglio(dialog);
    });
    dialog.addEventListener("cancel", function (e) { e.preventDefault(); chiudiFoglio(dialog); });
    $$("[data-chiudi-foglio]", dialog).forEach(function (b) { b.addEventListener("click", function () { chiudiFoglio(dialog); }); });

    // trascinamento verso il basso dalla testata
    var testa = $("[data-trascina]", dialog);
    if (!testa || !window.PointerEvent) return;
    var inizioY = null, ultimoY = 0, ultimoT = 0, velocita = 0;
    testa.addEventListener("pointerdown", function (e) {
      if (e.target.closest("button")) return;
      inizioY = e.clientY; ultimoY = e.clientY; ultimoT = e.timeStamp; velocita = 0;
      testa.setPointerCapture(e.pointerId);
      dialog.style.transition = "none";
    });
    testa.addEventListener("pointermove", function (e) {
      if (inizioY === null) return;
      var dy = Math.max(0, e.clientY - inizioY);
      var dt = Math.max(1, e.timeStamp - ultimoT);
      velocita = (e.clientY - ultimoY) / dt;
      ultimoY = e.clientY; ultimoT = e.timeStamp;
      dialog.style.transform = "translateY(" + dy + "px)";
    });
    function rilascia(e) {
      if (inizioY === null) return;
      var dy = Math.max(0, e.clientY - inizioY);
      inizioY = null;
      dialog.style.transition = riduciMovimento.matches ? "none" : "transform .2s ease";
      if (dy > 110 || velocita > 0.6) {
        dialog.style.transform = "translateY(100%)";
        setTimeout(function () { dialog.style.transition = ""; chiudiFoglio(dialog); }, riduciMovimento.matches ? 0 : 180);
      } else {
        dialog.style.transform = "";
        setTimeout(function () { dialog.style.transition = ""; }, 220);
      }
    }
    testa.addEventListener("pointerup", rilascia);
    testa.addEventListener("pointercancel", rilascia);
  });

  $$("[data-apri-foglio]").forEach(function (b) {
    b.addEventListener("click", function () {
      var dialog = document.getElementById(b.getAttribute("data-apri-foglio"));
      apriFoglio(dialog, b);
      var campo = $("#campo-ricerca");
      // niente focus automatico su iPhone: aprirebbe la tastiera sopra la mappa
      if (campo && !ios && window.matchMedia("(pointer: fine)").matches) campo.focus({ preventScroll: true });
    });
  });

  /* ---------------------------------------------------------------------
     Eventi: dati reali dal calendario di MyAvezzano
     --------------------------------------------------------------------- */
  var dati = { eventi: [], live: "https://myavezzano.vercel.app", archivio: true };
  try { dati = JSON.parse($("#dati-eventi").textContent); } catch (e) { /* senza dati restano i link alle schede */ }
  var perId = {};
  dati.eventi.forEach(function (ev) { perId[ev.id] = ev; });

  function oggiRoma() {
    try {
      var p = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
      var v = function (t) { return p.filter(function (x) { return x.type === t; })[0].value; };
      return v("year") + "-" + v("month") + "-" + v("day");
    } catch (e) { return new Date().toISOString().slice(0, 10); }
  }
  var oggi = oggiRoma();
  var archivio = !dati.eventi.some(function (ev) { return (ev.fine || ev.data) >= oggi; });

  var formato = function (iso, opzioni) {
    var o = { timeZone: "UTC" };
    for (var k in opzioni) o[k] = opzioni[k];
    return new Intl.DateTimeFormat("it-IT", o).format(new Date(iso + "T12:00:00Z"));
  };

  var dialogEvento = $("#foglio-evento");
  function apriEvento(id, origine) {
    var ev = perId[id];
    if (!ev || !dialogEvento) return false;
    var quando = ev.fine && ev.fine !== ev.data
      ? "Dal " + formato(ev.data, { day: "numeric", month: "long" }) + " al " + formato(ev.fine, { day: "numeric", month: "long", year: "numeric" })
      : formato(ev.data, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
    $("[data-evento-quando]", dialogEvento).textContent = quando.charAt(0).toUpperCase() + quando.slice(1);
    $("[data-evento-titolo]", dialogEvento).textContent = ev.titolo;
    $("[data-evento-stato]", dialogEvento).hidden = (ev.fine || ev.data) >= oggi;
    var righe = [["Luogo", ev.luogo], ["Comune", ev.area], ["Orario", ev.ora], ["Tipo", ev.categoria], ["Ingresso", ev.prezzo]];
    var dl = $("[data-evento-dati]", dialogEvento);
    dl.textContent = "";
    righe.forEach(function (r) {
      if (!r[1]) return;
      var d = document.createElement("div");
      var dt = document.createElement("dt"); dt.textContent = r[0];
      var dd = document.createElement("dd"); dd.textContent = r[1];
      d.appendChild(dt); d.appendChild(dd); dl.appendChild(d);
    });
    var testo = $("[data-evento-testo]", dialogEvento);
    testo.textContent = ev.dettaglio || "";
    testo.hidden = !ev.dettaglio;
    $("[data-evento-link]", dialogEvento).href = dati.live + "/eventi/" + encodeURIComponent(ev.id) + ".html";
    apriFoglio(dialogEvento, origine);
    return true;
  }

  document.addEventListener("click", function (e) {
    var link = e.target.closest("[data-apri-evento]");
    if (!link || e.metaKey || e.ctrlKey || e.shiftKey) return;
    if (apriEvento(link.getAttribute("data-apri-evento"), link)) e.preventDefault();
  });

  /* Calendario: filtri, pagine da 10, stato vuoto */
  var lista = $("[data-lista-eventi]");
  var filtri = $("[data-filtri]");
  var statoEventi = $("[data-stato-eventi]");
  var altri = $("[data-altri-eventi]");
  var PASSO = 10;
  var filtro = { tipo: "tutti", area: null };
  var mostrati = PASSO;
  var righe = lista ? $$(".evento", lista) : [];

  righe.forEach(function (r) { if (!archivio && r.getAttribute("data-fine") < oggi) r.classList.add("passato"); });

  function corrisponde(r) {
    if (filtro.tipo === "tutti") return true;
    if (filtro.tipo === "evidenza") return r.hasAttribute("data-evidenza");
    if (filtro.tipo === "area") return r.getAttribute("data-area") === filtro.area;
    return r.getAttribute("data-gruppo") === filtro.tipo;
  }

  function descrizione(n) {
    var parola = n === 1 ? "appuntamento" : "appuntamenti";
    if (filtro.tipo === "tutti") return n + " " + parola + (archivio ? " nell'archivio della stagione" : "");
    if (filtro.tipo === "evidenza") return n + " " + parola + " in evidenza";
    if (filtro.tipo === "altri") return n + " " + parola + " negli altri comuni";
    var nome = filtro.area || (filtri && $('[data-filtro="' + filtro.tipo + '"]', filtri) ? $('[data-filtro="' + filtro.tipo + '"]', filtri).firstChild.textContent.trim() : "");
    return n + " " + parola + " a " + nome;
  }

  function disegnaLista(spostaFocus) {
    if (!lista) return;
    var vuoto = $(".asse-vuoto", lista);
    if (vuoto) vuoto.remove();
    var trovati = righe.filter(corrisponde);
    righe.forEach(function (r) { r.hidden = true; });
    trovati.forEach(function (r, i) { r.hidden = i >= mostrati; });
    if (!trovati.length) {
      var li = document.createElement("li");
      li.className = "asse-vuoto";
      li.textContent = "Nessun appuntamento con questo filtro. Prova \"Tutti\" o un altro comune.";
      lista.appendChild(li);
    }
    var restanti = trovati.length - Math.min(mostrati, trovati.length);
    if (altri) {
      altri.hidden = restanti <= 0;
      altri.textContent = "Mostra altri " + Math.min(PASSO, restanti) + " appuntamenti";
    }
    if (statoEventi) statoEventi.textContent = descrizione(trovati.length);
    if (spostaFocus) {
      var primo = trovati[mostrati - PASSO];
      var link = primo && $("a", primo);
      if (link) link.focus();
    }
  }

  function impostaFiltro(tipo, area) {
    filtro = { tipo: tipo, area: area || null };
    mostrati = PASSO;
    if (filtri) {
      var chipArea = $(".chip--area", filtri);
      if (chipArea && (tipo !== "area")) chipArea.remove();
      if (tipo === "area") {
        if (!chipArea) {
          chipArea = document.createElement("button");
          chipArea.type = "button";
          chipArea.className = "chip chip--area";
          chipArea.setAttribute("data-filtro", "tutti");
          filtri.insertBefore(chipArea, filtri.firstChild);
        }
        chipArea.innerHTML = "";
        chipArea.appendChild(document.createTextNode(area + " "));
        var x = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        x.setAttribute("aria-hidden", "true");
        var u = document.createElementNS("http://www.w3.org/2000/svg", "use");
        u.setAttribute("href", "#i-chiudi");
        x.appendChild(u);
        chipArea.appendChild(x);
        chipArea.setAttribute("aria-label", "Filtro " + area + ", tocca per toglierlo");
      }
      $$(".chip", filtri).forEach(function (c) {
        var attivo = c.classList.contains("chip--area") ? tipo === "area" : c.getAttribute("data-filtro") === tipo;
        c.setAttribute("aria-pressed", attivo ? "true" : "false");
      });
      var premuto = $('.chip[aria-pressed="true"]', filtri);
      if (premuto && premuto.scrollIntoView) premuto.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
    disegnaLista(false);
  }

  if (filtri) filtri.addEventListener("click", function (e) {
    var c = e.target.closest(".chip");
    if (!c) return;
    impostaFiltro(c.getAttribute("data-filtro"));
  });
  if (altri) altri.addEventListener("click", function () { mostrati += PASSO; disegnaLista(true); });
  disegnaLista(false);

  var gruppiChip = filtri ? $$(".chip", filtri).map(function (c) { return c.getAttribute("data-filtro"); }) : [];
  function filtraPerComune(nome) {
    var s = nome.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-");
    if (gruppiChip.indexOf(s) !== -1) impostaFiltro(s);
    else impostaFiltro("area", nome);
    vaiA("eventi");
  }

  $$("[data-vai-filtro]").forEach(function (a) {
    a.addEventListener("click", function (e) {
      e.preventDefault();
      impostaFiltro(a.getAttribute("data-vai-filtro"));
      vaiA("eventi");
    });
  });

  /* ---------------------------------------------------------------------
     Hub: comuni e ricerca locale
     --------------------------------------------------------------------- */
  var dialogHub = $("#foglio-hub");
  $$("[data-vai-area]").forEach(function (b) {
    b.addEventListener("click", function () {
      chiudiFoglio(dialogHub);
      setTimeout(function () { filtraPerComune(b.getAttribute("data-vai-area")); }, riduciMovimento.matches ? 0 : 240);
    });
  });

  var normalizza = function (t) { return String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(); };
  var indice = [];
  dati.eventi.forEach(function (ev) {
    indice.push({ tipo: "Evento, " + formato(ev.data, { day: "numeric", month: "short" }), titolo: ev.titolo, testo: normalizza([ev.titolo, ev.luogo, ev.area, ev.categoria].join(" ")), azione: function (b) { apriEvento(ev.id, b); } });
  });
  [["avezzano", "Avezzano", "piazza risorgimento cattedrale marsi"], ["tagliacozzo", "Tagliacozzo", "tetti valle festival"], ["celano", "Celano", "castello piccolomini fucino"]].forEach(function (t) {
    indice.push({ tipo: "Tappa del volo", titolo: t[1], testo: normalizza(t[1] + " " + t[2]), azione: function () { chiudiFoglio(dialogHub); setTimeout(function () { vaiA(t[0]); }, 240); } });
  });
  $$("#servizi .voce").forEach(function (v) {
    var nome = $(".voce__nome", v).textContent;
    indice.push({ tipo: "Servizio", titolo: nome, testo: normalizza(v.textContent), azione: function () { chiudiFoglio(dialogHub); setTimeout(function () { vaiA("servizi"); }, 240); } });
  });

  var formRicerca = $("[data-ricerca]");
  var campo = $("#campo-ricerca");
  var risultati = $("[data-risultati]");
  function cerca() {
    var q = normalizza(campo.value).trim();
    risultati.textContent = "";
    if (q.length < 2) return;
    var parole = q.split(/\s+/);
    var trovati = indice.filter(function (v) { return parole.every(function (p) { return v.testo.indexOf(p) !== -1; }); });
    if (!trovati.length) {
      var vuoto = document.createElement("li");
      vuoto.className = "risultati__vuoto";
      vuoto.textContent = "Nessun risultato per \"" + campo.value.trim() + "\". Prova con il nome di un paese o un tipo di evento, per esempio teatro.";
      risultati.appendChild(vuoto);
      return;
    }
    trovati.slice(0, 8).forEach(function (v) {
      var li = document.createElement("li");
      var b = document.createElement("button");
      b.type = "button";
      b.className = "risultato";
      var t = document.createElement("span"); t.className = "risultato__tipo"; t.textContent = v.tipo;
      var n = document.createElement("span"); n.className = "risultato__titolo"; n.textContent = v.titolo;
      b.appendChild(t); b.appendChild(n);
      b.addEventListener("click", function () { campo.blur(); v.azione(b); });
      li.appendChild(b);
      risultati.appendChild(li);
    });
    if (trovati.length > 8) {
      var piu = document.createElement("li");
      piu.className = "risultati__vuoto";
      piu.textContent = "Altri " + (trovati.length - 8) + " risultati: aggiungi una parola per restringere.";
      risultati.appendChild(piu);
    }
  }
  if (formRicerca && campo) {
    campo.addEventListener("input", cerca);
    formRicerca.addEventListener("submit", function (e) { e.preventDefault(); campo.blur(); cerca(); });
  }

  /* ---------------------------------------------------------------------
     Service worker: solo dentro la cartella dell'anteprima, mai sul sito live
     --------------------------------------------------------------------- */
  var avvisoAggiornamento = $("[data-aggiornamento]");
  var inAttesa = null;
  function mostraAggiornamento(sw) {
    inAttesa = sw;
    if (avvisoAggiornamento) avvisoAggiornamento.hidden = false;
  }

  if ("serviceWorker" in navigator && window.isSecureContext && location.pathname.indexOf(CARTELLA) === 0) {
    window.addEventListener("load", function () {
      navigator.serviceWorker.register("sw.js", { scope: "./", updateViaCache: "none" }).then(function (reg) {
        if (reg.waiting && navigator.serviceWorker.controller) mostraAggiornamento(reg.waiting);
        reg.addEventListener("updatefound", function () {
          var nuovo = reg.installing;
          if (!nuovo) return;
          nuovo.addEventListener("statechange", function () {
            if (nuovo.state === "installed" && navigator.serviceWorker.controller) mostraAggiornamento(nuovo);
          });
        });
        document.addEventListener("visibilitychange", function () {
          if (document.visibilityState === "visible") reg.update().catch(function () {});
        });
        doc.setAttribute("data-sw", reg.scope);
      }).catch(function () { doc.setAttribute("data-sw", "errore"); });

      var ricaricata = false;
      navigator.serviceWorker.addEventListener("controllerchange", function () {
        if (ricaricata || !inAttesa) return;
        ricaricata = true;
        window.location.reload();
      });
    });
  }

  var applica = $("[data-applica-aggiornamento]");
  if (applica) applica.addEventListener("click", function () {
    if (!inAttesa) return;
    applica.setAttribute("aria-busy", "true");
    inAttesa.postMessage({ tipo: "SALTA_ATTESA" });
  });
})();
