import { t } from './i18n';
import { shuffle, type Rng } from './rng';

// Alle Verbündeten. Jeder hat ZWEI Eigenschaften:
//  - eine Familie (Menschen, Tiere, Gebäude) und
//  - eine Rolle (Schützen, Kämpfer, Zauber, Helfer).
// Familien und Rollen geben Boni, wenn man genug davon aufstellt (siehe traits.ts).
// Weil jede Einheit zu beiden zählt, lohnen sich gute Kombinationen.
// Rollen haben außerdem feste Regeln:
//  - Kämpfer durchbrechen Panzer, erreichen aber keine fliegenden Gegner.
//  - Alle anderen treffen auch Flieger.
// Pro Runde ist nur eine zufällige Auswahl im Laden (siehe drawPool).

export type Family = 'menschen' | 'tiere' | 'gebaeude';
export type Role = 'schuetzen' | 'kaempfer' | 'zauber' | 'helfer';
export const ROLES: readonly Role[] = ['schuetzen', 'kaempfer', 'zauber', 'helfer'];
export type Tier = 1 | 2 | 3;

export type AllyAbility =
  | { kind: 'attack' }
  | { kind: 'heal'; perWave: number } // heilt das Lagerfeuer nach jeder Welle
  | { kind: 'income'; perWave: number } // bringt nach jeder Welle extra Glut
  | { kind: 'slow'; factor: number; seconds: number } // getroffene Gegner werden langsamer
  | { kind: 'splash'; radius: number } // trifft auch Gegner rund um das Ziel
  | { kind: 'chain'; jumps: number; range: number } // springt vom Ziel zu weiteren Gegnern
  | { kind: 'mark'; bonus: number; seconds: number } // markierte Gegner bekommen von allen mehr Schaden
  | { kind: 'buff'; speed: number } // Verbündete in Reichweite greifen schneller an (greift selbst nicht an)
  | { kind: 'pulse' } // trifft alle Gegner in Reichweite auf einmal
  | { kind: 'stun'; seconds: number }; // trifft alle in Reichweite, die erschrecken kurz und bleiben stehen

export interface AllyType {
  id: string;
  family: Family;
  role: Role;
  letter: string; // Platzhalter-Symbol bis echte Grafik da ist
  /** Seltenheit 1–3: höhere Stufen sind stärker, teurer und kommen erst mit höherem Level öfter. */
  tier: Tier;
  cost: number;
  range: number;
  damage: number;
  cooldownMs: number;
  ability: AllyAbility;
}

// Namen und Beschreibungen stehen in den Sprachdateien (src/game/lang/), Schlüssel ally.<id>.name / .text
export const familyName = (f: Family): string => t(`family.${f}`);
export const roleName = (r: Role): string => t(`role.${r}`);
/** Feste Regel der Rolle in einem Satz (z. B. „Durchbrechen Panzer, erreichen keine Flieger.“). */
export const roleRule = (r: Role): string => t(`role.${r}.rule`);
/** Kämpfer erreichen keine fliegenden Gegner, durchbrechen dafür Panzer. */
export const canHitFlying = (ally: AllyType): boolean => ally.role !== 'kaempfer';
export const piercesArmor = (ally: AllyType): boolean => ally.role === 'kaempfer';
export const allyName = (id: string): string => t(`ally.${id}.name`);
export const allyText = (id: string): string => t(`ally.${id}.text`);

export const FAMILY_COLORS: Record<Family, number> = {
  menschen: 0x4f8fe0,
  tiere: 0xd98b3a,
  gebaeude: 0x9aa3b5,
};

export const ROLE_COLORS: Record<Role, number> = {
  schuetzen: 0x7fd36a,
  kaempfer: 0xe06a5a,
  zauber: 0xb98cff,
  helfer: 0x6ad9d0,
};
/** Kurzzeichen der Rolle für das kleine Abzeichen (erster Buchstabe in der aktuellen Sprache). */
export const roleLetter = (r: Role): string => roleName(r).charAt(0);

