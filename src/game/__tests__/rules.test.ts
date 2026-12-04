import { describe, expect, it } from 'vitest';
import { ALLIES, POOL_SIZE, STARTER_ALLIES, allyById, drawPool } from '../allies';
import { HEROES, heroById } from '../heroes';
import { FIELD, FIRE, FOREST_EDGE, canPlace, generateLayout, type Layout, type Point } from '../map';
import { seededRng } from '../rng';
import { BENCH_SIZE, EXP_PER_WAVE, EXP_TO_NEXT, PROTECTED_WAVES, REROLL_COST, Run, START_FIRE, START_GLUT } from '../run';
import { allyStats } from '../stats';
import { TRAITS, countFamilies, nextTier, traitBonus, traitEffectText } from '../traits';
import { SPAWN_SECONDS, TOTAL_WAVES, enemyCount, interest, waveSpawns } from '../waves';
import { ENEMIES } from '../enemies';
import { BACKPACK_SIZE, chestChoices, type OwnedItem } from '../items';

const testLayout: Layout = generateLayout(seededRng(1));

/** Sucht einen freien Platz auf der Wiese (für Tests). */
function spotFor(run: Run, uid: number): Point {
  for (let y = FIELD.top + 40; y < FIELD.bottom; y += 20)
    for (let x = FIELD.left + 20; x < FIELD.right; x += 20) if (run.canPlaceAt(uid, { x, y })) return { x, y };
  throw new Error('kein Platz');
}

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

  it('zeigt den Effekt als Text an', () => {
    expect(traitEffectText(menschen, countFamilies(['bogen']))).toContain('from 2');
    expect(traitEffectText(menschen, countFamilies(['bogen', 'speer']))).toContain('+20%');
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
    expect(allyStats(bogen, 2, none, ritterin, false).damage).toBe(19);
    expect(allyStats(bogen, 3, none, ritterin, false).damage).toBeGreaterThan(25);
  });

  it('Gebäude-Bonus gibt allen mehr Reichweite', () => {
    const counts = countFamilies(['turm', 'brunnen']);
    expect(allyStats(bogen, 1, counts, ritterin, false).range).toBeGreaterThan(bogen.range);
  });
});

