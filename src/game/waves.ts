import { BOSSES, ENEMIES, type EnemyId } from './enemies';

// Was in welcher Welle kommt. 20 Wellen, Bosse in Welle 5, 10, 15 und 20.
// Die Gegnerarten kommen aus der Auswahl der Runde (roster).

export const TOTAL_WAVES = 20;
export const BOSS_EVERY = 5;
/** Um so viel werden Gegner pro Welle zäher. Wichtigster Balancing-Regler. */
export const HP_GROWTH = 1.13;

export interface Spawn {
  enemy: EnemyId;
  path: 0 | 1; // linker oder rechter Weg
  delayMs: number; // Zeit seit Wellenstart
  hpMul: number; // Gegner werden mit jeder Welle zäher
}

export function isBossWave(wave: number): boolean {
  return wave % BOSS_EVERY === 0;
}

export function waveSpawns(wave: number, roster: readonly EnemyId[]): Spawn[] {
  const spawns: Spawn[] = [];
  const hpMul = Math.pow(HP_GROWTH, wave - 1);
  let t = 0;
  const add = (enemy: EnemyId, count: number, gapMs: number) => {
    for (let i = 0; i < count; i++) {
      spawns.push({ enemy, path: (spawns.length % 2) as 0 | 1, delayMs: t, hpMul });
      t += gapMs;
    }
  };

  const [first, second, third] = roster;
  add(first, 4 + Math.ceil(wave * 0.7), 850);
  if (second && wave >= 3) add(second, 1 + Math.floor(wave / 2.5), 800);
  if (third && wave >= 6) add(third, 1 + Math.floor((wave - 4) / 3), 1000);
  if (isBossWave(wave)) {
    t += 1200;
    const boss = BOSSES[Math.min(BOSSES.length - 1, wave / BOSS_EVERY - 1)];
    spawns.push({ enemy: boss, path: (wave / BOSS_EVERY) % 2 === 0 ? 1 : 0, delayMs: t, hpMul: Math.pow(HP_GROWTH, (wave - 1) * 0.6) });
  }
  return spawns;
}

export function waveReward(wave: number): number {
  return 3 + Math.ceil(wave / 2);
}

/** Hilfsfunktion für Tests und Balancing: gesamte Lebenspunkte einer Welle. */
export function waveTotalHp(wave: number, roster: readonly EnemyId[]): number {
  return waveSpawns(wave, roster).reduce((sum, s) => sum + ENEMIES[s.enemy].hp * s.hpMul, 0);
}
