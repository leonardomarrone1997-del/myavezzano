# Anteprima di design v2: "Un volo sulla Marsica"

Questa è un'anteprima di design di MyAvezzano, pensata prima di tutto per iPhone (Safari e app aggiunta alla schermata Home).
Il sito pubblicato non usa questa cartella: non c'è niente da unire né da pubblicare.

- Pagina: `anteprima-design-v2/index.html` (servita come `/anteprima-design-v2/`)
- Crediti e licenze: [CREDITS.md](CREDITS.md)
- Screenshot della QA WebKit: cartella [`qa/`](qa/)

## La v1 è scartata

La prima anteprima (`anteprima-design/`, "La Piazza come Sistema Operativo") è stata bocciata da Leonardo e non è mai stata committata.
Di quel lavoro restano solo i dati verificati: eventi dal repository, crediti delle foto con licenza, quanto appreso sul repo.
La v2 è stata ripensata da zero, con le foto aeree come struttura del racconto e iPhone come piattaforma principale.

## Come aprirla in locale

Dalla radice del repository:

```bash
python3 -m http.server 4310 --bind 127.0.0.1
```

Poi apri `http://127.0.0.1:4310/anteprima-design-v2/`. Va servita via HTTP: da `file://` il service worker non parte.

Per provarla su un iPhone vero nella stessa rete Wi-Fi:

- avvia il server su `0.0.0.0` e apri l'indirizzo del computer;
- senza HTTPS il service worker non si registra (serve un contesto sicuro), ma pagina, manifest e guida all'installazione funzionano.

## Perché il sito live non viene toccato

- `scripts/build-static.mjs` (il build usato da Vercel, output in `public/`) copia un elenco fisso di file. `anteprima-design-v2/` non è nell'elenco, quindi non arriva mai in produzione né nei deploy di anteprima di Vercel.
- Verifica fatta: il build con e senza questa cartella produce `public/` identico, 57 file con lo stesso SHA-1. Il confronto è stato fatto in un worktree pulito con `CALENDAR_QA_DATE=2026-06-22`.
- Nessuna modifica a `index.html`, `app.js`, `service-worker.js`, `manifest.json`, `vercel.json`, `package.json`, dominio, DNS, variabili d'ambiente o analytics.
- SEO:
  - `noindex, nofollow, noarchive`;
  - nessun `canonical` verso il live;
  - Open Graph senza immagine.
- Nessun tracciamento, nessuna chiave, nessun form che invii dati: la ricerca lavora solo sui contenuti della pagina.

## Struttura narrativa

Lo scroll verticale è un sorvolo. Ogni tappa ha un "palco" con la foto, fermo mentre un foglio in stile iOS ci scorre sopra:

1. **Decollo:** la Marsica da un finestrino d'aereo (foto aerea del 2014), con quota e coordinate.
2. **Avezzano:**
   - la città vista dall'alto in un mirino ad anelli (gli anelli della fontana);
   - poi Piazza Risorgimento con la cattedrale dentro un arco della facciata;
   - un riquadro "Foto da sostituire" segna dove andrà una ripresa da drone della piazza.
3. **Rotta:** bussola, distanza, direzione e quota verso la tappa successiva, calcolate da Wikidata.
4. **Tagliacozzo:** foto con bordo a profilo di tetti, foglio in terracotta.
5. **Celano:** castello con bordo a merli su fondo di pietra calcarea.
6. **Strumenti:**
   - calendario della Marsica (asse temporale con filtri);
   - notizie (segnaposto dichiarati);
   - servizi (luoghi reali del repository e voci "da collegare");
   - crediti.

L'hub centrale della barra ("Cerca", disegnato come gli anelli della fontana) apre un foglio con ricerca locale e una mappa ad anelli.
Gli anelli sono ogni 10 km dalla piazza, con i 19 comuni del calendario nella loro direzione reale.

## Scelte per iPhone Safari e PWA

**Schermo e zone sicure**
- `viewport-fit=cover` e `env(safe-area-inset-*)` attraverso le variabili `--sicuro-*`.
- La barra di stato resta opaca anche con `black-translucent`, così ora e batteria si leggono sopra le foto.
- I palchi usano `100svh` (fallback `100vh`), che non cambia quando la barra di Safari entra o esce.
- Fogli modali con `max-height` su `--vv`, l'altezza visibile reale aggiornata con `visualViewport`.

