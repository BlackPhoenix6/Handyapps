# Darts-Scoring mit dem Handy

Läuft komplett im Handybrowser (ohne Konto nutzbar, kostenlos, hochgeladen wird nur, was du selbst einschaltest).
Die Kamera erkennt, wo ein Pfeil steckt, und rechnet die Punkte aus (X01, Double-Out optional).

## Benutzen (Kurzfassung)
1. Handy so aufstellen, dass die **ganze Scheibe** im Bild ist, möglichst fest (Stativ, Ständer).
   Stell es **schräg zur Seite oder nach unten**, etwa 30 bis 40°. Von vorn verdeckt der Flight oft die Spitze,
   und die Erkennung trifft deutlich schlechter. Die App weist beim Einmessen darauf hin.
2. **Kamera einmessen**: Die App sucht die Scheibe automatisch (rote/grüne Ringe, die 20 sollte oben im Bild sein).
   Das lila Raster muss danach auf der Scheibe liegen, sonst „↻ Drehen“ oder die Punkte verschieben.
   Klappt die Suche nicht (z. B. wenig Licht, ungewöhnliche Farben): die 4 Drahtkreuzungen am äußeren
   Doppelring antippen (20|1 oben, 6|10 rechts, 3|19 unten, 11|14 links).
   Die Kalibrierung wird gespeichert, solange die Kamera nicht bewegt wird.
3. Werfen. Nach jedem Pfeil wartet die App kurz auf ein ruhiges Bild und trägt den Wurf ein.
   Falsch erkannt? Auf den Wurf tippen und korrigieren. Verpasst? „+ Wurf“.
4. Nach 3 Pfeilen: Pfeile ziehen. Die App merkt, dass die Scheibe leer ist, und der nächste Spieler ist dran. **Weiter** geht auch von Hand.

## Spielbildschirm
Oben steht je Spieler Name, Punkte dieser Aufnahme und Rest, darunter die drei Würfe zum Korrigieren. Unten zeigt ein kleines Kamerabild die Scheibe mit den erkannten Treffern. Tippe darauf, um die Kamera groß zu sehen.

## Wie Pfeile erkannt werden
Die App vergleicht das Bild vor und nach dem Wurf in Farbe. Stellen, die nur dunkler oder heller geworden sind, gelten als Schatten. Aus der Einmessung weiß sie, wie ein Pfeil im Raum steht, und sucht die Lage, die am besten zu Spitze, Schaft und Flight passt. Passt nichts gut genug, trägt sie keinen Wurf ein und bittet um Eingabe. `test/detect.test.js` prüft das an gerenderten Szenen mit Schatten, Wackeln und Lichtwechsel.

Die Gewichte der einzelnen Merkmale (`WEIGHTS` in `core.js`) sind an gerenderten Szenen gelernt und an anderen geprüft. Vor dem ersten Wurf richtet `fineBoard` das Raster an den Ringkanten im hochaufgelösten Bild aus. Liegen zwei Felder fast gleichauf, bietet das Kamerafenster das zweite zum Antippen an („Unsicher. War es …?“).

## Single-Out für einzelne Spieler
Ist Double-Out an, steht darunter für jeden ausgewählten Spieler ein Schalter. Eingeschaltet darf er mit jedem Feld beenden. Die Wahl bleibt gespeichert; Birgit und Renate sind vorbelegt. Ihre Würfe zählen dann nicht in die Doppelquote.

## Kommentare
Die App sagt und zeigt Sprüche zu guten, schlechten, mittleren und kuriosen Aufnahmen, dazu bei Führungswechsel, Serien, Comebacks und wenn das Finish in Reichweite kommt. Spieler unter „Mehr Kommentare für“ bekommen mehr und persönlichere (Birgit und Renate sind vorbelegt). Die Sprüche stehen in `extras.js` unter `TALK`. Gesprochen werden sie von Aufnahmen in `voice/` (KI-Stimme, erzeugt mit elevenlabs.io im Gratis-Tarif: nur nichtkommerziell und mit Nennung von elevenlabs.io). `clips.bin` enthält alle MP3s hintereinander, `clips.json` Position und Länge je Text. Kommentare zu Birgit spricht eine eigene, tiefe Frauenstimme (Schlüssel mit `b:`). Texte ohne Aufnahme, zum Beispiel andere Namen, spricht die Gerätestimme. Unter „Stimme“ lässt sich ganz auf eine Gerätestimme umstellen.

