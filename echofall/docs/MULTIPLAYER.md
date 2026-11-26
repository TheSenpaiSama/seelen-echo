# Multiplayer – ehrlicher Stand

**Es gibt derzeit keinen Online-Multiplayer.** Alle Runden laufen lokal im Browser; alle anderen Teilnehmer (auch Teammitglieder) sind Bots.
Das Menü kennzeichnet das an mehreren Stellen („Offline gegen Bots“, Freunde-Dialog).

## Was bereits vorbereitet ist

- **Trennung von Simulation und Darstellung:** `Match.update()`, `updateMovement()`, `CombatSystem` und `BotBrain` greifen nicht auf
  Kamera, DOM oder Renderer zu. Der Spieler liefert nur `Actor.input` und einen Zielpunkt.
- **Eingabebasierte Akteure:** Spieler und Bots werden über dieselbe `ActorInput`-Struktur gesteuert – genau das, was ein Client später an
  einen Server schicken würde.
- **Deterministische Welt:** Karte, Gebäude und Lootpunkte entstehen aus einem festen Seed (`MAP_SEED`); Server und Clients würden dieselbe
  Welt erzeugen, ohne sie übertragen zu müssen.
- **Event-Bus:** Treffer, Eliminierungen, Loot usw. laufen über Ereignisse – die natürliche Schnittstelle für Netzwerknachrichten.
- **Teams, Niederschlagen/Wiederbeleben** und Spielmodi als Daten (`data/modes.ts`) sind bereits mehrspielerfähig modelliert.

## Was fehlt (geplante Schritte)

1. **Autoritativer Server** (Node.js, gleiche TypeScript-Module für Simulation): fester Tick (z. B. 30 Hz), Eingaben der Clients
   mit Sequenznummern, Zustands-Snapshots mit Delta-Kompression, Interessenbereiche (nur nahe Akteure/Loot senden).
2. **Client-Vorhersage & Abgleich** für die eigene Bewegung, **Interpolation** fremder Akteure, **Lag-Kompensation** bei Treffern
   (serverseitiges Zurückspulen der Hitboxen).
3. **Synchronisierung** von Loot (IDs existieren bereits), Truhen, Türen, zerstörbaren Objekten, Projektilen und Sturm.
4. **Dienste:** Konten, Freundesliste, Gruppen/Party, Matchmaking, Lobbys, private Matches, Wiederverbindung.
5. **Schutz gegen Manipulation:** Server entscheidet über Treffer, Loot und Bewegung (Geschwindigkeits-/Teleport-Prüfung),
   Clients senden nur Eingaben.

Keiner dieser Punkte ist implementiert. Diese Datei wird aktualisiert, sobald sich daran etwas ändert.