**Navigazione nella zona del pollice**
- Barra in basso con 5 voci da almeno 44×55 px e padding pari alla zona sicura inferiore.
- Stati `:active` visibili; `-webkit-tap-highlight-color` trasparente; nessuna funzione solo su hover.

**Fogli (bottom sheet)**
- Elementi `<dialog>` aperti con `showModal()`.
- Si chiudono con trascinamento verso il basso (pointer events, soglia di 110 px o gesto veloce), tocco sullo sfondo o Esc.
- Il focus torna al pulsante d'origine; lo scroll della pagina è bloccato e c'è `overscroll-behavior: contain`.

**Tastiera e campi**
- Campo di ricerca a `max(16px, 1rem)`, così Safari non fa zoom sul campo.
- Attributi del campo: `inputmode="search"`, `enterkeyhint="search"`, autocorrezione e maiuscole spente.
- Il foglio si alza della misura della tastiera (`--tastiera` da `visualViewport`), quindi campo e risultati restano visibili.
- Su iOS il focus automatico è disattivato: la tastiera non si apre da sola.

**Scroll**
- Nativo, senza scroll-snap e senza parallasse.
- Filtri orizzontali con `overscroll-behavior-x: contain`.
- Sticky verificati in WebKit.
- Nessun `backdrop-filter`: i fondi sono opachi.

**Testo e accessibilità**
- `font: -apple-system-body` per Dynamic Type, `-webkit-text-size-adjust: 100%`.
- Supporto a `prefers-reduced-motion`, `forced-colors` e stampa.
- Se testo grande, zoom al 200% o un iPhone in orizzontale fanno uscire il contenuto di un palco dallo schermo, `v2.js` lo rende "libero": scorre con la pagina invece di restare fermo, e niente resta tagliato.

**Immagini**
- `<picture>` con AVIF, WebP e JPEG progressivo; `srcset`/`sizes` pensati per DPR 2 e 3; `width`/`height` e `aspect-ratio` per evitare salti.
- L'apertura è prioritaria (`fetchpriority="high"`, 120 KB in AVIF); il resto è lazy.
- Con "Risparmio dati" (`navigator.connection.saveData`) si caricano le varianti più piccole.

**PWA**
- `manifest.webmanifest`:
  - `id`, `start_url` e `scope` limitati a `/anteprima-design-v2/`;
  - l'`id` è assoluto apposta: un `id` relativo verrebbe risolto sull'origine e si confonderebbe con quello del live;
  - `display: standalone`, icone 192/512 normali e maskable.
- `apple-touch-icon` 180×180 opaca, meta `apple-mobile-web-app-*`.
- La modalità standalone si riconosce con `display-mode: standalone` o `navigator.standalone`.
- La guida "Condividi → Aggiungi alla schermata Home" compare solo su iPhone e iPad fuori dall'app installata e si può nascondere ("Non ora").

**Service worker** (`sw.js`)
- Registrato solo se l'indirizzo inizia con `/anteprima-design-v2/` e il contesto è sicuro, con `scope: "./"` e `updateViaCache: "none"`.
- Per le regole dei service worker non può controllare il live (scope `/`). In più risponde solo a GET dello stesso origin dentro la cartella.
- HTML: prima la rete (attesa 4 s); la copia salvata serve solo offline e viene rinnovata a ogni visita, quindi niente cache infinita dell'HTML.
- CSS, JS e manifest: stale-while-revalidate. Foto, icone e font: cache-first.
- All'attivazione cancella solo le cache col prefisso `myavezzano-anteprima-v2-`.
- Aggiornamento sicuro: il nuovo worker aspetta, la pagina mostra "Aggiorna" e solo allora gli chiede di subentrare.

## Limiti noti

- **Cache condivisa con il live:**
  - se questa cartella fosse pubblicata sullo stesso dominio del sito, il `service-worker.js` del live alla sua attivazione cancella *tutte* le cache con nome diverso dal suo, quindi anche quella della v2;
  - al live non succede nulla; la v2 perderebbe solo la copia offline, che rifà alla visita successiva;
  - per non toccare il live non abbiamo modificato quel file. Se un giorno la v2 andasse online, il live dovrebbe cancellare solo le proprie cache.
- **Niente URL pubblico di anteprima dal progetto:** i deploy di anteprima di Vercel usano lo stesso build e quindi non includono questa cartella. Per un URL servirebbe cambiare la configurazione di build, cosa esclusa dal brief.
- **Su iPhone:**
  - l'app installata ha uno spazio di archiviazione separato da Safari, quindi una guida nascosta in Safari ricompare nell'app (e viceversa);
  - iOS può svuotare cache e dati di un'app web non aperta per settimane;
  - non esiste un pulsante "Installa" automatico come su Chrome per Android.