## Per Sprache korrigieren (Test)
Eingeschaltet hört die App nach jedem Wurf kurz zu. „Falsch, Triple 20“ ersetzt den letzten Wurf, „Falsch, zweiter, Doppel 16“ den zweiten, „Falsch, daneben“ zählt 0, „Falsch, kein Wurf“ löscht ihn. „Zusatz 20“ oder „Zusatz, Triple 5“ trägt einen Wurf nach, den die Kamera übersehen hat. „Rescan“ sucht die Scheibe noch einmal ab. Ohne eines dieser Wörter, „nein“ oder „Korrektur“ passiert nichts. Der Browser schickt den Ton zur Erkennung meist an seinen Anbieter (Chrome: Google).

## Fehlerprotokoll
Jeder Wurf der Kamera wird mit den Messwerten der Erkennung notiert. Bei Korrekturen kommen die Bilder der Scheibe vor und nach dem Wurf dazu (höchstens 500 Fälle), zum Vergleich je Runde auch zu einem unkorrigierten Wurf (höchstens 700, mit „Trainingsbilder“ von jedem Wurf). Ein Fall braucht rund 500 KB, zusammen also bis zu 400 MB. Stärker komprimiert (WebP 0,85) sank die Trefferzahl im Test von 44 auf 41 von 54. Ist der Speicher voll, fallen die ältesten Bilder weg. Alles liegt in der IndexedDB des Browsers, bis man es unter Statistik → Mehr → „Protokoll speichern“ als Datei sichert. `node tools/replay.js <Datei>` spielt die Fälle mit der aktuellen Erkennung nach.


Unter Statistik, Mehr lassen sich die **Pfeilspitzen bestätigen**. Jede Antwort ist ein eigener Eintrag `{kind:'tip', of:<id>, tip:[x,y]}` in Bildpunkten von `img.cur`, `none:1` heißt „kein neuer Pfeil“. Das Licht an der Scheibe steht als `lamp` am Wurf (`1`, `2` oder `tag`). Damit entstehen die Trainingsdaten für ein neuronales Netz.

## Automatisch weiter
- Die App merkt sich zu Beginn jeder Runde die leere Scheibe. Greift eine Hand hin und ist die Scheibe danach wieder leer, wechselt sie zum nächsten Spieler.
- Eine Hand oder ein Schatten allein genügt nicht, und solange noch Pfeile stecken, wartet sie.
- Wurden weniger als 3 Würfe erkannt, steht das nach dem Wechsel oben. **Zurück** holt die Runde zum Nachtragen zurück.
- Nach einem Sieg wechselt sie nicht von selbst.
- Abschalten: Einstellungen → Kamera und Erkennung, „Automatisch weiter“.

## Checkout-Hilfe
Ab 170 Rest zeigt die App unter der Restzahl einen Weg zum Finish, passend zu den Darts, die in der Runde noch übrig sind, zum Beispiel „Finish T20 T20 Bull“ oder „Finish T19 D12“. Bevorzugt werden kurze Wege, T20 und T19 zum Aufbauen und gut teilbare Doppel wie D16 und D20. Bei Restzahlen ohne möglichen Weg (etwa 169 oder 159) erscheint kein Vorschlag.

