import { describe, expect, it } from 'vitest';
import { heroById } from '../heroes';
import {
  HERO_EXP_TO_NEXT,
  HERO_MAX_LEVEL,
  STORAGE_KEY,
  UPGRADES,
  applyRunResult,
  buyUpgrade,
  emptyMeta,
  heroLevel,
  loadMeta,
  metaModifiers,
  runRewards,
  saveMeta,
  type KeyValueStore,
} from '../meta';
import { seededRng } from '../rng';
import { Run, START_FIRE, START_GLUT } from '../run';
import { allyStats } from '../stats';
import { allyById } from '../allies';
import { countFamilies } from '../traits';

// Fortschritt über mehrere Runden: Mondsteine, Heldenstufe mit Talenten, Werkstatt, Speichern.

const memoryStore = (): KeyValueStore & { data: Record<string, string> } => {
  const data: Record<string, string> = {};
  return { data, getItem: (k) => data[k] ?? null, setItem: (k, v) => void (data[k] = v) };
};

describe('Heldenstufe', () => {
  it('EXP ergeben Stufen, bis zur Höchststufe', () => {
    expect(heroLevel(0)).toEqual({ level: 1, exp: 0, needed: HERO_EXP_TO_NEXT[0] });
    expect(heroLevel(HERO_EXP_TO_NEXT[0] + 5)).toMatchObject({ level: 2, exp: 5 });
    expect(heroLevel(1e9)).toEqual({ level: HERO_MAX_LEVEL, exp: 0, needed: 0 });
  });

  it('jeder Held hat Talente auf verschiedenen Stufen', () => {
    for (const id of ['ritterin', 'barde']) {
      const perks = heroById(id).perks;
      expect(perks.length).toBeGreaterThanOrEqual(4);
      expect(new Set(perks.map((p) => p.level)).size).toBe(perks.length);
      for (const p of perks) expect(p.level).toBeLessThanOrEqual(HERO_MAX_LEVEL);
    }
  });

  it('eine Runde bringt Mondsteine und Helden-EXP, Sieg bringt extra', () => {
    expect(runRewards(0, false)).toEqual({ mondsteine: 0, heroExp: 0 });
    expect(runRewards(7, false).mondsteine).toBe(7 + 2); // 1 Boss geschafft
    expect(runRewards(20, true).mondsteine).toBeGreaterThan(runRewards(19, false).mondsteine + 10);
  });

  it('nach der Runde steigt der Held auf und lernt Talente', () => {
    const meta = emptyMeta();
    const result = applyRunResult(meta, 'ritterin', 20, true);
    expect(result.levelBefore).toBe(1);
    expect(result.levelAfter).toBeGreaterThan(2);
    expect(result.newPerks.map((p) => p.level)).toContain(2);
    expect(meta.mondsteine).toBe(result.mondsteine);
    expect(meta.stats).toEqual({ runs: 1, bestWave: 20, wins: 1 });
  });
});

describe('Talente und Werkstatt wirken in der Runde', () => {
  it('höhere Heldenstufe = stärkerer Held und mehr Feuer (Mara Stufe 2)', () => {
    const meta = emptyMeta();
    meta.heroes.ritterin = { exp: HERO_EXP_TO_NEXT[0] };
    const mods = metaModifiers(meta, 'ritterin');
    expect(mods.heroDamage).toBeGreaterThan(0);
    const run = new Run('ritterin', seededRng(1), { base: mods });
    expect(run.fireMax).toBe(START_FIRE + 4);
    expect(run.fire).toBe(START_FIRE + 4);
  });

  it('Linus lernt auf Stufe 8 eine zweite Aura-Wirkung', () => {
    const meta = emptyMeta();
    meta.heroes.barde = { exp: 1e9 };
    const mods = metaModifiers(meta, 'barde');
    expect(mods.auraExtra).toEqual([{ kind: 'damage', bonus: 0.15 }]);
    const bogen = allyById('bogen');
    const counts = countFamilies([]);
    const barde = heroById('barde');
    expect(allyStats(bogen, 1, counts, barde, true, mods).damage).toBeGreaterThan(allyStats(bogen, 1, counts, barde, false, mods).damage);
  });

  it('Werkstatt: kaufen nur mit genug Mondsteinen, bis zur Höchststufe', () => {
    const meta = emptyMeta();
    expect(buyUpgrade(meta, 'vorrat')).toBe(false);
    meta.mondsteine = 1000;
    const vorrat = UPGRADES.find((u) => u.id === 'vorrat')!;
    for (let i = 0; i < vorrat.costs.length; i++) expect(buyUpgrade(meta, 'vorrat')).toBe(true);
    expect(buyUpgrade(meta, 'vorrat')).toBe(false);
    const run = new Run('barde', seededRng(1), { base: metaModifiers(meta, 'barde') });
    expect(run.glut).toBe(START_GLUT + vorrat.costs.length);
  });
});

describe('Speichern', () => {
  it('speichert und lädt den Fortschritt', () => {
    const store = memoryStore();
    const meta = emptyMeta();
    applyRunResult(meta, 'barde', 12, false);
    meta.upgrades.schleuder = 2;
    expect(saveMeta(store, meta)).toBe(true);
    expect(loadMeta(store)).toEqual(meta);
  });

  it('kaputte Daten ergeben einen frischen Start statt eines Absturzes', () => {
    const store = memoryStore();
    store.data[STORAGE_KEY] = '{kaputt';
    expect(loadMeta(store)).toEqual(emptyMeta());
    store.data[STORAGE_KEY] = JSON.stringify({ mondsteine: -5, heroes: { ritterin: { exp: 'viel' } }, upgrades: { schleuder: 999 } });
    const meta = loadMeta(store);
    expect(meta.mondsteine).toBe(0);
    expect(meta.heroes.ritterin.exp).toBe(0);
    expect(meta.upgrades.schleuder).toBe(UPGRADES[0].costs.length);
    expect(loadMeta(null)).toEqual(emptyMeta());
  });
});