export const ALLIES: readonly AllyType[] = [
  // Menschen
  { id: 'bogen', family: 'menschen', role: 'schuetzen', letter: 'B', tier: 1, cost: 1, range: 220, damage: 11, cooldownMs: 800, ability: { kind: 'attack' } },
  { id: 'fackel', family: 'menschen', role: 'kaempfer', letter: 'F', tier: 1, cost: 1, range: 150, damage: 7, cooldownMs: 420, ability: { kind: 'attack' } },
  { id: 'trommler', family: 'menschen', role: 'helfer', letter: 'D', tier: 1, cost: 1, range: 140, damage: 0, cooldownMs: 0, ability: { kind: 'buff', speed: 0.25 } },
  { id: 'speer', family: 'menschen', role: 'kaempfer', letter: 'S', tier: 2, cost: 2, range: 130, damage: 22, cooldownMs: 900, ability: { kind: 'attack' } },
  { id: 'heilerin', family: 'menschen', role: 'helfer', letter: 'H', tier: 2, cost: 2, range: 150, damage: 8, cooldownMs: 1000, ability: { kind: 'heal', perWave: 2 } },
  { id: 'zauberin', family: 'menschen', role: 'zauber', letter: 'Z', tier: 3, cost: 3, range: 230, damage: 26, cooldownMs: 1000, ability: { kind: 'chain', jumps: 2, range: 130 } },
  // Tiere
  { id: 'eule', family: 'tiere', role: 'schuetzen', letter: 'E', tier: 1, cost: 1, range: 260, damage: 7, cooldownMs: 550, ability: { kind: 'attack' } },
  { id: 'frosch', family: 'tiere', role: 'zauber', letter: 'K', tier: 1, cost: 1, range: 170, damage: 5, cooldownMs: 800, ability: { kind: 'slow', factor: 0.5, seconds: 1.5 } },
  { id: 'igel', family: 'tiere', role: 'kaempfer', letter: 'I', tier: 1, cost: 1, range: 85, damage: 9, cooldownMs: 750, ability: { kind: 'pulse' } },
  { id: 'wolf', family: 'tiere', role: 'kaempfer', letter: 'W', tier: 2, cost: 2, range: 110, damage: 20, cooldownMs: 650, ability: { kind: 'attack' } },
  { id: 'fuchs', family: 'tiere', role: 'schuetzen', letter: 'X', tier: 2, cost: 2, range: 210, damage: 12, cooldownMs: 700, ability: { kind: 'mark', bonus: 0.3, seconds: 3 } },
  { id: 'baer', family: 'tiere', role: 'kaempfer', letter: 'Ä', tier: 3, cost: 3, range: 110, damage: 60, cooldownMs: 1300, ability: { kind: 'splash', radius: 45 } },
  // Gebäude
  { id: 'laterne', family: 'gebaeude', role: 'zauber', letter: 'L', tier: 1, cost: 1, range: 140, damage: 3, cooldownMs: 500, ability: { kind: 'slow', factor: 0.6, seconds: 1 } },
  { id: 'glocke', family: 'gebaeude', role: 'zauber', letter: 'O', tier: 2, cost: 2, range: 150, damage: 6, cooldownMs: 2400, ability: { kind: 'stun', seconds: 0.6 } },
  { id: 'brunnen', family: 'gebaeude', role: 'helfer', letter: 'G', tier: 2, cost: 2, range: 0, damage: 0, cooldownMs: 0, ability: { kind: 'income', perWave: 1 } },
  { id: 'turm', family: 'gebaeude', role: 'schuetzen', letter: 'T', tier: 3, cost: 3, range: 300, damage: 26, cooldownMs: 1100, ability: { kind: 'attack' } },
  { id: 'katapult', family: 'gebaeude', role: 'schuetzen', letter: 'P', tier: 3, cost: 3, range: 320, damage: 30, cooldownMs: 2000, ability: { kind: 'splash', radius: 70 } },
];

export const POOL_SIZE = 10;

