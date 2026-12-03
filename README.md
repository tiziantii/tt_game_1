# Lagerfeuer-Helden 🔥

Ein eigenes Wellen-Spiel für **Browser und Handy**, eine Mischung aus Tower Defense
und Roguelike. Du beschützt ein Lagerfeuer durch die Nacht. Dein **Held** hat eine
**Aura**, die Verbündete in seiner Nähe stärker macht, und eine **Spezialfähigkeit**.
Zwischen den Wellen kaufst du **Verbündete** (Menschen, Tiere, Gebäude) und stellst
sie auf. Genug aus einer Familie ergeben **Familien-Boni**, drei gleiche verschmelzen
zu einer stärkeren Stufe. Einfach für Kinder, mit Tiefe für Jugendliche und Erwachsene.

**Spielen:** https://tiziantii.github.io/tt_game_1/

## Was in der Testversion drin ist

- **2 Helden:** Ritterin Mara (Aura: +50 % Schaden, Fähigkeit: Schildstoß) und
  Barde Linus (Aura: schnellere Angriffe, Fähigkeit: Schlaflied)
- **Jede Runde ist anders:** zufällige Karte (3 Wege-Vorlagen, auch gespiegelt), neu verteilte
  Aufstellfelder und eine zufällige Auswahl von 8 aus 12 Verbündeten
- **12 Verbündete** in 3 Familien, Laden mit 3 Karten, einmal pro Pause gratis neu würfeln
- **Familien-Boni** ab 2 und 4 Stück: Menschen mehr Schaden, Tiere schneller, Gebäude mehr Reichweite für alle
- **Verschmelzen:** 3 gleiche ergeben Stufe 2 (★★)
- **12 Wellen** mit 3 Gegnertypen, in der letzten kommt der Nachtriese
- Glut (Spielwährung) gibt es für besiegte Gegner und überstandene Wellen. Kein Echtgeld.

**So spielst du:** Im Lager auf eine Karte tippen (kaufen), dann auf ein freies Feld
(aufstellen). Einen aufgestellten Verbündeten antippen und dann ein freies Feld, um ihn
umzustellen. „Los!“ startet die Welle. In der Welle mit dem Finger den Helden bewegen,
damit seine Aura die richtigen Verbündeten stärkt, und die Fähigkeit im richtigen Moment nutzen.

## Ordner-Übersicht

| Ordner | Wofür | Wer kümmert sich |
| --- | --- | --- |
| `src/game/` | Spielregeln und Zahlen ohne Grafik: Helden, Verbündete, Familien, Gegner, Wellen, Karte | Game Design + Programmierung |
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
npm run balance  # Computer-Spieler spielen 600 Runden und zeigen, wie schwer es ist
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
