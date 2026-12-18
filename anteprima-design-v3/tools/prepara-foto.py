#!/usr/bin/env python3
"""Prepara le foto dei paesi per l'anteprima v3 (l'app quotidiana della Marsica).

Uso:
    python3 -I anteprima-design-v3/tools/prepara-foto.py CARTELLA_SORGENTI

CARTELLA_SORGENTI contiene i file scaricati da Wikimedia Commons tramite la `thumburl`
dell'API ufficiale (nomi in FOTO[...]["file_locale"]). Per ogni foto lo script:
  - ritaglia una "testata" 3:2 (header compatti di Home e sezioni) e una "scheda" 4:5
    (card dei paesi e miniatura della pagina Crediti foto);
  - salva AVIF + WebP + JPEG progressivo, senza mai ingrandire la sorgente;
  - scrive nei metadati EXIF titolo, autore e licenza;
  - genera dati/foto.json, letto dalla pagina nascosta "Crediti foto".

Le foto servono l'app: niente crediti sopra le immagini, tutto nella pagina Crediti foto.
Nessun hotlinking: la pagina usa solo i file locali in foto/.
"""
import json
import sys
from pathlib import Path

from PIL import Image, ImageOps

CARTELLA = Path(__file__).resolve().parent.parent
USCITA = CARTELLA / "foto"
DATI = CARTELLA / "dati"
CC_BY_SA_4 = ("CC BY-SA 4.0", "https://creativecommons.org/licenses/by-sa/4.0/deed.it")
CC_BY_SA_3 = ("CC BY-SA 3.0", "https://creativecommons.org/licenses/by-sa/3.0/deed.it")

# Varianti: rapporto larghezza/altezza e larghezze in px (iPhone 1x/2x/3x).
VARIANTI = {
    "testata": {"rapporto": 3 / 2, "larghezze": [640, 960, 1280]},
    "scheda": {"rapporto": 4 / 5, "larghezze": [240, 360]},
}

