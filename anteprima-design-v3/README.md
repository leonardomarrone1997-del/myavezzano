# MyAvezzano, anteprima di design v3: l'app quotidiana della Marsica

Questa cartella è un'**anteprima di design**, non il sito pubblicato. Vive solo sul branch
`claude/trusting-euler-sd0bmf` e nella PR draft "Non unire". Il sito live, il suo build e il suo
service worker non la conoscono.

La v2 ("Un volo sulla Marsica") resta in `anteprima-design-v2/` per il confronto.

## L'idea

La v2 aveva convinto per foto e identità visiva, ma sembrava una guida turistica. La v3 riporta al
centro quello che MyAvezzano fa ogni giorno: **attività locali, coupon, eventi e notifiche utili**,
filtrati per il paese in cui ti trovi.

Il "volo" resta come identità: foto reali dei paesi nelle intestazioni compatte, archi, anelli della
fontana, palette della v2. Ma la densità è quella di un'app.

Sulla prima schermata di un iPhone (390×844) si vedono, senza scorrere:

- il paese selezionato ("Avezzano", con il selettore "Tutta la Marsica");
- la ricerca ("Cosa cerchi oggi ad Avezzano?");
- la campanella con il numero di notifiche non lette;
- le azioni rapide: quanti coupon, quante attività, gli eventi fino a domenica;
- il primo coupon del carosello e l'inizio delle attività.

## Come aprirla

Dalla radice del repository:

```bash
python3 -m http.server 4310 --bind 127.0.0.1
```

Poi `http://127.0.0.1:4310/anteprima-design-v3/`. La pagina carica i dati da `dati/*.json`, quindi va
servita via HTTP: aperta come file non trova i dati e lo dice ("Riprova").

Su iPhone: Safari, Condividi, "Aggiungi alla schermata Home". Si apre a tutto schermo come
"MyAvezzano v3", ed è l'unico modo in cui iOS concede le notifiche a una web app.

## Struttura

| Vista | Cosa contiene |
| --- | --- |
| **Home** | Testata con foto del paese, marchio, selettore paese, campanella; saluto e ricerca; azioni rapide e categorie; "Coupon per te" a carosello di ticket; attività del paese; eventi di oggi e del weekend; paesi della Marsica; ultime notifiche; in fondo, il link discreto "Impostazioni anteprima". |
| **Attività** | Ricerca, chip paese e categoria, foglio "Ordina" (più vicine al centro del paese, vicino a me, A-Z, solo preferite), preferiti, scheda con Chiama, Indicazioni e coupon collegati. |
| **Coupon** | Ticket con perforazione; segmenti Validi, Salvati, Usati, Scaduti; foglio di riscatto con QR e codice **dimostrativi** e "Segna come usato". |
| **Eventi** | Segmenti Oggi, 7 giorni, Calendario, Salvati; filtri paese e categoria; scheda con salvataggio, promemoria e link alla scheda live. |
| **Notifiche** | Centro notifiche con lette e non lette, categorie Coupon, Eventi, Attività, "Segna tutte come lette"; preferenze per categoria e paese; richiesta del permesso solo dopo un tocco. |

La **barra in basso** ha cinque voci: Home, Attività, Coupon, Eventi, Notifiche (con badge). Dettagli,
filtri, riscatto, paesi e ricerca si aprono in **fogli** in stile iOS. I fogli si chiudono con il
pulsante, con Esc, toccando lo sfondo o trascinandoli in basso.

Il **paese** scelto filtra Home, Attività, Coupon ed Eventi e resta ricordato sul dispositivo. Il
foglio paesi mostra "Tutta la Marsica" e i 20 paesi, ognuno con i conteggi di attività, eventi e coupon
e la distanza da Avezzano. Un paese senza attività o coupon lo dice chiaramente e propone "Vedi tutta
la Marsica". Nella Home mostra anche le attività più vicine al suo centro.

### File