describe('Laden, Bank und Aufstellung', () => {
  const bogenRun = () => new Run('ritterin', fixedRng([0]), { layout: testLayout, pool: ['bogen'] });

  it('Kauf landet auf der Bank', () => {
    const run = bogenRun();
    expect(run.shop).toEqual(['bogen', 'bogen', 'bogen']);
    const result = run.buy(0);
    expect(result.ok).toBe(true);
    expect(run.bench[0]).toMatchObject({ allyId: 'bogen', level: 1, copies: 1 });
    expect(run.board).toHaveLength(0);
    expect(run.glut).toBe(START_GLUT - 1);
  });

  it('verweigert den Kauf ohne genug Glut', () => {
    const run = bogenRun();
    run.glut = 0;
    expect(run.buy(0)).toEqual({ ok: false, reason: 'zu-teuer' });
  });

  it('volle Bank: kein Kauf, Glut bleibt', () => {
    const run = new Run('ritterin', fixedRng([0]), { layout: testLayout, pool: ['speer'] });
    for (let i = 0; i < BENCH_SIZE; i++) run.bench[i] = { uid: 100 + i, allyId: i % 2 ? 'wolf' : 'turm', level: 1, copies: 1 };
    const before = run.glut;
    expect(run.buy(0)).toEqual({ ok: false, reason: 'bank-voll' });
    expect(run.glut).toBe(before);
  });

  it('drei gleiche verschmelzen zu Stufe 2, auch mit voller Bank', () => {
    const run = bogenRun();
    run.glut = 20;
    run.buy(0);
    run.buy(1);
    for (let i = 2; i < BENCH_SIZE; i++) run.bench[i] = { uid: 100 + i, allyId: 'wolf', level: 1, copies: 1 };
    expect(run.wouldMerge(2)).toBe(true);
    const result = run.buy(2);
    expect(result).toMatchObject({ ok: true, merged: 2 });
    expect(run.allUnits().filter((u) => u.allyId === 'bogen')).toEqual([{ uid: expect.any(Number), allyId: 'bogen', level: 2, copies: 3 }]);
  });

  it('die verschmolzene Einheit bleibt auf der Wiese stehen', () => {
    const run = bogenRun();
    run.glut = 20;
    const first = run.buy(0);
    if (!first.ok) throw new Error();
    const spot = spotFor(run, first.uid);
    expect(run.place(first.uid, spot)).toBe('ok');
    run.buy(1);
    run.buy(2);
    expect(run.board).toHaveLength(1);
    expect(run.board[0]).toMatchObject({ uid: first.uid, level: 2, x: spot.x, y: spot.y });
    expect(run.bench.every((u) => u === null)).toBe(true);
  });

  it('neun gleiche werden zu Stufe 3', () => {
    const run = bogenRun();
    for (let i = 0; i < 9; i++) {
      run.glut = 10;
      run.rollShop();
      expect(run.buy(0).ok).toBe(true);
    }
    expect(run.allUnits()).toEqual([expect.objectContaining({ allyId: 'bogen', level: 3 })]);
  });

  it('Teamgröße = Level: auf Level 1 nur ein Verbündeter auf der Wiese', () => {
    const run = new Run('ritterin', fixedRng([0]), { layout: testLayout, pool: ['bogen'] });
    run.bench[0] = { uid: 50, allyId: 'speer', level: 1, copies: 1 };
    run.bench[1] = { uid: 51, allyId: 'wolf', level: 1, copies: 1 };
    expect(run.teamSize).toBe(1);
    expect(run.place(50, spotFor(run, 50))).toBe('ok');
    expect(run.place(51, spotFor(run, 51))).toBe('team-voll');
    run.gainExp(EXP_TO_NEXT[0]);
    expect(run.level).toBe(2);
    expect(run.place(51, spotFor(run, 51))).toBe('ok');
  });

  it('nicht auf Steine, nicht an den Waldrand und nicht ins Feuer stellen', () => {
    const run = bogenRun();
    run.bench[0] = { uid: 50, allyId: 'speer', level: 1, copies: 1 };
    const rock = testLayout.obstacles[0];
    expect(run.place(50, rock)).toBe('kein-platz');
    expect(run.place(50, { x: 360, y: FOREST_EDGE - 10 })).toBe('kein-platz');
    expect(run.place(50, { ...FIRE })).toBe('kein-platz');
    expect(run.bench[0]).not.toBeNull();
  });

  it('zurück auf die Bank, und Tauschen mit einem Bankplatz', () => {
    const run = bogenRun();
    run.bench[0] = { uid: 50, allyId: 'speer', level: 1, copies: 1 };
    run.bench[1] = { uid: 51, allyId: 'wolf', level: 1, copies: 1 };
    const spot = spotFor(run, 50);
    run.place(50, spot);
    expect(run.toBench(50, 1)).toBe(true);
    expect(run.board).toEqual([{ uid: 51, allyId: 'wolf', level: 1, copies: 1, x: spot.x, y: spot.y }]);
    expect(run.bench[1]?.uid).toBe(50);
  });

  it('nur das allererste Neu-Würfeln ist gratis', () => {
    const run = new Run('ritterin', fixedRng([0.5]), { layout: testLayout, pool: ['bogen'] });
    expect(run.rerollCost()).toBe(0);
    expect(run.reroll()).toBe(true);
    expect(run.glut).toBe(START_GLUT);
    expect(run.rerollCost()).toBe(REROLL_COST);
    run.endWave();
    expect(run.rerollCost()).toBe(REROLL_COST); // auch nach der Welle nicht wieder gratis
  });

  it('gesperrte Karten bleiben beim Würfeln und nach der Welle', () => {
    const run = new Run('ritterin', fixedRng([0, 0.99]), { layout: testLayout, pool: ['bogen', 'fackel', 'eule'] });
    const kept = run.shop[1];
    expect(run.toggleLock(1)).toBe(true);
    for (let i = 0; i < 5; i++) {
      run.glut = 10;
      run.reroll();
      expect(run.shop[1]).toBe(kept);
    }
    run.endWave();
    expect(run.shop[1]).toBe(kept);
    expect(run.toggleLock(1)).toBe(false);
  });

  it('beim Kauf geht die Sperre weg', () => {
    const run = bogenRun();
    run.toggleLock(0);
    run.buy(0);
    expect(run.locked[0]).toBe(false);
    run.rollShop();
    expect(run.shop[0]).toBe('bogen');
  });

  it('EXP: das Level steigt von selbst mit den Wellen', () => {
    const run = bogenRun();
    run.endWave();
    expect(run.level).toBe(2); // 2 EXP reichen für Level 2
    expect(run.exp).toBe(EXP_PER_WAVE - EXP_TO_NEXT[0]);
    run.endWave();
    expect(run.level).toBe(3);
    run.endWave();
    run.endWave();
    expect(run.level).toBe(4);
  });

  it('in den ersten Wellen geht das Feuer nicht aus', () => {
    const run = bogenRun();
    run.hitFire(999);
    expect(run.fire).toBe(1);
    for (let i = 0; i < PROTECTED_WAVES; i++) run.endWave();
    run.hitFire(999);
    expect(run.fire).toBe(0);
  });

  it('Zinsen gibt es nur, wenn sie eingeschaltet sind', () => {
    const off = new Run('ritterin', seededRng(1), { layout: testLayout, interest: false });
    off.glut = 30;
    expect(off.endWave().interest).toBe(0);
    const on = new Run('ritterin', seededRng(1), { layout: testLayout });
    on.glut = 30;
    expect(on.endWave().interest).toBeGreaterThan(0);
  });

  it('die kurze Nacht ist nach 10 Wellen gewonnen', () => {
    const run = new Run('ritterin', seededRng(1), { layout: testLayout, totalWaves: 10 });
    for (let i = 0; i < 10; i++) run.endWave();
    expect(run.won).toBe(true);
  });

  it('verkaufen gibt Glut zurück', () => {
    const run = bogenRun();
    run.bench[0] = { uid: 50, allyId: 'speer', level: 1, copies: 1 };
    expect(run.sell(50)).toBe(2);
    expect(run.bench[0]).toBeNull();
    expect(run.glut).toBe(START_GLUT + 2);
  });

  it('Brunnen bringt Glut, Heilerin heilt das Feuer (nur auf der Wiese)', () => {
    const run = bogenRun();
    run.board = [
      { uid: 1, allyId: 'brunnen', level: 1, copies: 1, x: 0, y: 0 },
      { uid: 2, allyId: 'heilerin', level: 1, copies: 1, x: 0, y: 0 },
    ];
    run.bench[0] = { uid: 3, allyId: 'brunnen', level: 1, copies: 1 };
    run.fire = 10;
    const glutBefore = run.glut;
    const result = run.endWave();
    expect(result.income).toBe(1);
    // Heilerin +2, dazu Helfer-Bonus (2 Helfer auf der Wiese) +2
    expect(run.fire).toBe(14);
    expect(run.glut).toBe(glutBefore + result.reward + result.interest + 1);
  });

  it('ist gewonnen nach der letzten Welle mit brennendem Feuer', () => {
    const run = new Run('ritterin');
    for (let i = 0; i < TOTAL_WAVES; i++) run.endWave();
    expect(run.won).toBe(true);
  });
});

