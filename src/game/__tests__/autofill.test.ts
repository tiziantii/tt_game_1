import { describe, expect, it } from 'vitest';
import { FIRE, generateLayout } from '../map';
import { seededRng } from '../rng';
import { Run } from '../run';

// Wartende Verbündete rücken beim Wellenstart selbst auf freie Team-Plätze.

function runWithBench(count: number): Run {
  const run = new Run('waldlaeuferin', seededRng(7), { layout: generateLayout(seededRng(3)) });
  run.glut = 100;
  for (let i = 0; i < count; i++) {
    if (!run.shop.some((s) => s !== null)) run.reroll();
    const index = run.shop.findIndex((s) => s !== null);
    expect(run.buy(index).ok).toBe(true);
  }
  return run;
}

describe('Team automatisch auffüllen', () => {
  it('stellt einen wartenden Verbündeten auf die Wiese, wenn Platz im Team ist', () => {
    const run = runWithBench(1);
    expect(run.board.length).toBe(0);
    const moved = run.autoFillTeam();
    expect(moved.length).toBe(1);
    expect(run.board.length).toBe(1);
    expect(run.bench.every((u) => u === null)).toBe(true);
    // er steht vor dem Feuer (Richtung Wald), nicht dahinter
    expect(run.board[0].y).toBeLessThan(FIRE.y);
  });

  it('füllt nie mehr als die Teamgröße', () => {
    const run = runWithBench(2);
    const units = run.bench.filter((u) => u !== null).length + run.board.length;
    expect(run.teamSize).toBe(1);
    run.autoFillTeam();
    expect(run.board.length).toBe(Math.min(1, units));
  });

  it('macht nichts, wenn das Team schon voll ist', () => {
    const run = runWithBench(1);
    run.autoFillTeam();
    const before = run.board.map((u) => ({ ...u }));
    expect(run.autoFillTeam()).toEqual([]);
    expect(run.board).toEqual(before);
  });

  it('findet für viele Einheiten jeweils einen erlaubten Platz', () => {
    const run = runWithBench(0);
    for (let i = 0; i < 8; i++) {
      const spot = run.freeSpotNearFire(-1);
      expect(spot).not.toBeNull();
      expect(run.canPlaceAt(-1, spot!)).toBe(true);
      run.board.push({ uid: 1000 + i, allyId: 'bogen', level: 1, copies: 1, ...spot! });
    }
  });
});

describe('Platz suchen mit Ausnahmen', () => {
  it('hält Abstand zu Stellen, die frei bleiben sollen (z. B. der Held)', () => {
    const run = runWithBench(0);
    const first = run.freeSpotNearFire(-1)!;
    const second = run.freeSpotNearFire(-1, [first])!;
    expect(Math.hypot(first.x - second.x, first.y - second.y)).toBeGreaterThanOrEqual(64);
  });
});
