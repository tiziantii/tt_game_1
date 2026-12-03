import { describe, expect, it } from 'vitest';
import { allyById } from '../allies';
import { HEROES, heroById } from '../heroes';
import { FIRE, PATHS, SLOTS, distanceToPath, pathLength, pointAt } from '../map';
import { Run, START_GLUT } from '../run';
import { allyStats } from '../stats';
import { TRAITS, countFamilies, nextTier, traitBonus } from '../traits';
import { TOTAL_WAVES, waveSpawns, waveTotalHp } from '../waves';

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
    expect(allyStats(bogen, 1, none, ritterin, false).damage).toBe(10);
    expect(allyStats(bogen, 1, none, ritterin, true).damage).toBe(15);
  });

  it('Barden-Aura macht Angriffe schneller', () => {
    expect(allyStats(bogen, 1, none, barde, true).cooldownMs).toBeLessThan(bogen.cooldownMs);
  });

  it('Stufe 2 ist stärker', () => {
    expect(allyStats(bogen, 2, none, ritterin, false).damage).toBe(18);
  });

  it('Gebäude-Bonus gibt allen mehr Reichweite', () => {
    const counts = countFamilies(['turm', 'brunnen']);
    expect(allyStats(bogen, 1, counts, ritterin, false).range).toBeGreaterThan(bogen.range);
  });
});

describe('Laden und Aufstellung', () => {
  it('kauft und stellt einen Verbündeten auf', () => {
    const run = new Run('ritterin', fixedRng([0]));
    expect(run.shop).toEqual(['bogen', 'bogen', 'bogen']);
    const result = run.buy(0);
    expect(result).toEqual({ ok: true, merged: false, needsSlot: true, allyId: 'bogen' });
    expect(run.place('bogen', 3)).toBe(true);
    expect(run.glut).toBe(START_GLUT - 3);
  });

  it('verschmilzt drei gleiche zu Stufe 2', () => {
    const run = new Run('ritterin', fixedRng([0]));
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
    const run = new Run('ritterin', fixedRng([0]));
    run.glut = 1;
    expect(run.buy(0)).toEqual({ ok: false, reason: 'zu-teuer' });
  });

  it('erstes Neu-Würfeln pro Pause ist gratis', () => {
    const run = new Run('ritterin', fixedRng([0.5]));
    expect(run.reroll()).toBe(true);
    expect(run.glut).toBe(START_GLUT);
    expect(run.reroll()).toBe(true);
    expect(run.glut).toBe(START_GLUT - 2);
  });

  it('Brunnen bringt Glut, Heilerin heilt das Feuer', () => {
    const run = new Run('ritterin', fixedRng([0]));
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
  it('kein Aufstellfeld liegt auf einem Weg', () => {
    for (const slot of SLOTS) for (const path of PATHS) expect(distanceToPath(slot, path)).toBeGreaterThan(55);
  });

  it('beide Wege enden am Lagerfeuer', () => {
    for (const path of PATHS) expect(pointAt(path, pathLength(path) + 10)).toEqual(FIRE);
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