```text
anteprima-design-v3/
  index.html             struttura, sprite SVG, viste, fogli; noindex, nessun canonical
  v3.css                 stile (token della v2, Safari/PWA, riduzione del movimento)
  v3.js                  stato, filtri, ricerca, fogli, notifiche, router su hash
  manifest.webmanifest   PWA con id, scope e start_url limitati a /anteprima-design-v3/
  sw.js                  service worker con cache prefissate "myavezzano-anteprima-v3-"
  dati/attivita.json     REALE: 43 attività da app.js
  dati/eventi.json       REALE: 98 eventi da events-data.js (95 + 3 archiviati)
  dati/paesi.json        REALE: 20 paesi da app.js, con codici Wikidata
  dati/foto.json         registro delle 6 foto (autore, licenza, ritagli)
  dati/demo-coupon.json      DEMO: 8 coupon d'esempio, etichettati
  dati/demo-notifiche.json   DEMO: 5 notifiche d'esempio, etichettate
  foto/                  84 file: 6 foto × (testata 3:2, scheda 4:5) × AVIF, WebP, JPEG
  fonts/                 Fraunces e Inter, WOFF2 locali, con licenze OFL
  icone/                 icone dell'app (anelli della fontana), copiate dalla v2
  tools/                 sync-dati.mjs, prepara-foto.py, qa-webkit.mjs
  qa/                    esito dei test e schermate
```

## Dati reali e dati demo

**Prima i dati reali.** I file reali sono generati da `tools/sync-dati.mjs`, che legge in sola lettura
gli stessi file del sito live. I file demo sono separati, scritti a mano, marcati `"demo": true` e
sempre etichettati nell'interfaccia.

### Reali

- **Attività: 43**, da `app.js`:
  - 27 da `marsicaFoodVenues`, 11 da `userSubmittedBusinesses` e 5 luoghi reali da `mapPlaces`
    (Pinguino Village, Castello Orsini, Anfiteatro Romano di Alba Fucens, Teatro dei Marsi, Libreria Ubik).
  - Escluse: le 3 attività dimostrative di `businesses` e 4 voci dimostrative di `mapPlaces` (Moon Club,
    FitLab Avezzano, Bakery Marsica, Pub La Marsica).
  - Per paese: Avezzano 15, Trasacco 6, Tagliacozzo 5, Celano 4, Pescina 4, Carsoli 3, Scurcola
    Marsicana 2, Magliano de' Marsi 2, Luco dei Marsi 1, Alba Fucens 1.
  - Per categoria: Mangiare e bere 30, Negozi 8, Luoghi di eventi 4, Servizi 1.
  - Tutte hanno coordinate. 19 hanno un telefono e 5 un sito. 2 sono segnate "da verificare" nel repository e
    l'app lo dice.
  - **Orari:** nessuna attività ne ha, quindi l'app **non** mostra "aperto" o "chiuso" e lo scrive
    ("Orari d'apertura non ancora collegati"). Lo schema ha già il campo `orari`.
  - **Foto delle attività:** le immagini nel repository sono stock o prese da siti terzi, senza licenza
    verificabile. Le schede mostrano le iniziali su un arco colorato per categoria.
- **Eventi: 98**, da `events-data.js`: 95 in calendario dal 24 giugno al 1° settembre 2026, più 3
  archiviati. Ogni scheda rimanda alla pagina live `myavezzano.vercel.app/eventi/<id>.html`.
- **Paesi: 20**, da `app.js`:
  - `coverageTowns` dà l'elenco dei paesi coperti dal live e `townCoordinates` i centri usati dal live.
  - Codici Wikidata verificati per la v2 (`anteprima-design-v2/tools/paesi-wikidata.json`).
  - Ordinati per distanza in linea d'aria da Avezzano: da Alba Fucens (5,2 km) a Pescasseroli (39,1 km).
  - Alba Fucens è una frazione di Massa d'Albe ed è tenuta come nel live.

### Demo (etichettati)

- **Coupon: 8**, in `dati/demo-coupon.json`.
  - Nel repository non c'è nessun coupon reale: in produzione esiste solo "Esempio coupon" con codici
    `DEMO-NON-VALIDO-1..3`.
  - Gli esercenti sono generici, per esempio "Pizzeria aderente (esempio)", e non sono collegati ad
    attività vere (`attivita_id: null`).
  - I codici sono `DEMO-NON-VALIDO-01..08`. Uno è già scaduto, per mostrare lo stato.
  - Ogni ticket porta l'etichetta "Esempio" e la sezione ha un avviso.
  - Il QR del riscatto è disegnato in locale, coperto dalla scritta "DEMO", con la frase "Codice
    dimostrativo: non vale alla cassa".
- **Notifiche: 5**, in `dati/demo-notifiche.json`.
  - Sono nella sezione "Demo anteprima", separata, e ognuna ha l'etichetta.
  - Le notifiche **reali** sono calcolate sul dispositivo dai dati veri: avviso che il calendario è in
    archivio, eventi di oggi e del weekend, promemoria degli eventi salvati.

