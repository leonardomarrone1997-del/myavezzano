#!/usr/bin/env python3
"""Genera le icone della PWA d'anteprima: gli anelli della fontana su inchiostro.

Uso: python3 anteprima-design-v2/tools/crea-icone.py

- icona-192.png / icona-512.png       purpose "any" (anelli ampi)
- icona-maskable-192/512.png           purpose "maskable": tutto il disegno sta nel
                                        cerchio di sicurezza (raggio 40% del lato)
- apple-touch-icon.png (180x180)        opaca, iOS arrotonda da solo gli angoli
"""
from pathlib import Path

from PIL import Image, ImageDraw

CARTELLA = Path(__file__).resolve().parent.parent / "icone"
INCHIOSTRO = (28, 34, 38)
ACQUA = (44, 94, 104)
OCRA = (200, 155, 90)
PIETRA = (244, 241, 234)
TERRACOTTA = (184, 74, 43)
SUPER = 4  # sovracampionamento per bordi morbidi


def disegna(lato, scala_disegno):
    """scala_disegno: frazione del lato occupata dall'anello più esterno (diametro)."""
    L = lato * SUPER
    img = Image.new("RGB", (L, L), INCHIOSTRO)
    d = ImageDraw.Draw(img)
    c = L / 2
    R = L * scala_disegno / 2
    spessore = max(2, round(R * 0.085))
    anelli = [(1.0, PIETRA), (0.74, OCRA), (0.5, ACQUA)]
    for frazione, colore in anelli:
        r = R * frazione
        d.ellipse((c - r, c - r, c + r, c + r), outline=colore, width=spessore)
    r = R * 0.2
    d.ellipse((c - r, c - r, c + r, c + r), fill=TERRACOTTA)
    return img.resize((lato, lato), Image.Resampling.LANCZOS)


def main():
    CARTELLA.mkdir(exist_ok=True)
    for lato in (192, 512):
        disegna(lato, 0.78).save(CARTELLA / f"icona-{lato}.png", optimize=True)
        # zona sicura maskable: cerchio di diametro 80% -> disegno al 72% con margine
        disegna(lato, 0.62).save(CARTELLA / f"icona-maskable-{lato}.png", optimize=True)
    disegna(180, 0.72).save(CARTELLA / "apple-touch-icon.png", optimize=True)
    print("icone scritte in", CARTELLA)


if __name__ == "__main__":
    main()
