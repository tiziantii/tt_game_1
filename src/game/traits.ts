import { ALLIES, type Family, type Role } from './allies';
import { pct as percent, t } from './i18n';

// Familien-Boni („Traits“): Je mehr Verbündete einer Familie auf dem Feld stehen,
// desto stärker werden alle aus dieser Familie. Stufen bei 2 und 4.
// Dazu kommen Rollen-Boni (Schützen, Kämpfer, Zauber, Helfer), weiter unten.
// Jeder Verbündete zählt für seine Familie UND seine Rolle. Der Held zählt für
// seine Lieblingsrolle mit (siehe heroes.ts, `leads`).

export interface TraitTier {
  count: number;
  bonus: number;
}

export interface Trait {
  family: Family;
  stat: 'damage' | 'speed' | 'range';
  tiers: readonly TraitTier[];
}

// Texte stehen in den Sprachdateien: trait.<familie>.text und trait.<familie>.short (ganz kurz)
const traitText = (trait: Trait) => t(`trait.${trait.family}.text`);
const traitShort = (trait: Trait) => t(`trait.${trait.family}.short`);
const from = (n: number) => t('trait.from', { n });

export const TRAITS: readonly Trait[] = [
  { family: 'menschen', stat: 'damage', tiers: [{ count: 2, bonus: 0.2 }, { count: 4, bonus: 0.45 }] },
  { family: 'tiere', stat: 'speed', tiers: [{ count: 2, bonus: 0.25 }, { count: 4, bonus: 0.5 }] },
  { family: 'gebaeude', stat: 'range', tiers: [{ count: 2, bonus: 0.2 }, { count: 4, bonus: 0.4 }] },
];

const pct = (v: number) => `+${percent(v)}`;

/** Kurzer Text für die Anzeige, z. B. „+20 % Schaden für Menschen“. */
export function traitEffectText(trait: Trait, counts: FamilyCounts): string {
  const active = traitBonus(trait, counts);
  const next = nextTier(trait, counts);
  if (active > 0) return `${pct(active)} ${traitText(trait)}`;
  return next ? `${from(next.count)} ${pct(next.bonus)} ${traitText(trait)}` : '';
}

/** Noch kürzer, für die Familien-Anzeige oben, z. B. „ab 2: +20 % Schaden“. */
export function traitChipText(trait: Trait, counts: FamilyCounts): string {
  const active = traitBonus(trait, counts);
  if (active > 0) return `${pct(active)} ${traitShort(trait)}`;
  const next = nextTier(trait, counts);
  return next ? `${from(next.count)} ${pct(next.bonus)} ${traitShort(trait)}` : '';
}

/** Ausführliche Beschreibung aller Stufen, z. B. für einen Hinweis beim Antippen. */
export function traitDescription(trait: Trait): string {
  return trait.tiers.map((tier) => `${from(tier.count)} ${pct(tier.bonus)}`).join(', ') + ` ${traitText(trait)}`;
}

/** Wie viele Verbündete jeder Familie und jeder Rolle auf der Wiese stehen. */
export type TraitCounts = Record<Family | Role, number>;
export type FamilyCounts = TraitCounts;

export function emptyCounts(): TraitCounts {
  return { menschen: 0, tiere: 0, gebaeude: 0, schuetzen: 0, kaempfer: 0, zauber: 0, helfer: 0 };
}

/** Zählt Familien und Rollen der Verbündeten (Ids). */
export function countFamilies(allyIds: readonly string[]): TraitCounts {
  const counts = emptyCounts();
  for (const id of allyIds) {
    const ally = ALLIES.find((a) => a.id === id);
    if (!ally) continue;
    counts[ally.family] += 1;
    counts[ally.role] += 1;
  }
  return counts;
}

/** Aktiver Bonus einer Familie (0, wenn noch keine Stufe erreicht ist). */
export function traitBonus(trait: Trait, counts: FamilyCounts): number {
  let bonus = 0;
  for (const tier of trait.tiers) if (counts[trait.family] >= tier.count) bonus = tier.bonus;
  return bonus;
}

