# Spieltag – Trainer-Tracker für Fußball

Installierbare Web-App (PWA) zum Live-Tracken von Fußballspielen. Läuft komplett **offline**, speichert alle Daten **nur auf dem Gerät** und ist kostenlos hostbar (GitHub Pages).

## Funktionen
- **Mannschaft & Kader** einmal anlegen, pro Saison änderbar; Position optional
- **Spielplan**: Spiele schnell anlegen oder aus einer Kalenderdatei (.ics) bzw. CSV importieren
- **Vor dem Spiel**: Spieltagskader und Startelf wählen, Gegner-Trikotnummern (Namen optional)
- **Live**: Anstoß, Halbzeitpfiff, Anpfiff, Abpfiff per Knopf; Uhr läuft auch bei ausgeschaltetem Display/Gerät weiter; Nachspielzeit (45+2)
- **Ereignisse** (alle Angaben optional): Tor (Schütze, Vorlage, Elfmeter, Eigentor), Gegentor (Trikotnummer), Karten (Gelb, Gelb-Rot, Rot, Zeitstrafe), Wechsel, Notizen
- **Regeln pro Spiel**: 1–4 Abschnitte (z. B. Testspiel), Minuten, Spieleranzahl (Jugend), max. Wechsel, Wiedereinwechseln
- **Alles korrigierbar**: Ereignisse bearbeiten/löschen/nachtragen, Uhr stellen, Spielzeiten korrigieren, Abpfiff rückgängig
- **Statistik**: je Spiel und je Saison pro Spieler (Einsätze, Startelf, Einsatzminuten, Tore, Vorlagen, Karten, Eigentore)
- **Export**: CSV (öffnet in Excel) für Spieler, Spielübersicht und einzelne Spiele; Spielbericht als Text teilen
- **Backup**: komplette Daten als Datei sichern und wieder laden

## Auf GitHub Pages veröffentlichen
1. Auf github.com ein neues **öffentliches** Repository anlegen (z. B. `spieltag`).
2. Alle Dateien aus diesem Ordner hochladen (Add file → Upload files). Der Ordner `icons` muss mit.
3. Im Repository: **Settings → Pages → Build and deployment**: Source = *Deploy from a branch*, Branch = `main`, Ordner `/ (root)` → Save.
4. Nach ca. 1–2 Minuten ist die App unter `https://<dein-name>.github.io/spieltag/` erreichbar.

Die Daten liegen nie auf GitHub, sondern nur im Browser des jeweiligen Geräts.

## Aufs Handy installieren
- **iPhone (Safari)**: Teilen-Symbol → „Zum Home-Bildschirm“.
- **Android (Chrome)**: Menü ⋮ → „App installieren“ bzw. „Zum Startbildschirm hinzufügen“.
Einmal online öffnen, danach funktioniert die App auch ohne Empfang.

## Wichtig: Daten sichern
Browser-Daten können verloren gehen (Browserdaten löschen, Handywechsel; Safari räumt Daten nicht installierter Seiten nach längerer Nichtnutzung auf). Installiere die App auf dem Home-Bildschirm und erstelle regelmäßig ein Backup unter **Mehr → Backup speichern**.

## Spielplan-Import
- **Kalenderdatei (.ics)**: Titel im Format „Heimteam - Gastteam“. Der Gegner wird anhand des Mannschaftsnamens erkannt (bitte in der Vorschau prüfen).
- **CSV** mit den Spalten: `Datum;Uhrzeit;Gegner;Heim/Auswärts;Ort` (Datum `TT.MM.JJJJ`).

## Updates veröffentlichen
Neue Dateien hochladen und in `sw.js` die Zahl bei `VERSION` erhöhen (z. B. `v2`), damit Handys die neue Version laden.

## Entwicklung
`node tests/logic.test.js` führt die Tests der Spiel-Logik aus. Lokal starten: `python3 -m http.server` im Ordner und `http://localhost:8000` öffnen.

## Dateien
`index.html` · `styles.css` · `app.js` (Oberfläche) · `logic.js` (Spiel-Logik, getestet) · `sw.js` (Offline) · `manifest.webmanifest` · `icons/`