Gli schemi dei due file demo sono scritti nel campo `schema` di ciascun file, pronti per un backend.

### Foto

6 foto reali da Wikimedia Commons, copie locali senza hotlinking. Nessuna immagine generata con IA.
Ritagli, autori, licenze (CC BY-SA 4.0, Carsoli CC BY-SA 3.0) e pagine sorgente sono registrati in
`dati/foto.json` e nei metadati EXIF di ogni file. Su richiesta di Leonardo l'anteprima non mostra
pagina o righe di crediti: l'attribuzione va rimessa prima di qualsiasi pubblicazione.

### Il calendario è in archivio

Oggi (18 dicembre 2026) l'ultimo evento caricato è del 1° settembre 2026. L'app lo dice con un avviso
e una notifica reale, e mostra il calendario come archivio consultabile.

Per vedere come si comporta in stagione c'è una **data di prova**, in Impostazioni o nell'avviso
stesso: venerdì 24 luglio 2026. Con la data di prova attiva, una barra lo segnala nella Home e in
Eventi, con "Torna a oggi".

## Safari e PWA

- `viewport-fit=cover` e zone sicure da `env(safe-area-inset-*)`, altezze in `svh`/`dvh`.
- Barra in basso fissa sopra l'indicatore Home.
- Target touch di almeno 44 px e campi di testo di almeno 16 px, così Safari non zooma.
- `visualViewport` per tenere i fogli sopra la tastiera.
- Fogli trascinabili. Con "Riduci movimento" niente animazioni e niente scorrimento morbido.
- Foto in AVIF, WebP e JPEG con `<picture>` e `srcset`.
- Manifest e service worker limitati a `/anteprima-design-v3/`:
  - il worker gestisce solo richieste GET dello stesso dominio dentro quella cartella;
  - cancella solo le proprie cache;
  - non controlla né il sito live né la v2 (verificato in Chromium).
- Offline: l'app e gli ultimi dati si aprono dalla cache, con un avviso.
- Badge sull'icona (Badging API) solo quando l'app è installata.

### Notifiche: cosa fa e cosa no

- Il permesso si chiede **solo dopo un tocco** su "Attiva le notifiche", mai al caricamento.
- In Safari su iPhone, fuori dalla Home, l'app spiega che le notifiche funzionano solo dopo "Aggiungi
  alla schermata Home" e non chiede nulla.
- Una volta concesso il permesso, "Invia una notifica di prova" mostra una notifica **locale**.
- **Non c'è un backend push**: nessuna chiave VAPID, nessun server, nessuna iscrizione. Le preferenze
  per categoria e paese sono salvate solo sul dispositivo.

## Privacy e sicurezza

- Nessuna chiave o segreto e nessun tracking o analytics.
- Nessun form che invii dati e nessuna mappa incorporata.
- Al caricamento non parte nessuna richiesta verso altri domini (verificato dalla QA).
- "Vicino a me" chiede la posizione solo al tocco. La usa per ordinare e non la salva.
- "Indicazioni" apre Apple Maps con le coordinate. "Chiama" usa il numero del repository, mostrato
  anche come testo.
- Memoria locale con prefisso `myavezzano-anteprima-v3-`. "Azzera le scelte salvate su questo
  dispositivo", in Impostazioni, cancella solo quelle chiavi.
- `noindex, nofollow, noarchive` e nessun canonical verso il live.

## Isolamento dal live

- Tutti i file nuovi stanno in `anteprima-design-v3/`. Nessun file fuori da questa cartella è stato
  modificato.
- `scripts/build-static.mjs` copia in `public/` un elenco fisso di file: le cartelle di anteprima non
  entrano nel deploy.
- **Prova:** il build è stato eseguito su `origin/main` e su questo branch con la stessa versione
  (`BUILD_VERSION=confronto BUILD_DATE=2026-12-18 CALENDAR_QA_DATE=2026-06-22`). Le 57 impronte SHA-1
  di `public/` coincidono, e nessun file di `public/` contiene "anteprima".
