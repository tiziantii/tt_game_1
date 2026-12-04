import { t } from './i18n';
import type { Role } from './allies';
import type { Modifiers } from './items';

// Alle Helden. Ein neuer Held = ein neuer Eintrag in dieser Liste
// (plus Texte in src/game/lang/ unter hero.<id>.… und perk.<id>.…).
// Jeder Held hat eine Aura (wirkt dauerhaft auf Verbündete in seiner Nähe)
// und eine Spezialfähigkeit (Knopf, danach kurze Abklingzeit).
// Zusammenspiel mit den Verbündeten: Jeder Held führt eine Rolle an (`leads`):
//  - Er zählt für den Rollen-Bonus als 1 Verbündeter mit.
//  - Seine Spezialfähigkeit feuert Verbündete dieser Rolle in seiner Aura an:
//    RALLY_SECONDS lang greifen sie doppelt so schnell an.
// Dazu kommen „Talente“: Mit jeder Heldenstufe (rundenübergreifend, siehe meta.ts)
// wird der Held stärker, und auf bestimmten Stufen lernt er etwas Neues.
// Am Anfang hat man nur den ersten Helden (price 0). Die anderen schaltet man
// mit Mondsteinen frei.

export type AuraEffect =
  | { kind: 'damage'; bonus: number } // z. B. 0.5 = +50 % Schaden
  | { kind: 'speed'; bonus: number } // z. B. 0.4 = 40 % schnelleres Angreifen
  | { kind: 'range'; bonus: number }; // z. B. 0.25 = +25 % Reichweite

export type SpecialEffect =
  | { kind: 'shockwave'; radius: number; damage: number; pushBack: number }
  | { kind: 'sleep'; radius: number; seconds: number }
  | { kind: 'volley'; radius: number; damage: number }; // trifft alle Gegner im Umkreis

/** Ein Talent, das der Held auf einer bestimmten Heldenstufe lernt. */
export interface HeroPerk {
  id: string;
  level: number;
  apply(m: Modifiers): void;
}

/** Platz für spätere Skins (andere Kleidung/Farben). Noch keine im Spiel. */
export interface HeroSkin {
  id: string;
  price: number; // in Mondsteinen, nie Echtgeld
}

/** So lange feuert die Spezialfähigkeit die passenden Verbündeten an. */
export const RALLY_SECONDS = 4;
/** So viel schneller greifen angefeuerte Verbündete an (1 = doppelt so schnell). */
export const RALLY_SPEED = 1;

export interface Hero {
  id: string;
  /** Diese Rolle führt der Held an (zählt mit und wird von der Spezialfähigkeit angefeuert). */
  leads: Role;
  color: number;
  price: number; // Mondsteine zum Freischalten (0 = von Anfang an da)
  moveSpeed: number; // Pixel pro Sekunde
  /** Grundangriff ohne Waffe; `weapon` sagt, welche Waffenart das ist. */
  attack: { range: number; damage: number; cooldownMs: number; weapon: string };
  aura: { radius: number; effect: AuraEffect };
  special: { cooldownMs: number; effect: SpecialEffect };
  perks: readonly HeroPerk[];
  skins: readonly HeroSkin[];
}

export const HEROES: readonly Hero[] = [
  {
    id: 'waldlaeuferin',
    leads: 'schuetzen',
    color: 0x6fbf4a,
    price: 0,
    moveSpeed: 540,
    attack: { range: 210, damage: 10, cooldownMs: 600, weapon: 'bogen' },
    aura: { radius: 180, effect: { kind: 'damage', bonus: 0.3 } },
    special: { cooldownMs: 9000, effect: { kind: 'volley', radius: 180, damage: 45 } },
    perks: [
      { id: 'koecher', level: 2, apply: (m) => (m.startGlut += 1) },
      { id: 'blick', level: 4, apply: (m) => (m.auraRadius += 0.15) },
      { id: 'durchschuss', level: 6, apply: (m) => (m.heroSplash = Math.max(m.heroSplash, 45)) },
      { id: 'falke', level: 8, apply: (m) => m.auraExtra.push({ kind: 'speed', bonus: 0.15 }) },
      { id: 'regen', level: 10, apply: (m) => (m.specialCooldown += 0.3) },
    ],
    skins: [],
  },
  {
    id: 'ritterin',
    leads: 'kaempfer',
    color: 0xe0b341,
    price: 25,
    moveSpeed: 520,
    attack: { range: 110, damage: 9, cooldownMs: 700, weapon: 'schwert' },
    aura: { radius: 170, effect: { kind: 'damage', bonus: 0.5 } },
    special: { cooldownMs: 8000, effect: { kind: 'shockwave', radius: 160, damage: 40, pushBack: 90 } },
    perks: [
      { id: 'holz', level: 2, apply: (m) => (m.fireMax += 4) },
      { id: 'schild', level: 4, apply: (m) => (m.auraRadius += 0.15) },
      { id: 'wirbel', level: 6, apply: (m) => (m.heroSplash = Math.max(m.heroSplash, 60)) },
      { id: 'ruf', level: 8, apply: (m) => m.auraExtra.push({ kind: 'speed', bonus: 0.15 }) },
      { id: 'flamme', level: 10, apply: (m) => (m.revives += 1) },
    ],
    skins: [],
  },
  {
    id: 'barde',
    leads: 'zauber',
    color: 0x5fc9a8,
    price: 35,
    moveSpeed: 560,
    attack: { range: 150, damage: 5, cooldownMs: 600, weapon: 'zauberstab' },
    aura: { radius: 180, effect: { kind: 'speed', bonus: 0.4 } },
    special: { cooldownMs: 10000, effect: { kind: 'sleep', radius: 220, seconds: 2.5 } },
    perks: [
      { id: 'trinkgeld', level: 2, apply: (m) => (m.startGlut += 1) },
      { id: 'takt', level: 4, apply: (m) => (m.auraRadius += 0.15) },
      { id: 'wiegenlied', level: 6, apply: (m) => (m.specialHeal += 1) },
      { id: 'mitreissend', level: 8, apply: (m) => m.auraExtra.push({ kind: 'damage', bonus: 0.15 }) },
      { id: 'zugabe', level: 10, apply: (m) => (m.specialCooldown += 0.3) },
    ],
    skins: [],
  },
];

export function heroById(id: string): Hero {
  const hero = HEROES.find((h) => h.id === id);
  if (!hero) throw new Error(`Unbekannter Held: ${id}`);
  return hero;
}

/** Texte des Helden in der aktuellen Sprache: name, title, aura, auraText, special, specialText. */
export function heroText(hero: Hero, field: 'name' | 'title' | 'aura' | 'auraText' | 'special' | 'specialText'): string {
  return t(`hero.${hero.id}.${field}`);
}

export function perkName(hero: Hero, perk: HeroPerk): string {
  return t(`perk.${hero.id}.${perk.id}.name`);
}

export function perkText(hero: Hero, perk: HeroPerk): string {
  return t(`perk.${hero.id}.${perk.id}.text`);
}
