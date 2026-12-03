# Spielkonzept: Lagerfeuer-Helden

Ausführliches Konzept (lebendes Dokument): https://claude.ai/code/artifact/80055940-bdfd-4fa2-93d0-d5617d34c352

## Kernidee

Tower Defense trifft Roguelike. Du beschützt ein Lagerfeuer in der Nacht.

- **Held:** steuerst du direkt (Daumen oder Maus). Er hat eine **Aura** (stärkt Verbündete
  in seiner Nähe) und eine **Spezialfähigkeit** mit Abklingzeit. Wo du ihn hinstellst,
  ist die wichtigste Entscheidung in der Welle.
- **Verbündete:** kaufst du zwischen den Wellen mit Glut aus einem Laden mit 3 Karten und
  stellst sie auf feste Felder. Drei gleiche verschmelzen zu Stufe 2.
- **Familien (Traits):** Menschen, Tiere, Gebäude. Ab 2 und 4 Stück gibt es Boni.
- **Gegner:** freundliche Nachtwesen, die zu Funken platzen. Keine Angst-Momente.

## Wo die Zahlen stehen

Alle Werte sind in `src/game/` und können ohne Programmierkenntnisse angepasst werden:

| Datei | Inhalt |
| --- | --- |
| `heroes.ts` | Helden, Auren, Spezialfähigkeiten. Neuer Held = neuer Eintrag. |
| `allies.ts` | Verbündete: Familie, Kosten, Reichweite, Schaden, Tempo |
| `traits.ts` | Familien-Boni und ihre Stufen |
| `enemies.ts` | Gegner: Leben, Tempo, Belohnung |
| `waves.ts` | Welche Gegner in welcher Welle kommen |
| `map.ts` | Wege und Aufstellfelder |
| `run.ts` | Startwerte (Glut, Feuer), Laden, Verschmelzen |

## Stand der Testversion

- [x] 2 Helden mit Aura und Fähigkeit, Auswahl im Startbildschirm
- [x] 8 Verbündete aus 3 Familien, Laden, Neu würfeln, Verschmelzen auf Stufe 2
- [x] Familien-Boni ab 2 und 4
- [x] 1 Karte mit 2 Wegen, 13 Aufstellfelder
- [x] 3 Gegnertypen und Boss, 12 Wellen
- [ ] Balancing nach ersten Testrunden
- [ ] Held kann Verbündete tragen und in der Welle umstellen
- [ ] Echte Grafiken und Sounds
- [ ] Weitere Helden und Verbündete
