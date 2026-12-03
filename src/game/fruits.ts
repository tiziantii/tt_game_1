// Die 6 Früchte aus dem Prototyp-Plan. Jede Frucht schiebt das Monster
// in eine von drei Entwicklungsrichtungen.
export type EvoPath = 'feuer' | 'wasser' | 'pflanze';

export interface Fruit {
  id: string;
  name: string;
  color: number;
  path: EvoPath;
}

export const FRUITS: readonly Fruit[] = [
  { id: 'chili', name: 'Feuerchili', color: 0xe8553d, path: 'feuer' },
  { id: 'mango', name: 'Sonnenmango', color: 0xf5a623, path: 'feuer' },
  { id: 'blaubeere', name: 'Tropfenbeere', color: 0x4a7fd4, path: 'wasser' },
  { id: 'melone', name: 'Wellenmelone', color: 0x6fd3e0, path: 'wasser' },
  { id: 'apfel', name: 'Moosapfel', color: 0x7bc043, path: 'pflanze' },
  { id: 'kiwi', name: 'Blattkiwi', color: 0x4f9a3a, path: 'pflanze' },
];

export function randomFruit(rng: () => number = Math.random): Fruit {
  return FRUITS[Math.floor(rng() * FRUITS.length)];
}
