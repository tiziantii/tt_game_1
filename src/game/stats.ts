import type { AllyType } from './allies';
import type { Hero } from './heroes';
import { TRAITS, traitBonus, type FamilyCounts } from './traits';

// Rechnet aus, wie stark ein Verbündeter gerade ist:
// Grundwerte × Stufe × Familien-Bonus × Helden-Aura (wenn der Held nah genug ist).

export const LEVEL2_DAMAGE = 1.8;
export const LEVEL2_RANGE = 1.1;

export interface AllyStats {
  damage: number;
  range: number;
  cooldownMs: number;
}

export function allyStats(
  ally: AllyType,
  level: 1 | 2,
  counts: FamilyCounts,
  hero: Hero,
  inAura: boolean,
): AllyStats {
  let damageMul = level === 2 ? LEVEL2_DAMAGE : 1;
  let rangeMul = level === 2 ? LEVEL2_RANGE : 1;
  let speedBonus = 0;

  for (const trait of TRAITS) {
    const bonus = traitBonus(trait, counts);
    if (bonus === 0) continue;
    // Gebäude-Bonus (Reichweite) gilt für alle, die anderen nur für die eigene Familie.
    const applies = trait.stat === 'range' || trait.family === ally.family;
    if (!applies) continue;
    if (trait.stat === 'damage') damageMul *= 1 + bonus;
    if (trait.stat === 'range') rangeMul *= 1 + bonus;
    if (trait.stat === 'speed') speedBonus += bonus;
  }

  if (inAura) {
    const e = hero.aura.effect;
    if (e.kind === 'damage') damageMul *= 1 + e.bonus;
    if (e.kind === 'range') rangeMul *= 1 + e.bonus;
    if (e.kind === 'speed') speedBonus += e.bonus;
  }

  return {
    damage: Math.round(ally.damage * damageMul),
    range: Math.round(ally.range * rangeMul),
    cooldownMs: Math.round(ally.cooldownMs / (1 + speedBonus)),
  };
}
