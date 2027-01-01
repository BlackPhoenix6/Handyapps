# Pfeilbild nachlernen
`barrel.js` enthält lineare Gewichte, gelernt aus echten Bildern des geteilten Protokolls. Die Bilder selbst liegen nicht im Repo.

- `spitzen.json`: von Hand gemessene Lage der Pfeilspitze im Bild `img.cur`, je Protokoll-Eintrag (Schlüssel = `id`).
- `nb2.py`: lädt entpackte Bilder (`raw3/`, `raw/`: `<nr>c` und `<nr>r` als RGBA, dazu `list.json`) und richtet die Pfeilachse aus.
- `lda.py <Ordner> <Teil> <Teile> 0.03`: lernt und prüft blockweise getrennt. `export.py <Ordner> -1` schreibt die Gewichte aus allen Bildern, `0` bis `5` je eine Fassung ohne einen Block.
- `bj.js <Block> <core.js>`: prüft die App selbst auf den Bildern, die der jeweilige Block nicht kannte.

Stand 31.12.2026, 54 Bilder: richtiges Feld 44 statt 34, Spitze auf 5 Pixel genau 37 statt 26.

Stand 01.01.2027, 136 Bilder (`lda4.py <Ordner> <Block> <Name>` lernt ein gemeinsames Modell und je eines pro Pfeilsorte, `pruefen.js` prüft die App damit auf ungesehenen Bildern). Auf den 82 neuen Bildern, Version 37 gegen 38: richtiges Feld 72 / 76, falsch gezählt 9 / 6, Spitze auf 4 Pixel genau 57 / 67. Auf ein Viertel abgedunkelt: 62 / 64, 16 / 13, 41 / 51. Die Vorausprüfung in `ahead` wurde anhand von Fehlern aus denselben Bildern eingestellt, die Zahlen sind deshalb eher günstig.

## Neuronales Netz (`netz/`)
`lernen.py <Code>` lädt die geprüften Bilder aus dem geteilten Protokoll, zieht sie gerade und lernt ein kleines U-Netz (fünffach geprüft, dann endgültig aus allen Bildern). `app_stand.json` enthält zum Vergleich die Funde der App-Version 44 in mm auf denselben Bildern. `seite.py` und `seite.html` zeigen den Verlauf. Bilder, Ergebnisse und der Code gehören nicht ins Repo.
