import { describe, expect, it } from 'vitest';
import { STARTER_ALLIES } from '../allies';
import { HEROES } from '../heroes';
import { emptyMeta, metaModifiers } from '../meta';
import { summary, type SimSetup } from '../sim';

// Prüft grob, ob das Spiel weder zu leicht noch unmöglich ist.
// Die Tabelle erscheint in der Ausgabe von `npm run balance`.
// „neu“ = allererste Runden: kurze Nacht (10 Wellen), nur die 6 Start-Verbündeten, keine Zinsen.
// „voll“ = Held auf Höchststufe, Werkstatt ausgebaut, alle Verbündeten, lange Nacht (20 Wellen).

const RUNS = 60;
const beginner: SimSetup = { night: 'kurz', available: STARTER_ALLIES, interest: false };
const veteran: SimSetup = { night: 'lang' };

describe('Balancing (Simulation)', () => {
  const rows = HEROES.flatMap((h) => (['nichts', 'zufall', 'clever'] as const).map((s) => ({ ...summary(h.id, s, RUNS, undefined, beginner), meta: 'neu' })));
  const maxed = emptyMeta();
  for (const h of HEROES) maxed.heroes[h.id] = { exp: 1e9 };
  maxed.upgrades = { schleuder: 5, steinring: 5, vorrat: 2, schatzkarte: 3 };
  const fresh20 = HEROES.map((h) => ({ ...summary(h.id, 'clever', RUNS, undefined, veteran), meta: 'frisch, lang' }));
  const strong = HEROES.map((h) => ({ ...summary(h.id, 'clever', RUNS, metaModifiers(maxed, h.id), veteran), meta: 'voll, lang' }));
  console.table([...rows, ...fresh20, ...strong]);

  it('ohne Verbündete verliert man früh', () => {
    for (const r of rows.filter((r) => r.strategy === 'nichts')) expect(r.avgWave).toBeLessThan(5);
  });

  // Die kurze Nacht ist die „Lern-Nacht“: Wer sinnvoll spielt, schafft sie fast immer.
  // Nach dem ersten Sieg gibt es die lange Nacht als echte Herausforderung.
  it('die kurze Nacht ist für Einsteiger mit gutem Spiel gut schaffbar', () => {
    for (const r of rows.filter((r) => r.strategy === 'clever')) expect(r.winRate).toBeGreaterThan(60);
  });

  it('zufälliges Spielen gewinnt selten', () => {
    for (const r of rows.filter((r) => r.strategy === 'zufall')) expect(r.winRate).toBeLessThan(40);
  });

  it('die lange Nacht bleibt eine Herausforderung, Fortschritt hilft spürbar', () => {
    for (const r of strong) {
      const fresh = fresh20.find((x) => x.heroId === r.heroId)!;
      expect(fresh.winRate).toBeLessThan(60);
      expect(r.winRate).toBeGreaterThan(fresh.winRate);
      expect(r.winRate).toBeLessThan(95);
    }
  });
});
