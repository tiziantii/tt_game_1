import { describe, expect, it } from 'vitest';
import { HEROES } from '../heroes';
import { summary } from '../sim';

// Prüft grob, ob das Spiel weder zu leicht noch unmöglich ist.
// Die Tabelle erscheint in der Ausgabe von `npm run balance`.

describe('Balancing (Simulation)', () => {
  const rows = HEROES.flatMap((h) => (['nichts', 'zufall', 'clever'] as const).map((s) => summary(h.id, s, 100)));
  console.table(rows);

  it('ohne Verbündete verliert man früh', () => {
    for (const r of rows.filter((r) => r.strategy === 'nichts')) expect(r.avgWave).toBeLessThan(4);
  });

  it('gutes Spielen ist schaffbar, aber nicht garantiert', () => {
    for (const r of rows.filter((r) => r.strategy === 'clever')) {
      expect(r.winRate).toBeGreaterThan(30);
      expect(r.winRate).toBeLessThan(100);
    }
  });

  it('zufälliges Spielen gewinnt selten', () => {
    for (const r of rows.filter((r) => r.strategy === 'zufall')) expect(r.winRate).toBeLessThan(40);
  });
});
