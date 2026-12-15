# Darts-Scoring mit dem Handy

Läuft komplett im Handybrowser (nichts wird hochgeladen, kein Konto, kostenlos).
Die Kamera erkennt, wo ein Pfeil steckt, und rechnet die Punkte aus (X01, Double-Out optional).

## Benutzen
1. Handy so aufstellen, dass die **ganze Scheibe** im Bild ist, möglichst fest (Stativ, Ständer).
   Schräg von der Seite oder von unten ist besser als von vorn, damit der Werfer nicht im Bild steht.
2. **Kamera einmessen**: 4 Drahtkreuzungen am äußeren Doppelring antippen
   (20|1 oben, 6|10 rechts, 3|19 unten, 11|14 links). Das Raster muss danach auf der Scheibe liegen.
   Die Kalibrierung wird gespeichert, solange die Kamera nicht bewegt wird.
3. Werfen. Nach jedem Pfeil wartet die App kurz auf ein ruhiges Bild und trägt den Wurf ein.
   Falsch erkannt? Auf den Wurf tippen und korrigieren. Verpasst? „+ Wurf“.
4. Nach 3 Pfeilen: Pfeile ziehen, dann **Weiter**.

## Grenzen
- Eine Kamera sieht nicht immer die Spitze genau. Bei Grenzwürfen kann es daneben liegen – daher die Korrektur per Tippen.
- Gutes, gleichmäßiges Licht hilft. Schatten und Flackern stören (Empfindlichkeit unter „Erkennung“).
- Kamerazugriff geht nur über https (oder localhost).

## Technik
`core.js` (Geometrie, Wertung, Spiellogik, Pfeilerkennung per Bilddifferenz), `app.js` (Oberfläche).
Tests: `node dart/test/core.test.js`.