/** Nächste Stufe, die noch fehlt (für die Anzeige „2/4“), oder null wenn alles erreicht. */
export function nextTier(trait: Trait, counts: FamilyCounts): TraitTier | null {
  return trait.tiers.find((t) => counts[trait.family] < t.count) ?? null;
}

// ---------- Rollen-Boni ----------
// Jede Rolle hat eine eigene, gut spürbare Wirkung statt nur „mehr Schaden“:
//  Schützen: Chance auf einen zweiten Schuss auf einen anderen Gegner.
//  Kämpfer:  mehr Schaden (Panzer durchbrechen sie sowieso immer).
//  Zauber:   Verlangsamen, Flächen, Ketten und Erschrecken wirken stärker.
//  Helfer:   das Lagerfeuer heilt nach jeder Welle.

export type RoleStat = 'second' | 'damage' | 'magic' | 'heal';

export interface RoleTrait {
  role: Role;
  stat: RoleStat;
  tiers: readonly TraitTier[];
}

export const ROLE_TRAITS: readonly RoleTrait[] = [
  { role: 'schuetzen', stat: 'second', tiers: [{ count: 2, bonus: 0.3 }, { count: 4, bonus: 0.6 }] },
  { role: 'kaempfer', stat: 'damage', tiers: [{ count: 2, bonus: 0.2 }, { count: 4, bonus: 0.45 }] },
  { role: 'zauber', stat: 'magic', tiers: [{ count: 2, bonus: 0.5 }, { count: 4, bonus: 1 }] },
  { role: 'helfer', stat: 'heal', tiers: [{ count: 2, bonus: 2 }, { count: 3, bonus: 4 }] },
];

export function roleTrait(role: Role): RoleTrait {
  return ROLE_TRAITS.find((r) => r.role === role)!;
}

/** Aktiver Bonus einer Rolle (0, wenn noch keine Stufe erreicht ist). */
export function roleBonus(role: Role, counts: TraitCounts): number {
  let bonus = 0;
  for (const tier of roleTrait(role).tiers) if (counts[role] >= tier.count) bonus = tier.bonus;
  return bonus;
}

export function nextRoleTier(role: Role, counts: TraitCounts): TraitTier | null {
  return roleTrait(role).tiers.find((tier) => counts[role] < tier.count) ?? null;
}

/** Wert einer Stufe als kurzer Text, z. B. „+30 %“ oder „+2“. */
function roleValue(trait: RoleTrait, bonus: number): string {
  return trait.stat === 'heal' ? `+${bonus}` : pct(bonus);
}

/** Kurz für die Anzeige oben, z. B. „30 % 2. Schuss“ oder „ab 2: +2 Feuer“. */
export function roleChipText(role: Role, counts: TraitCounts): string {
  const trait = roleTrait(role);
  const active = roleBonus(role, counts);
  const short = t(`roletrait.${role}.short`);
  if (active > 0) return `${roleValue(trait, active)} ${short}`;
  const next = nextRoleTier(role, counts);
  return next ? `${from(next.count)} ${roleValue(trait, next.bonus)} ${short}` : '';
}

/** Ausführlich: alle Stufen und die feste Regel der Rolle. */
export function roleDescription(role: Role): string {
  const trait = roleTrait(role);
  return trait.tiers.map((tier) => `${from(tier.count)} ${roleValue(trait, tier.bonus)}`).join(', ') + ` ${t(`roletrait.${role}.text`)}`;
}

/** Text für die kleine Feier, wenn der Bonus angeht. */
export function roleEffectText(role: Role, counts: TraitCounts): string {
  const trait = roleTrait(role);
  const active = roleBonus(role, counts);
  return active > 0 ? `${roleValue(trait, active)} ${t(`roletrait.${role}.text`)}` : '';
}
