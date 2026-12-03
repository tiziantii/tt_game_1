import { ENEMIES, type EnemyId } from './enemies';

// Was in welcher Welle kommt. 12 Wellen, in der letzten kommt der Nachtriese.

export const TOTAL_WAVES = 12;

export interface Spawn {
  enemy: EnemyId;
  path: 0 | 1; // linker oder rechter Weg
  delayMs: number; // Zeit seit Wellenstart
  hpMul: number; // Gegner werden mit jeder Welle etwas zäher
}

export function waveSpawns(wave: number): Spawn[] {
  const spawns: Spawn[] = [];
  const hpMul = Math.pow(1.28, wave - 1);
  let t = 0;
  const add = (enemy: EnemyId, count: number, gapMs: number) => {
    for (let i = 0; i < count; i++) {
      spawns.push({ enemy, path: (spawns.length % 2) as 0 | 1, delayMs: t, hpMul });
      t += gapMs;
    }
  };

  add('kobold', 4 + wave, 900);
  if (wave >= 3) add('flitzer', 2 + Math.floor(wave / 2), 500);
  if (wave >= 5) add('brummer', Math.floor((wave - 3) / 2), 1800);
  if (wave === TOTAL_WAVES) {
    t += 1500;
    spawns.push({ enemy: 'riese', path: 0, delayMs: t, hpMul: 1.5 });
  }
  return spawns;
}

export function waveReward(wave: number): number {
  return 3 + wave;
}

/** Hilfsfunktion für Tests und Balancing: gesamte Lebenspunkte einer Welle. */
export function waveTotalHp(wave: number): number {
  return waveSpawns(wave).reduce((sum, s) => sum + ENEMIES[s.enemy].hp * s.hpMul, 0);
}
