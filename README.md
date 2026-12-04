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
- **Gegner kommen als Masse von vorne:** Die Nachtwesen kommen in großen Gruppen oben aus dem Wald
  (ab Welle 3 oft zwei Gruppen gleichzeitig von links und rechts) und laufen direkt zum Lagerfeuer.
  Dort pusten sie jede Sekunde, bis sie platzen. **Die Welle endet, sobald der letzte Gegner geplatzt ist.**
  Oben steht, wie viele noch übrig sind. Gegner laufen um Steine und Verbündete herum: Mit der Aufstellung lenkt man die Masse.
- **Familie und Rolle:** Jeder Verbündete hat zwei Eigenschaften: eine Familie (Menschen, Tiere, Gebäude)
  und eine Rolle (Schützen, Kämpfer, Zauber, Helfer). Beide geben ab 2 auf der Wiese einen Bonus, also
  lohnen sich Einheiten, die in beides passen. Das kleine Abzeichen (S, K, Z, H) zeigt die Rolle.
  - Schützen: Chance auf einen 2. Schuss. Treffen auch Flieger.
  - Kämpfer: mehr Schaden, durchbrechen Panzer, erreichen aber **keine Flieger**.
  - Zauber: Verlangsamen, Flächen, Ketten und Erschrecken wirken stärker.
  - Helfer: das Feuer heilt nach jeder Welle.
- **Gegner mit Schwächen:** Nebelgeist und Sturmeule fliegen (Schützen nötig), der Panzerkäfer hat
  einen Panzer (Kämpfer nötig), Flitzer kommen schnell in Massen (Zauber helfen). Eine Sorte allein reicht nicht.
- **Held und Verbündete spielen zusammen:** Jeder Held führt eine Rolle an (Waldläuferin: Schützen,
  Ritterin: Kämpfer, Barde: Zauber). Er zählt für diesen Bonus als 1 Verbündeter mit, und seine
  Spezialfähigkeit feuert diese Verbündeten in seiner Nähe an: 4 Sekunden doppelt so schnell.
- **Lagerfeuer mit Funkenschleuder:** Das Feuer schießt selbst auf Gegner in seiner Nähe.
- **Jede Runde ist anders:** Neue Steine auf der Wiese, eine zufällige Auswahl aus den freigeschalteten Verbündeten (höchstens 10, jede Rolle dabei) und 3 Gegnerarten
- **Einheiten-Beutel (wie bei Auto-Battlern):** Von jedem Verbündeten gibt es nur eine feste Anzahl
  Kopien (◆ 12, ◆◆ 10, ◆◆◆ 9). Die Karte zeigt, wie viele noch im Beutel sind. Verkaufen legt sie zurück.
  Die Edelsteine oben links zeigen die Seltenheit. Höheres Level = seltenere, stärkere Karten
  (Level antippen zeigt die Chancen).
- **Kurze und lange Nacht:** Am Anfang dauert eine Nacht **10 Wellen** (Bosse in Welle 5 und 10, Gegner etwas zäher).
  Nach dem ersten Sieg kann man im Startmenü die **lange Nacht** mit **20 Wellen** wählen
  (Bosse in Welle 5, 10, 15 und 20: Nebelkröte, Sturmeule, Schneeball-Troll, Nachtriese).
- **Sanfter Start:** In Welle 1 und 2 kann das Feuer nicht ausgehen, so lernt man in Ruhe.
- **Kisten und Gegenstände:** Gegner lassen manchmal eine Holzkiste fallen, Bosse immer eine
  Goldkiste. Nach der Welle wählt man 1 von 3 Gegenständen für den Rucksack (6 Plätze).
  Stufen: Gewöhnlich (grau), Ungewöhnlich (grün), Selten (blau), Episch (lila), Legendär (gold)
- **Level und Team:** Am Anfang darf nur 1 Verbündeter neben dem Helden kämpfen. Jede Welle gibt
  EXP, das Level steigt von selbst. Jedes Level = 1 Platz mehr im Team (bis Level 8).
- **Bank:** 6 Plätze für gekaufte Verbündete, die gerade nicht kämpfen
- **Familien-Boni** ab 2 und 4 Stück auf der Wiese: Menschen mehr Schaden, Tiere schneller,
  Gebäude mehr Reichweite für alle. Oben steht immer, was gerade wirkt.
- **Verschmelzen:** 3 gleiche ergeben Stufe 2 (★★), 3 von Stufe 2 ergeben Stufe 3 (★★★).
  Dabei zählen Bank und Wiese zusammen.
- **Neu würfeln:** Nur das allererste Mal ist gratis (gut sichtbar mit „GRATIS“), danach 1 Glut.
- **Karten sperren** (ab der 2. Runde): Das kleine Schloss oben rechts auf einer Karte hält sie fest. Gesperrte
  Karten bleiben beim Neu-Würfeln und nach der Welle liegen, bis man sie kauft oder entsperrt.
- **Musik:** Eigene, ruhige Melodie im Lager („Glühwürmchen-Ruh“) und eine abenteuerliche
  während der Welle („Aufbruch in die Nacht“), im Stil alter Handheld-Spiele. Die Noten stehen
  in `src/game/songs.ts`. Der runde ♪-Knopf oben schaltet die Musik aus und merkt sich das.
