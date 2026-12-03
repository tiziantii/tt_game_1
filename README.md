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
- **Jede Runde ist anders:** Die Karte wird neu erzeugt (ein Weg mit zufälligen Kurven), dazu eine zufällige Auswahl von 8 aus 12 Verbündeten und 3 Gegnerarten
- **20 Wellen**, Bosse in Welle 5, 10, 15 und 20 (Nebelkröte, Sturmeule, Schneeball-Troll, Nachtriese)
- **Kisten und Gegenstände:** Gegner lassen manchmal eine Holzkiste fallen, Bosse immer eine
  Goldkiste. Nach der Welle wählt man 1 von 3 Gegenständen für den Rucksack (6 Plätze).
  Stufen: Gewöhnlich (grau), Ungewöhnlich (grün), Selten (blau), Episch (lila), Legendär (gold)
- **Level und Team:** Am Anfang darf nur 1 Verbündeter neben dem Helden kämpfen. Jede Welle gibt
  EXP, und man kann EXP für Glut kaufen. Jedes Level = 1 Platz mehr im Team (bis Level 8).
- **Bank:** 6 Plätze für gekaufte Verbündete, die gerade nicht kämpfen
- **Familien-Boni** ab 2 und 4 Stück auf der Wiese: Menschen mehr Schaden, Tiere schneller,
  Gebäude mehr Reichweite für alle. Oben steht immer, was gerade wirkt.
- **Verschmelzen:** 3 gleiche ergeben Stufe 2 (★★), 3 von Stufe 2 ergeben Stufe 3 (★★★).
  Dabei zählen Bank und Wiese zusammen.
- **Neu würfeln:** Nur das allererste Mal ist gratis (gut sichtbar mit „GRATIS“), danach 2 Glut.
- **Karten sperren:** Das kleine Schloss oben rechts auf einer Karte hält sie fest. Gesperrte
  Karten bleiben beim Neu-Würfeln und nach der Welle liegen, bis man sie kauft oder entsperrt.
- **Musik:** Eigene, ruhige Melodie im Lager („Glühwürmchen-Ruh“) und eine abenteuerliche
  während der Welle („Aufbruch in die Nacht“), im Stil alter Handheld-Spiele. Die Noten stehen
  in `src/game/songs.ts`. Der runde ♪-Knopf oben schaltet die Musik aus und merkt sich das.
- Glut (Spielwährung) gibt es für besiegte Gegner und überstandene Wellen. Kein Echtgeld.

**So spielst du:**
- Karte im Laden **antippen = kaufen**. Der Verbündete landet auf der **Bank**.
  Man kann die Karte auch direkt auf die Wiese ziehen.
- Von der Bank **frei auf die Wiese ziehen**, überall wo Platz ist (nicht auf den Weg, nicht ins Feuer).
  Grün = hier geht es, Rot = hier nicht. Der Kreis zeigt die Reichweite.
  Statt Ziehen geht auch: Einheit antippen, dann auf die Wiese oder einen Bankplatz tippen.
- Einheiten auf die Bank zurücklegen (tauscht, wenn besetzt) oder **auf den Laden ziehen zum Verkaufen**.
- „EXP +4“ kauft Erfahrung für 4 Glut. Neues Level = größeres Team.
- Den Helden kannst du im Lager ziehen oder ins Leere tippen, damit er dorthin läuft.
- „Los!“ startet die Welle. In der Welle mit dem Finger den Helden bewegen und die Fähigkeit nutzen.
- Oben: Welle, Feuer, Glut, Level mit EXP-Balken, Team-Größe, Rucksack und die Familien-Boni
  (antippen zeigt eine Erklärung).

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
