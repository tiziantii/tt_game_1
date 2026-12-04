import { ALLIES, ALLY_UNLOCK_PRICE, STARTER_ALLIES } from './allies';
import { HEROES, heroById, type Hero, type HeroPerk } from './heroes';
import { pct, t } from './i18n';
import { RARITIES, emptyModifiers, type Modifiers } from './items';
import { BOSS_EVERY, type NightLength } from './waves';
import { WEAPON_TYPES, type OwnedWeapon } from './weapons';

// Fortschritt über mehrere Runden hinweg (bleibt nach dem Spiel gespeichert).
//
//  - Mondsteine: zweite Währung, nur durch Spielen verdient (nie Echtgeld).
//    Man bekommt sie am Ende jeder Runde und gibt sie in der Werkstatt aus.
//  - Heldenstufe: Jeder Held sammelt Helden-EXP, wenn man mit ihm spielt.
//    Jede Stufe macht ihn etwas stärker, auf manchen Stufen lernt er ein Talent
//    (siehe `perks` in heroes.ts).
//  - Skins: Platz ist schon da (ownedSkins, skin pro Held), Inhalte folgen später.
//  - Verbündete: Man startet mit 6 einfachen, die übrigen schaltet man mit Mondsteinen frei.
//  - Waffenkammer: Bis zu 3 gefundene Waffen kann man aufheben und eine davon in die
//    nächste Runde mitnehmen. Mitgenommen ist sie aus der Kammer weg, nach der Runde kann
//    man sie (oder eine neue) wieder hineinlegen.
//  - Schritt für Schritt: Manche Dinge zeigt das Spiel erst ab der 2. oder 3. Runde, und
//    „Neu!“-Karten erscheinen nur einmal (`seen`).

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
  /** Zusätzlich freigeschaltete Verbündete (die Start-Verbündeten sind immer dabei). */
  unlockedAllies: string[];
  /** Waffenkammer: bis zu ARMORY_SIZE aufgehobene Waffen. */
  armory: OwnedWeapon[];
  /** Welche „Neu!“-Karten man schon gesehen hat (z. B. "enemy.brummer"). */
  seen: string[];
  /** Zuletzt gewählte Nachtlänge. */
  night: NightLength;
}

export function emptyMeta(): MetaState {
  return {
    version: META_VERSION,
    mondsteine: 0,
    heroes: {},
    upgrades: {},
    ownedSkins: [],
    unlockedHeroes: [],
    stats: { runs: 0, bestWave: 0, wins: 0 },
    unlockedAllies: [],
    armory: [],
    seen: [],
    night: 'kurz',
  };
}

// ---------- Schritt für Schritt freischalten ----------

/** Ab dieser Runde (0 = die allererste) gibt es Zinsen auf gesparte Glut. */
export const INTEREST_FROM_RUN = 2;
/** Ab dieser Runde haben Laden-Karten ein Schloss zum Sperren. */
export const LOCK_FROM_RUN = 1;

export const interestUnlocked = (meta: MetaState): boolean => meta.stats.runs >= INTEREST_FROM_RUN;
export const lockUnlocked = (meta: MetaState): boolean => meta.stats.runs >= LOCK_FROM_RUN;
/** Die lange Nacht (20 Wellen) gibt es nach dem ersten Sieg. */
export const longNightUnlocked = (meta: MetaState): boolean => meta.stats.wins > 0;
export const nightFor = (meta: MetaState): NightLength => (longNightUnlocked(meta) ? meta.night : 'kurz');

/** Zeigt eine „Neu!“-Karte nur beim ersten Mal. Gibt true zurück, wenn sie jetzt neu ist. */
export function markSeen(meta: MetaState, key: string): boolean {
  if (meta.seen.includes(key)) return false;
  meta.seen.push(key);
  return true;
}

// ---------- Verbündete freischalten ----------

export function isAllyUnlocked(meta: MetaState, allyId: string): boolean {
  return STARTER_ALLIES.includes(allyId) || meta.unlockedAllies.includes(allyId);
}

export function availableAllies(meta: MetaState): string[] {
  return ALLIES.map((a) => a.id).filter((id) => isAllyUnlocked(meta, id));
}

export function unlockAlly(meta: MetaState, allyId: string): boolean {
  const price = ALLY_UNLOCK_PRICE[allyId];
  if (price === undefined || isAllyUnlocked(meta, allyId) || meta.mondsteine < price) return false;
  meta.mondsteine -= price;
  meta.unlockedAllies.push(allyId);
  return true;
}

// ---------- Waffenkammer ----------

export const ARMORY_SIZE = 3;

/** Waffe in die Kammer legen. Ist sie voll, ersetzt sie die Waffe an Platz `replace`. */
export function storeWeapon(meta: MetaState, weapon: OwnedWeapon, replace?: number): boolean {
  if (meta.armory.length < ARMORY_SIZE) {
    meta.armory.push(weapon);
    return true;
  }
  if (replace === undefined || !meta.armory[replace]) return false;
  meta.armory[replace] = weapon;
  return true;
}

/** Waffe aus der Kammer nehmen (für die nächste Runde). */
export function takeWeapon(meta: MetaState, index: number): OwnedWeapon | null {
  const [weapon] = meta.armory.splice(index, 1);
  return weapon ?? null;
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
    meta.unlockedAllies = Array.isArray(data.unlockedAllies)
      ? data.unlockedAllies.filter((s): s is string => typeof s === 'string' && ALLIES.some((a) => a.id === s))
      : [];
    meta.armory = Array.isArray(data.armory) ? data.armory.filter(isWeapon).slice(0, ARMORY_SIZE) : [];
    meta.seen = Array.isArray(data.seen) ? data.seen.filter((s): s is string => typeof s === 'string') : [];
    meta.night = data.night === 'lang' ? 'lang' : 'kurz';
  } catch {
    return emptyMeta();
  }
  return meta;
}

/** Prüft, ob gespeicherte Daten wirklich eine Waffe sind (alte oder kaputte Daten werden ignoriert). */
function isWeapon(w: unknown): w is OwnedWeapon {
  const o = w as OwnedWeapon;
  return (
    !!o &&
    WEAPON_TYPES.some((t) => t.id === o.typeId) &&
    (RARITIES as readonly string[]).includes(o.rarity) &&
    Array.isArray(o.bonuses) &&
    o.bonuses.every((b) => typeof b?.stat === 'string' && typeof b?.value === 'number')
  );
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
