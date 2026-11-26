# Spieldaten (automatisch erzeugt)

> Erzeugt mit `npx vite-node scripts/gen-docs.ts` aus `src/data/*`. Nicht von Hand bearbeiten.

## Seltenheiten

| Stufe | Farbe | Schaden | Nachladezeit | Streuung | Rückstoß | Magazin | Lichtstrahl |
|---|---|---|---|---|---|---|---|
| Gewöhnlich | `#b9c3cf` | ×1.00 | ×1.00 | ×1.00 | ×1.00 | ×1.00 | – |
| Ungewöhnlich | `#5fd35a` | ×1.05 | ×0.96 | ×0.96 | ×0.95 | ×1.00 | – |
| Selten | `#3fa3ff` | ×1.10 | ×0.92 | ×0.92 | ×0.90 | ×1.00 | 3 m |
| Episch | `#b65cff` | ×1.16 | ×0.87 | ×0.88 | ×0.85 | ×1.10 | 5 m |
| Legendär | `#ffab2e` | ×1.22 | ×0.82 | ×0.84 | ×0.80 | ×1.15 | 7 m |
| Mythisch | `#ffe14d` | ×1.30 | ×0.78 | ×0.80 | ×0.75 | ×1.20 | 10 m |

Die Faktoren gelten **relativ zur niedrigsten Seltenheit, in der eine Waffe existiert**. Eine legendäre Fernwind AR macht also 22 % mehr Schaden als die gewöhnliche – spürbar, aber nicht übermächtig.

## Waffen

| Waffe | Kategorie | Munition | Modus | Seltenheiten | Schaden | Kopf | Feuerrate | Magazin | Nachladen | Streuung (Hüfte/ADS) | DPS (niedrigste → höchste) |
|---|---|---|---|---|---|---|---|---|---|---|---|
| **Fernwind AR** | Sturmgewehr | Mittlere Munition | auto | Gewöhnlich, Ungewöhnlich, Selten, Episch, Legendär | 30 | ×1.5 | 5.5/s | 30 | 2.3 s | 3.2° / 0.6° | 116 → 155 |
| **Brecher-Karabiner** | Sturmgewehr | Mittlere Munition | burst | Ungewöhnlich, Selten, Episch, Legendär | 27 | ×1.6 | 2.2/s | 27 | 2.6 s | 3.4° / 0.35° | 109 → 141 |
| **Kolibri AR** | Sturmgewehr | Mittlere Munition | auto | Selten, Episch, Legendär | 23 | ×1.5 | 8/s | 35 | 2.1 s | 3.6° / 0.9° | 124 → 148 |
| **Wespe** | Maschinenpistole | Leichte Munition | auto | Gewöhnlich, Ungewöhnlich, Selten, Episch | 17 | ×1.5 | 13/s | 30 | 1.9 s | 3° / 1.6° | 121 → 155 |
| **Dämmer-SMG** | Maschinenpistole | Leichte Munition | auto | Selten, Episch, Legendär | 21 | ×1.6 | 9.5/s | 28 | 2.0 s | 2.6° / 1.2° | 119 → 145 |
| **Donnerbüchse** | Schrotflinte | Schrotpatronen | pump | Gewöhnlich, Ungewöhnlich, Selten, Episch, Legendär | 11×10 | ×1.75 | 1.05/s | 5 | 0.6 s | 6.5° / 5.2° | 104 → 131 |
| **Taktik-Repetierer** | Schrotflinte | Schrotpatronen | semi | Ungewöhnlich, Selten, Episch, Legendär | 7.5×10 | ×1.6 | 2.1/s | 8 | 4.2 s | 6° / 4.8° | 75 → 100 |
| **Hagel-Doppelflinte** | Schrotflinte | Schrotpatronen | semi | Selten, Episch, Legendär | 9.5×12 | ×1.5 | 3.2/s | 2 | 2.4 s | 8° / 6.6° | 75 → 91 |
| **Sternenfalke** | Scharfschützengewehr | Schwere Munition | bolt | Selten, Episch, Legendär | 105 | ×2.5 | 0.65/s | 4 | 2.8 s | 7° / 0° | 47 → 57 |
| **Halbmond** | Scharfschützengewehr | Schwere Munition | semi | Ungewöhnlich, Selten, Episch, Legendär | 68 | ×2 | 1.4/s | 6 | 2.7 s | 6° / 0.15° | 58 → 76 |
| **Wächter DMR** | Präzisionsgewehr | Schwere Munition | semi | Ungewöhnlich, Selten, Episch, Legendär | 44 | ×1.75 | 3.2/s | 12 | 2.5 s | 4° / 0.15° | 84 → 110 |
| **Spatz** | Pistole | Leichte Munition | semi | Gewöhnlich, Ungewöhnlich, Selten, Episch | 25 | ×1.8 | 6.5/s | 16 | 1.4 s | 2.2° / 0.8° | 104 → 131 |
| **Mondrevolver** | Pistole | Schwere Munition | semi | Selten, Episch, Legendär | 58 | ×2 | 1.6/s | 6 | 2.2 s | 2° / 0.3° | 58 → 71 |
| **Lawine** | Leichtes MG | Mittlere Munition | auto | Ungewöhnlich, Selten, Episch, Legendär | 24 | ×1.4 | 9/s | 80 | 4.8 s | 4.5° / 1.6° | 140 → 179 |
| **Feuerwerk-Werfer** | Sprengwaffe | Raketen | semi | Episch, Legendär | 105 (Fläche 6 m) | ×1 | 0.8/s | 1 | 2.9 s | 1.5° / 0.2° | 25 → 26 |
| **Pochender Granatwerfer** | Sprengwaffe | Raketen | semi | Selten, Episch, Legendär | 75 (Fläche 5 m) | ×1 | 1.4/s | 6 | 3.2 s | 1.5° / 0.5° | 60 → 67 |
| **Prisma-Werfer** | Spezialwaffe | Echo-Zellen | auto | Episch, Legendär | 32 | ×1 | 3.2/s | 12 | 2.4 s | 1.8° / 0.8° | 62 → 69 |
| **Echo-Lanze** | Spezialwaffe | Echo-Zellen | charge | Mythisch | 115 | ×1.5 | 0.9/s | 4 | 2.6 s | 0.6° / 0° | 65 → 65 |
| **Sturmbringer** | Spezialwaffe | Mittlere Munition | auto | Mythisch | 31 | ×1.5 | 7/s | 40 | 2.0 s | 2.8° / 0.5° | 161 → 161 |

