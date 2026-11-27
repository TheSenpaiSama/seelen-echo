# Überarbeitung 0.2 – nur Handy, Optik & Leistung

Ausgangsmessung (Stadt, 30 Teilnehmer): 1361 Draw Calls, 2,5 Mio. Dreiecke/Frame, 31 Meshes und 25k Dreiecke pro Figur.
Simulation nur 0,5 ms – Lag ist reine GPU-/Draw-Call-Last.

Ziele: < 200 Draw Calls, < 400k Dreiecke inkl. Schatten, stabile 30–60 FPS auf Mittelklasse-Handys.

## Arbeitspakete
1. Stil-Shader (Lambert-basiert): Wrap-Licht, Rim, Glanz/Emission/Haut pro Vertex (Attribut `surf`), Nebel.
2. Figuren: SDF-Modellierung → Surface Nets → meshoptimizer-Vereinfachung → Skinning-Gewichte, offline gebacken
   (scripts/build-characters.ts → public/models/*.bin), LOD 0/1/2, ein SkinnedMesh pro Figur.
3. Welt: Terrain-Kacheln mit LOD + Splat-Shader, Gebäude in 1 Material mit prozeduralen Mustern (Attribut `pat`),
   Bäume mit flauschigen Kronen + LOD + Distanz-Culling, gebackene Schatten/AO, Echtzeitschatten nur für Figuren,
   Sprite-Wolken, dynamische Auflösung.
4. Waffen: feinere Modelle (SDF-gebacken, Fasen), Materialien mit Glanz.
5. Musik: komponierte Stücke, vorab per OfflineAudioContext gerendert.
6. Handy-UI-Feinschliff, APK + Web-Version neu.
