// Gegner sind freundliche „Nachtwesen“: Sie wollen das Lagerfeuer auspusten
// und platzen bei einem Treffer zu Funken. Keine Angst-Momente.

export interface EnemyType {
  id: string;
  name: string;
  hp: number;
  speed: number; // Pixel pro Sekunde
  reward: number; // Glut beim Besiegen
  fireDamage: number; // so viel Feuer geht verloren, wenn er durchkommt
  size: number;
  color: number;
}

export const ENEMIES: Record<'kobold' | 'flitzer' | 'brummer' | 'riese', EnemyType> = {
  kobold: { id: 'kobold', name: 'Schattenkobold', hp: 30, speed: 60, reward: 1, fireDamage: 1, size: 20, color: 0x6a4fa3 },
  flitzer: { id: 'flitzer', name: 'Flitzer', hp: 16, speed: 115, reward: 1, fireDamage: 1, size: 15, color: 0x3fa3c4 },
  brummer: { id: 'brummer', name: 'Brummer', hp: 110, speed: 38, reward: 3, fireDamage: 3, size: 28, color: 0x4b3a6e },
  riese: { id: 'riese', name: 'Nachtriese', hp: 1500, speed: 26, reward: 20, fireDamage: 20, size: 48, color: 0x2c2350 },
};

export type EnemyId = keyof typeof ENEMIES;
