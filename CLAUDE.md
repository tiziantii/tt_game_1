# Hinweise für Claude

- Projekt: Lagerfeuer-Helden (früher Monster-Hüter), eine eigene Mischung aus Tower Defense und Roguelike für Browser und Handy (Phaser 4 + Vite + TypeScript).
- Der Besitzer schreibt Deutsch und ist kein Entwickler: README, Doku und Kommentare auf Deutsch, einfach erklärt.
- Spielregeln ohne Grafik gehören nach `src/game/` und bekommen Tests in `src/game/__tests__/`.
- Szenen (Darstellung, Eingabe) liegen in `src/scenes/`. Spielfeld ist 720×1280 Hochformat, skaliert per FIT.
- Steuerung muss mit Touch UND Maus funktionieren.
- Vor jedem Pull Request: `npm test` und `npm run build` müssen grün sein.
- Änderungen immer als Pull Request, nie direkt auf `main`.
- Keine fremden Spiele nachbauen (Namen, Figuren, Grafik, Musik).
- Spielinhalte (Helden, Verbündete, Familien, Gegner, Wellen) sind Daten in `src/game/*.ts`. Neue Inhalte dort als Einträge ergänzen, nicht in die Szene schreiben.
- Zielgruppe Kinder und Jugendliche: keine Gewalt-Darstellung (Gegner platzen zu Funken), Spielwährung nur im Spiel verdient, kein Echtgeld.
