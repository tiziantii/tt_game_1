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
  short: string; // ganz kurz, für die kleine Anzeige oben
}

export const TRAITS: readonly Trait[] = [
  { family: 'menschen', stat: 'damage', tiers: [{ count: 2, bonus: 0.2 }, { count: 4, bonus: 0.45 }], text: 'Schaden für Menschen', short: 'Schaden' },
  { family: 'tiere', stat: 'speed', tiers: [{ count: 2, bonus: 0.25 }, { count: 4, bonus: 0.5 }], text: 'Angriffstempo für Tiere', short: 'Tempo' },
  { family: 'gebaeude', stat: 'range', tiers: [{ count: 2, bonus: 0.2 }, { count: 4, bonus: 0.4 }], text: 'Reichweite für alle', short: 'Reichweite (alle)' },
];

const pct = (v: number) => `+${Math.round(v * 100)} %`;

/** Kurzer Text für die Anzeige, z. B. „+20 % Schaden für Menschen“. */
export function traitEffectText(trait: Trait, counts: FamilyCounts): string {
  const active = traitBonus(trait, counts);
  const next = nextTier(trait, counts);
  if (active > 0) return `${pct(active)} ${trait.text}`;
  return next ? `ab ${next.count}: ${pct(next.bonus)} ${trait.text}` : '';
}

/** Noch kürzer, für die Familien-Anzeige oben, z. B. „ab 2: +20 % Schaden“. */
export function traitChipText(trait: Trait, counts: FamilyCounts): string {
  const active = traitBonus(trait, counts);
  if (active > 0) return `${pct(active)} ${trait.short}`;
  const next = nextTier(trait, counts);
  return next ? `ab ${next.count}: ${pct(next.bonus)} ${trait.short}` : '';
}

/** Ausführliche Beschreibung aller Stufen, z. B. für einen Hinweis beim Antippen. */
export function traitDescription(trait: Trait): string {
  return trait.tiers.map((t) => `ab ${t.count}: ${pct(t.bonus)}`).join(', ') + ` ${trait.text}`;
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
