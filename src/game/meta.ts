import { HEROES, heroById, type Hero, type HeroPerk } from './heroes';
import { pct, t } from './i18n';
import { emptyModifiers, type Modifiers } from './items';
import { BOSS_EVERY } from './waves';

// Fortschritt über mehrere Runden hinweg (bleibt nach dem Spiel gespeichert).
//
//  - Mondsteine: zweite Währung, nur durch Spielen verdient (nie Echtgeld).
//    Man bekommt sie am Ende jeder Runde und gibt sie in der Werkstatt aus.
//  - Heldenstufe: Jeder Held sammelt Helden-EXP, wenn man mit ihm spielt.
//    Jede Stufe macht ihn etwas stärker, auf manchen Stufen lernt er ein Talent
//    (siehe `perks` in heroes.ts).
//  - Skins: Platz ist schon da (ownedSkins, skin pro Held), Inhalte folgen später.

export const META_VERSION = 1;
export const STORAGE_KEY = 'lagerfeuer-helden-fortschritt';

export interface HeroProgress {
  exp: number; // gesamte Helden-EXP
  skin?: string; // später: gewählter Skin
}

export interface MetaState {
  version: number;
  mondsteine: number;
  heroes: Record<string, HeroProgress>;
  upgrades: Record<string, number>; // Werkstatt: id → Stufe
  ownedSkins: string[];
  /** Freigeschaltete Helden (der Starter-Held mit Preis 0 ist immer dabei). */
  unlockedHeroes: string[];
  stats: { runs: number; bestWave: number; wins: number };
}

export function emptyMeta(): MetaState {
  return { version: META_VERSION, mondsteine: 0, heroes: {}, upgrades: {}, ownedSkins: [], unlockedHeroes: [], stats: { runs: 0, bestWave: 0, wins: 0 } };
}

// ---------- Heldenstufe ----------

export const HERO_MAX_LEVEL = 10;
/** Helden-EXP von Stufe n auf n+1 (Index 0 = von 1 auf 2). */
export const HERO_EXP_TO_NEXT = [60, 90, 120, 160, 200, 250, 300, 360, 420] as const;
/** So viel stärker schlägt der Held mit jeder Stufe zu. */
export const HERO_DAMAGE_PER_LEVEL = 0.06;

export interface HeroLevelInfo {
  level: number;
  exp: number; // EXP innerhalb der aktuellen Stufe
  needed: number; // EXP bis zur nächsten Stufe (0 = höchste Stufe)
}

export function heroLevel(totalExp: number): HeroLevelInfo {
  let level = 1;
  let rest = Math.max(0, Math.floor(totalExp));
  while (level < HERO_MAX_LEVEL && rest >= HERO_EXP_TO_NEXT[level - 1]) {
    rest -= HERO_EXP_TO_NEXT[level - 1];
    level += 1;
  }
  if (level >= HERO_MAX_LEVEL) return { level, exp: 0, needed: 0 };
  return { level, exp: rest, needed: HERO_EXP_TO_NEXT[level - 1] };
}

export function heroExp(meta: MetaState, heroId: string): number {
  return meta.heroes[heroId]?.exp ?? 0;
}

export function unlockedPerks(hero: Hero, level: number): HeroPerk[] {
  return hero.perks.filter((p) => p.level <= level);
}

export function nextPerk(hero: Hero, level: number): HeroPerk | null {
  return hero.perks.find((p) => p.level > level) ?? null;
}

// ---------- Helden freischalten (mit Mondsteinen) ----------

/** Hat man diesen Helden? Starter-Held immer; wer schon mit ihm gespielt hat, behält ihn. */
export function isHeroUnlocked(meta: MetaState, heroId: string): boolean {
  return heroById(heroId).price === 0 || meta.unlockedHeroes.includes(heroId) || heroExp(meta, heroId) > 0;
}

export function unlockHero(meta: MetaState, heroId: string): boolean {
  const hero = heroById(heroId);
  if (isHeroUnlocked(meta, heroId) || meta.mondsteine < hero.price) return false;
  meta.mondsteine -= hero.price;
  meta.unlockedHeroes.push(heroId);
  return true;
}

// ---------- Werkstatt (mit Mondsteinen) ----------

export interface Upgrade {
  id: string;
  costs: readonly number[]; // Preis für Stufe 1, 2, 3 …
  /** Wert auf Stufe l, wie er im Text erscheint (Texte: upgrade.<id>.name / .text). */
  shown(level: number): string;
  apply(m: Modifiers, level: number): void;
}

export const UPGRADES: readonly Upgrade[] = [
  { id: 'schleuder', costs: [4, 8, 14, 22, 32], shown: (l) => pct(0.25 * l), apply: (m, l) => (m.turretDamage += 0.25 * l) },
  { id: 'steinring', costs: [5, 10, 16, 24, 34], shown: (l) => String(2 * l), apply: (m, l) => (m.fireMax += 2 * l) },
  { id: 'vorrat', costs: [12, 30], shown: (l) => String(l), apply: (m, l) => (m.startGlut += l) },
  { id: 'schatzkarte', costs: [8, 16, 28], shown: (l) => pct(0.01 * l), apply: (m, l) => (m.chestChance += 0.01 * l) },
];

