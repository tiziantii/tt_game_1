// Alle Helden. Ein neuer Held = ein neuer Eintrag in dieser Liste.
// Jeder Held hat eine Aura (wirkt dauerhaft auf Verbündete in seiner Nähe)
// und eine Spezialfähigkeit (Knopf, danach kurze Abklingzeit).

export type AuraEffect =
  | { kind: 'damage'; bonus: number } // z. B. 0.5 = +50 % Schaden
  | { kind: 'speed'; bonus: number } // z. B. 0.4 = 40 % schnelleres Angreifen
  | { kind: 'range'; bonus: number }; // z. B. 0.25 = +25 % Reichweite

export type SpecialEffect =
  | { kind: 'shockwave'; radius: number; damage: number; pushBack: number }
  | { kind: 'sleep'; radius: number; seconds: number };

export interface Hero {
  id: string;
  name: string;
  title: string;
  color: number;
  moveSpeed: number; // Pixel pro Sekunde
  attack: { range: number; damage: number; cooldownMs: number };
  aura: { name: string; radius: number; effect: AuraEffect; text: string };
  special: { name: string; cooldownMs: number; effect: SpecialEffect; text: string };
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
  },
];

export function heroById(id: string): Hero {
  const hero = HEROES.find((h) => h.id === id);
  if (!hero) throw new Error(`Unbekannter Held: ${id}`);
  return hero;
}
