# Lampen – alle Lichter mit einem Tipp

Android-App, die alle Lampen gleichzeitig an- und ausschaltet:

| Lampe | Verbindung |
|---|---|
| Yeelight-Birne | WLAN (LAN-Steuerung, Port 55443) |
| Govee-LED-Strip (H6125) | Bluetooth LE |
| Duoco-LED-Strip (BLEDOB-Controller) | Bluetooth LE |

## Bedienung
- **App**: große Knöpfe „Alle AN“ / „Alle AUS“
- **Kachel im Kontrollzentrum**: „Alle Lampen“ (schaltet um)
- **Widget** auf dem Startbildschirm: „An“ / „Aus“
- **Verknüpfungen**: lange auf das App-Icon drücken (auch gespeicherte Szenen)
- **Farbe & Helligkeit**: für alle Lampen zusammen oder einzeln (Farben, Weißtöne, Farbton-Regler)
- **Szenen**: aktuellen Zustand aller Lampen speichern und mit einem Tipp wieder aufrufen

## Installation
1. Unter **Releases → „Lampen-App (neueste Version)“** die Datei `Lampen.apk` auf dem Handy herunterladen.
2. Öffnen und Installation aus dieser Quelle erlauben.
3. App öffnen, Bluetooth-Zugriff erlauben, **„Geräte suchen“** tippen.

## Einrichtung
- **Yeelight**: In der Yeelight-App bei der Lampe *LAN-Steuerung* einschalten.
- **Govee/Duoco**: Die Hersteller-Apps vor dem Schalten schließen – die Strips erlauben nur eine
  Bluetooth-Verbindung gleichzeitig. Das Handy muss in Bluetooth-Reichweite sein.

## Bauen
Die APK wird bei jedem Push von GitHub Actions gebaut (`.github/workflows/build-apk.yml`).
Lokal: `./gradlew assembleDebug` (benötigt Android-SDK).

## Darts-Scoring (Handy-Browser)
Unter `dart/` liegt eine kostenlose Web-App, die Dartwürfe per Handykamera erkennt und zählt.
Siehe `dart/README.md`. Sie wird per GitHub Pages veröffentlicht (Workflow `pages.yml`).

Jeder Push auf einen `claude/*`-Branch wird nach bestandenen Tests automatisch in den Default-Branch gemerged
(`.github/workflows/auto-merge.yml`) und die Darts-Seite neu veröffentlicht.