- **Simulazioni nella QA:**
  - WebKit headless non simula le zone sicure né Dynamic Type: nella QA le zone sicure sono simulate con le variabili CSS e il testo grande con la radice al 200%;
  - la modalità standalone è simulata con `navigator.standalone`;
  - registrazione, scope e funzionamento offline del service worker sono verificati in Chromium, che espone le registrazioni.
- **Contenuti:**
  - il calendario contiene la stagione estiva 2026, già conclusa oggi (18 dicembre 2026): la pagina lo dice e lo mostra come archivio;
  - notizie, farmacie, numeri utili, trasporti, parcheggi e uffici sono segnaposto "Contenuto da collegare".
- **Dato da correggere nel repository:** il Castello Orsini ha coordinate diverse in `app.js` (42,0351/13,4264 in `mapPlaces` e 42,0288/13,4267 in `cityPulseZones`). Qui i link "Mappa" cercano il luogo per nome su OpenStreetMap, senza coordinate.
- **Build già rotto su `main`:** `npm run check` e `npm run build` falliscono perché il calendario non ha eventi futuri dopo il 2026-12-18. Questa anteprima non c'entra.

## Palette e contrasti (WCAG 2.1)

| Uso | Colori | Rapporto |
| --- | --- | --- |
| Testo su pietra | `#1C2226` su `#F4F1EA` | 14,3:1 |
| Testo secondario su pietra | `#4D5357` su `#F4F1EA` | 6,9:1 |
| Testo su calcare (Celano) | `#1C2226` su `#E6DFD3` | 12,1:1 |
| Etichette terracotta scura su calcare | `#9A3B21` su `#E6DFD3` | 5,3:1 |
| Pulsanti: pietra su terracotta | `#F4F1EA` su `#B84A2B` | 4,6:1 |
| Testo secondario su inchiostro | `#B9B3A8` su `#1C2226` | 7,7:1 |
| Etichette ocra su inchiostro | `#C89B5A` su `#1C2226` | 6,4:1 |

L'ocra su pietra (2,3:1) è usato solo per linee e decorazioni, mai per il testo.
Caratteri: Fraunces (titoli, asse ottico) e Inter (testo), serviti in locale.

## Strumenti (`tools/`)

- `sync-dati.mjs`:
  - legge `../../events-data.js` e `paesi-wikidata.json` e riscrive in `index.html` i blocchi tra `<!-- dati:NOME:inizio -->` e `<!-- dati:NOME:fine -->` (eventi, filtri, conteggi, rotte, mappa ad anelli, JSON della pagina);
  - è idempotente; `ANTEPRIMA_OGGI=AAAA-MM-GG` simula un'altra data.
- `prepara-foto.py`: dalle sorgenti Commons crea i ritagli AVIF/WebP/JPEG senza mai ingrandire, scrive i metadati di attribuzione e `foto/fonti.json`.
- `crea-icone.py`: icone dell'app (anelli della fontana).
- `qa-webkit.mjs`: QA in WebKit.
  - iPhone 390×844, 393×852 e 430×932, standalone, 360×780 e orizzontale 844×390;
  - controlli secondari: desktop 1440/1024, riflusso a 320 px, zoom 200%, testo 200%;
  - verifiche di scope del service worker e offline in Chromium.

```bash
cd anteprima-design-v2/tools && node sync-dati.mjs
PLAYWRIGHT_BROWSERS_PATH=<cartella con webkit> node anteprima-design-v2/tools/qa-webkit.mjs http://127.0.0.1:4310/anteprima-design-v2/ <cartella-screenshot>
```

Ultima esecuzione: 92/92 controlli superati con WebKit 26.6 (Playwright 1.63).

## Prima di un eventuale go-live

1. Approvazione del design da parte di Leonardo.
2. Ripresa da drone di Piazza Risorgimento (propria o licenziata) al posto del segnaposto.
3. Verifica legale delle attribuzioni CC BY-SA, in particolare di "View Tagliacozzo.jpg".
4. Fonti ufficiali per notizie e servizi, oggi segnaposto.
5. Correzione nel live dello svuotamento di tutte le cache in `service-worker.js` e delle coordinate del Castello Orsini.
6. Solo allora: integrazione nel build e scelta dell'URL. Fino ad allora questa cartella resta fuori da `public/`.
