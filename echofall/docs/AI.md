# Bot-KI

Quelle: `src/ai/bot.ts`. Bots steuern ihren Akteur ausschließlich über dieselben Eingaben wie der Spieler (`Actor.input`).

## Fairness

- **Sehen:** nur innerhalb der Sichtweite (Schwierigkeit × Wetterfaktor), im 120°-Sichtfeld (bzw. < 7 m rundum), mit **freier Sichtlinie**
  (Raycast gegen Welt) und **ohne Rauch** dazwischen. Geduckte, ruhige Ziele sind schwerer zu erkennen.
- **Hören:** Schüsse (Radius 170 m × Wetterfaktor, schallgedämpfte Waffe deutlich weniger) und Schritte (abhängig von Sprint/Ducken) –
  jeweils mit **Positionsfehler** proportional zur Entfernung. Kein Bot kennt die exakte Position eines nicht sichtbaren Gegners.
- **Treffer:** grobe Richtung des Angreifers (±6 m).
- **Zielen:** begrenzte Drehgeschwindigkeit, Zielfehler, der sich beim Verfolgen langsam verringert, unvollständige Rückstoßkompensation,
  Vorhalten bei Projektilwaffen nur teilweise, Reaktionszeit vor dem ersten Schuss.

## Ablauf

1. **Absprung:** Landeziel nach Persönlichkeit gewichtet (risikofreudige Bots → lootreiche Orte, Ausweicher → Wildnis). Absprung, wenn die
   Route dem Ziel am nächsten ist; Steuerung im Freifall/Gleiten zum Ziel. Teambots springen mit dem Spieler ab.
2. **Wahrnehmung** (alle ~0,2 s) → Gedächtnis pro Gegner (zuletzt gesehen, Zeitpunkt).
3. **Entscheidung** (Priorität): Sturm (Zeit bis zur Zone vs. Laufzeit) → Kampf (nur mit Waffe; unbewaffnet: ausweichen oder Nahkampf
   gegen ebenfalls Unbewaffnete) → Heilen → Wiederbeleben (Team) → Geräusch untersuchen (aggressiv) → Spieler folgen (Teambots) →
   Looten → Erkunden (nächster unbesuchter Ort in der Zone).
4. **Ausführung:** Wegpunkte mit Gebäudewissen (Tür außen → innen → Treppen → Ziel; Durchgänge in Innenwänden; vom Dach springen),
   Hindernisvermeidung über Fühler-Raycasts, Türen öffnen, Feststeck-Erkennung mit Ausweichmanöver, Leitern nur gezielt.
   Unerreichbare Ziele werden nach 7 s ohne Fortschritt für 90 s gesperrt.
5. **Kampf:** Waffenwahl nach Distanz (Vorzugsreichweite je Kategorie), Abstand halten/annähern, Flankieren (taktisch), seitliches
   Ausweichen, Ducken, Springen, Deckung suchen bei wenig Leben (Punkte ohne Sichtlinie zum Gegner), Nachladen in Pausen,
   Feuerstöße statt Dauerfeuer auf Distanz, Halbautomatik als einzelne Klicks, Aufladen der Echo-Lanze.

## Persönlichkeiten

| Persönlichkeit | Aggression | Loot | Vorsicht | Heilen ab | Flankieren | Kampf meiden |
|---|---|---|---|---|---|---|
| Aggressiv | 1.0 | 0.4 | 0.2 | 35 % | 0.3 | – |
| Vorsichtig | 0.4 | 0.6 | 0.9 | 75 % | 0.2 | 0.3 |
| Sammler | 0.5 | 1.0 | 0.5 | 60 % | 0.2 | 0.2 |
| Taktiker | 0.7 | 0.6 | 0.6 | 60 % | 0.9 | 0.1 |
| Verteidiger | 0.5 | 0.6 | 0.7 | 70 % | 0.1 | 0.2 |
| Ausweicher | 0.2 | 0.5 | 1.0 | 80 % | – | 0.9 |

## Schwierigkeitsgrade

| | Reaktion | Zielfehler | Drehrate | Rückstoß-Komp. | Sichtweite | Ausweichen | Kopfschuss-Neigung | Denktakt |
|---|---|---|---|---|---|---|---|---|
| Einfach | 0,95 s | 5,5° | 3 rad/s | 25 % | 105 m | 0.2 | 5 % | 0,35 s |
| Normal | 0,60 s | 3,2° | 5 rad/s | 55 % | 150 m | 0.55 | 15 % | 0,25 s |
| Schwer | 0,38 s | 1,9° | 8 rad/s | 75 % | 190 m | 0.8 | 30 % | 0,18 s |
| Experte | 0,24 s | 1,1° | 12 rad/s | 90 % | 230 m | 1.0 | 45 % | 0,12 s |

## Verifiziert (automatisiert, Headless-Simulation)

Komplette Solo-Runden mit 29 Bots laufen bis zum Sieg durch: Absprung, Landung, Looten von Truhen/Boden, Waffenwechsel,
Kämpfe mit Eliminierungen, Ausweichen vor dem Schleier, Sieg. Siehe `STATUS.md` für Messwerte und bekannte Schwächen.
