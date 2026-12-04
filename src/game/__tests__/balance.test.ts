import { describe, expect, it } from 'vitest';
import { HEROES } from '../heroes';
import { emptyMeta, metaModifiers } from '../meta';
import { summary } from '../sim';

// Prüft grob, ob das Spiel weder zu leicht noch unmöglich ist.
// Die Tabelle erscheint in der Ausgabe von `npm run balance`.
// „frisch“ = neuer Spielstand, „voll“ = Held auf Höchststufe und Werkstatt ausgebaut.

describe('Balancing (Simulation)', () => {
  const rows = HEROES.flatMap((h) => (['nichts', 'zufall', 'clever'] as const).map((s) => ({ ...summary(h.id, s, 80), meta: 'frisch' })));
  const maxed = emptyMeta();
  for (const h of HEROES) maxed.heroes[h.id] = { exp: 1e9 };
  maxed.upgrades = { schleuder: 5, steinring: 5, vorrat: 2, schatzkarte: 3 };
  const strong = HEROES.map((h) => ({ ...summary(h.id, 'clever', 80, metaModifiers(maxed, h.id)), meta: 'voll' }));
  console.table([...rows, ...strong]);

  it('ohne Verbündete verliert man früh', () => {
    for (const r of rows.filter((r) => r.strategy === 'nichts')) expect(r.avgWave).toBeLessThan(5);
  });

  it('gutes Spielen ist schaffbar, aber schwer', () => {
    for (const r of rows.filter((r) => r.strategy === 'clever')) {
      expect(r.winRate).toBeGreaterThan(12);
      expect(r.winRate).toBeLessThan(60);
    }
  });

  it('zufälliges Spielen gewinnt (fast) nie', () => {
    for (const r of rows.filter((r) => r.strategy === 'zufall')) expect(r.winRate).toBeLessThan(15);
  });

  it('Heldenstufe und Werkstatt helfen spürbar, machen es aber nicht zu leicht', () => {
    for (const r of strong) {
      const fresh = rows.find((x) => x.heroId === r.heroId && x.strategy === 'clever')!;
      expect(r.winRate).toBeGreaterThan(fresh.winRate);
      expect(r.winRate).toBeLessThan(90);
    }
  });
});
