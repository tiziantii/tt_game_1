# Spielkonzept: Monster-Hüter

Ausführliches Konzept (lebendes Dokument): https://claude.ai/code/artifact/80055940-bdfd-4fa2-93d0-d5617d34c352

## Kernidee

Wellen-Roguelike. Ein Monster wehrt sich automatisch gegen Gegnerwellen, der Spieler
steuert nur die Bewegung (Daumen oder Maus). Zwischen den Wellen wird gefüttert:
Die gewählten Früchte bestimmen, wie sich das Monster entwickelt.

## Umfang erster Prototyp

- 1 Monster mit 3 Entwicklungswegen (Feuer, Wasser, Pflanze) × 2 Stufen
- 6 Früchte (je 2 pro Weg), siehe `src/game/fruits.ts`
- 4 Spielzeug-Gegenstände
- 3 Gegnertypen + 1 Boss
- 10 Wellen, etwa 10 Minuten Spielzeit
- Automatischer Angriff, Bewegung per Daumen oder Maus

## Stand

- [x] Projektgerüst, Monster folgt dem Finger, Früchte fressen, Entwicklung
- [ ] Gegner und Wellen
- [ ] Füttern zwischen den Wellen (Auswahl statt Einsammeln)
- [ ] Spielzeug-Gegenstände
- [ ] Boss
- [ ] Echte Grafiken und Sounds
