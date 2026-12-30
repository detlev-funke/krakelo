# Krakelo

Freie PWA zum Scribbeln, Kritzeln und Transkribieren mit Stift, Finger und Maus. Läuft offline, ohne Konto, ohne Server.

**App:** https://detlev-funke.github.io/krakelo/

## Was drin ist

- Radieren als Spur (auch nur ein Teil der Strichbreite), durchtrennen oder ganze Striche; der Knopf am Stift radiert mit jedem Werkzeug
- **Vektorstriche** mit sieben Stufen (Auto, Roh bis Minimal, Form) und Glätteregler. Die Stufe gilt beim Zeichnen oder nachträglich, weil die Rohdaten erhalten bleiben.
- **13 Stifte und Pinsel**, Aquarell mit Mischteller, physikalisch gerechnet: Strömung, Kapillarwirkung im Papier, Diffusion, Verdunstung mit dunklem Saum, Körnung, Ablagern und Anlösen, Mischung nach Kubelka-Munk. Acryl gießen und mischen: Farbe verdrängt Farbe, dazu Ziehen, Kämmen, Rühren, Kippen, Zellen und Schichtbecher
- **Verlauf:** Rückgängig ohne Obergrenze, auch nach dem Schließen. Die Verlaufstafel springt zu jedem Schritt, und wer von dort weiterzeichnet, behält das Bisherige als andere Fassung. Gespeicherte Dateien enthalten den Verlauf, geteilte nur auf Wunsch.
- **Flächen füllen:** antippen genügt. Die Grenze liegt bei Farbe, Kanten oder Linien mit einstellbarem Schwellwert, Lücken in der Linie lassen sich schließen. Gefüllt wird einfarbig, mit Verlauf, sieben Mustern oder einem eigenen Motiv, alles als Vektor. Dazu kommen Aquarell mit dunklem Saum und Acryl als Marmor, Ringe oder Zellen, das sich danach weiter ziehen lässt. Alles ist nachträglich regelbar
- **Umgebung fortsetzen:** eine Lücke umfahren, und Krakelo ergänzt darin die Muster, Linien und Farbflächen ringsum, auch Aquarell und Acryl. Rein vektorbasiert, bei mehreren Lösungen wählbar
- **Ebenen** mit Reihenfolge, Deckkraft, Mischmodus, Sperre, Ein- und Ausblenden
- **Auswahl** mit dem Pfeil (antippen, direkt verschieben oder Rahmen aufspannen) oder dem Lasso, Gruppen, Skalieren, Drehen, Kopieren und Einfügen
- **Zoom** von 10⁻⁵ bis 10¹² Prozent mit zwei Fingern oder Strg + Mausrad. Das Mausrad allein scrollt senkrecht, mit Umschalt waagerecht
- **Grundrisse:** Linien rasten mit Strg senkrecht, waagerecht oder in 5°-Schritten ein, ebenso das Drehen. Eigenes Werkzeug für Rechteck, Oval, Kreis und Linie. Beim Zeichnen, Verschieben und Skalieren rasten sie an den Fluchten vorhandener Formen ein. Breite, Höhe, Länge, Winkel und Position zu einem wählbaren Nullpunkt lassen sich als Zahl eingeben, umgerechnet mit einem Maßstab in m, cm oder mm. Bemaßung entlang der Formen, mit oder ohne Einheit, auch in PNG, SVG und Druck
- **Ornamente:** Symmetriemodi, Spirograph (auch von Hand gekurbelt, auch mit Acryl: Fäden gießen mit einstellbarer Ausflussrate, mit dem Stäbchen ziehen oder beides, nachträglich verstellbar), L-Systeme, Fraktale aus eigenen Motiven, Rosetten, Friese
- **Bilder** einfügen und als Farbflächen oder Linien vektorisieren
- **Handschrift in Text** auf dem Gerät: für Druckschrift, eigene Zeichen lassen sich anlernen
- **Letzten Strich auswählen** mit der Taste A, noch einmal für den davor. Auf Wunsch bleibt das zuletzt Gezeichnete immer ausgewählt (Taste Q) und lässt sich am Griff verschieben
- **Befehlspalette** (Strg/⌘+K) mit frei belegbaren Tastenkürzeln
- **Teilen** als PNG, SVG, `.krakelo` oder als Link, der die ganze Zeichnung enthält
- **Druck:** PNG von A5 bis A0 in eigener Breite oder maßstabsgetreu mit 150, 300 oder 600 dpi. Striche, Körnung, Aquarell und Acryl werden dafür in voller Druckauflösung gerechnet, nicht hochskaliert
- **Fehlerbericht** in einer Datei, mit Ausgangszustand und Aktionsliste mindestens der letzten 20 Sekunden, nur lokal gespeichert

