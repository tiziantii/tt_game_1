import { t } from './i18n';
import { shuffle, type Rng } from './rng';

// Gegner sind freundliche „Nachtwesen“: Sie wollen das Lagerfeuer auspusten
// und platzen bei einem Treffer zu Funken. Keine Angst-Momente.
// Sie kommen als Masse aus dem Wald und laufen zum Feuer. Dort pusten sie
// (jede Sekunde einmal), bis sie geplatzt sind oder die Welle vorbei ist.
// Pro Runde wird ausgewählt, welche Gegnerarten mitspielen (siehe drawRoster).

export interface EnemyType {
  id: string;
  hp: number;
  speed: number; // Pixel pro Sekunde
  armor: number; // wird von jedem Treffer abgezogen (mind. 1 Schaden bleibt)
  reward: number; // feste Glut beim Besiegen (kleine Gegner: 0, siehe GLUT_DROP_CHANCE)
  fireDamage: number; // so viel Feuer geht pro Pusten verloren (einmal pro Sekunde)
  size: number;
  color: number;
  boss?: boolean;
  flying?: boolean; // fliegt über Hindernisse und Verbündete hinweg, Kämpfer erreichen ihn nicht
  splitInto?: string; // zerfällt beim Platzen in 3 kleine Gegner dieser Art
}

const ENEMY_LIST = {
  kobold: { id: 'kobold', hp: 30, speed: 55, armor: 0, reward: 0, fireDamage: 1, size: 20, color: 0x6a4fa3 },
  flitzer: { id: 'flitzer', hp: 16, speed: 100, armor: 0, reward: 0, fireDamage: 1, size: 15, color: 0x3fa3c4 },
  brummer: { id: 'brummer', hp: 110, speed: 36, armor: 0, reward: 1, fireDamage: 2, size: 28, color: 0x4b3a6e },
  nebel: { id: 'nebel', hp: 40, speed: 70, armor: 0, reward: 0, fireDamage: 1, size: 19, color: 0x9fb4d8, flying: true },
  kaefer: { id: 'kaefer', hp: 55, speed: 44, armor: 4, reward: 1, fireDamage: 1, size: 22, color: 0x3d6b5a },
  // Bosse (Welle 5, 10, 15, 20). Besiegte Bosse schlafen einfach ein.
  kroete: { id: 'kroete', hp: 650, speed: 32, armor: 0, reward: 5, fireDamage: 3, size: 42, color: 0x7d8a8f, boss: true },
  sturmeule: { id: 'sturmeule', hp: 700, speed: 58, armor: 0, reward: 6, fireDamage: 3, size: 40, color: 0x2e3a6e, boss: true, flying: true },
  troll: { id: 'troll', hp: 1000, speed: 30, armor: 5, reward: 7, fireDamage: 4, size: 46, color: 0xcfe3f5, boss: true, splitInto: 'schneeball' },
  riese: { id: 'riese', hp: 1500, speed: 26, armor: 3, reward: 10, fireDamage: 5, size: 50, color: 0x2c2350, boss: true },
  // entsteht, wenn der Schneeball-Troll platzt
  schneeball: { id: 'schneeball', hp: 120, speed: 70, armor: 0, reward: 0, fireDamage: 1, size: 18, color: 0xeaf4ff },
} satisfies Record<string, EnemyType>;

/** Chance, dass ein kleiner Gegner beim Platzen 1 Glut fallen lässt. */
export const GLUT_DROP_CHANCE = 0.12;
/** Wie oft ein Gegner am Feuer pustet (ms). */
export const FIRE_BITE_MS = 1000;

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

/** Name in der aktuellen Sprache (steht in src/game/lang/). */
export const enemyName = (id: string): string => t(`enemy.${id}.name`);
/** Ein Satz, was diesen Gegner besonders macht (für die „Neu!“-Karte). */
export const enemyText = (id: string): string => t(`enemy.${id}.text`);
