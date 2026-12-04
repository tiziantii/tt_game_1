import { describe, expect, it } from 'vitest';
import { TIER_COPIES, allyById, tierOdds } from '../allies';
import { generateLayout } from '../map';
import { seededRng } from '../rng';
import { MAX_LEVEL, Run } from '../run';

// Gemeinsamer Einheiten-Beutel: begrenzte Kopien pro Verbündetem, Seltenheit nach Level.

const layout = generateLayout(seededRng(1));
const pool = ['bogen', 'fackel', 'eule', 'laterne', 'speer', 'wolf', 'turm', 'katapult'];

describe('Einheiten-Beutel', () => {
  it('Kaufen nimmt Kopien aus dem Beutel, Verkaufen legt sie zurück', () => {
    const run = new Run('ritterin', seededRng(5), { layout, pool: ['bogen'] });
    const full = TIER_COPIES[allyById('bogen').tier];
    expect(run.remainingCopies('bogen')).toBe(full - 3); // 3 liegen im Laden
    run.glut = 10;
    const bought = run.buy(0);
    if (!bought.ok) throw new Error();
    expect(run.remainingCopies('bogen')).toBe(full - 3); // 1 gekauft, 2 im Laden
    run.rollShop();
    expect(run.remainingCopies('bogen')).toBe(full - 4);
    run.sell(bought.uid);
    expect(run.remainingCopies('bogen')).toBe(full - 3);
  });

  it('ist der Beutel leer, taucht die Einheit nicht mehr im Laden auf', () => {
    const run = new Run('ritterin', seededRng(6), { layout, pool: ['bogen', 'fackel'] });
    const copies = TIER_COPIES[1];
    // Fast alle Bogenschützinnen sind schon im Team
    run.bench[0] = { uid: 90, allyId: 'bogen', level: 3, copies: 9 };
    run.bench[1] = { uid: 91, allyId: 'bogen', level: 2, copies: copies - 9 };
    for (let i = 0; i < 30; i++) {
      run.rollShop();
      expect(run.shop).not.toContain('bogen');
    }
    expect(run.remainingCopies('bogen')).toBe(0);
  });

  it('verschmolzene Einheiten zählen alle ihre Kopien', () => {
    const run = new Run('ritterin', seededRng(7), { layout, pool: ['bogen'] });
    run.glut = 50;
    for (let i = 0; i < 3; i++) {
      run.rollShop();
      run.buy(0);
    }
    expect(run.allUnits()).toEqual([expect.objectContaining({ level: 2, copies: 3 })]);
  });

  it('auf Level 1 gibt es nur einfache Einheiten, später auch seltene', () => {
    const low = new Run('ritterin', seededRng(8), { layout, pool });
    for (let i = 0; i < 40; i++) {
      low.rollShop();
      for (const id of low.shop) if (id) expect(allyById(id).tier).toBe(1);
    }
    const high = new Run('ritterin', seededRng(9), { layout, pool });
    high.level = MAX_LEVEL;
    const seen = new Set<number>();
    for (let i = 0; i < 40; i++) {
      high.rollShop();
      for (const id of high.shop) if (id) seen.add(allyById(id).tier);
    }
    expect(seen.has(3)).toBe(true);
  });

  it('Chancen pro Level ergeben immer 100 %', () => {
    for (let level = 1; level <= MAX_LEVEL; level++) expect(tierOdds(level).reduce((a, b) => a + b, 0)).toBe(100);
  });

  it('jede Runde hat jede Seltenheit mindestens einmal im Beutel', () => {
    for (let seed = 0; seed < 30; seed++) {
      const run = new Run('ritterin', seededRng(seed));
      expect(new Set(run.pool.map((id) => allyById(id).tier)).size).toBe(3);
    }
  });
});