## Statistik im Überblick
Der Spieler „Ich“ steht in der Statistik immer zuerst und ist beim Öffnen vorgewählt. Voreingestellt ist Arthur. Ändern kannst du das unter Einstellungen → Spieler mit „Ich“. Oben wählst du den Spieler und den Zeitraum (Alle, 30 Tage, 7 Tage, Heute). Darunter gibt es sechs Reiter, die Leiste bleibt beim Scrollen stehen:
- **Überblick:** Ø 3-Dart, Form der letzten 5 Spiele, Siege, höchste Aufnahme, 180er, Finish, Doppel- und Triple-Quote, überworfene Aufnahmen.
- **Verlauf:** Ø pro Spiel und Doppelquote pro Spiel als Linie, dazu wie oft du in welcher Punktegruppe pro Aufnahme gelandet bist.
- **Treffer:** Verteilung Single/Double/Triple, Treffer je Feld (1 bis 20 und Bull), Doppelquote je Feld, Punkte pro 1./2./3. Pfeil, meistgetroffene Felder.
- **Heatmap:** eine Dartscheibe nach echten Maßen (Felder, Ringe, Drahtspinne, Zahlenring) mit der genauen Position jedes erkannten Darts. Die Punkte sind nach 1., 2. und 3. Pfeil gefärbt. Tippe auf einen Punkt für Feld, Punkte und Zeit. Darstellung: Punkte, Hitze oder beides. Filter: Pfeil, einzelnes Spiel, Ausschnitt (ganze Scheibe, Triple 20, Bull). Schwerpunkt und Streuung lassen sich zuschalten.
- **Vergleich:** Rangliste aller Spieler nach einer wählbaren Kennzahl, darunter eine Tabelle.
- **Mehr:** letzte Spiele mit Löschen, Sicherung, Umbenennen.

Tippe oder fahre auf einen Punkt, eine Säule oder ein Feld, dann erscheint der genaue Wert. Unter jedem Diagramm gibt es „Werte als Tabelle“. Die Diagramme sind reines SVG ohne fremde Bibliothek (`charts.js`).

## Daten aus der alten App
Beim allerersten Start legt die App die 9 Spieler der alten Darts-App an (Zoe, Ilja, Levi, Felix, Birgit, Arthur, Jonah, Sasha, Renate) und hängt ihre Summen an: Spiele, Siege, Legs, Ø, First 9, 60+/100+/140+/180, höchstes Finish, Checkout-, Doppel- und Triple-Quote. Sie sind in Überblick und Vergleich mit den neuen Spielen verrechnet (Zeitraum „Alle“). Anzahl der Darts, Punkte und Finish-Versuche ergeben sich aus den Schnitten und Quoten; First 9 ist mit 9 Darts je Leg genähert.

Einzelne Würfe gibt es aus der alten App nicht. Verlauf, Treffer, Heatmap, Triple-20-Quote und „Überworfen“ zeigen deshalb nur neue Spiele. Die Zahlen stammen aus Screenshots (`legacy-seed.js`).

## Wann wird gespeichert?
Nach jedem Wurf, jeder Korrektur und sofort beim Sieg, im Speicher dieses Browsers. Wurde ein Spiel ohne Sieger beendet, steht es unter „Statistik → Spiele“ als „offen“, dort lässt sich der Sieger nachtragen. Kann die App nicht speichern, zeigt sie im Spiel eine Warnung.

## Custom und Übungsspiele
Neben 301, 501 und 701 öffnet „Custom“ weitere Startzahlen, ein Feld für eine eigene Zahl und Übungsspiele: Bob’s 27, Doppel-Runde, Finish-Leiter, 121 Checkout, Rund um die Uhr, Shanghai, Halbieren, High Score und Cricket. Die Regeln stehen in `modes.js`. Ergebnisse von Übungsspielen erscheinen in der Statistik getrennt und ändern den Schnitt nicht. Als bestes Leg zählen nur Spiele ab 301.

## Spielen ohne Kamera
Das Zahlenfeld bleibt offen: Doppel oder Dreifach antippen, dann die Zahl. Danach springt es auf „Einfach“ zurück. Ab vier Spielern stehen die Wartenden in schmalen Zeilen.

## Keine doppelten Würfe
Nach jedem gezählten Pfeil macht die Erkennung 1,5 Sekunden Pause. Findet sie im selben Bild einen zweiten Pfeil, bietet sie ihn nur zum Antippen an. Im Protokoll vom 1.1.2027 waren solche Funde fast immer Schatten oder Schaft. Liegt ein Fund dort, wo schon ein gezählter Pfeil steckte, und ist die Scheibe leer, wurde er gezogen und zählt nicht.

