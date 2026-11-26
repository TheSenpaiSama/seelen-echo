# Gameplay-Systeme

Alle Zahlenwerte (Waffen, Seltenheiten, Items, Lootchancen, Sturmphasen) stehen automatisch erzeugt in [DATA.md](DATA.md).

## Bewegung (`entities/movement.ts`)

| Zustand | Werte |
|---|---|
| Laufen / Sprinten / Ducken | 6,0 / 8,2 / 3,0 m/s (× Waffen-Tempofaktor, × 0,55 beim Heilen, × Zielen-Faktor) |
| Springen | 8,0 m/s Absprung, Schwerkraft 24 m/s² (~1,3 m Sprunghöhe) |
| Rutschen | aus dem Sprint mit C, Startgeschwindigkeit ≥ 12 m/s, bergab schneller, lenkbar, Sprung aus dem Rutschen möglich |
| Klettern über Kanten | Leertaste vor Kanten 0,7–2,3 m: hochziehen; niedrige, dünne Hindernisse (Zäune, Mauern < 1,4 m) werden übersprungen |
| Leitern | 3,6 m/s, oben automatisches Hochziehen auf die Plattform |
| Schwimmen | 3,4 m/s an der Oberfläche, Ausstieg an flachem Ufer |
| Freier Fall | 40 m/s, Sturzflug 58 m/s, Lenkung 16 m/s, Gleiter öffnet automatisch 95 m über Grund oder manuell mit Leertaste |
| Gleiten | 7,5 m/s Sinkrate, 17 m/s vorwärts |
| Niedergeschlagen (Team) | Kriechen 1,6 m/s, verliert 4 HP/s, Wiederbeleben durch Teammitglied (E halten, 4 s) |
| Fallschaden | ab 10 m Fallhöhe, 7 Schaden pro weiterem Meter |

## Kamera (`game/camera.ts`)

Schulterperspektive (rechts, mit V wechselbar), weiche Übergänge für Distanz/Schulter/FOV, Kollisionsprüfung Schulter→Kamera und
Pivot→Schulter (keine Clipping-Probleme an Wänden), Zoom beim Zielen auf das waffenspezifische ADS-FOV, Zielfernrohr-Overlay bei
Scharfschützengewehren, Rückstoß mit teilweiser Erholung, Kamerawackeln (einstellbar), Sonderkameras für Luftschiff, Freifall,
Gleiten, Emotes, Zuschauer (folgt Teammitglied bzw. Gegner) und Siegpräsentation (Orbit).

## Waffen (`combat/combat.ts`)

- Feuermodi: Automatik, Halbautomatik, Feuerstoß, Pump (Repetieren mit Animation), Repetierer, Aufladen.
- Streuung: Hüfte/ADS × Bewegung × Ducken × Luft + Bloom pro Schuss (erholt sich). Das Fadenkreuz zeigt die echte Streuung.
- Rückstoß: vertikal + zufällig horizontal, für Spieler (Kamera) und Bots (Zielrichtung) identisch.
- Treffer: Hitscan mit Kopf-Kugel und Körper-Kapsel; Schadensabfall mit Distanz; Kopfschussmultiplikator je Waffe;
  Schrotflinten mit Pellets; Scharfschützen als Projektil mit Flugzeit und Fall; Raketen/Granatwerfer mit Flächenschaden,
  Rückstoß und Abprallern; Prisma-Kugeln prallen ab; Echo-Lanze durchschlägt; Sturmbringer erzeugt Kettenblitze.
- Schaden trifft zuerst den Schild, dann die Lebenspunkte. Schleier und Fallschaden ignorieren den Schild. Kein Teambeschuss.
- Nachladen mit Magazin-/Patronen-/Trommel-Animation; Pump-Schrotflinte lädt einzeln und kann unterbrochen werden.
- Feedback: Mündungsfeuer + Licht, Leuchtspuren, Hülsenauswurf mit Physik, Einschläge je Material (Funken bei Metall, Splitter bei Holz,
  Spritzer bei Wasser) mit Einschusslöchern, Treffermarker (Kopf gelb, Eliminierung rot), Schadenszahlen, Schild-bricht-Hinweis,
  Trefferrichtungsanzeige, Kamerawackeln, individuelle Waffensounds.
- Zerstörbare Kisten (geben manchmal Munition) und explodierende Fässer; Türen lassen sich mit dem Werkzeug aufschlagen.

## Verbrauchs- & Wurfgegenstände

Heilung braucht sichtbare Zeit (Animation, Fortschritt), wird durch Schaden unterbrochen und verlangsamt die Bewegung.
Nur sinnvolle Anwendungen werden gestartet (volle Lebenspunkte → kein Verbrauch). Granaten werden im Bogen geworfen,
prallen ab und zünden nach der Zündzeit. Nebeltöpfe blockieren die Sicht der Bots tatsächlich.

## Inventar

5 Slots + Erntewerkzeug, 6 Munitionsarten mit Obergrenze, Stapeln, Tauschen bei vollem Inventar (ausgewählter Slot), Ablegen (G,
Rechtsklick, Ziehen in die Ablagezone), Umsortieren per Ziehen & Ablegen, Detailansicht mit Werten. Munition und stapelbare
Verbrauchsgegenstände werden beim Darüberlaufen automatisch aufgenommen (abschaltbar).

## Rundenablauf (`match/match.ts`)

1. Luftschiff fliegt auf zufälliger Route über die Insel; nach 4 s öffnen die Türen, am Ende werden alle ausgeworfen.
2. Freier Fall → Gleiter → Landung (Ort wird erfasst).
3. **Schleier:** 7 Phasen mit Ankündigung (weiß gestrichelt auf Karte/Minimap), Wartezeit, Bewegung und steigendem Schaden.
4. **Feindliche NPCs:** je zwei Schleier-Wächter (gepanzert, violett leuchtend, Sturmgewehr/MP/Schrotflinte) bewachen Gipfelstation,
   Fort Eisenzahn und Grauburg. Sie verteidigen ihren Posten in ~70 m Umkreis, kehren danach zurück und lassen Loot einer seltenen Truhe fallen.
   Auf der großen Karte als violette Rauten markiert. Sie zählen nicht zu den verbleibenden Spielern.
5. **Ereignisse:** „Goldrausch“-Ort (mehr seltene Truhen, golden markiert), Versorgungslieferungen am Ballon in Phase 2, 4 und 6
   (rote Rauchspur, auf der Karte markiert), dynamisches Wetter.
6. Ausscheiden: Inventar fällt als Loot heraus, Killfeed, Zuschauermodus. Im Team erst Niederschlagen, dann Ausscheiden.
7. Sieg: letzter verbleibender Spieler bzw. letztes Team → Jubel-Emote mit Kamerafahrt, Konfetti, Ergebnisbildschirm.

## Fortschritt (`core/profile.ts`, `data/progression.ts`)

XP aus Überlebenszeit, Eliminierungen, Truhen, Schaden, Platzierung, Sieg, Wiederbelebungen und Aufträgen → Spielerlevel und
Battle Pass (50 Stufen, kostenlos). Echo-Splitter (nur Spielwährung) für den Shop. Tägliche (3), wöchentliche (4) und Saison-Aufträge,
Erfolge, Karriere-Statistiken je Modus. Kosmetik ohne Spielvorteile: 9 Charaktere, 7 Rücken-Accessoires, 5 Gleiter, 5 Werkzeuge,
6 Waffen-Designs, 8 Emotes.
