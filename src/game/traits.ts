import { ALLIES, type Family } from './allies';
import { pct as percent, t } from './i18n';

// Familien-Boni („Traits“): Je mehr Verbündete einer Familie auf dem Feld stehen,
// desto stärker werden alle aus dieser Familie. Stufen bei 2 und 4.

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

export type FamilyCounts = Record<Family, number>;

export function countFamilies(allyIds: readonly string[]): FamilyCounts {
  const counts: FamilyCounts = { menschen: 0, tiere: 0, gebaeude: 0 };
  for (const id of allyIds) {
    const ally = ALLIES.find((a) => a.id === id);
    if (ally) counts[ally.family] += 1;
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