Besonderheiten: **Echo-Lanze** (Mythisch) – Aufladen 0,7 s, durchschlägt bis zu 4 Ziele. **Sturmbringer** (Mythisch) – Treffer springen als Blitz auf bis zu 2 Gegner im Umkreis von 9 m über (12 Schaden). **Prisma-Werfer** – Energiekugeln prallen bis zu 3× ab. Scharfschützengewehre verschießen echte Projektile mit Flugzeit und Fall.

## Verbrauchsgegenstände

| Gegenstand | Seltenheit | Wirkung | Dauer | Stapel |
|---|---|---|---|---|
| Verband | Gewöhnlich | +15 Leben (bis 75). | 3.2 s | 15 |
| Medi-Koffer | Ungewöhnlich | Volle Heilung. | 9 s | 3 |
| Schildtropfen | Ungewöhnlich | +25 Schild (bis 50). | 2 s | 6 |
| Schildtrank | Selten | +50 Schild. | 4.5 s | 3 |
| Quellwasser | Episch | +75 Leben/Schild über Zeit. | 1.6 s | 4 |
| Sprintkraut | Selten | +30 % Tempo für 10 s. | 1 s | 3 |

## Wurfgegenstände

| Gegenstand | Seltenheit | Wirkung | Zünder | Stapel |
|---|---|---|---|---|
| Splittergranate | Ungewöhnlich | 70 Flächenschaden. | 2.2 s | 6 |
| Nebeltopf | Gewöhnlich | Dichter Rauch, blockiert die Sicht für 12 s. | 1.2 s | 4 |
| Impulsgranate | Selten | Schleudert alles in der Nähe weg – auch dich. | 1 s | 3 |

## Lootquellen – Seltenheitsgewichte

| Quelle | Gewöhnlich | Ungewöhnlich | Selten | Episch | Legendär | Mythisch |
|---|---|---|---|---|---|---|
| floor | 42.0 % | 32.0 % | 17.0 % | 7.0 % | 2.0 % | 0.05 % |
| chest | 24.0 % | 32.0 % | 26.0 % | 13.0 % | 4.6 % | 0.25 % |
| rareChest | 0.00 % | 10.0 % | 34.0 % | 34.0 % | 19.0 % | 3.0 % |
| ammoBox | 100.0 % | 0.00 % | 0.00 % | 0.00 % | 0.00 % | 0.00 % |
| supply | 0.00 % | 0.00 % | 10.0 % | 40.0 % | 42.0 % | 8.0 % |
| vault | 0.00 % | 0.00 % | 0.00 % | 35.0 % | 55.0 % | 10.0 % |

### Empirische Verteilung (100 000 Würfe je Quelle)

| Quelle | Gegenstände/Wurf | Waffen-Anteil | Ø Waffen-Seltenheit | Mythisch pro 1000 Quellen |
|---|---|---|---|---|
| floor | 1.45 | 31.0 % | 0.95 | 0.21 |
| chest | 3.35 | 29.8 % | 1.43 | 2.43 |
| rareChest | 4.50 | 22.2 % | 2.70 | 30.13 |
| ammoBox | 2.20 | 0.0 % | – | 0.00 |
| supply | 5.00 | 20.0 % | 3.48 | 80.99 |
| vault | 7.00 | 28.6 % | 3.75 | 200.59 |

## Schleier (Sturm)

| Phase | Wartezeit | Schrumpfdauer | Zielradius | Schaden/s |
|---|---|---|---|---|
| 1 | 80 s | 60 s | 600 m | 1 |
| 2 | 60 s | 50 s | 380 m | 2 |
| 3 | 50 s | 40 s | 220 m | 4 |
| 4 | 40 s | 35 s | 125 m | 6 |
| 5 | 30 s | 30 s | 65 m | 8 |
| 6 | 25 s | 25 s | 28 m | 10 |
| 7 | 20 s | 30 s | 0 m | 14 |

Gesamtdauer bis zum Schließen: 575 s. Schleier-Schaden trifft direkt die Lebenspunkte (Schilde schützen nicht).

## Battle Pass

Saison 1: Erwachen des Schleiers: 50 Stufen à 1200 XP. Kosmetische Belohnungen auf Stufe 1, 3, 5, 8, 10, 13, 16, 20, 24, 28, 33, 40, 50; alle anderen Stufen geben Echo-Splitter.
