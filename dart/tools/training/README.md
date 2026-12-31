# Pfeilbild nachlernen
`barrel.js` enthält lineare Gewichte, gelernt aus echten Bildern des geteilten Protokolls. Die Bilder selbst liegen nicht im Repo.

- `spitzen.json`: von Hand gemessene Lage der Pfeilspitze im Bild `img.cur`, je Protokoll-Eintrag (Schlüssel = `id`).
- `nb2.py`: lädt entpackte Bilder (`raw3/`, `raw/`: `<nr>c` und `<nr>r` als RGBA, dazu `list.json`) und richtet die Pfeilachse aus.
- `lda.py <Ordner> <Teil> <Teile> 0.03`: lernt und prüft blockweise getrennt. `export.py <Ordner> -1` schreibt die Gewichte aus allen Bildern, `0` bis `5` je eine Fassung ohne einen Block.
- `bj.js <Block> <core.js>`: prüft die App selbst auf den Bildern, die der jeweilige Block nicht kannte.

Stand 31.12.2026, 54 Bilder: richtiges Feld 44 statt 34, Spitze auf 5 Pixel genau 37 statt 26.
