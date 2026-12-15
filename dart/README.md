# Darts-Scoring mit dem Handy

Läuft komplett im Handybrowser (nichts wird hochgeladen, kein Konto, kostenlos).
Die Kamera erkennt, wo ein Pfeil steckt, und rechnet die Punkte aus (X01, Double-Out optional).

## Benutzen (Kurzfassung)
1. Handy so aufstellen, dass die **ganze Scheibe** im Bild ist, möglichst fest (Stativ, Ständer).
   Schräg von der Seite oder von unten ist besser als von vorn, damit der Werfer nicht im Bild steht.
2. **Kamera einmessen**: Die App sucht die Scheibe automatisch (rote/grüne Ringe, die 20 sollte oben im Bild sein).
   Das grüne Raster muss danach auf der Scheibe liegen, sonst „↻ Drehen“ oder die Punkte verschieben.
   Klappt die Suche nicht (z. B. wenig Licht, ungewöhnliche Farben): die 4 Drahtkreuzungen am äußeren
   Doppelring antippen (20|1 oben, 6|10 rechts, 3|19 unten, 11|14 links).
   Die Kalibrierung wird gespeichert, solange die Kamera nicht bewegt wird.
3. Werfen. Nach jedem Pfeil wartet die App kurz auf ein ruhiges Bild und trägt den Wurf ein.
   Falsch erkannt? Auf den Wurf tippen und korrigieren. Verpasst? „+ Wurf“.
4. Nach 3 Pfeilen: Pfeile ziehen, dann **Weiter**.

## Zoom
Unter dem Kamerabild gibt es eine Zoom-Leiste (Regler, − und +), sofern das Handy den Kamera-Zoom über den Browser anbietet.
Nach dem Zoomen misst sich die Scheibe automatisch neu ein, weil sich der Bildausschnitt ändert.
Ohne Zoom-Unterstützung erscheint die Leiste nicht – dann das Handy näher an die Scheibe stellen.

## Grenzen
- Eine Kamera sieht nicht immer die Spitze genau. Bei Grenzwürfen kann es daneben liegen – daher die Korrektur per Tippen.
- Gutes, gleichmäßiges Licht hilft. Schatten und Flackern stören (Empfindlichkeit unter „Erkennung“).
- Kamerazugriff geht nur über https (oder localhost).

## Technik
`core.js` (Geometrie, Wertung, Spiellogik, Pfeilerkennung per Bilddifferenz), `app.js` (Oberfläche).
Tests: `node dart/test/core.test.js` und `node dart/test/board.test.js` (gerenderte Scheiben mit Perspektive).
