import { allyById } from './allies';
import { Battle } from './combat';
import { heroById } from './heroes';
import { FIRE, type Point } from './map';
import { seededRng } from './rng';
import { Run } from './run';
import { TOTAL_WAVES } from './waves';

// Balancing-Simulation: Ein einfacher Computer-Spieler spielt viele Runden.
// So sehen wir, wie weit man im Schnitt kommt, ohne jedes Mal selbst zu spielen.
// Starten mit: npm run balance

export type Strategy = 'nichts' | 'zufall' | 'clever';

export interface SimResult {
  wave: number; // geschaffte Wellen
  won: boolean;
  fire: number;
}

/** Wie viel Weg ein Feld mit dieser Reichweite abdeckt (mehr = besser). */
function coverage(run: Run, slot: Point, range: number): number {
  let n = 0;
  for (const path of run.layout.paths)
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1];
      const b = path[i];
      const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 20);
      for (let k = 0; k < steps; k++) {
        const x = a.x + ((b.x - a.x) * k) / steps;
        const y = a.y + ((b.y - a.y) * k) / steps;
        if (Math.hypot(x - slot.x, y - slot.y) <= range) n++;
      }
    }
  return n;
}

function shopPhase(run: Run, strategy: Strategy, rng: () => number): void {
  if (strategy === 'nichts') return;
  for (let guard = 0; guard < 20; guard++) {
    const options = run.shop
      .map((id, i) => ({ id, i }))
      .filter((o): o is { id: string; i: number } => o.id !== null && allyById(o.id).cost <= run.glut);
    if (options.length === 0) {
      if (run.rerollCost() === 0 && run.reroll()) continue;
      return;
    }
    const pick = strategy === 'clever'
      ? options.sort((a, b) => run.placedIds().filter((x) => x === b.id).length - run.placedIds().filter((x) => x === a.id).length)[0]
      : options[Math.floor(rng() * options.length)];
    const result = run.buy(pick.i);
    if (!result.ok) return;
    if (result.merged) continue;
    const free = run.freeSlots();
    const ally = allyById(result.allyId);
    const slot = strategy === 'clever'
      ? free.sort((a, b) => coverage(run, run.layout.slots[b], ally.range || 150) - coverage(run, run.layout.slots[a], ally.range || 150))[0]
      : free[Math.floor(rng() * free.length)];
    run.place(result.allyId, slot);
  }
}

/** Held dorthin stellen, wo seine Aura die meisten Verbündeten erreicht. */
function heroSpot(run: Run, radius: number): Point {
  let best: Point = { x: FIRE.x, y: FIRE.y - 140 };
  let bestN = 0;
  for (const c of run.layout.slots) {
    const n = run.layout.slots.filter((s, i) => run.slots[i] && Math.hypot(s.x - c.x, s.y - c.y) <= radius).length;
    if (n > bestN) {
      bestN = n;
      best = c;
    }
  }
  return best;
}

export function simulateRun(heroId: string, seed: number, strategy: Strategy): SimResult {
  const rng = seededRng(seed);
  const hero = heroById(heroId);
  const run = new Run(heroId, rng);
  while (!run.finished) {
    shopPhase(run, strategy, rng);
    const pos = strategy === 'clever' ? heroSpot(run, hero.aura.radius) : { x: FIRE.x, y: FIRE.y - 140 };
    const battle = new Battle(run, hero, run.wave + 1, pos);
    while (!battle.done && run.fire > 0) {
      battle.step(50);
      if (strategy === 'clever' && battle.specialReady && battle.enemiesNear(battle.heroPos, hero.special.effect.radius).length >= 3) battle.useSpecial();
    }
    if (run.fire <= 0) break;
    run.endWave();
  }
  return { wave: run.wave, won: run.won, fire: run.fire };
}

export function summary(heroId: string, strategy: Strategy, runs = 200) {
  const results = Array.from({ length: runs }, (_, i) => simulateRun(heroId, 1000 + i, strategy));
  const avgWave = results.reduce((s, r) => s + r.wave, 0) / runs;
  const winRate = results.filter((r) => r.won).length / runs;
  return { heroId, strategy, avgWave: Math.round(avgWave * 10) / 10, winRate: Math.round(winRate * 100), total: TOTAL_WAVES };
}

