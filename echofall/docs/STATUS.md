# Projektstatus

Stand dieser Version: spielbarer Vertical Slice eines Offline-Battle-Royales gegen Bots. Diese Datei trennt klar zwischen
**funktioniert & geprüft**, **funktioniert, aber vereinfacht** und **fehlt**.

## Funktioniert und wurde geprüft

Geprüft durch Unit-Tests (`npm test`, 29 Tests), Typprüfung (`tsc --noEmit`) und End-to-End-Läufe im Headless-Chromium (Playwright,
SwiftShader) mit Screenshots und Konsolenprüfung (keine Fehler).

| System | Wie geprüft |
|---|---|
| Weltgenerierung (Höhenfeld, 18 Orte, ~130 Gebäude, Vegetation) | Unit-Tests (Land/Meer, Orte auf Land, Gebirge, Fluss/See) + Screenshots |
| Kollision & Raycasts (Boxen, Rampen, Zylinder, Terrain) | Unit-Tests |
| Hauptmenü, alle Reiter, Spind-Vorschau, Squad-Lobby | Screenshots |
| Luftschiff, Absprung, Freifall, Gleiter, Landung | E2E-Ablauf mit Screenshots |
| Waffen: Aufheben, Ausrüsten, Zielen, Feuern, Nachladen (Magazin), Treffer, Kopfschuss, Schrot, Projektil (Scharfschütze, 60 m), Rakete, Echo-Lanze, Nahkampf | E2E-Kampftest gegen Zielscheiben mit Schadensprüfung |
| Heilung (Medi-Koffer 40 → 100 HP), Verbrauch des Stapels | E2E |
| Inventar (Stapeln, Tauschen, Munitionsgrenzen, Umsortieren) | Unit-Tests + Screenshot |
| Loot-Tabellen (Waffe + passende Munition, Seltenheit steigt mit Quelle) | Unit-Tests + generierte Statistik in `DATA.md` |
| Seltenheit skaliert alle Waffen monoton, Legendär < +35 % Schaden | Unit-Tests (fand und behob einen Fehler bei Sprengwaffen) |
| Schleier: alle 7 Phasen, nächste Zone immer innerhalb der aktuellen, schließt sich | Unit-Tests |
| Komplette Runde mit 29 Bots bis zum Sieg | Headless-Simulation (≈ 10 Spielminuten in < 2 s) |
| Bots: Landen, Truhen öffnen, Waffen/Munition aufheben, kämpfen, Sturm ausweichen | Simulation mit Zustandsprotokoll |
| Fortschritt: XP → Level/Battle Pass, Aufträge, Shopkauf nur mit Spielwährung | Unit-Tests |
| Duo/Squad: Niederschlagen, Wiederbeleben, Teamwertung; Wächter-NPCs zählen nicht als Teilnehmer | Simulation (Duo & Squad bis zum Sieg) |
| Siegpräsentation (Jubel-Emote, Kamerafahrt, Banner) und Ergebnisbildschirm mit XP/Battle Pass | E2E mit Screenshots |
| Karte, Minimap, Kompass, HUD | Screenshots |

## Funktioniert, aber vereinfacht

- **Grafik:** Alle Modelle sind prozedural aus Grundformen gebaut (stilisiert, konsistent), nicht von Hand modelliert/texturiert.
  Für ein kommerzielles Niveau bräuchte es Artists für Charaktere, Waffen und Gebäude (z. B. als glTF-Modelle; das Rendering
  ist darauf vorbereitet, Modelle auszutauschen, weil Spiellogik und Optik getrennt sind).
- **Animation:** prozedural (Gehzyklen, Posen, IK für die Waffenhaltung) statt Motion-Capture/Keyframes. Wirkt lebendig, aber nicht
  auf AAA-Niveau. Keine Ragdolls (Ausscheiden ist eine Fallanimation + Auflösungseffekt).
- **KI-Navigation:** kein Navmesh; Wegpunkte aus Gebäudedaten (Türen, Treppen, Innen-Durchgänge) + Fühler-Ausweichen + Feststeck-Erkennung.
  In engen Strukturen kann ein Bot kurz hängen bleiben; unerreichbare Ziele werden nach 7 s aufgegeben.
- **Höhlen:** Die Kristallgrotte ist eine begehbare Felsformation über dem Terrain (das Höhenfeld kann keine Überhänge abbilden).
- **NPCs:** Es gibt feindliche **Schleier-Wächter** (je 2 an Gipfelstation, Fort Eisenzahn und Grauburg), die ihren Posten verteidigen und
  beim Besiegen seltenen Loot fallen lassen. Neutrale NPCs (Händler, Werkbänke) gibt es noch nicht.
- **Audio:** komplett synthetisiert (WebAudio). Klingt eigenständig und unterscheidbar, aber nicht wie aufgenommene Foley-Sounds.
- **Sichtweite:** Charaktere über 140 m nutzen ein vereinfachtes Modell ohne Animation.

## Android-APK

- Gebaut ohne Gradle aus Ubuntu-Paketen (`android/build-apk.sh`), Signatur v2/v3 geprüft, Inhalt mit `aapt dump` geprüft.
- Das Web-Bundle aus der APK wurde im Headless-Chromium mit Handy-Emulation (Touch, Querformat) getestet: Start, Runde, Touch-Joystick
  (Sprint 8,2 m/s), Wischen zum Umsehen, Absprung-Knopf, Inventar, Pause, Zurück-Taste – ohne Fehler.
- **Nicht** auf einem echten Android-Gerät oder Emulator getestet (in der Build-Umgebung nicht verfügbar). Leistung auf Handys ist
  ungemessen; bei Rucklern: Einstellungen → Qualität „Niedrig“, Renderauflösung 50–60 %, weniger Bots.
- Ziel-API 34 bei Kompilierung gegen API 23 (die Hülle nutzt nur alte, stabile APIs).

## Fehlt

- **Online-Multiplayer** (Server, Matchmaking, Freunde, Party mit echten Menschen) – siehe `MULTIPLAYER.md`. Das Spiel behauptet das nirgends.
- Zusätzliche Modi (Team-Deathmatch, Capture the Point, Waffenrotation, private Matches) – im Menü als „in Entwicklung“ markiert, nicht klickbar.
- Controller-Steuerung, Tastenbelegung ändern, Anpassen der Touch-Knöpfe.
- Lokalisierung (UI ist deutsch).

## Bekannte Grenzen

- Erster Rundenstart baut die Welt (~2 s auf einem normalen PC) und kompiliert Shader; spätere Runden verwenden die Welt wieder.
  In der Software-Rendering-Testumgebung dauerte der Start deutlich länger – auf echter GPU ist er schnell.
- Leistungsmessungen auf echter Hardware stehen aus (die Testumgebung hat keine GPU). Für schwächere Rechner: Einstellungen →
  Qualität „Niedrig“, Renderauflösung 70 %, Sichtweite 600 m.
- Fortschritt wird nur im Browser (`localStorage`) gespeichert.

## Nächste sinnvolle Schritte

1. Leistungsprofil auf echter Hardware, ggf. Instancing für Gebäudedetails und Charakter-LOD-Stufen.
2. Autoritativer Server (siehe `MULTIPLAYER.md`).
3. Austausch der prozeduralen Modelle gegen handgefertigte glTF-Assets im gleichen Stil.
4. Navmesh für die KI, neutrale NPCs (Händler, Werkbänke), weitere Spielmodi.
