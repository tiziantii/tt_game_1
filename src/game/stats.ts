import type { AllyType } from './allies';
import type { Hero } from './heroes';
import { emptyModifiers, type Modifiers } from './items';
import { TRAITS, roleBonus, traitBonus, type TraitCounts } from './traits';
import { weaponAttack, type OwnedWeapon } from './weapons';

// Rechnet aus, wie stark ein Verbündeter gerade ist:
// Grundwerte × Stufe × Familien-Bonus × Gegenstände × Helden-Aura (wenn der Held nah genug ist).

/** Stärke je Stufe (★, ★★, ★★★). Stufe 2 entsteht aus 3 gleichen, Stufe 3 aus 3 Stufe-2-Einheiten. */
export const LEVEL_DAMAGE = [1, 1.7, 2.7] as const;
export const LEVEL_RANGE = [1, 1.1, 1.2] as const;
export type UnitLevel = 1 | 2 | 3;

export interface AllyStats {
  damage: number;
  range: number;
  cooldownMs: number;
}

/** Was im Kampf gerade zusätzlich wirkt: Trommler in der Nähe, Anfeuern durch den Helden. */
export interface BattleBuffs {
  speed?: number;
}

export function allyStats(
  ally: AllyType,
  level: UnitLevel,
  counts: TraitCounts,
  hero: Hero,
  inAura: boolean,
  mods: Modifiers = emptyModifiers(),
  buffs: BattleBuffs = {},
): AllyStats {
  let damageMul = LEVEL_DAMAGE[level - 1] * (1 + mods.damage + mods.familyDamage[ally.family]);
  let rangeMul = LEVEL_RANGE[level - 1] * (1 + mods.range);
  let speedBonus = mods.speed + (buffs.speed ?? 0);
  // Kämpfer-Bonus: mehr Schaden für alle Kämpfer
  if (ally.role === 'kaempfer') damageMul *= 1 + roleBonus('kaempfer', counts);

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
    // Die Aura des Helden, dazu Extra-Wirkungen aus Talenten (siehe heroes.ts)
    for (const e of [hero.aura.effect, ...mods.auraExtra]) {
      if (e.kind === 'damage') damageMul *= 1 + e.bonus;
      if (e.kind === 'range') rangeMul *= 1 + e.bonus;
      if (e.kind === 'speed') speedBonus += e.bonus;
    }
  }

  return {
    damage: Math.round(ally.damage * damageMul),
    range: Math.round(ally.range * rangeMul),
    cooldownMs: Math.round(ally.cooldownMs / (1 + speedBonus)),
  };
}

export function auraRadius(hero: Hero, mods: Modifiers): number {
  return Math.round(hero.aura.radius * (1 + mods.auraRadius));
}

export function specialCooldown(hero: Hero, mods: Modifiers): number {
  return Math.round(hero.special.cooldownMs * Math.max(0.4, 1 - mods.specialCooldown));
}

export interface HeroAttack {
  range: number;
  damage: number;
  cooldownMs: number;
  splash: number;
}

/** Wie der Held angreift: mit Waffe (falls ausgerüstet) oder mit seinem Grundangriff. */
export function heroAttack(hero: Hero, weapon: OwnedWeapon | null, mods: Modifiers): HeroAttack {
  const base = weapon
    ? weaponAttack(weapon)
    : { range: hero.attack.range, damage: hero.attack.damage, cooldownMs: hero.attack.cooldownMs, splash: 0 };
  return {
    range: base.range,
    damage: Math.round(base.damage * (1 + mods.damage + mods.heroDamage)),
    cooldownMs: base.cooldownMs,
    splash: Math.max(base.splash, mods.heroSplash),
  };
}
