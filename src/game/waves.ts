import { BOSSES, ENEMIES, type EnemyId } from './enemies';
import { WIDTH } from './map';
import type { Rng } from './rng';

// Was in welcher Welle kommt. 20 Wellen, Bosse in Welle 5, 10, 15 und 20.
// Die Gegner kommen in Gruppen („Massen“) aus dem Wald oben, oft mehrere Gruppen
// gleichzeitig von verschiedenen Seiten. Die Welle endet, sobald der letzte
// Gegner geplatzt ist (siehe combat.ts).
// Die Gegnerarten kommen aus der Auswahl der Runde (roster).

export const TOTAL_WAVES = 20;
/**
 * Wie lang eine Nacht dauert. Neue Spieler starten mit der kurzen Nacht (10 Wellen, Bosse in 5 und 10).
 * Die lange Nacht (20 Wellen) wird nach dem ersten Sieg freigeschaltet (siehe meta.ts).
 */
export type NightLength = 'kurz' | 'lang';
export const NIGHT_WAVES: Record<NightLength, number> = { kurz: 10, lang: TOTAL_WAVES };
/** Gegner-Zähigkeit je Nachtlänge (Balancing-Regler, siehe `npm run balance`). */
export const NIGHT_ENEMY_HP: Record<NightLength, number> = { kurz: 1.05, lang: 1.15 };
export const BOSS_EVERY = 5;
/** In dieser Zeit (Sekunden) kommen alle Gruppen einer Welle aus dem Wald. */
export const SPAWN_SECONDS = 22;
/** Um so viel werden Gegner pro Welle zäher. Wichtiger Balancing-Regler. */
export const HP_GROWTH = 1.13;
/** Wie viele Gegner pro Welle kommen: Grundzahl + Zuwachs je Welle. */
export const COUNT_BASE = 10;
export const COUNT_PER_WAVE = 4;
/** Viele, dafür etwas schwächere Gegner: so wird es eine richtige Masse. */
export const SWARM_HP = 0.7;
/** Zeit zwischen zwei Gruppen (ms). */
export const GROUP_GAP_MS = 2400;
/** Ab dieser Welle kommen manchmal zwei Gruppen gleichzeitig (von links und rechts). */
export const PINCER_FROM_WAVE = 3;
export const PINCER_CHANCE = 0.4;

export interface Spawn {
  enemy: EnemyId;
  x: number; // wo am Waldrand er herauskommt
  delayMs: number; // Zeit seit Wellenstart
  hpMul: number; // Gegner werden mit jeder Welle zäher
}

export function isBossWave(wave: number): boolean {
  return wave % BOSS_EVERY === 0;
}

export function bossFor(wave: number): EnemyId | null {
  return isBossWave(wave) ? BOSSES[Math.min(BOSSES.length - 1, wave / BOSS_EVERY - 1)] : null;
}

export function enemyCount(wave: number): number {
  return Math.round(COUNT_BASE + COUNT_PER_WAVE * (wave - 1));
}

/** Welche Gegnerart als Nächstes kommt: die erste Art oft, die anderen erst später. */
function pickType(wave: number, roster: readonly EnemyId[], rng: Rng): EnemyId {
  const [first, second, third] = roster;
  const r = rng();
  if (third && wave >= 6 && r < 0.2) return third;
  if (second && wave >= 3 && r < 0.5) return second;
  return first;
}

export function waveSpawns(wave: number, roster: readonly EnemyId[], rng: Rng = Math.random): Spawn[] {
  const spawns: Spawn[] = [];
  const hpMul = Math.pow(HP_GROWTH, wave - 1) * SWARM_HP;
  const boss = bossFor(wave);
  if (boss) spawns.push({ enemy: boss, x: WIDTH / 2, delayMs: 1500, hpMul: Math.pow(HP_GROWTH, (wave - 1) * 0.6) });

  const total = enemyCount(wave);
  const groups = Math.floor((SPAWN_SECONDS * 1000) / GROUP_GAP_MS) + 1;
  let left = total;
  for (let g = 0; g < groups && left > 0; g++) {
    // Gruppen werden zum Ende der Welle hin größer: die Masse wächst.
    const share = Math.max(1, Math.round((total * (0.6 + (0.8 * g) / groups)) / groups));
    const size = g === groups - 1 ? left : Math.min(left, share);
    // Manchmal teilt sich die Gruppe: eine Hälfte links, eine rechts, gleichzeitig.
    const pincer = wave >= PINCER_FROM_WAVE && size >= 4 && rng() < PINCER_CHANCE;
    const parts = pincer ? [Math.ceil(size / 2), Math.floor(size / 2)] : [size];
    parts.forEach((n, part) => {
      const center = pincer ? (part === 0 ? 90 + rng() * 170 : WIDTH - 90 - rng() * 170) : 100 + rng() * (WIDTH - 200);
      const type = pickType(wave, roster, rng);
      for (let i = 0; i < n; i++) {
        spawns.push({
          enemy: type,
          x: Math.round(Math.max(50, Math.min(WIDTH - 50, center + (rng() - 0.5) * 200))),
          delayMs: g * GROUP_GAP_MS + i * 90,
          hpMul,
        });
      }
    });
    left -= size;
  }
  return spawns.sort((a, b) => a.delayMs - b.delayMs);
}

/** Glut nach einer geschafften Welle (ohne Zinsen und Boni). */
export function waveReward(wave: number): number {
  return 2 + Math.floor(wave / 4);
}

/** Zinsen wie bei Auto-Battlern: je 10 gesparte Glut +1, höchstens INTEREST_MAX. */
export const INTEREST_STEP = 10;
export const INTEREST_MAX = 2;
export function interest(glut: number): number {
  return Math.min(INTEREST_MAX, Math.floor(glut / INTEREST_STEP));
}

/** Hilfsfunktion für Tests und Balancing: gesamte Lebenspunkte einer Welle. */
export function waveTotalHp(wave: number, roster: readonly EnemyId[], rng: Rng = Math.random): number {
  return waveSpawns(wave, roster, rng).reduce((sum, s) => sum + ENEMIES[s.enemy].hp * s.hpMul, 0);
}