# Per ogni variante: centro del ritaglio (frazioni della sorgente) e ampiezza rispetto
# al ritaglio più grande possibile con quel rapporto (1 = il più grande).
FOTO = {
    "avezzano-piazza": {
        "paese": "Avezzano",
        "luogo": "Piazza Risorgimento e Cattedrale dei Santi Bartolomeo e Giovanni, Avezzano",
        "titolo": "Cattedrale Avezzano",
        "autore": "Valemdc77",
        "data": "2016-05-06",
        "licenza": CC_BY_SA_4,
        "pagina": "https://commons.wikimedia.org/wiki/File:Cattedrale_Avezzano.jpg",
        "originale": {"larghezza": 4896, "altezza": 3192, "sha1": "aec4754daabb4162584d5e27ee0a790c47a12b7e"},
        "file_locale": "Cattedrale_Avezzano-3840.jpg",
        "sorgente_scaricata": "miniatura ufficiale 3840x2504 (thumb.wikimedia.org)",
        "ritagli": {"testata": (0.5, 0.479, 0.378), "scheda": (0.5, 0.48, 0.46)},
        "nota_ritaglio": "i ritagli escludono le giostre e il chiosco con manifesti ai lati della piazza",
    },
    "marsica-aerea": {
        "paese": None,
        "luogo": "Avezzano, la piana del Fucino e il Santuario della Madonna di Pietraquaria visti dall'aereo",
        "titolo": "Avezzano e la Madonna di Pietraquaria foto aerea 6 maggio 2014",
        "autore": "Giulio Bertolaccini",
        "data": "2014-05-06",
        "licenza": CC_BY_SA_4,
        "pagina": "https://commons.wikimedia.org/wiki/File:Avezzano_e_la_Madonna_di_Pietraquaria_foto_aerea_6_maggio_2014.JPG",
        "originale": {"larghezza": 1600, "altezza": 1067, "sha1": "1b861827680b2a0fdb99d7cfde1cb628c719ac61"},
        "file_locale": "Avezzano_e_la_Madonna_di_Pietraquaria_foto_aerea_6_maggio_2014-1280.jpg",
        "sorgente_scaricata": "miniatura ufficiale 1280x854 (thumb.wikimedia.org); originale non scaricato per limite 429",
        "ritagli": {"testata": (0.5, 0.5, 1.0), "scheda": (0.36, 0.5, 1.0)},
        "nota_ritaglio": "usata per la vista \u201cTutta la Marsica\u201d",
    },
    "tagliacozzo": {
        "paese": "Tagliacozzo",
        "luogo": "Tagliacozzo vista dalla valle",
        "titolo": "View Tagliacozzo",
        "autore": "Marica Massaro",
        "data": "2018-04-22",
        "licenza": CC_BY_SA_4,
        "pagina": "https://commons.wikimedia.org/wiki/File:View_Tagliacozzo.jpg",
        "originale": {"larghezza": 3648, "altezza": 2736, "sha1": "b073fe42777c77b78acab6c6d4b9bfa837ef89c9"},
        "file_locale": "tagliacozzo-3840.jpg",
        "sorgente_scaricata": "miniatura ufficiale 3840x2880 ricampionata dal server da un originale 3648x2736: la risoluzione utile è quella dell'originale",
        "ritagli": {"testata": (0.5, 0.55, 0.8), "scheda": (0.58, 0.55, 0.62)},
        "nota_ritaglio": "ritagli centrati sul paese, senza la parte alta delle montagne",
    },
    "celano": {
        "paese": "Celano",
        "luogo": "Castello Piccolomini, Celano",
        "titolo": "Celano - Castello Piccolomini",
        "autore": "Sdijuno",
        "data": "2023-09-18",
        "licenza": CC_BY_SA_4,
        "pagina": "https://commons.wikimedia.org/wiki/File:Celano_-_Castello_Piccolomini.jpg",
        "originale": {"larghezza": 1600, "altezza": 900, "sha1": "d0b6973e68db6fd21570d932fca1d9e353a99953"},
        "file_locale": "celano-1280.jpg",
        "sorgente_scaricata": "miniatura ufficiale 1280x720 (thumb.wikimedia.org); originale non scaricato per limite 429",
        "ritagli": {"testata": (0.45, 0.5, 1.0), "scheda": (0.42, 0.5, 1.0)},
        "nota_ritaglio": "ritagli centrati sul castello",
    },
    "luco-dei-marsi": {
        "paese": "Luco dei Marsi",
        "luogo": "Chiesa di San Giovanni Battista, Luco dei Marsi",
        "titolo": "Luco dei Marsi Chiesa San Giovanni Battista 1",
        "autore": "Claudio Parente",
        "data": "2013-05-13",
        "licenza": CC_BY_SA_4,
        "pagina": "https://commons.wikimedia.org/wiki/File:Luco_dei_Marsi_Chiesa_San_Giovanni_Battista_1.jpg",
        "originale": {"larghezza": 1000, "altezza": 664, "sha1": "fd048a1255d61d5d1323406fd6991fefc08878c5"},
        "file_locale": "Luco_dei_Marsi_Chiesa_San_Giovanni_Battista_1-960.jpg",
        "sorgente_scaricata": "miniatura ufficiale 960x637 (thumb.wikimedia.org); originale 1000x664 non scaricato per limite 429",
        "ritagli": {"testata": (0.5, 0.5, 1.0), "scheda": (0.5, 0.5, 1.0)},
        "nota_ritaglio": "è la stessa foto già presente nel repository (assets/towns/luco-san-giovanni.webp), finora senza crediti: verificata pixel per pixel con la miniatura Commons",
    },
    "carsoli": {
        "paese": "Carsoli",
        "luogo": "Carsoli e il castello visti dall'autostrada A24",
        "titolo": "Italien vicino Autostrada 24 04 (RaBoe)",
        "autore": "Ra Boe",
        "data": "2008",
        "licenza": CC_BY_SA_3,
        "pagina": "https://commons.wikimedia.org/wiki/File:Italien_vicino_Autostrada_24_04_(RaBoe).jpg",
        "originale": {"larghezza": 1000, "altezza": 698, "sha1": "2ca2e4ddf86206a4e4d68cb35d0fec410d49bd83"},
        "file_locale": "Italien_vicino_Autostrada_24_04_(RaBoe)-960.jpg",
        "sorgente_scaricata": "miniatura ufficiale 960x670 (thumb.wikimedia.org); originale 1000x698 non scaricato per limite 429",
        "ritagli": {"testata": (0.5, 0.5, 1.0), "scheda": (0.58, 0.5, 1.0)},
        "nota_ritaglio": "è la stessa foto già presente nel repository (assets/towns/carsoli.webp), finora senza crediti: verificata pixel per pixel con la miniatura Commons",
    },
}

QUALITA = {"avif": 52, "webp": 74, "jpg": 74}