## Entwickeln

Reine ES-Module, keine Abhängigkeiten, kein Bundler. Node 22 genügt. Rust braucht nur, wer den Rechenkern ändert (`rustup target add wasm32-unknown-unknown`), denn die übersetzte Datei liegt bei.

```sh
npm start        # http://localhost:8080
npm test         # Kerntests
npm run e2e      # Browsertests (benötigt Playwright)
npm run build    # dist/ mit Versionsnummer und Prüfsummen für den Service Worker
npm run kern     # übersetzt den Rechenkern neu (nur nach Änderungen in wasm/, braucht Rust)
```

Jeder Push auf `main` testet, baut und veröffentlicht über GitHub Actions. Einmalig nötig: *Settings → Pages → Source: GitHub Actions*.

| Datei | Aufgabe |
| --- | --- |
| `js/vectorize.js` | Glätten, Kurven einpassen, Formen erkennen |
| `js/livestrich.js` | Der entstehende Strich: nur die Spitze rechnen und malen |
| `js/brushes.js`, `js/scene.js` | Pinselgeometrie, Zeichnen, Treffertest, Radieren |
| `js/form.js`, `js/mass.js` | Exakte Formen, Einrasten, Maßstab, Maßeingabe und Bemaßung |
| `js/flucht.js` | Fluchten vorhandener Formen, Fang und Hilfslinien |
| `js/model.js` | unveränderliches Dokumentmodell |
| `js/verlauf.js` | Rückgängig: Schritte als Unterschiede, Ablage, andere Fassungen |
| `js/view.js`, `js/tools.js` | Kamera, Bildaufbau, Eingabe |
| `js/acryl.js`, `js/rund.js`, `js/acrylgl.js` | Acryl: Rückverfolgung, kleinster Krümmungsradius, Vorschau auf der Grafikeinheit |
| `js/radwerk.js`, `js/radzeug.js` | Spirograph für Acryl: Bahn in Fäden und Züge auflösen, Vorschau und Kurbel |
| `wasm/`, `js/kern.js`, `js/kern.wasm` | Rechenkern in Rust mit WebAssembly SIMD für Acryl, Aquarell, Mischteller und Bildvorbereitung. Ohne SIMD rechnen dieselben Verfahren in JavaScript |
| `js/werk.js` | Rechnen in Threads, Fortschritt für den Ladestatus |
| `theorie.html` | Theorie-Handbuch: Modelle und Formeln hinter Strichen, Aquarell, Acryl und Ornamenten |
| `js/generators.js` | Ornamente und Symmetrien |
| `js/gebiet.js`, `js/fuell-werker.js`, `js/fuellen.js`, `js/muster.js` | Füllen: Gebietssuche und Lückenschluss im eigenen Thread, Werkzeug, Verläufe, Muster und Motive |
| `js/umgebung.js` | Inhaltsbasiertes Füllen mit Vektoren: passende Stelle suchen, Linien und Flächenkanten verbinden |
| `js/farbflicken.js`, `js/flicken.js` | Dasselbe für Acryl und Aquarell: Radiertes schließen, Farbgrenzen weiterführen, Flicken im Pigmentfeld |
| `js/flaeche.js`, `js/gussfuell.js` | Flächen für Aquarell und Acryl: Umriss als Raster, Rezepte für Marmor, Ringe und Zellen |
| `js/trace.js`, `js/recognize.js` | Bildvektorisierung, Handschrift |
| `js/format.js`, `js/export.js` | Dateiformat, SVG, PNG, Teilen |
| `js/druck.js`, `js/korn.js`, `js/png.js` | Druckbild in Kacheln, feine Körnung, fortlaufend geschriebenes PNG |
| `js/ui.js`, `js/dialogs.js`, `js/commands.js` | Oberfläche und Befehle |

## Dateiformat `.krakelo`

JSON: `{"format":"krakelo","version":1,"docs":[…]}`. Jedes Dokument hat `layers`, `paper`, `cam`, `assets` (Bilder als Data-URL) und `geo`: Punktlisten, auf die Elemente per Index verweisen, damit Kopien und Ornamente klein bleiben. Elementtypen: `s` Strich, `p` Pfad, `f` Generator, `a` Acryl, `i` Bild, `t` Text, `g` Gruppe.

Scribbles liegen in IndexedDB, weil localStorage bei etwa 5 MB endet. Einstellungen liegen im localStorage.

## Lizenz

[MIT](LICENSE)
