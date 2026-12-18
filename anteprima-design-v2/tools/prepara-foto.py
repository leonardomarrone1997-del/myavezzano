#!/usr/bin/env python3
"""Prepara le foto dell'anteprima v2 ("Un volo sulla Marsica").

Uso:
    python3 anteprima-design-v2/tools/prepara-foto.py CARTELLA_SORGENTI

CARTELLA_SORGENTI contiene i file scaricati da Wikimedia Commons tramite la
`thumburl` dell'API ufficiale (nomi in FOTO[...]["file_locale"]). Lo script:
  - ritaglia ogni foto per iPhone (verticale 0,4615 = 390x844 pt, oppure
    quadrato/4:3 dove la sorgente non regge un ritaglio verticale) e per desktop;
  - salva AVIF + WebP + JPEG progressivo (fallback per Safari vecchi) alle
    larghezze pensate per iPhone a 2x/3x, senza mai ingrandire la sorgente;
  - scrive nei metadati EXIF titolo, autore e licenza;
  - aggiorna foto/fonti.json con licenza, link, sha1 e risoluzione effettiva.

Nessun hotlinking: la pagina usa solo i file locali in foto/.
"""
import json
import sys
from pathlib import Path

from PIL import Image, ImageOps

CARTELLA = Path(__file__).resolve().parent.parent
USCITA = CARTELLA / "foto"
CC_BY_SA_4 = ("CC BY-SA 4.0", "https://creativecommons.org/licenses/by-sa/4.0/")

FOTO = {
    "marsica-aerea": {
        "titolo": "Avezzano e la Madonna di Pietraquaria foto aerea 6 maggio 2014",
        "autore": "Giulio Bertolaccini",
        "data": "2014-05-06",
        "licenza": CC_BY_SA_4,
        "pagina": "https://commons.wikimedia.org/wiki/File:Avezzano_e_la_Madonna_di_Pietraquaria_foto_aerea_6_maggio_2014.JPG",
        "originale": {"larghezza": 1600, "altezza": 1067, "sha1": "1b861827680b2a0fdb99d7cfde1cb628c719ac61"},
        "file_locale": "Avezzano_e_la_Madonna_di_Pietraquaria_foto_aerea_6_maggio_2014-1280.jpg",
        "sorgente_scaricata": "miniatura ufficiale 1280x854 (thumb.wikimedia.org); originale non scaricato per limite 429",
        "ritagli": {"1x1": {"box": (0.03, 0.0, 0.6972, 1.0), "larghezze": [640, 854]}},
    },
    "avezzano-aerea": {
        "titolo": "Avezzano foto aerea 6 maggio 2014",
        "autore": "Giulio Bertolaccini",
        "data": "2014-05-06",
        "licenza": CC_BY_SA_4,
        "pagina": "https://commons.wikimedia.org/wiki/File:Avezzano_foto_aerea_6_maggio_2014.JPG",
        "originale": {"larghezza": 1600, "altezza": 1067, "sha1": "6ddee6e888d355c0e9bb104c1315f648f1e8d584"},
        "file_locale": "Avezzano_foto_aerea_6_maggio_2014-1280.jpg",
        "sorgente_scaricata": "miniatura ufficiale 1280x854 (thumb.wikimedia.org); originale non scaricato per limite 429",
        "ritagli": {"1x1": {"box": (0.1664, 0.0, 0.8336, 1.0), "larghezze": [640, 854]}},
    },
    "piazza-cattedrale": {
        "titolo": "Cattedrale Avezzano",
        "autore": "Valemdc77",
        "data": "2016-05-06",
        "licenza": CC_BY_SA_4,
        "pagina": "https://commons.wikimedia.org/wiki/File:Cattedrale_Avezzano.jpg",
        "originale": {"larghezza": 4896, "altezza": 3192, "sha1": "aec4754daabb4162584d5e27ee0a790c47a12b7e"},
        "file_locale": "Cattedrale_Avezzano-3840.jpg",
        "sorgente_scaricata": "miniatura ufficiale 3840x2504 (thumb.wikimedia.org)",
        # Verticale: solo cattedrale, cielo e pavimentazione. Esclusi ai lati le
        # giostre colorate e il chiosco con manifesti pubblicitari.
        "ritagli": {
            "verticale": {"box": (0.3286, 0.0, 0.6297, 1.0), "larghezze": [640, 828, 1156]},
            "4x5": {"box": (0.3047, 0.2013, 0.7214, 1.0), "larghezze": [1080, 1600]},
        },
    },
    "tagliacozzo": {
        "titolo": "View Tagliacozzo",
        "autore": "Marica Massaro",
        "data": "2018-04-22",
        "licenza": CC_BY_SA_4,
        "pagina": "https://commons.wikimedia.org/wiki/File:View_Tagliacozzo.jpg",
        "originale": {"larghezza": 3648, "altezza": 2736, "sha1": "b073fe42777c77b78acab6c6d4b9bfa837ef89c9"},
        "file_locale": "tagliacozzo-3840.jpg",
        "sorgente_scaricata": "miniatura ufficiale 3840x2880 (thumb.wikimedia.org), ricampionata dal server da un originale 3648x2736: la risoluzione utile è quella dell'originale",
        "ritagli": {
            "verticale": {"box": (0.397, 0.0, 0.743, 1.0), "larghezze": [640, 828, 1170]},
            "4x5": {"box": (0.26, 0.0, 0.86, 1.0), "larghezze": [1080, 1600]},
        },
    },
    "celano": {
        "titolo": "Celano - Castello Piccolomini",
        "autore": "Sdijuno",
        "data": "2023-09-18",
        "licenza": CC_BY_SA_4,
        "pagina": "https://commons.wikimedia.org/wiki/File:Celano_-_Castello_Piccolomini.jpg",
        "originale": {"larghezza": 1600, "altezza": 900, "sha1": "d0b6973e68db6fd21570d932fca1d9e353a99953"},
        "file_locale": "celano-1280.jpg",
        "sorgente_scaricata": "miniatura ufficiale 1280x720 (thumb.wikimedia.org); originale non scaricato per limite 429",
        "ritagli": {"4x3": {"box": (0.109375, 0.0, 0.859375, 1.0), "larghezze": [640, 960]}},
    },
}