- `npm run build` con la data reale fallisce già su `main` ("Calendar QA failed: nessun evento futuro
  o valido da mostrare dopo 2026-12-18"). Per questo anche il deploy Preview di Vercel del branch è
  fallito. Il problema è precedente all'anteprima e non è stato toccato.

## QA

`tools/qa-webkit.mjs` in WebKit, il motore di Safari: **80 controlli su 80 superati**. Dettagli in
`qa/esito-qa.txt`, schermate in `qa/`.

- **Profili:** iPhone 390×844, 393×852, 430×932, 393×852 standalone, schermo stretto 360×780 e
  iPhone orizzontale 844×390. Come secondari: desktop 1440 e 1024, riflusso a 320, zoom al 200% e
  testo al 200%.
- **Per ogni profilo:**
  - nessun overflow orizzontale in 5 viste, in alto e dopo lo scroll;
  - barra agganciata al bordo, target di almeno 44 px, campi di almeno 16 px;
  - prima schermata completa;
  - nessun errore in console e nessuna richiesta esterna.
- **Funzionali:**
  - paese scelto: filtra tutte le viste e resta dopo il ricaricamento;
  - ricerca globale e nelle sezioni;
  - filtri e ordinamento, preferiti;
  - coupon: salva, usa, codice, usato, scaduto;
  - badge coerente con lettura, preferenze e "segna tutte";
  - calendario in archivio e data di prova, evento salvato con promemoria;
  - fogli con Esc e trascinamento;
  - manifest e service worker con scope limitato.
- **Chromium:** la v3 è controllata dal proprio worker; la home del sito e la v2 no; offline
  funzionante.

Le zone sicure non sono emulate da WebKit headless: la QA le simula con le variabili CSS
`--sicuro-alto` e `--sicuro-basso`. Il test definitivo resta un iPhone vero, in Safari e dalla Home.

## Limiti noti

- **Orari:** nessun orario nei dati, quindi niente "aperto ora". Andranno raccolti per ogni attività.
- **Distanze:** in linea d'aria, dal centro del paese usato dal live o dalla posizione dell'utente
  se la concede. Non sono percorsi stradali.
- **Copertura:** solo 10 paesi su 20 hanno attività. Gli altri mostrano lo stato vuoto.
- **Coupon e notifiche push:** non esistono ancora. Tutto ciò che li riguarda è dimostrativo ed è
  etichettato.
- **Calendario:** è fermo al 1° settembre 2026.
- **Foto delle attività:** non ci sono, finché gli esercenti non caricano immagini proprie.
- **Foto dei paesi:** 6 foto per 5 paesi più la vista d'insieme. Gli altri paesi usano il motivo ad
  anelli.
- **Magliano de' Marsi:** nel file dei codici Wikidata manca il suo Q-id. Non serve all'app, ma va
  aggiunto se il file viene riusato.
- **Su iOS:** notifiche solo dall'app aggiunta alla Home (iOS 16.4 o successivo). Il badge
  sull'icona compare solo con il permesso concesso.

## Strumenti

```bash
node anteprima-design-v3/tools/sync-dati.mjs
```

Rigenera `dati/attivita.json`, `dati/eventi.json` e `dati/paesi.json` da `app.js`, `events-data.js` e
dai codici Wikidata della v2. Non modifica i file sorgente.

```bash
python3 -I anteprima-design-v3/tools/prepara-foto.py CARTELLA_SORGENTI
```

Rigenera le varianti delle foto e `dati/foto.json` dalle miniature Commons scaricate in
`CARTELLA_SORGENTI`. Richiede Pillow con supporto AVIF.

```bash
PLAYWRIGHT_BROWSERS_PATH=CARTELLA_BROWSER node anteprima-design-v3/tools/qa-webkit.mjs http://127.0.0.1:4310/anteprima-design-v3/ CARTELLA_SCHERMATE
```

Esegue la QA. Richiede Playwright con WebKit e Chromium e la pagina servita in locale.

## Per andare in produzione

1. Decidere la struttura definitiva: la v3 è un prototipo statico, non un'integrazione nel sito.
2. Collegare un backend per coupon reali (esercenti, codici validati alla cassa, scadenze), orari
   delle attività e notifiche push. Gli schemi sono nei file `dati/*.json`.
3. Raccogliere orari, foto proprie e consensi degli esercenti.
4. Aggiornare il calendario eventi 2027.
5. Rimettere l'attribuzione delle foto (obbligatoria per CC BY-SA) prima di pubblicare: i dati completi
   sono in `dati/foto.json`; per Tagliacozzo prevale la pagina Commons (Marica Massaro, CC BY-SA 4.0).
6. Togliere `noindex`, l'etichetta "anteprima" e la data di prova. Spostare manifest e service
   worker sullo scope definitivo, con una strategia di migrazione dal worker del sito attuale.
7. Provare su iPhone vero, in Safari e dalla Home, prima del rilascio.
