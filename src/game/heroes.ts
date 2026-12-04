import type { Modifiers } from './items';

// Alle Helden. Ein neuer Held = ein neuer Eintrag in dieser Liste.
// Jeder Held hat eine Aura (wirkt dauerhaft auf Verbündete in seiner Nähe)
// und eine Spezialfähigkeit (Knopf, danach kurze Abklingzeit).
// Dazu kommen „Talente“: Mit jeder Heldenstufe (rundenübergreifend, siehe meta.ts)
// wird der Held stärker, und auf bestimmten Stufen lernt er etwas Neues.

export type AuraEffect =
  | { kind: 'damage'; bonus: number } // z. B. 0.5 = +50 % Schaden
  | { kind: 'speed'; bonus: number } // z. B. 0.4 = 40 % schnelleres Angreifen
  | { kind: 'range'; bonus: number }; // z. B. 0.25 = +25 % Reichweite

export type SpecialEffect =
  | { kind: 'shockwave'; radius: number; damage: number; pushBack: number }
  | { kind: 'sleep'; radius: number; seconds: number };

/** Ein Talent, das der Held auf einer bestimmten Heldenstufe lernt. */
export interface HeroPerk {
  level: number;
  name: string;
  text: string;
  apply(m: Modifiers): void;
}

/** Platz für spätere Skins (andere Kleidung/Farben). Noch keine im Spiel. */
export interface HeroSkin {
  id: string;
  name: string;
  price: number; // in Mondsteinen, nie Echtgeld
}

export interface Hero {
  id: string;
  name: string;
  title: string;
  color: number;
  moveSpeed: number; // Pixel pro Sekunde
  attack: { range: number; damage: number; cooldownMs: number };
  aura: { name: string; radius: number; effect: AuraEffect; text: string };
  special: { name: string; cooldownMs: number; effect: SpecialEffect; text: string };
  perks: readonly HeroPerk[];
  skins: readonly HeroSkin[];
}

export const HEROES: readonly Hero[] = [
  {
    id: 'ritterin',
    name: 'Ritterin Mara',
    title: 'Mutige Beschützerin',
    color: 0xe0b341,
    moveSpeed: 420,
    attack: { range: 110, damage: 9, cooldownMs: 700 },
    aura: {
      name: 'Mut-Aura',
      radius: 170,
      effect: { kind: 'damage', bonus: 0.5 },
      text: 'Verbündete in ihrer Nähe machen 50 % mehr Schaden.',
    },
    special: {
      name: 'Schildstoß',
      cooldownMs: 8000,
      effect: { kind: 'shockwave', radius: 160, damage: 40, pushBack: 90 },
      text: 'Stößt Gegner in der Nähe zurück und trifft sie.',
    },
    perks: [
      { level: 2, name: 'Dicke Holzscheite', text: 'Das Feuer hält 4 mehr aus.', apply: (m) => (m.fireMax += 4) },
      { level: 4, name: 'Breiter Schild', text: 'Ihre Aura ist 15 % größer.', apply: (m) => (m.auraRadius += 0.15) },
      { level: 6, name: 'Wirbelschlag', text: 'Ihre Schläge treffen auch Gegner direkt daneben.', apply: (m) => (m.heroSplash = Math.max(m.heroSplash, 60)) },
      { level: 8, name: 'Mutiger Ruf', text: 'Ihre Aura macht Verbündete zusätzlich 15 % schneller.', apply: (m) => m.auraExtra.push({ kind: 'speed', bonus: 0.15 }) },
      { level: 10, name: 'Schutzflamme', text: 'Einmal pro Runde geht das Feuer nicht aus, sondern brennt mit 5 wieder auf.', apply: (m) => (m.revives += 1) },
    ],
    skins: [],
  },
  {
    id: 'barde',
    name: 'Barde Linus',
    title: 'Fröhlicher Musikant',
    color: 0x5fc9a8,
    moveSpeed: 460,
    attack: { range: 150, damage: 5, cooldownMs: 600 },
    aura: {
      name: 'Rhythmus-Aura',
      radius: 180,
      effect: { kind: 'speed', bonus: 0.4 },
      text: 'Verbündete in seiner Nähe greifen 40 % schneller an.',
    },
    special: {
      name: 'Schlaflied',
      cooldownMs: 10000,
      effect: { kind: 'sleep', radius: 220, seconds: 2.5 },
      text: 'Gegner in der Nähe schlafen kurz ein.',
    },
    perks: [
      { level: 2, name: 'Trinkgeld', text: 'Jede Runde startet mit 1 Glut mehr.', apply: (m) => (m.startGlut += 1) },
      { level: 4, name: 'Lauter Takt', text: 'Seine Aura ist 15 % größer.', apply: (m) => (m.auraRadius += 0.15) },
      { level: 6, name: 'Wiegenlied', text: 'Das Schlaflied heilt das Feuer um 1.', apply: (m) => (m.specialHeal += 1) },
      { level: 8, name: 'Mitreißend', text: 'Seine Aura gibt Verbündeten zusätzlich 15 % Schaden.', apply: (m) => m.auraExtra.push({ kind: 'damage', bonus: 0.15 }) },
      { level: 10, name: 'Zugabe!', text: 'Das Schlaflied lädt 30 % schneller.', apply: (m) => (m.specialCooldown += 0.3) },
    ],
    skins: [],
  },
];

export function heroById(id: string): Hero {
  const hero = HEROES.find((h) => h.id === id);
  if (!hero) throw new Error(`Unbekannter Held: ${id}`);
  return hero;
}
