# ECHOFALL

Ein eigenständiges, stilisiertes **Third-Person-Battle-Royale ohne Baumodus** – gebaut mit TypeScript, Three.js (WebGL) und Vite.
Fokus: Bewegung, Gunplay, Loot, Erkundung und taktische Kämpfe auf der handgestalteten Insel **Aurelis**, während sich der
violette **Schleier** zusammenzieht.

> **Ehrlicher Stand:** Das Spiel ist vollständig **offline gegen KI-Bots** spielbar (Solo/Duo/Trio/Squad mit Bot-Teammitgliedern
> und Trainingsgelände). **Echter Online-Multiplayer existiert noch nicht** – siehe [`docs/MULTIPLAYER.md`](docs/MULTIPLAYER.md).

## Starten

```bash
cd echofall
npm install
npm run dev        # http://localhost:5173
npm run build      # Produktions-Build nach dist/
npm test           # Unit-Tests (Vitest)
```

Voraussetzung: ein Browser mit WebGL2 und ein PC mit dedizierter oder moderner integrierter GPU.

### Android (APK)

```bash
sudo apt-get install android-sdk-platform-23 aapt dalvik-exchange zipalign apksigner   # einmalig
./android/build-apk.sh        # → android/build/echofall.apk
```

Die App ist eine schlanke native Hülle (ein WebView, ~10 KB Java) um genau dasselbe Spiel. Querformat, Vollbild, Android 7.0+,
mit einem lokalen Debug-Schlüssel signiert (Installation über „Unbekannte Apps installieren“). Auf Touch-Geräten schaltet das Spiel
automatisch auf Touch-Steuerung und sparsamere Grafik-Voreinstellungen um.

**Touch-Steuerung:** linke Bildschirmhälfte = Joystick (ganz nach vorne = Sprinten), rechts wischen = Umsehen, Knöpfe für Feuer
(beim Halten weiter ziehen zum Zielen), Zielen (Umschalter), Sprung/Absprung/Gleiter, Ducken/Rutschen, Nachladen, Aktion (erscheint
kontextabhängig, halten für Truhen/Wiederbeleben); Hotbar-Slots antippen; links oben Pause, Inventar, Karte, Emote, Werkzeug.
Android-Zurück öffnet im Spiel das Pausenmenü.

## Steuerung

| Taste | Aktion |
|---|---|
| WASD | Bewegen |
| Maus / Rechtsklick / Linksklick | Umsehen / Zielen / Schießen |
| Shift | Sprinten (im Freifall: Sturzflug) |
| Leertaste | Springen, über Kanten klettern/hechten, Gleiter öffnen, aus dem Luftschiff springen |
| C / Strg | Ducken – beim Sprinten: Rutschen |
| R | Nachladen |
| E | Interagieren (Aufheben, Türen) · halten: Truhen öffnen, Teammitglieder wiederbeleben |
| 1–5, Mausrad | Slot wählen · X/F: Erntewerkzeug |
| G | Gegenstand ablegen |
| TAB / M | Inventar (Ziehen & Ablegen) / Karte (Klick setzt Wegpunkt) |
| Z | Markierung auf Zielpunkt · B: Emote · V: Schulter wechseln · ESC: Pause |

## Inhalt

- **Welt:** 2 × 2 km Insel, 11 Biome, 18 benannte Orte (Stadt mit Echoturm, Einkaufspassage, Bauernhof mit Windmühle, Strandsiedlung,
  Sumpf mit Pfahlhütten, Industrie mit Schornsteinen, Hafen mit Kränen, Wüstenstadt, Tankstelle, Burg, Forschungsstation auf dem Gipfel,
  Walddorf mit Baumhaus, Militärfort, Bergsee, Leuchtturminsel, Kristallgrotte, Aussichtstürme), Fluss mit Brücken, ~130 begehbare Gebäude
  mit Etagen, Treppen, Türen, Fenstern, Möbeln, versteckten Tresorräumen, Leitern, zerstörbaren Kisten/Fässern.
- **Lebendig:** windanimierte Bäume und Gras, animiertes Wasser mit Uferschaum, ziehende Wolken, Vögel, Rauch, Windmühle, schwebender Kristall,
  Tag-Lichtstimmung mit dynamischem Wetter (Sonne, Wolken, Regen, Starkregen, Nebel, Gewitter mit Blitz & Donner).
- **Gameplay:** 19 Waffen in 9 Kategorien, 6 Seltenheiten, Verbrauchs- und Wurfgegenstände, Loot-Tabellen, Schleier mit 7 Phasen,
  Versorgungslieferungen, „Goldrausch“-Ereignis, Niederschlagen & Wiederbeleben im Team.
- **KI:** 6 Persönlichkeiten × 4 Schwierigkeitsgrade, Wahrnehmung nur über Sichtlinie/Geräusche (keine Wallhacks);
  feindliche Schleier-Wächter-NPCs bewachen drei wertvolle Orte.
- **Meta:** Hauptmenü mit 3D-Lobby, Spind, Shop (nur Spielwährung), kostenloser Battle Pass (50 Stufen), tägliche/wöchentliche/Saison-Aufträge,
  Erfolge, Karriere-Statistiken, Einstellungen. Fortschritt wird lokal gespeichert.

## Dokumentation

| Datei | Inhalt |
|---|---|
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Projektstruktur, Systeme, Datenfluss, Performance-Maßnahmen, Abhängigkeiten |
| [docs/GAMEPLAY.md](docs/GAMEPLAY.md) | Bewegung, Kamera, Waffenwerte, Seltenheiten, Items, Sturm, Matchablauf, Fortschritt |
| [docs/LOOT.md](docs/LOOT.md) | Lootquellen und Wahrscheinlichkeiten |
| [docs/AI.md](docs/AI.md) | Bot-Logik, Persönlichkeiten, Schwierigkeitsgrade |
| [docs/WORLD.md](docs/WORLD.md) | Karte, Biome, Orte, Gebäudegenerator |
| [docs/MULTIPLAYER.md](docs/MULTIPLAYER.md) | Was fehlt und wie es geplant ist |
| [docs/STATUS.md](docs/STATUS.md) | Was funktioniert, was getestet wurde, bekannte Grenzen, nächste Schritte |
