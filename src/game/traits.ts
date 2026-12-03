import { ALLIES, type Family } from './allies';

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
  text: string;
}

export const TRAITS: readonly Trait[] = [
  { family: 'menschen', stat: 'damage', tiers: [{ count: 2, bonus: 0.2 }, { count: 4, bonus: 0.45 }], text: 'mehr Schaden' },
  { family: 'tiere', stat: 'speed', tiers: [{ count: 2, bonus: 0.25 }, { count: 4, bonus: 0.5 }], text: 'schnellere Angriffe' },
  { family: 'gebaeude', stat: 'range', tiers: [{ count: 2, bonus: 0.2 }, { count: 4, bonus: 0.4 }], text: 'mehr Reichweite für ALLE' },
];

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
