# Die Insel Aurelis

Quelle: `src/world/mapdata.ts` (Layout), `heightfield.ts` (Gelände), `pois.ts` (Orte), `structures.ts` (Gebäude).

Die Karte ist **handgestaltet**: Lage und Charakter aller Orte, Fluss, See, Straßen und Biome sind festgelegt. Rauschen erzeugt nur
Details (Hügel, Küstenlinie, Dünen, Vegetationsstreuung). Größe: 2048 × 2048 m, Insel ca. 1,7 km Durchmesser, plus Leuchtturminsel.

## Biome

Grasland · Wald (Laub-, Nadel-, Birkenwald) · Gebirge mit Schneegipfeln (Nordosten, bis ~120 m) · Strand/Küste · Wüste mit Dünen (Südosten) ·
Sumpf mit Tümpeln (Südwesten) · Felder (Westen, Streifenmuster) · Stadt · Fluss & See. Jedes Biom hat eigene Bodenfarbe, Vegetation,
Schrittgeräusche (Gras, Erde, Sand, Stein, Schnee, Schlamm, Holz, Metall, Beton, Wasser) und Kollisionsmaterial.

## Orte

| Ort | Typ | Besonderheiten |
|---|---|---|
| Lichtstadt | Stadt | Rasterbebauung mit bis zu 6-stöckigen Häusern, Läden mit Leuchtschildern, Platz mit **Echoturm** (schwebender Kristall), Brunnen, Bänke, Autos |
| Galeriepassage | Einkaufszentrum | große 2-geschossige Passage, Nebengeschäfte, Parkplatz |
| Mühlental | Bauernhof | Scheune mit Galerie & Leiter, Bauernhäuser, Silos (begehbar per Leiter), drehende **Windmühle**, Heuballen, Zäune |
| Kieselbucht | Strandsiedlung | Pastellhäuser auf Sockeln, Rettungsturm, Sonnenschirme, Steg, Segelboot |
| Nebelmoor | Sumpf | Pfahlhütten mit Stegen, Ruinen, seltene Truhe |
| Rostwerk | Industrie | Hallen, Bürogebäude mit Tresor, rauchende Schornsteine, Tanks mit Leitern, Container, Rohrleitung, Fässer (explosiv) |
| Ankerhafen | Hafen | Containerstapel (teils offen mit Loot), **Kräne** (begehbar), Lagerhalle, Piers, Boote |
| Sonnenglut | Wüstenstadt | Lehmhäuser, Wasserturm, Marktstände |
| Oasen-Tankstelle | Tankstelle | Shop, Zapfsäulen, beleuchtetes Dach |
| Grauburg | Burg | Ringmauer mit Zinnen & Wehrgang, 4 Ecktürme, Bergfried (3 Etagen, Tresor), Brunnen |
| Gipfelstation | Forschung | Labor (Tresor), Antennenschüssel, Hubschrauberlandeplatz, schwebender Kristall |
| Wipfelheim | Walddorf | Fachwerkhäuser, **Baumhaus** mit Leiter, Dorfbrunnen |
| Fort Eisenzahn | Militär | Mauerring, Baracken, Bunker mit Tresor, Hangar, Wachtürme, Sandsäcke |
| Spiegelsee | See | Hütte, Steg, Boot |
| Leuchtturminsel | Insel | begehbarer Leuchtturm (6 Ebenen), Wärterhaus |
| Kristallgrotte | Felsformation | Tunnel mit leuchtenden Kristallen, seltene Truhe |
| Funkturm, Dünenblick | Aussichtstürme | Leitern, Loot oben |

Dazu: ~16 einzelne Häuser in der Wildnis, ~10 Camps mit Zelten und Lagerfeuer, ~200 Felsen, Brücken an allen Straßen-Fluss-Kreuzungen.

## Gebäude-Generator

`house()` erzeugt aus `(Position, Breite, Tiefe, Etagen, Stil, Türseiten)` ein begehbares Haus:
Fundament · Außenwände mit Türen (öffnen/schließen) und Fenstern (Rahmen, Sprossen; man kann hindurchschießen und -springen) ·
Etagendecken mit Treppenloch · Serpentinentreppe mit Geländer · Innenwand mit Durchgang · Möbel (Tische, Regale, Betten, Sofas,
Schränke, Pflanzen, zerstörbare Kisten) · Deckenlampen · Flach- (mit Brüstung, Dachaufbauten) oder begehbare Satteldächer mit Schornstein ·
Markisen und Leuchtschilder · Eingangsstufen bei Hanglage · optional **versteckter Tresorraum** hinter einer Wand.
20 Baustile (Ziegel, Putz, Holz, Wellblech, Lehm, Stein, Beton …) sorgen für Wiedererkennbarkeit jedes Ortes.

## Lebendige Welt

Windanimierte Bäume/Büsche/Gras, animiertes Wasser (Tiefe → Farbe, Uferschaum, Regenkräusel), ziehende Wolken, kreisende Vogelschwärme,
Rauch aus Schornsteinen und Lagerfeuern, drehende Windmühle, schwebende Kristalle, nächtliche Lichtquellen in Gebäuden (die nächsten
werden zu echten Punktlichtern), Türen, zerstörbare Kisten/Fässer, Wetterwechsel, Blitze mit Donner.