QUALITA = {"avif": 52, "webp": 74, "jpg": 74}


def exif_attribuzione(info):
    exif = Image.Exif()
    licenza, url = info["licenza"]
    exif[0x010E] = f"{info['titolo']}. Adattamento per l'anteprima MyAvezzano. Fonte: {info['pagina']}"
    exif[0x013B] = info["autore"]
    exif[0x8298] = f"{info['autore']}, {licenza} ({url})"
    return exif.tobytes()


def main(cartella_sorgenti):
    sorgenti = Path(cartella_sorgenti)
    USCITA.mkdir(exist_ok=True)
    fonti = {}
    for nome, info in FOTO.items():
        immagine = ImageOps.exif_transpose(Image.open(sorgenti / info["file_locale"])).convert("RGB")
        L, A = immagine.size
        exif = exif_attribuzione(info)
        file_scritti = {}
        for variante, ritaglio in info["ritagli"].items():
            x0, y0, x1, y1 = ritaglio["box"]
            pezzo = immagine.crop((round(x0 * L), round(y0 * A), round(x1 * L), round(y1 * A)))
            file_scritti[variante] = {"ritaglio_px": list(pezzo.size), "file": []}
            for larghezza in ritaglio["larghezze"]:
                larghezza = min(larghezza, pezzo.width)  # mai ingrandire
                altezza = round(pezzo.height * larghezza / pezzo.width)
                ridotta = pezzo.resize((larghezza, altezza), Image.Resampling.LANCZOS)
                base = USCITA / f"{nome}-{variante}-{larghezza}"
                ridotta.save(f"{base}.avif", "AVIF", quality=QUALITA["avif"], speed=4, exif=exif)
                ridotta.save(f"{base}.webp", "WEBP", quality=QUALITA["webp"], method=6, exif=exif)
                ridotta.save(f"{base}.jpg", "JPEG", quality=QUALITA["jpg"], optimize=True, progressive=True, exif=exif)
                pesi = {ext: Path(f"{base}.{ext}").stat().st_size for ext in ("avif", "webp", "jpg")}
                file_scritti[variante]["file"].append({"larghezza": larghezza, "altezza": altezza, "byte": pesi})
                print(f"{nome}-{variante}-{larghezza}: {larghezza}x{altezza}  " + "  ".join(f"{k} {v // 1024} KB" for k, v in pesi.items()))
        licenza, url = info["licenza"]
        fonti[nome] = {
            "titolo": info["titolo"], "autore": info["autore"], "data_scatto": info["data"],
            "licenza": licenza, "licenza_url": url, "pagina": info["pagina"],
            "originale": info["originale"], "sorgente_scaricata": info["sorgente_scaricata"],
            "sorgente_px": [L, A],
            "modifiche": "ritaglio, ridimensionamento, conversione AVIF/WebP/JPEG, metadati di attribuzione",
            "varianti": file_scritti,
        }
    (USCITA / "fonti.json").write_text(json.dumps(fonti, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])
