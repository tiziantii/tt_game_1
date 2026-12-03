# Spielkonzept: Lagerfeuer-Helden

Ausführliches Konzept (lebendes Dokument): https://claude.ai/code/artifact/80055940-bdfd-4fa2-93d0-d5617d34c352

## Kernidee

Tower Defense trifft Roguelike. Du beschützt ein Lagerfeuer in der Nacht.

- **Held:** steuerst du direkt (Daumen oder Maus). Er hat eine **Aura** (stärkt Verbündete
  in seiner Nähe) und eine **Spezialfähigkeit** mit Abklingzeit. Wo du ihn hinstellst,
  ist die wichtigste Entscheidung in der Welle.
- **Verbündete:** kaufst du zwischen den Wellen mit Glut aus einem Laden mit 3 Karten und
  stellst sie frei auf die Wiese. Gekaufte warten auf der Bank (6 Plätze). Wie viele
  gleichzeitig kämpfen, bestimmt das **Level** (Level 1 = Held + 1 Verbündeter). Level
  steigt durch EXP (jede Welle 2, oder 4 EXP für 4 Glut kaufen). Drei gleiche verschmelzen
  zu Stufe 2, drei von Stufe 2 zu Stufe 3.
- **Familien (Traits):** Menschen, Tiere, Gebäude. Ab 2 und 4 Stück auf der Wiese gibt es
  Boni. Später kommen weitere Familien/Klassen dazu (neuer Eintrag in `traits.ts`).
- **Gegner:** freundliche Nachtwesen, die zu Funken platzen. Keine Angst-Momente.

## Wo die Zahlen stehen

Alle Werte sind in `src/game/` und können ohne Programmierkenntnisse angepasst werden:

| Datei | Inhalt |
| --- | --- |
| `heroes.ts` | Helden, Auren, Spezialfähigkeiten. Neuer Held = neuer Eintrag. |
| `allies.ts` | Verbündete: Familie, Kosten, Reichweite, Schaden, Tempo |
| `traits.ts` | Familien-Boni und ihre Stufen |
| `enemies.ts` | Gegner und Bosse: Leben, Tempo, Rüstung, Belohnung, Besonderheiten |
| `waves.ts` | Welche Gegner in welcher Welle kommen |
| `map.ts` | Erzeugt jede Runde einen neuen Weg und prüft, wo man aufstellen darf |
| `items.ts` | Gegenstände, Stufen, Kisten, Rucksack |
| `combat.ts` | Ablauf des Kampfs (wer trifft wen, Kisten, Boss-Besonderheiten) |
| `sim.ts` | Balancing-Simulation mit Computer-Spielern |
| `songs.ts` | Die Musik als Noten (Lager ruhig, Welle abenteuerlich) |
| `run.ts` | Startwerte (Glut, Feuer), Level und EXP, Laden, Bank, Verschmelzen |

## Stand der Testversion

- [x] 2 Helden mit Aura und Fähigkeit, Auswahl im Startbildschirm
- [x] 12 Verbündete aus 3 Familien (pro Runde 8 zufällig), Laden, Neu würfeln (nur das erste Mal gratis), Verschmelzen bis Stufe 3
- [x] Familien-Boni ab 2 und 4
- [x] Jede Runde ein neu erzeugter Weg, Verbündete frei aufstellbar
- [x] Level mit EXP bestimmt die Teamgröße, Bank mit 6 Plätzen
- [x] 5 Gegnerarten (pro Runde 3), 20 Wellen, Bosse in Welle 5, 10, 15, 20
- [x] Kisten (Holz, Gold) und 16 Gegenstände in 5 Stufen, Rucksack mit 6 Plätzen
- [x] Ziehen und Ablegen, Kauf jederzeit abbrechbar, Verkaufen, Glut-Anzeige mit Flamme
- [x] Zufall pro Runde: Weg, Auswahl der Verbündeten, Gegnerarten
- [x] Erstes grobes Balancing per Simulation
- [ ] Feines Balancing nach echten Testrunden
- [ ] Held kann Verbündete tragen und in der Welle umstellen
- [x] Eigene Musik für Lager und Welle, Ton-aus-Knopf
- [x] Karten im Laden sperren
- [ ] Geräusche (Treffer, Kaufen, Level)
- [ ] Weitere Helden und Verbündete

## Balancing

`npm run balance` lässt Computer-Spieler je 100 Runden pro Held spielen:

| Spielweise | Ziel | Stand (3.12.2026) |
| --- | --- | --- |
| nichts kaufen | verliert in Welle 2 bis 3 | Ø Welle 2,9 |
| zufällig kaufen und aufstellen | kommt etwa bis zur Hälfte | Ø Welle 11, kaum Siege |
| überlegt kaufen, sammeln und verschmelzen | gewinnt oft, aber nicht immer | 51–72 % Siege |

Stand mit 20 Wellen, Level/Team und Verschmelzen bis Stufe 3. Seit es Stufe 3 gibt, ist
gezieltes Sammeln von 3 gleichen der wichtigste Trick, deshalb liegen „zufällig“ und
„überlegt“ weiter auseinander als vorher. Gegner werden pro Welle um 16 % zäher
(`HP_GROWTH` in `waves.ts`).
Das ist der wichtigste Regler.