describe('Karte und Wellen', () => {
  it('jede Runde hat zufällige Hindernisse und genug Platz für Verbündete', () => {
    const seen = new Set<string>();
    for (let seed = 0; seed < 50; seed++) {
      const layout = generateLayout(seededRng(seed));
      expect(layout.obstacles.length).toBeGreaterThanOrEqual(2);
      for (const o of layout.obstacles) {
        expect(Math.hypot(o.x - FIRE.x, o.y - FIRE.y)).toBeGreaterThan(150);
        expect(o.y).toBeGreaterThan(FOREST_EDGE);
      }
      let free = 0;
      for (let y = FIELD.top; y < FIELD.bottom; y += 40) for (let x = FIELD.left; x < FIELD.right; x += 40) if (canPlace(layout, { x, y }, [])) free++;
      expect(free).toBeGreaterThan(150);
      seen.add(JSON.stringify(layout));
    }
    expect(seen.size).toBeGreaterThan(45); // fast jede Runde anders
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

  it('mit nur den Start-Verbündeten sind genau diese im Laden', () => {
    expect(drawPool(seededRng(1), STARTER_ALLIES).sort()).toEqual([...STARTER_ALLIES].sort());
    for (const f of ['menschen', 'tiere', 'gebaeude']) expect(STARTER_ALLIES.filter((id) => allyById(id).family === f).length).toBeGreaterThanOrEqual(2);
    expect(new Set(STARTER_ALLIES.map((id) => allyById(id).tier)).size).toBe(3);
    expect(new Set(STARTER_ALLIES.map((id) => allyById(id).role)).size).toBe(4);
  });

  it('20 Wellen, jede bringt mehr Gegner; Bosse in Welle 5, 10, 15 und 20', () => {
    const roster = ['kobold', 'flitzer', 'kaefer'] as const;
    for (let w = 2; w <= TOTAL_WAVES; w++) expect(enemyCount(w)).toBeGreaterThan(enemyCount(w - 1));
    for (const w of [5, 10, 15, 20]) expect(waveSpawns(w, [...roster], seededRng(w)).some((s) => ENEMIES[s.enemy].boss)).toBe(true);
    for (const w of [4, 9, 14]) expect(waveSpawns(w, [...roster], seededRng(w)).some((s) => ENEMIES[s.enemy].boss)).toBe(false);
    expect(waveSpawns(TOTAL_WAVES, [...roster], seededRng(1)).some((s) => s.enemy === 'riese')).toBe(true);
  });

  it('alle Gegner kommen innerhalb der Wellenzeit, verteilt über die ganze Breite', () => {
    const spawns = waveSpawns(12, ['kobold', 'flitzer', 'kaefer'], seededRng(3));
    expect(spawns.filter((s) => !ENEMIES[s.enemy].boss)).toHaveLength(enemyCount(12));
    for (const s of spawns) expect(s.delayMs).toBeLessThan((SPAWN_SECONDS + 3) * 1000);
    const xs = spawns.map((s) => s.x);
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(250);
  });

  it('Zinsen: je 10 gesparte Glut +1, höchstens 2', () => {
    expect(interest(9)).toBe(0);
    expect(interest(10)).toBe(1);
    expect(interest(50)).toBe(2);
  });

  it('alle Helden haben Aura und Spezialfähigkeit', () => {
    expect(HEROES.length).toBeGreaterThanOrEqual(1);
    for (const h of HEROES) {
      expect(h.aura.radius).toBeGreaterThan(0);
      expect(h.special.cooldownMs).toBeGreaterThan(0);
    }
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
    expect(run.fireMax).toBe(START_FIRE + 2);
    expect(run.fire).toBe(START_FIRE + 2);
    run.takeItem({ itemId: 'zwillingsfeder', rarity: 'episch' });
    run.buy(0);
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
    run.wave = PROTECTED_WAVES; // nach den geschützten ersten Wellen
    expect(run.hitFire(100)).toBe(true);
    expect(run.fire).toBe(5);
    run.hitFire(100);
    expect(run.fire).toBe(0);
  });
});