- **Glut** (Spielwährung in der Runde) ist knapp: etwas pro Welle, selten von Gegnern, dazu
  ab der 3. Runde **Zinsen** (je 10 gesparte Glut +1, höchstens +2). Verbündete kosten 1 bis 3 Glut. Kein Echtgeld.
- **Fortschritt über alle Runden** (wird im Browser gespeichert):
  - **Mondsteine** gibt es am Ende jeder Runde (mehr für Bosse und Sieg). In der **Werkstatt** im
    Startmenü kauft man damit dauerhafte Verbesserungen: Funkenschleuder, Steinring (mehr Feuer),
    Glutvorrat (mehr Start-Glut), Schatzkarte (mehr Kisten).
  - **Heldenstufe** (bis 10): Jede Runde gibt dem gespielten Helden Helden-EXP. Jede Stufe macht
    ihn stärker, und auf Stufe 2, 4, 6, 8 und 10 lernt er ein neues **Talent**
    (z. B. Mara: Wirbelschlag, Linus: Wiegenlied). „Talente“ im Startmenü zeigt alle.
  - **Verbündete freischalten:** Man startet mit 8 einfachen Verbündeten (Bogenschützin, Fackelträgerin,
    Trommler, Eule, Stachel-Igel, Wolf, Schlaflaterne, Wachturm). Im Startmenü unter „Verbündete“ schaltet man
    mit Mondsteinen 9 weitere frei, z. B. Fuchs (markiert Gegner), Glockenturm (Gegner bleiben kurz stehen)
    und Sternenzauberin (Funke springt von Gegner zu Gegner).
  - **Waffenkammer** (3 Plätze): Am Ende einer Runde kann man die gefundene Heldenwaffe in die
    Waffenkammer legen. Zu Beginn der nächsten Runde nimmt man eine davon mit.
  - **Skins** für die Helden: Platz ist vorbereitet, Inhalte folgen später.
- **Mehr Leben:** Figuren atmen, springen beim Angriff nach vorn und schauen zum Ziel, der Held
  kippt beim Laufen, Gegner watscheln, blitzen bei Treffern und schlafen am Ende ein, Funken steigen aus dem Feuer.

**So spielst du:**
- **Sofort loslegen:** Beim allerersten Start geht es direkt ins Spiel, ohne Menü.
- **„Neu!“-Karten:** Jede neue Regel und jeder neue Gegner wird genau dann kurz erklärt, wenn er zum
  ersten Mal vorkommt (Schloss, Zinsen, Kisten, Familien, Waffenkammer). Danach nie wieder.
- **Einheit antippen** zeigt eine Info-Karte mit Schaden, Reichweite und Tempo.
- **Feuer-Balken** direkt am Lagerfeuer, und der Rand blinkt rot, wenn das Feuer getroffen wird.
- **Tempo ×2:** Der Knopf unten rechts spielt Wellen doppelt so schnell und merkt sich das.
- Die Laden-Karten zeigen, wie viele aus der Familie schon da sind (grün = einer fehlt noch zum Bonus),
  und Punkte (●○) zeigen, wie nah man am Verschmelzen ist.
- **Erste Schritte:** In den ersten zwei Runden zeigt ein hüpfender gelber Pfeil immer genau den
  nächsten Schritt (Karte kaufen → auf die Wiese ziehen → „Los!“), statt einer langen Textwand.
- **Team füllt sich selbst auf:** Sind beim Start der Welle noch Plätze im Team frei, stellen sich
  wartende Verbündete von der Bank selbst vor das Feuer (wie bei Auto-Battlern). So kämpft niemand aus Versehen allein.
- **Aufgeräumte Anzeige:** Familien-Felder erscheinen erst, wenn eine Familie auf der Wiese steht, der Rucksack
  erst mit dem ersten Gegenstand, und die Karte zeigt die Beutel-Zahl nur, wenn es knapp wird („Nur noch 2“).
- Karte im Laden **antippen = kaufen**. Der Verbündete landet auf der **Bank**.
  Man kann die Karte auch direkt auf die Wiese ziehen.
- Von der Bank **frei auf die Wiese ziehen**, überall wo Platz ist (nicht an den Waldrand, nicht auf Steine, nicht ins Feuer).
  Grün = hier geht es, Rot = hier nicht. Der Kreis zeigt die Reichweite.
  Statt Ziehen geht auch: Einheit antippen, dann auf die Wiese oder einen Bankplatz tippen.
- Einheiten auf die Bank zurücklegen (tauscht, wenn besetzt) oder **auf den Laden ziehen zum Verkaufen**.
- Den Helden kannst du im Lager ziehen oder ins Leere tippen, damit er dorthin läuft.
- „Los!“ startet die Welle. In der Welle **irgendwo auf der Wiese wischen**: Der Held bewegt sich sofort
  um dieselbe Strecke (wie ein unsichtbarer Joystick), der Finger verdeckt ihn nicht. Kurz tippen = Held läuft dorthin.
- Oben: Welle, Feuer, Glut, Level mit EXP-Balken, Team-Größe, Rucksack und bis zu 4 Familien- und
  Rollen-Boni (antippen zeigt eine Erklärung).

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
