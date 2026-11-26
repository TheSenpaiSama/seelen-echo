# Architektur

## Technologie

| Bereich | Wahl | Begründung |
|---|---|---|
| Sprache | TypeScript (strict) | Typsicherheit bei großem Datenmodell |
| Rendering | Three.js r187 (WebGL 2) | ausgereift, schnelle Iteration, läuft überall |
| Build | Vite 7 | schnelle Entwicklung, ES-Module |
| Tests | Vitest (Logik), Playwright (End-to-End im Headless-Chromium) | |
| Audio | WebAudio, vollständig synthetisch | keine Lizenz-/Asset-Abhängigkeiten |
| Schriften | `@fontsource/lilita-one`, `@fontsource/nunito` (lokal gebündelt) | kein CDN nötig |

Es gibt **keine externen 3D-Modelle, Texturen oder Sounds** – alles wird prozedural aus Code erzeugt. Dadurch passt alles stilistisch
zusammen (einheitliche Formensprache, Farbpalette, Materialien), und das Projekt ist vollständig versionierbar.

## Verzeichnisstruktur (`src/`)

```
core/      math (Rauschen, RNG), events (typisierter Event-Bus), input, profile (Speicherstand, Einstellungen)
data/      reine Daten: rarity, weapons, items, loot, cosmetics, progression, modes
world/     mapdata (handgestaltetes Layout), heightfield, collision, buildctx, structures (Gebäude-Generator),
           pois (Komposition der Orte), terrain (Mesh, Wasser, Vegetation, Gras), sky, weather, world (Zusammenbau)
entities/  actor (gemeinsamer Zustand Spieler/Bot), inventory, movement (Physik), loot (Bodenloot, Truhen)
combat/    combat (Waffenlogik, Hitscan, Projektile, Schaden, Explosionen, Items, Nahkampf)
ai/        bot (Wahrnehmung, Entscheidungen, Navigation, Kampf)
match/     match (Rundenablauf, Teams, Luftschiff, Ereignisse, Auswertung), storm
render/    textures, materials, builder (Geometrie-Batching), character (Modelle), animator (prozedurale Animation + IK),
           weaponModels, effects (Partikel-Pools), airship, lobby (Menü-Szene)
audio/     audio (Synthesizer, räumlicher Klang, Musik)
game/      game (Zustände & Schleife), camera, controller
ui/        styles.css, dom, hud, overlays (Inventar, Karte, Pause), menu, results, mapRender, thumbs
```

## Datenfluss pro Frame (Runde)

```
Input ──► PlayerController ──► Actor.input (Spieler)
                    BotBrain ──► Actor.input (Bots)        ← Wahrnehmung: Sichtlinie, Geräusche (Event-Bus)
                                      │
Match.update(dt) ─► movement.updateMovement(actor)          (für ALLE Akteure gleich)
                 ─► CombatSystem.updateActor(actor, aim)    (für ALLE Akteure gleich)
                 ─► CombatSystem.updateProjectiles
                 ─► Storm, Ereignisse, Ausscheiden, Sieg
                                      │  Event-Bus (Treffer, Schüsse, Loot …)
                                      ▼
Präsentation: Animator (pro Akteur) · Kamera · Effects · Audio · HUD · Renderer
```

Die **Simulation kennt weder Kamera noch DOM**. Der Spieler liefert lediglich einen Zielpunkt. Das ist die Voraussetzung, um die
Simulation später auf einem autoritativen Server laufen zu lassen (siehe `MULTIPLAYER.md`). Bots und Spieler laufen durch exakt
denselben Code (Bewegung, Streuung, Rückstoß, Inventar) – Bots haben keine Sonderrechte.

## Wichtige Entscheidungen

- **Kollision:** eigenes, leichtgewichtiges System (Höhenfeld mit exakter Dreiecksinterpolation passend zum Terrain-Mesh,
  achsenparallele Boxen, Rampen für Treppen/Dächer, vertikale Zylinder für Stämme) mit 8-m-Raster und 2D-DDA-Raycasts.
  Zerstörbare Objekte und Türen sind Boxen mit `enabled`-Schalter.
- **Gebäude:** ein Generator (`structures.ts`) erzeugt aus wenigen Parametern begehbare Häuser: Wände mit Tür-/Fensteröffnungen,
  Etagendecken mit Treppenloch, Serpentinentreppen (Rampen + Stufen-Optik), Geländer, Innenwände mit Durchgang, Möbel, Lootpunkte,
  Navigationsdaten für die KI (Türen, Treppen, Durchgänge) und optional versteckte Tresorräume hinter zerstörbaren Wänden.
- **Geometrie-Batching:** Alle statischen Bauteile werden pro 256-m-Chunk und Material zu je einem Mesh zusammengeführt
  (Vertexfarben + gekachelte Detailtexturen in Welt-UVs). Ergebnis: wenige hundert Draw Calls für die ganze Insel, automatisches Frustum Culling pro Chunk.
- **Vegetation:** InstancedMesh pro Baumart und Chunk, Windanimation im Vertex-Shader; Gras als weltverankerte Instanzen in Kameranähe.
- **Charaktere:** Knochenhierarchie (19 Gelenke), Geometrie pro Knochen zusammengeführt; Fern-LOD (ein Mesh, keine Animation) ab 140 m.
- **Animation:** prozedural (Gehzyklen, Posen, Übergänge per Slerp), analytische Zwei-Knochen-IK für beide Arme an Griff und Vordergriff der Waffe.
- **Effekte:** Pools für Partikel (additiv + Rauch, je eine Points-Geometrie), Leuchtspuren (eine LineSegments-Geometrie), Hülsen und
  Einschlags-Decals (InstancedMesh), Punktlichter (wiederverwendet).
- **Loot-Darstellung:** Modelle werden erst in < 130 m Entfernung erzeugt (Prototyp-Cache + `clone()`), Truhen < 220 m.

## Performance-Maßnahmen

Chunk-Batching · Frustum Culling · InstancedMesh (Bäume, Gras, Kisten, Hülsen, Decals, Wolken) · LOD für Figuren · distanzabhängiges
Erzeugen von Loot-Modellen · Objekt-Pools für Partikel/Leuchtspuren/Lichter · Schattenkamera folgt dem Spieler (Texel-Snapping) ·
gestaffelte KI-Wahrnehmung (alle ~0,2 s) und Entscheidungen (alle 0,12–0,35 s je Schwierigkeit) · Simulation in Teilschritten ≤ 20 ms ·
Qualitätsstufen (Schatten, Gras, Renderauflösung, Sichtweite).

## Abhängigkeiten

Laufzeit: `three`, `@fontsource/lilita-one`, `@fontsource/nunito`. Entwicklung: `typescript`, `vite`, `vitest`, `@types/three`.
Playwright wird nur für die End-to-End-Prüfungen verwendet (in dieser Umgebung vorinstalliert, nicht Teil von `package.json`).
