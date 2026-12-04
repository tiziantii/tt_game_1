import { pct, t } from './i18n';
import { RARITIES, type Rarity } from './items';
import type { Rng } from './rng';

// Waffen für den Helden. Man findet sie in Kisten (wie die Gegenstände) und
// rüstet immer genau eine aus. Die Waffe bestimmt, WIE der Held kämpft:
//   Nahkampf (Schwert, Axt): kurze Reichweite, viel Schaden
//   Fernkampf (Bogen, Armbrust): große Reichweite
//   Zauber (Zauberstab): trifft mehrere Gegner auf einmal
// Jede Waffe hat eine Seltenheit (dieselben 5 Stufen wie Gegenstände) und
// zufällige Bonus-Werte. Hohe Bonus-Werte sind selten (wie bei klassischen Online-Rollenspielen):
// Gewürfelt wird mit „Zufall hoch 2“, daher landen die meisten Werte im unteren Bereich.

export type WeaponKind = 'nahkampf' | 'fernkampf' | 'zauber';

export interface WeaponType {
  id: string;
  kind: WeaponKind;
  letter: string; // Platzhalter-Symbol bis echte Grafik da ist
  range: number;
  damage: number;
  cooldownMs: number;
  splash: number; // trifft auch Gegner in diesem Umkreis (0 = nur das Ziel)
}

export const WEAPON_TYPES: readonly WeaponType[] = [
  { id: 'schwert', kind: 'nahkampf', letter: '⚔', range: 105, damage: 14, cooldownMs: 650, splash: 0 },
  { id: 'axt', kind: 'nahkampf', letter: '⚒', range: 95, damage: 20, cooldownMs: 950, splash: 40 },
  { id: 'bogen', kind: 'fernkampf', letter: '➶', range: 200, damage: 8, cooldownMs: 600, splash: 0 },
  { id: 'armbrust', kind: 'fernkampf', letter: '➹', range: 250, damage: 15, cooldownMs: 1100, splash: 0 },
  { id: 'zauberstab', kind: 'zauber', letter: '✦', range: 165, damage: 10, cooldownMs: 900, splash: 55 },
];

export type WeaponStat = 'damage' | 'speed' | 'range' | 'aura' | 'special';

export interface WeaponBonus {
  stat: WeaponStat;
  value: number; // z. B. 0.12 = +12 %
}

export interface OwnedWeapon {
  typeId: string;
  rarity: Rarity;
  bonuses: WeaponBonus[]; // der erste ist immer Bonus-Schaden
}

/** Grundstärke je Seltenheit. */
export const WEAPON_RARITY_POWER: Record<Rarity, number> = { gewoehnlich: 1, ungewoehnlich: 1.15, selten: 1.35, episch: 1.6, legendaer: 2 };

/** Spanne für den Bonus-Schaden je Seltenheit (von–bis). */
export const DAMAGE_BONUS_RANGE: Record<Rarity, readonly [number, number]> = {
  gewoehnlich: [0, 0.1],
  ungewoehnlich: [0.05, 0.2],
  selten: [0.1, 0.3],
  episch: [0.2, 0.45],
  legendaer: [0.3, 0.7],
};

/** Wie viele Extra-Boni (außer Schaden) eine Waffe je Seltenheit hat. */
export const EXTRA_BONUSES: Record<Rarity, number> = { gewoehnlich: 0, ungewoehnlich: 1, selten: 1, episch: 2, legendaer: 3 };
const EXTRA_STATS: readonly WeaponStat[] = ['speed', 'range', 'aura', 'special'];
/** Höchster Wert eines Extra-Bonus bei „gewöhnlich“; steigt mit der Seltenheit. */
const EXTRA_MAX = 0.08;

/** Chance, dass eine Holzkiste eine Waffe als eine der 3 Belohnungen anbietet (Goldkisten immer). */
export const WEAPON_CHEST_CHANCE = 0.4;

export function weaponType(id: string): WeaponType {
  const w = WEAPON_TYPES.find((x) => x.id === id);
  if (!w) throw new Error(`Unbekannte Waffe: ${id}`);
  return w;
}

/** Würfelt in der Spanne; durch das Quadrat sind hohe Werte deutlich seltener. */
export function rollBonus(lo: number, hi: number, rng: Rng): number {
  const r = rng();
  return Math.round((lo + (hi - lo) * r * r) * 100) / 100;
}

export function rollWeapon(rarity: Rarity, rng: Rng, typeId?: string): OwnedWeapon {
  const type = typeId ? weaponType(typeId) : WEAPON_TYPES[Math.floor(rng() * WEAPON_TYPES.length)];
  const [lo, hi] = DAMAGE_BONUS_RANGE[rarity];
  const bonuses: WeaponBonus[] = [{ stat: 'damage', value: rollBonus(lo, hi, rng) }];
  const pool = [...EXTRA_STATS];
  const tier = RARITIES.indexOf(rarity) + 1;
  for (let i = 0; i < EXTRA_BONUSES[rarity] && pool.length > 0; i++) {
    const stat = pool.splice(Math.floor(rng() * pool.length), 1)[0];
    bonuses.push({ stat, value: Math.max(0.01, rollBonus(0.01, EXTRA_MAX * tier, rng)) });
  }
  return { typeId: type.id, rarity, bonuses };
}

export function weaponBonus(w: OwnedWeapon | null, stat: WeaponStat): number {
  return w ? w.bonuses.filter((b) => b.stat === stat).reduce((s, b) => s + b.value, 0) : 0;
}

export interface WeaponAttack {
  range: number;
  damage: number; // vor Gegenständen und Heldenstufe
  cooldownMs: number;
  splash: number;
}

/** Wie der Held mit dieser Waffe angreift. */
export function weaponAttack(w: OwnedWeapon): WeaponAttack {
  const type = weaponType(w.typeId);
  return {
    range: Math.round(type.range * (1 + weaponBonus(w, 'range'))),
    damage: Math.round(type.damage * WEAPON_RARITY_POWER[w.rarity] * (1 + weaponBonus(w, 'damage'))),
    cooldownMs: Math.round(type.cooldownMs / (1 + weaponBonus(w, 'speed'))),
    splash: type.splash,
  };
}

// ---------- Texte ----------

export function weaponName(w: OwnedWeapon): string {
  return t('weapon.name', { rarity: t(`rarity.${w.rarity}`), type: t(`weapon.${w.typeId}`) });
}

export function weaponLines(w: OwnedWeapon): string[] {
  const a = weaponAttack(w);
  const type = weaponType(w.typeId);
  return [
    t('weapon.base', { kind: t(`weapon.kind.${type.kind}`), d: a.damage, r: a.range }),
    ...w.bonuses.map((b) => t(`weapon.stat.${b.stat}`, { v: pct(b.value) })),
  ];
}

/** Glut beim Ersetzen einer Waffe. */
export const SELL_WEAPON_GLUT: Record<Rarity, number> = { gewoehnlich: 1, ungewoehnlich: 2, selten: 3, episch: 5, legendaer: 8 };