## Wenig Licht und Empfindlichkeit
Dunkle Bilder hellt die App vor dem Vergleich auf und legt sie genau übereinander, wenn das Handy etwas verrutscht ist. Danach misst sie die Spitze mit einem gelernten Pfeilbild nach (`barrel.js`, siehe `tools/training`). Passt es nicht, etwa bei ganz anderen Pfeilen, gilt das Ergebnis der bisherigen Suche. Die Empfindlichkeit läuft automatisch und lässt sich im Spiel unter dem Kamerafenster umstellen.

## Version
`versions.js` ist der Versionsverlauf unter Einstellungen → Version. Bei jeder Veröffentlichung kommt oben eine Zeile dazu. Die App vergleicht sie mit der Datei auf dem Server und lädt sich auf dem Startbildschirm selbst neu.

## Licht und Hände
Ändert sich auf einem Teil der Scheibe das Licht, passt die App das Vergleichsbild Fläche für Fläche an. Eine Hand erkennt sie daran, dass Drähte und Felder darunter verschwinden. Bleibt etwas länger als vier Sekunden ganz ruhig, geht es mit einem neuen Vergleichsbild weiter.

## Statistik nach Spielmodus
Über „Spielmodus“ zeigt die Statistik nur die angetippten Startzahlen und Übungsspiele, auch mehrere zusammen. Die Summen aus der alten App stecken nur in „Alle“, weil sie keinem Modus zugeordnet sind.

## Weiterspielen
Jeder Wurf sichert den ganzen Spielstand auf dem Gerät. Angefangene Spiele stehen nach „Ende“, Neuladen oder Schließen auf dem Startbildschirm unter „Weiterspielen“, höchstens acht. Sie werden nicht online abgeglichen.

## Wenn das Handy wackelt
Verrutscht die Kamera im Spiel, rechnet die App das letzte Vergleichsbild in die neue Lage um. So geht kein Pfeil verloren, der im selben Moment eingeschlagen ist. Bei unsicheren Funden bietet sie das wahrscheinlichste Feld zum Antippen an. Neu einmessen geht mitten im Spiel, der Stand bleibt.

## Protokoll online teilen
Unter Einstellungen → KI-Training lässt sich das Fehlerprotokoll freiwillig teilen (Anmeldung nötig). Die App lädt es unter einem Zufallscode in die Sammlung `protokolle` hoch und hält es aktuell. Wer den Code kennt, kann es lesen, ändern kann es nur das eigene Konto. Bilder wandern nur im WLAN von selbst hoch, sofern der Browser die Verbindungsart verrät. Fällt ein Bild auf dem Handy weg, verschwindet es auch online. So bleiben höchstens 400 MB vom kostenlosen Firestore-Speicher (1 GiB, geteilt mit dem Tippspiel) belegt. „Teilen beenden“ löscht es online. Abholen: `node tools/fetch-log.js <Code> <Zieldatei.json>`, schon geholte Teile liegen daneben in `<Zieldatei.json>.cache`.

## Online-Speicher (Firebase)
Mit einer Google-Anmeldung gleicht die App Spieler, Spiele und alte Summen mit dem eigenen Konto ab. Der Browser speichert immer zuerst, deshalb läuft alles auch ohne Netz. Abgeglichen wird beim Öffnen, etwa 10 Sekunden nach einer Änderung, beim Wechsel in eine andere App und nach jedem Spiel. Kamerabilder und Protokoll bleiben auf dem Gerät.

Genutzt wird dasselbe Firebase-Projekt wie beim Dart-Tippspiel. Die Daten liegen getrennt, das kostenlose Tageslimit teilen sich beide. `firestore.rules` enthält deshalb die Regeln beider Apps. Wer die Regeln beim Tippspiel ändert, muss sie auch hier ändern, denn in Firebase gilt immer nur ein gemeinsamer Text.

Einrichten im Firebase-Projekt:
1. Authentication: Anbieter Google einschalten.
2. Authentication, Einstellungen, „Autorisierte Domains“: `blackphoenix6.github.io` eintragen.
3. Firestore Database, Regeln: Inhalt von `firestore.rules` veröffentlichen.

