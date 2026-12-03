import { describe, expect, it } from 'vitest';
import { ALLIES, POOL_SIZE, allyById, drawPool } from '../allies';
import { HEROES, heroById } from '../heroes';
import { FIRE, SLOT_COUNT, SLOT_MIN_GAP, SLOT_MIN_PATH_DIST, distanceToPath, generateLayout, pathLength, pointAt, type Layout } from '../map';
import { seededRng } from '../rng';
import { Run, START_GLUT } from '../run';
import { allyStats } from '../stats';
import { TRAITS, countFamilies, nextTier, traitBonus } from '../traits';
import { TOTAL_WAVES, isBossWave, waveSpawns, waveTotalHp } from '../waves';
import { ENEMIES } from '../enemies';
import { BACKPACK_SIZE, chestChoices, type OwnedItem } from '../items';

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
    const result = run.buy(0, 3);
    expect(result).toEqual({ ok: true, merged: false, slot: 3 });
    expect(run.slots[3]).toEqual({ allyId: 'bogen', level: 1 });
    expect(run.glut).toBe(START_GLUT - 3);
  });

  it('verschmilzt drei gleiche zu Stufe 2', () => {
    const run = new Run('ritterin', fixedRng([0]), { layout: testLayout, pool: ['bogen'] });
    run.glut = 20;
    run.buy(0, 0);
    run.buy(1, 1);
    expect(run.wouldMerge(2)).toBe(true);
    const result = run.buy(2, null);
    expect(result).toEqual({ ok: true, merged: true, slot: 0 });
    expect(run.slots[0]).toEqual({ allyId: 'bogen', level: 2 });
    expect(run.slots[1]).toBeNull();
  });

  it('verweigert den Kauf ohne genug Glut', () => {
    const run = new Run('ritterin', fixedRng([0]), { layout: testLayout, pool: ['bogen'] });
    run.glut = 1;
    expect(run.buy(0, 0)).toEqual({ ok: false, reason: 'zu-teuer' });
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

  it('20 Wellen, Bosse in Welle 5, 10, 15 und 20', () => {
    const roster = ['kobold', 'flitzer', 'kaefer'] as const;
    for (let w = 2; w <= TOTAL_WAVES; w++) if (!isBossWave(w - 1)) expect(waveTotalHp(w, [...roster])).toBeGreaterThan(waveTotalHp(w - 1, [...roster]));
    for (const w of [5, 10, 15, 20]) expect(waveSpawns(w, [...roster]).some((s) => ENEMIES[s.enemy].boss)).toBe(true);
    for (const w of [4, 9, 14]) expect(waveSpawns(w, [...roster]).some((s) => ENEMIES[s.enemy].boss)).toBe(false);
    expect(waveSpawns(TOTAL_WAVES, [...roster]).some((s) => s.enemy === 'riese')).toBe(true);
  });

  it('alle Helden haben Aura und Spezialfähigkeit', () => {
    expect(HEROES.length).toBeGreaterThanOrEqual(1);
    for (const h of HEROES) {
      expect(h.aura.radius).toBeGreaterThan(0);
      expect(h.special.cooldownMs).toBeGreaterThan(0);
    }
  });
});

describe('Mehr Laden-Komfort', () => {
  it('bezahlt erst, wenn ein Feld gewählt ist (abbrechen kostet nichts)', () => {
    const run = new Run('ritterin', fixedRng([0]), { layout: testLayout, pool: ['bogen'] });
    run.slots[2] = { allyId: 'speer', level: 1 };
    expect(run.buy(0, 2)).toEqual({ ok: false, reason: 'feld-belegt' });
    expect(run.glut).toBe(START_GLUT);
  });

  it('tauscht beim Umstellen auf ein belegtes Feld', () => {
    const run = new Run('ritterin', fixedRng([0]), { layout: testLayout, pool: ['bogen'] });
    run.slots[0] = { allyId: 'speer', level: 1 };
    run.slots[1] = { allyId: 'wolf', level: 1 };
    run.move(0, 1);
    expect(run.slots[0]?.allyId).toBe('wolf');
    expect(run.slots[1]?.allyId).toBe('speer');
  });

  it('verkaufen gibt Glut zurück', () => {
    const run = new Run('ritterin', fixedRng([0]), { layout: testLayout, pool: ['bogen'] });
    run.slots[0] = { allyId: 'speer', level: 1 };
    expect(run.sell(0)).toBe(2);
    expect(run.slots[0]).toBeNull();
    expect(run.glut).toBe(START_GLUT + 2);
  });
});

describe('Kisten und Gegenstände', () => {
  it('Goldkiste enthält immer legendäre Gegenstände, 3 zur Wahl', () => {
    for (let seed = 0; seed < 20; seed++) {
      const choices = chestChoices('gold', 10, seededRng(seed));
      expect(choices).toHaveLength(3);
      expect(new Set(choices.map((c) => c.itemId)).size).toBe(3);
      for (const c of choices) expect(c.rarity).toBe('legendaer');
    }
  });

  it('frühe Holzkisten sind nie episch oder legendär', () => {
    for (let seed = 0; seed < 200; seed++) expect(['gewoehnlich', 'ungewoehnlich']).toContain(chestChoices('holz', 1, seededRng(seed))[0].rarity);
  });

  it('Gegenstände wirken: Schaden, Feuer, Verschmelzen mit 2', () => {
    const run = new Run('ritterin', fixedRng([0]), { layout: testLayout, pool: ['bogen'] });
    run.takeItem({ itemId: 'holz', rarity: 'gewoehnlich' });
    expect(run.fireMax).toBe(22);
    expect(run.fire).toBe(22);
    run.takeItem({ itemId: 'zwillingsfeder', rarity: 'episch' });
    run.buy(0, 0);
    expect(run.wouldMerge(1)).toBe(true);
  });

  it('Rucksack hat 6 Plätze, danach muss man tauschen', () => {
    const run = new Run('ritterin', fixedRng([0]), { layout: testLayout, pool: ['bogen'] });
    const item: OwnedItem = { itemId: 'schleifstein', rarity: 'gewoehnlich' };
    for (let i = 0; i < BACKPACK_SIZE; i++) expect(run.takeItem(item)).toBe(true);
    expect(run.takeItem(item)).toBe(false);
    expect(run.takeItem({ itemId: 'jagdhorn', rarity: 'selten' }, 0)).toBe(true);
    expect(run.items[0].itemId).toBe('jagdhorn');
  });

  it('Ewige Flamme rettet das Feuer einmal', () => {
    const run = new Run('ritterin', fixedRng([0]), { layout: testLayout, pool: ['bogen'] });
    run.takeItem({ itemId: 'ewigeflamme', rarity: 'legendaer' });
    expect(run.hitFire(100)).toBe(true);
    expect(run.fire).toBe(5);
    run.hitFire(100);
    expect(run.fire).toBe(0);
  });
});