def riquadro(L, A, rapporto, cx, cy, ampiezza):
    """Ritaglio con il rapporto dato, centrato in (cx, cy), tenuto dentro l'immagine."""
    if L / A > rapporto:
        a = A * ampiezza
        l = a * rapporto
    else:
        l = L * ampiezza
        a = l / rapporto
    x0 = min(max(cx * L - l / 2, 0), L - l)
    y0 = min(max(cy * A - a / 2, 0), A - a)
    return round(x0), round(y0), round(x0 + l), round(y0 + a)


def exif_attribuzione(info):
    exif = Image.Exif()
    licenza, url = info["licenza"]
    exif[0x010E] = f"{info['titolo']}. Adattamento per l'anteprima MyAvezzano v3. Fonte: {info['pagina']}"
    exif[0x013B] = info["autore"]
    exif[0x8298] = f"{info['autore']}, {licenza} ({url})"
    return exif.tobytes()


def main(cartella_sorgenti):
    sorgenti = Path(cartella_sorgenti)
    USCITA.mkdir(exist_ok=True)
    DATI.mkdir(exist_ok=True)
    foto = []
    for nome, info in FOTO.items():
        immagine = ImageOps.exif_transpose(Image.open(sorgenti / info["file_locale"])).convert("RGB")
        L, A = immagine.size
        exif = exif_attribuzione(info)
        varianti = {}
        descrizione_ritagli = []
        for variante, regole in VARIANTI.items():
            cx, cy, ampiezza = info["ritagli"][variante]
            box = riquadro(L, A, regole["rapporto"], cx, cy, min(ampiezza, 1.0))
            pezzo = immagine.crop(box)
            descrizione_ritagli.append(f"{variante} {pezzo.width}x{pezzo.height}")
            file_scritti = []
            for larghezza in regole["larghezze"]:
                larghezza = min(larghezza, pezzo.width)  # mai ingrandire
                altezza = round(pezzo.height * larghezza / pezzo.width)
                if any(f["larghezza"] == larghezza for f in file_scritti):
                    continue
                ridotta = pezzo.resize((larghezza, altezza), Image.Resampling.LANCZOS)
                base = USCITA / f"{nome}-{variante}-{larghezza}"
                ridotta.save(f"{base}.avif", "AVIF", quality=QUALITA["avif"], speed=4, exif=exif)
                ridotta.save(f"{base}.webp", "WEBP", quality=QUALITA["webp"], method=6, exif=exif)
                ridotta.save(f"{base}.jpg", "JPEG", quality=QUALITA["jpg"], optimize=True, progressive=True, exif=exif)
                pesi = {ext: Path(f"{base}.{ext}").stat().st_size for ext in ("avif", "webp", "jpg")}
                file_scritti.append({"larghezza": larghezza, "altezza": altezza, "byte": pesi})
                print(f"{nome}-{variante}-{larghezza}: {larghezza}x{altezza}  " + "  ".join(f"{k} {v // 1024} KB" for k, v in pesi.items()))
            varianti[variante] = {"ritaglio_px": [pezzo.width, pezzo.height], "file": file_scritti}
        licenza, url = info["licenza"]
        modifiche = (
            f"Ritaglio 3:2 per le intestazioni e 4:5 per le schede ({', '.join(descrizione_ritagli)} px dalla sorgente {L}x{A}); "
            f"ridimensionamento a {', '.join(str(f['larghezza']) for f in varianti['testata']['file'])} e "
            f"{', '.join(str(f['larghezza']) for f in varianti['scheda']['file'])} px; "
            "compressione AVIF, WebP e JPEG; attribuzione scritta nei metadati EXIF"
        )
        if info.get("nota_ritaglio"):
            modifiche += f"; {info['nota_ritaglio']}"
        foto.append({
            "id": nome,
            "paese": info["paese"],
            "luogo": info["luogo"],
            "titolo": info["titolo"],
            "autore": info["autore"],
            "data_scatto": info["data"],
            "licenza": licenza,
            "licenza_url": url,
            "pagina": info["pagina"],
            "originale": info["originale"],
            "sorgente_scaricata": info["sorgente_scaricata"],
            "sorgente_px": [L, A],
            "modifiche": modifiche + ".",
            "varianti": varianti,
        })
    documento = {
        "nota": "Generato da tools/prepara-foto.py. Fotografie reali da Wikimedia Commons, copie locali (nessun hotlinking). Nessuna immagine generata con IA.",
        "foto": foto,
    }
    (DATI / "foto.json").write_text(json.dumps(documento, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])