Die Werte in `firebase-config.js` sind öffentlich und kein Passwort. Geschützt sind die Daten durch die Anmeldung und `firestore.rules`: Jedes Konto kommt nur an die eigenen Einträge. Abgleich: `cloud.js`, Tests: `test/cloud.test.js`. `vendor/firebase.js` ist das gebündelte Firebase-SDK 13.5.1 (Apache 2.0), Bauanleitung in `tools/firebase-entry.js`.

## Wann ist die App bereit?
Ein Wurf wird ausgewertet, sobald das Bild kurz ruhig ist. Dafür vergleicht die App gemittelte Kacheln (rund 1500 auf der Scheibe) statt einzelner Bildpunkte. Bildrauschen, Belichtungsautomatik und Streifen flackernder Lampen werden herausgerechnet, dauerndes leichtes Zittern gilt als Grundrauschen. „Bewegung…“ erscheint erst, wenn sich länger als etwa eine halbe Sekunde etwas vor der Scheibe bewegt.

## Rescan
Fehlt ein Wurf, sieht „Rescan“ im Kamerafenster die Scheibe noch einmal an und trägt die fehlenden Pfeile nach. Das geht auch, wenn schon alle drei stecken und keiner erkannt wurde. Verglichen wird mit dem letzten Bild der leeren Scheibe; schon gezählte Pfeile werden übersprungen. Die Reihenfolge der nachgetragenen Würfe ist nicht bekannt.

## Legs und Sätze
Auf dem Startbildschirm stellst du Gewinnlegs und Gewinnsätze ein (je 1 bis 9). Der Anwurf wechselt mit jedem Leg und jedem Satz. In der Statistik zählt jedes Leg als ein Spiel.

## KI-Training
Unter „Custom“ gibt es den Modus „KI-Training“ für eine Person. Er sammelt etwa 120 Pfeile in drei Teilen: 10 Runden normal werfen, 10 Runden auf angesagte Ziele werfen, dann 20-mal drei Pfeile an gezeigte Stellen stecken. Im dritten Teil macht die App das Foto von selbst, sobald drei neue Pfeile stecken und die Hand weg ist. Fehlt ihr einer, hilft „Foto machen“. Das Spiel lässt sich unterbrechen und zählt nicht in die Statistik.

Die Spitzen prüfst du danach am PC: dieselbe Seite öffnen, mit demselben Google-Konto anmelden, dann Statistik, Mehr, „Bilder vom Handy prüfen“. Dafür muss am Handy „Protokoll online teilen“ eingeschaltet sein. Die geprüften Spitzen liegen als `t_<Gerät>` neben den Bildern, das Handy übernimmt sie, und `tools/fetch-log.js` holt alles zusammen ab. Einträge aus dem Stecken haben `kind: "steck"` und drei Spitzen in `tips`.

## Kamera bewegt?
Die App vergleicht im Ruhezustand alle paar Sekunden die feine Struktur der Scheibe (Drähte, Zahlen) mit dem Bild vom Spielstart. Helligkeit, Farbstich und Schatten zählen dabei nicht.
- Leicht verrutscht (etwa 2 bis 12 px): Das Raster wird ohne Meldung mitgeschoben.
- Stärker bewegt: Die Scheibe wird über die Ringfarben neu gesucht (im ganzen Bild nur, wenn beim Einmessen die 20 automatisch oben erkannt wurde). Umgezogen wird nur, wenn sie an der neuen Stelle deutlich besser passt.
- Eine Hand oder ein Schatten über der Scheibe löst keine Neu-Einmessung aus.
- Ist die Scheibe gar nicht mehr im Bild (Handy weggedreht), erscheint nach wenigen Sekunden „Die Scheibe ist nicht im Bild“. Sobald die Kamera wieder auf die Scheibe zeigt, verschwindet die Warnung von selbst.

## Spieler & Statistik
- Spieler legst du auf dem Startbildschirm an und tippst sie in Wurfreihenfolge an. Sie bleiben im Browser gespeichert.
- 📊 oben rechts öffnet die Statistik: Spiele/Siege, Ø 3-Dart, First 9, höchste Aufnahme, 180er/140+/100+/60+,
  höchstes Finish, bestes Leg, Doppelquote, Triple-20-Quote, Trefferverteilung, meistgetroffene Felder,
  Verlauf pro Spiel und Spielervergleich.
