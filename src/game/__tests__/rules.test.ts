import { describe, expect, it } from 'vitest';
import { ALLIES, POOL_SIZE, allyById, drawPool } from '../allies';
import { HEROES, heroById } from '../heroes';
import { FIRE, SLOT_COUNT, SLOT_MIN_GAP, SLOT_MIN_PATH_DIST, distanceToPath, generateLayout, pathLength, pointAt, type Layout } from '../map';
import { seededRng } from '../rng';
import { Run, START_GLUT } from '../run';
import { allyStats } from '../stats';
import { TRAITS, countFamilies, nextTier, traitBonus } from '../traits';
import { TOTAL_WAVES, waveSpawns, waveTotalHp } from '../waves';

const testLayout: Layout = generateLayout(seededRng(1));

/** Zufall, der immer dieselbe Reihenfolge liefert, damit Tests stabil sind. */
const fixedRng = (values: number[]) => {
  let i = 0;
  return () => values[i++ % values.length];
};

describe('Familien-Boni (Traits)', () => {
  const menschen = TRAITS.find((t) => t.family === 'menschen')!;

  it('gibt erst ab 2 Menschen einen Bonus', () => {
    expect(traitBonus(menschen, countFamilies(['bogen']))).toBe(0);
    expect(traitBonus(menschen, countFamilies(['bogen', 'speer']))).toBe(0.2);
  });

  it('erreicht die zweite Stufe ab 4', () => {
    expect(traitBonus(menschen, countFamilies(['bogen', 'speer', 'heilerin', 'bogen']))).toBe(0.45);
    expect(nextTier(menschen, countFamilies(['bogen', 'speer', 'heilerin', 'bogen']))).toBeNull();
  });
});

describe('Werte der Verbündeten', () => {
  const ritterin = heroById('ritterin');
  const barde = heroById('barde');
  const bogen = allyById('bogen');
  const none = countFamilies([]);

  it('Ritterin-Aura erhöht den Schaden in ihrer Nähe', () => {
    expect(allyStats(bogen, 1, none, ritterin, false).damage).toBe(11);
    expect(allyStats(bogen, 1, none, ritterin, true).damage).toBe(17);
  });

  it('Barden-Aura macht Angriffe schneller', () => {
    expect(allyStats(bogen, 1, none, barde, true).cooldownMs).toBeLessThan(bogen.cooldownMs);
  });

  it('Stufe 2 ist stärker', () => {
    expect(allyStats(bogen, 2, none, ritterin, false).damage).toBe(20);
  });

  it('Gebäude-Bonus gibt allen mehr Reichweite', () => {
    const counts = countFamilies(['turm', 'brunnen']);
    expect(allyStats(bogen, 1, counts, ritterin, false).range).toBeGreaterThan(bogen.range);
  });
});

describe('Laden und Aufstellung', () => {
  it('kauft und stellt einen Verbündeten auf', () => {
    const run = new Run('ritterin', fixedRng([0]), { layout: testLayout, pool: ['bogen'] });
    expect(run.shop).toEqual(['bogen', 'bogen', 'bogen']);
    const result = run.buy(0);
    expect(result).toEqual({ ok: true, merged: false, needsSlot: true, allyId: 'bogen' });
    expect(run.place('bogen', 3)).toBe(true);
    expect(run.glut).toBe(START_GLUT - 3);
  });

  it('verschmilzt drei gleiche zu Stufe 2', () => {
    const run = new Run('ritterin', fixedRng([0]), { layout: testLayout, pool: ['bogen'] });
    run.glut = 20;
    run.buy(0);
    run.place('bogen', 0);
    run.buy(1);
    run.place('bogen', 1);
    const result = run.buy(2);
    expect(result).toEqual({ ok: true, merged: true, slot: 0 });
    expect(run.slots[0]).toEqual({ allyId: 'bogen', level: 2 });
    expect(run.slots[1]).toBeNull();
  });

  it('verweigert den Kauf ohne genug Glut', () => {
    const run = new Run('ritterin', fixedRng([0]), { layout: testLayout, pool: ['bogen'] });
    run.glut = 1;
    expect(run.buy(0)).toEqual({ ok: false, reason: 'zu-teuer' });
  });

  it('erstes Neu-Würfeln pro Pause ist gratis', () => {
    const run = new Run('ritterin', fixedRng([0.5]), { layout: testLayout, pool: ['bogen'] });
    expect(run.reroll()).toBe(true);
    expect(run.glut).toBe(START_GLUT);
    expect(run.reroll()).toBe(true);
    expect(run.glut).toBe(START_GLUT - 2);
  });

  it('Brunnen bringt Glut, Heilerin heilt das Feuer', () => {
    const run = new Run('ritterin', fixedRng([0]), { layout: testLayout, pool: ['bogen'] });
    run.slots[0] = { allyId: 'brunnen', level: 1 };
    run.slots[1] = { allyId: 'heilerin', level: 1 };
    run.fire = 10;
    const glutBefore = run.glut;
    const result = run.endWave();
    expect(result.income).toBe(2);
    expect(run.fire).toBe(12);
    expect(run.glut).toBe(glutBefore + result.reward + 2);
  });

  it('ist gewonnen nach der letzten Welle mit brennendem Feuer', () => {
    const run = new Run('ritterin');
    for (let i = 0; i < TOTAL_WAVES; i++) run.endWave();
    expect(run.won).toBe(true);
  });
});

describe('Karte und Wellen', () => {
  it('jede Runde hat eine gültige, zufällige Karte', () => {
    const seen = new Set<string>();
    for (let seed = 0; seed < 50; seed++) {
      const layout = generateLayout(seededRng(seed));
      expect(layout.slots).toHaveLength(SLOT_COUNT);
      for (const slot of layout.slots) for (const path of layout.paths) expect(distanceToPath(slot, path)).toBeGreaterThanOrEqual(SLOT_MIN_PATH_DIST);
      for (const a of layout.slots) for (const b of layout.slots) if (a !== b) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(SLOT_MIN_GAP);
      for (const path of layout.paths) expect(pointAt(path, pathLength(path) + 10)).toEqual(FIRE);
      seen.add(JSON.stringify(layout.slots));
    }
    expect(seen.size).toBeGreaterThan(40); // fast jede Runde andere Felder
  });

  it('jede Runde hat eine andere Auswahl an Verbündeten, mit jeder Familie', () => {
    const seen = new Set<string>();
    for (let seed = 0; seed < 30; seed++) {
      const pool = drawPool(seededRng(seed));
      expect(new Set(pool).size).toBe(POOL_SIZE);
      for (const f of ['menschen', 'tiere', 'gebaeude']) expect(pool.filter((id) => allyById(id).family === f).length).toBeGreaterThanOrEqual(2);
      seen.add([...pool].sort().join());
    }
    expect(seen.size).toBeGreaterThan(10);
    expect(ALLIES.length).toBeGreaterThan(POOL_SIZE);
  });

  it('Wellen werden schwerer, in der letzten kommt der Riese', () => {
    for (let w = 2; w <= TOTAL_WAVES; w++) expect(waveTotalHp(w)).toBeGreaterThan(waveTotalHp(w - 1));
    expect(waveSpawns(TOTAL_WAVES).some((s) => s.enemy === 'riese')).toBe(true);
  });

  it('alle Helden haben Aura und Spezialfähigkeit', () => {
    expect(HEROES.length).toBeGreaterThanOrEqual(1);
    for (const h of HEROES) {
      expect(h.aura.radius).toBeGreaterThan(0);
      expect(h.special.cooldownMs).toBeGreaterThan(0);
    }
  });
});
