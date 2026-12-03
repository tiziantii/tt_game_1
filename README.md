# Monster-Hüter 🐾

Ein eigenes Wellen-Roguelike für **Browser und Handy**. Du hütest ein kleines Monster,
das sich gegen Wellen von Gegnern wehrt. Zwischen den Wellen fütterst du es mit
Früchten, und **was es frisst, bestimmt, wozu es sich entwickelt** (Feuer, Wasser
oder Pflanze). Einfach genug für Kinder, mit genug Tiefe für Erwachsene.

**Spielen:** https://tiziantii.github.io/tt_game_1/ (sobald GitHub Pages aktiv ist, siehe unten)

## Was gerade drin ist

Eine erste Mini-Szene zum Ausprobieren: Das Monster folgt deinem Finger (oder der
Maus) und frisst Früchte. Nach 5 Früchten entwickelt es sich in die Richtung, von
der es am meisten gegessen hat, nach 12 Früchten noch einmal. Gegner und Wellen
kommen als Nächstes.

## Ordner-Übersicht

| Ordner | Wofür | Wer kümmert sich |
| --- | --- | --- |
| `src/game/` | Spielregeln ohne Grafik (Früchte, Entwicklung, später Wellen) | Programmierung + Game Design |
| `src/scenes/` | Was man auf dem Bildschirm sieht und anfasst | Programmierung |
| `public/assets/sprites/` | Bilder und Figuren | Art |
| `public/assets/sounds/` | Musik und Geräusche | Sound |
| `docs/design/` | Spielkonzept, Zahlen, Ideen | Game Design |
| `docs/qa/` | Testberichte und gefundene Fehler | QA |
| `.github/workflows/` | Automatische Prüfung und Veröffentlichung | (läuft von selbst) |

## Selbst starten (für Entwickler)

Du brauchst [Node.js](https://nodejs.org) Version 22 oder neuer.

```bash
npm install      # einmalig: lädt die Bausteine
npm run dev      # startet das Spiel lokal, Adresse steht im Terminal
npm test         # prüft die Spielregeln automatisch
npm run build    # baut die fertige Version in den Ordner dist/
```

`npm run dev` zeigt auch eine Netzwerk-Adresse an. Die kannst du auf dem Handy
im selben WLAN öffnen und direkt mit dem Finger testen.

## Wie Änderungen ins Spiel kommen

1. Jede Änderung kommt als **Pull Request** (ein Änderungsvorschlag).
2. GitHub prüft automatisch, ob das Spiel noch baut und die Tests grün sind.
3. Wenn der Vorschlag gut ist, wird er in `main` übernommen.
4. Danach wird das Spiel automatisch neu online gestellt.

### Einmalig: GitHub Pages einschalten

Damit das Spiel online erreichbar ist: im Repository auf **Settings → Pages** gehen
und bei **Source** „**GitHub Actions**“ auswählen. Mehr ist nicht nötig.

## Technik

- [Phaser 4](https://phaser.io) – Spiele-Baukasten für Browser, läuft auf Handy und PC
- [Vite](https://vite.dev) – startet und baut das Projekt schnell
- [TypeScript](https://www.typescriptlang.org) – JavaScript mit Typ-Prüfung, findet Fehler früher
- [Vitest](https://vitest.dev) – automatische Tests für die Spielregeln
