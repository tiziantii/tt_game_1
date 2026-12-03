import { shuffle, type Rng } from './rng';

// Gegner sind freundliche „Nachtwesen“: Sie wollen das Lagerfeuer auspusten
// und platzen bei einem Treffer zu Funken. Keine Angst-Momente.
// Pro Runde wird ausgewählt, welche Gegnerarten mitspielen (siehe drawRoster).

export interface EnemyType {
  id: string;
  name: string;
  hp: number;
  speed: number; // Pixel pro Sekunde
  armor: number; // wird von jedem Treffer abgezogen (mind. 1 Schaden bleibt)
  reward: number; // Glut beim Besiegen
  fireDamage: number; // so viel Feuer geht verloren, wenn er durchkommt
  size: number;
  color: number;
  boss?: boolean;
  flying?: boolean; // fliegt direkt zum Feuer, ohne dem Weg zu folgen
  splitInto?: string; // zerfällt beim Platzen in 3 kleine Gegner dieser Art
}

const ENEMY_LIST = {
  kobold: { id: 'kobold', name: 'Schattenkobold', hp: 30, speed: 60, armor: 0, reward: 1, fireDamage: 1, size: 20, color: 0x6a4fa3 },
  flitzer: { id: 'flitzer', name: 'Flitzer', hp: 16, speed: 115, armor: 0, reward: 1, fireDamage: 1, size: 15, color: 0x3fa3c4 },
  brummer: { id: 'brummer', name: 'Brummer', hp: 110, speed: 38, armor: 0, reward: 3, fireDamage: 3, size: 28, color: 0x4b3a6e },
  nebel: { id: 'nebel', name: 'Nebelgeist', hp: 40, speed: 80, armor: 0, reward: 1, fireDamage: 2, size: 19, color: 0x9fb4d8 },
  kaefer: { id: 'kaefer', name: 'Panzerkäfer', hp: 55, speed: 48, armor: 4, reward: 2, fireDamage: 2, size: 22, color: 0x3d6b5a },
  // Bosse (Welle 5, 10, 15, 20). Besiegte Bosse schlafen einfach ein.
  kroete: { id: 'kroete', name: 'Nebelkröte', hp: 650, speed: 32, armor: 0, reward: 10, fireDamage: 8, size: 42, color: 0x7d8a8f, boss: true },
  sturmeule: { id: 'sturmeule', name: 'Sturmeule', hp: 700, speed: 58, armor: 0, reward: 12, fireDamage: 10, size: 40, color: 0x2e3a6e, boss: true, flying: true },
  troll: { id: 'troll', name: 'Schneeball-Troll', hp: 1000, speed: 30, armor: 5, reward: 15, fireDamage: 12, size: 46, color: 0xcfe3f5, boss: true, splitInto: 'schneeball' },
  riese: { id: 'riese', name: 'Nachtriese', hp: 1500, speed: 26, armor: 3, reward: 25, fireDamage: 20, size: 50, color: 0x2c2350, boss: true },
  // entsteht, wenn der Schneeball-Troll platzt
  schneeball: { id: 'schneeball', name: 'Schneeball', hp: 120, speed: 70, armor: 0, reward: 2, fireDamage: 2, size: 18, color: 0xeaf4ff },
} satisfies Record<string, EnemyType>;

export type EnemyId = keyof typeof ENEMY_LIST;
export const ENEMIES: Record<EnemyId, EnemyType> = ENEMY_LIST;

/** Normale Gegnerarten, aus denen pro Runde gewählt wird (Kobold ist immer dabei). */
export const EXTRA_ENEMIES: readonly EnemyId[] = ['flitzer', 'brummer', 'nebel', 'kaefer'];
/** Reihenfolge der Bosse: Welle 5, 10, 15, 20. */
export const BOSSES: readonly EnemyId[] = ['kroete', 'sturmeule', 'troll', 'riese'];

/** Gegner dieser Runde: Kobold + 2 zufällige weitere Arten. Bleibt die ganze Runde gleich. */
export function drawRoster(rng: Rng): EnemyId[] {
  return ['kobold', ...shuffle(EXTRA_ENEMIES, rng).slice(0, 2)];
}