/**
 * Mit diesen 8 einfachen Verbündeten startet jeder (jede Familie, jede Rolle und jede Seltenheit ist dabei).
 * Die übrigen schaltet man mit Mondsteinen frei (Preis siehe ALLY_UNLOCK_PRICE, meta.ts).
 */
export const STARTER_ALLIES: readonly string[] = ['bogen', 'fackel', 'trommler', 'eule', 'igel', 'wolf', 'laterne', 'turm'];
/** Mondstein-Preis zum Freischalten der übrigen Verbündeten. */
export const ALLY_UNLOCK_PRICE: Record<string, number> = {
  frosch: 6,
  speer: 8,
  fuchs: 8,
  brunnen: 8,
  glocke: 10,
  heilerin: 10,
  baer: 14,
  katapult: 14,
  zauberin: 14,
};
export const POOL_MIN_PER_FAMILY = 2;

// ---------- Gemeinsamer Einheiten-Beutel (wie bei Auto-Battlern) ----------
// Von jedem Verbündeten gibt es pro Runde nur eine feste Anzahl Kopien.
// Was man kauft (oder was gerade im Laden liegt), fehlt im Beutel.
// Verkauft man eine Einheit, kommen ihre Kopien zurück in den Beutel.
// Für ★★★ braucht man 9 Kopien – bei seltenen Einheiten sind das fast alle!

export const TIER_COPIES: Record<Tier, number> = { 1: 12, 2: 10, 3: 9 };

/**
 * Chance (in %) für Seltenheit 1, 2 und 3 im Laden, je nach Spieler-Level.
 * Index 0 = Level 1. Höheres Level = seltenere, stärkere Einheiten.
 */
export const TIER_ODDS: readonly (readonly [number, number, number])[] = [
  [100, 0, 0],
  [80, 20, 0],
  [65, 30, 5],
  [50, 38, 12],
  [40, 40, 20],
  [30, 40, 30],
  [22, 38, 40],
  [15, 35, 50],
];

export const TIER_COLORS: Record<Tier, number> = { 1: 0xb8c0cc, 2: 0x4fa3ff, 3: 0xb36bff };

export function tierOdds(level: number): readonly [number, number, number] {
  return TIER_ODDS[Math.max(0, Math.min(TIER_ODDS.length - 1, level - 1))];
}

/**
 * Wählt zufällig aus, welche Verbündeten in dieser Runde im Laden auftauchen.
 * Jede Familie ist mindestens zweimal dabei (damit Familien-Boni immer möglich sind),
 * jede Rolle und jede Seltenheit mindestens einmal.
 */
export function drawPool(rng: Rng, available: readonly string[] = ALLIES.map((a) => a.id)): string[] {
  // Mit wenigen freigeschalteten Verbündeten sind einfach alle dabei.
  if (available.length <= POOL_SIZE) return [...available];
  const allies = ALLIES.filter((a) => available.includes(a.id));
  const families: Family[] = ['menschen', 'tiere', 'gebaeude'];
  for (let attempt = 0; attempt < 50; attempt++) {
    const pool: string[] = [];
    for (const f of families) {
      pool.push(...shuffle(allies.filter((a) => a.family === f), rng).slice(0, POOL_MIN_PER_FAMILY).map((a) => a.id));
    }
    const rest = shuffle(allies.filter((a) => !pool.includes(a.id)), rng);
    pool.push(...rest.slice(0, POOL_SIZE - pool.length).map((a) => a.id));
    const tiers = new Set(pool.map((id) => allyById(id).tier));
    const roles = new Set(pool.map((id) => allyById(id).role));
    if (tiers.size === 3 && roles.size === ROLES.length) return pool;
  }
  // Sicherheitsnetz (praktisch nie nötig)
  return allies.slice(0, POOL_SIZE).map((a) => a.id);
}

export function allyById(id: string): AllyType {
  const ally = ALLIES.find((a) => a.id === id);
  if (!ally) throw new Error(`Unbekannter Verbündeter: ${id}`);
  return ally;
}