- **Heatmap**: zeigt, wohin ein Spieler wirft (nur Würfe, die per Kamera erkannt wurden – von Hand eingetippte haben
  keine Position), mit Schwerpunkt und Streuung. Filter: alle Würfe / letzte 10 / letzte 3 Spiele.
- Alles liegt nur im Browser dieses Handys. Unter „Daten“ gibt es **Sichern** (Datei) und **Einspielen**.

## Zoom
Unter dem Kamerabild gibt es eine Zoom-Leiste (Regler, − und +), sofern das Handy den Kamera-Zoom über den Browser anbietet.
Nach dem Zoomen misst sich die Scheibe automatisch neu ein, weil sich der Bildausschnitt ändert.
Ohne Zoom-Unterstützung erscheint die Leiste nicht – dann das Handy näher an die Scheibe stellen.

## Grenzen
- Eine Kamera sieht nicht immer die Spitze genau. Bei Grenzwürfen kann es daneben liegen – daher die Korrektur per Tippen.
- Gutes, gleichmäßiges Licht hilft. Schatten und Flackern stören (Empfindlichkeit unter „Erkennung“).
- Kamerazugriff geht nur über https (oder localhost).

## Technik
`core.js` (Geometrie, Wertung, Spiellogik, Scheiben- und Pfeilerkennung), `stats.js` (Spieler, Speicher, Statistik, Heatmap-Berechnung), `app.js` (Oberfläche).
Tests: `for t in dart/test/*.test.js; do node $t; done` (Logik, gerenderte Scheiben mit Perspektive, Statistik).

## KI-Erkennung
`netz.onnx` ist ein kleines U-Netz aus `tools/training/netz`. `netz-worker.js` rechnet es mit onnxruntime-web (`vendor/ort`, MIT-Lizenz) im Hintergrund auf dem Handy, es werden keine Bilder verschickt. `netz.js` zieht das Kamerabild vor und nach dem Wurf gerade (512 x 512, 440 mm breit) und entscheidet zusammen mit `core.js`:

- Netz ab 50 % sicher, oder ab 10 % und beide finden dieselbe Stelle: Der Wurf zählt dort, wo das Netz die Spitze sieht.
- Sonst fragt die App nach.
- Sieht `core.js` gar keinen Pfeil, muss das Netz 70 % sicher sein.

An 394 geprüften Würfen, die das jeweilige Netz nicht kannte: rund 342 richtig, 17 falsch, 35 nicht gezählt. `core.js` allein: 314, 49, 31. Solange das Netz lädt, es ausfällt oder abgeschaltet ist, entscheidet `core.js` allein. Nach einem neuen Training `netz.onnx` ersetzen. Im Protokoll steht bei jedem Wurf `net` (Sicherheit), `app` (Ergebnis von `core.js`) und `ms` (Rechenzeit).

## Aufbau der Oberfläche
Unten liegt eine feste Leiste (im Querformat oben rechts) mit drei Zielen, im Spiel ist sie ausgeblendet:
- **Spielen:** nur, was man vor jedem Spiel entscheidet, dazu angefangene Spiele.
- **Statistik:** nur Auswertungen und die Liste der Spiele.
- **Einstellungen:** Übersicht mit sechs Unterseiten (`PAGES` in `app.js`), jede Zeile zeigt den aktuellen Stand. Neues kommt in die passende Unterseite, nicht auf die Startseite.

Ansichten stehen im Browserverlauf (`go`, `apply`), deshalb geht die Zurück-Taste eine Ebene zurück.

**Spielverlauf:** Unter Statistik → Spiele ein Spiel antippen zeigt jede Aufnahme mit allen Pfeilen, Punkten und Rest. Eine Aufnahme lässt sich dort einem anderen Spieler zuordnen (`moveTurns` in `stats.js`), auf Wunsch mit allen späteren desselben Spielers. War der letzte Wurf eines gewonnenen Spiels dabei, geht auch der Sieg über.