export const upgradeName = (u: Upgrade): string => t(`upgrade.${u.id}.name`);
export const upgradeText = (u: Upgrade, level: number): string => t(`upgrade.${u.id}.text`, { v: u.shown(level) });

export function upgradeLevel(meta: MetaState, id: string): number {
  return meta.upgrades[id] ?? 0;
}

/** Preis der nächsten Stufe, oder null wenn schon voll ausgebaut. */
export function upgradeCost(meta: MetaState, upgrade: Upgrade): number | null {
  return upgrade.costs[upgradeLevel(meta, upgrade.id)] ?? null;
}

export function buyUpgrade(meta: MetaState, id: string): boolean {
  const upgrade = UPGRADES.find((u) => u.id === id);
  if (!upgrade) return false;
  const cost = upgradeCost(meta, upgrade);
  if (cost === null || meta.mondsteine < cost) return false;
  meta.mondsteine -= cost;
  meta.upgrades[id] = upgradeLevel(meta, id) + 1;
  return true;
}

// ---------- Was der Fortschritt in einer Runde bewirkt ----------

/** Alle Boni aus Heldenstufe, Talenten und Werkstatt für eine neue Runde. */
export function metaModifiers(meta: MetaState, heroId: string): Modifiers {
  const m = emptyModifiers();
  const hero = heroById(heroId);
  const { level } = heroLevel(heroExp(meta, heroId));
  m.heroDamage += HERO_DAMAGE_PER_LEVEL * (level - 1);
  for (const perk of unlockedPerks(hero, level)) perk.apply(m);
  for (const upgrade of UPGRADES) {
    const l = upgradeLevel(meta, upgrade.id);
    if (l > 0) upgrade.apply(m, l);
  }
  return m;
}

// ---------- Belohnung am Ende einer Runde ----------

export interface RunRewards {
  mondsteine: number;
  heroExp: number;
}

export function runRewards(wavesSurvived: number, won: boolean): RunRewards {
  const bosses = Math.floor(wavesSurvived / BOSS_EVERY);
  return {
    mondsteine: wavesSurvived + 2 * bosses + (won ? 10 : 0),
    heroExp: wavesSurvived * 10 + (won ? 100 : 0),
  };
}

export interface RunResultSummary extends RunRewards {
  levelBefore: number;
  levelAfter: number;
  newPerks: HeroPerk[];
}

/** Trägt eine beendete Runde in den Fortschritt ein. */
export function applyRunResult(meta: MetaState, heroId: string, wavesSurvived: number, won: boolean): RunResultSummary {
  const rewards = runRewards(wavesSurvived, won);
  const hero = heroById(heroId);
  const before = heroLevel(heroExp(meta, heroId)).level;
  meta.heroes[heroId] = { ...meta.heroes[heroId], exp: heroExp(meta, heroId) + rewards.heroExp };
  meta.mondsteine += rewards.mondsteine;
  meta.stats.runs += 1;
  meta.stats.bestWave = Math.max(meta.stats.bestWave, wavesSurvived);
  if (won) meta.stats.wins += 1;
  const after = heroLevel(heroExp(meta, heroId)).level;
  const newPerks = hero.perks.filter((p) => p.level > before && p.level <= after);
  return { ...rewards, levelBefore: before, levelAfter: after, newPerks };
}

// ---------- Speichern und Laden ----------

/** Alles, was wie localStorage funktioniert (im Test: ein einfaches Objekt). */
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const num = (v: unknown, fallback = 0) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : fallback);

/** Lädt den Fortschritt. Kaputte oder fehlende Daten ergeben einfach einen frischen Start. */
export function loadMeta(store: KeyValueStore | null): MetaState {
  const meta = emptyMeta();
  if (!store) return meta;
  try {
    const raw = store.getItem(STORAGE_KEY);
    if (!raw) return meta;
    const data = JSON.parse(raw) as Partial<MetaState>;
    meta.mondsteine = num(data.mondsteine);
    for (const [id, p] of Object.entries(data.heroes ?? {})) {
      meta.heroes[id] = { exp: num(p?.exp), ...(typeof p?.skin === 'string' ? { skin: p.skin } : {}) };
    }
    for (const upgrade of UPGRADES) {
      const l = Math.min(upgrade.costs.length, num(data.upgrades?.[upgrade.id]));
      if (l > 0) meta.upgrades[upgrade.id] = l;
    }
    meta.ownedSkins = Array.isArray(data.ownedSkins) ? data.ownedSkins.filter((s): s is string => typeof s === 'string') : [];
    meta.unlockedHeroes = Array.isArray(data.unlockedHeroes)
      ? data.unlockedHeroes.filter((s): s is string => typeof s === 'string' && HEROES.some((h) => h.id === s))
      : [];
    meta.stats = { runs: num(data.stats?.runs), bestWave: num(data.stats?.bestWave), wins: num(data.stats?.wins) };
  } catch {
    return emptyMeta();
  }
  return meta;
}

export function saveMeta(store: KeyValueStore | null, meta: MetaState): boolean {
  if (!store) return false;
  try {
    store.setItem(STORAGE_KEY, JSON.stringify(meta));
    return true;
  } catch {
    return false;
  }
}
