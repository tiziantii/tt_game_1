import { allyById } from './allies';
import { Battle } from './combat';
import { heroById } from './heroes';
import { FIELD, FIRE, type Point } from './map';
import { seededRng } from './rng';
import { Run, type Unit } from './run';
import { auraRadius } from './stats';
import type { Modifiers } from './items';
import { NIGHT_ENEMY_HP, NIGHT_WAVES, type NightLength } from './waves';

// Balancing-Simulation: Ein einfacher Computer-Spieler spielt viele Runden.
// So sehen wir, wie weit man im Schnitt kommt, ohne jedes Mal selbst zu spielen.
// Starten mit: npm run balance

export type Strategy = 'nichts' | 'zufall' | 'clever';

export interface SimResult {
  wave: number; // geschaffte Wellen
  won: boolean;
  fire: number;
}

/** Punkte, über die die Gegner typischerweise laufen: Linien vom Waldrand zum Feuer. */
const APPROACH: Point[] = (() => {
  const pts: Point[] = [];
  for (let sx = 80; sx <= 640; sx += 80) {
    const steps = 24;
    for (let k = 0; k <= steps; k++) {
      pts.push({ x: sx + ((FIRE.x - sx) * k) / steps, y: FIELD.top + ((FIRE.y - FIELD.top) * k) / steps });
    }
  }
  return pts;
})();

/** Wie viel vom Anlauf der Gegner ein Platz mit dieser Reichweite abdeckt (mehr = besser). */
function coverage(spot: Point, range: number): number {
  let n = 0;
  for (const p of APPROACH) {
    const d = Math.hypot(p.x - spot.x, p.y - spot.y);
    // Punkte nah am Feuer zählen mehr: dort kommen alle Gegner vorbei.
    if (d <= range) n += 1 + (p.y - FIELD.top) / (FIRE.y - FIELD.top);
  }
  return n;
}

/** Alle erlaubten Plätze für eine Einheit (grobes Raster über die Wiese). */
function freeSpots(run: Run, uid: number): Point[] {
  const spots: Point[] = [];
  for (let y = FIELD.top + 30; y <= FIELD.bottom - 20; y += 40)
    for (let x = FIELD.left + 20; x <= FIELD.right - 20; x += 40) {
      const p = { x, y };
      if (run.canPlaceAt(uid, p)) spots.push(p);
    }
  return spots;
}

/** Stellt Bank-Einheiten auf die Wiese, solange das Team Platz hat. */
function fillBoard(run: Run, strategy: Strategy, rng: () => number): void {
  for (;;) {
    const benchUnits = run.bench.filter((u): u is Unit => u !== null).sort((a, b) => b.level - a.level);
    if (benchUnits.length === 0) return;
    const unit = benchUnits[0];
    if (run.board.length >= run.teamSize) {
      // Team voll: schwächste Einheit auf der Wiese gegen eine stärkere von der Bank tauschen
      const weakest = [...run.board].sort((a, b) => a.level - b.level)[0];
      if (strategy === 'clever' && weakest && unit.level > weakest.level) {
        const benchIndex = run.bench.findIndex((u) => u?.uid === unit.uid);
        run.toBench(weakest.uid, benchIndex);
      }
      return;
    }
    const spots = freeSpots(run, unit.uid);
    if (spots.length === 0) return;
    const range = allyById(unit.allyId).range || 150;
    // Clever nimmt den besten Platz, Zufall irgendeinen Platz, der wenigstens etwas Weg erreicht
    const useful = spots.filter((p) => coverage(p, range) > 0);
    const choice = useful.length > 0 ? useful : spots;
    const spot = strategy === 'clever'
      ? choice.reduce((best, p) => (coverage(p, range) > coverage(best, range) ? p : best))
      : choice[Math.floor(rng() * choice.length)];
    if (run.place(unit.uid, spot) !== 'ok') return;
  }
}

function shopPhase(run: Run, strategy: Strategy, rng: () => number): void {
  if (strategy === 'nichts') return;
  // Kisten öffnen
  for (let chest = run.openChest(); chest; chest = run.openChest()) {
    // Clever nimmt eine Waffe, wenn der Held noch keine hat, sonst den ersten Gegenstand
    const weapon = chest.choices.find((c) => c.weapon);
    const pick = strategy === 'clever'
      ? (weapon && !run.weapon ? weapon : chest.choices.find((c) => c.item) ?? chest.choices[0])
      : chest.choices[Math.floor(rng() * chest.choices.length)];
    run.takeLoot(pick, 0);
  }
  const owned = (id: string) => run.allUnits().filter((u) => u.allyId === id).length;
  // Clever kauft am liebsten Paare zum Verschmelzen, sonst was zu Familie und Rolle der eigenen Einheiten passt
  const score = (id: string) => {
    const ally = allyById(id);
    const team = run.allUnits().map((u) => allyById(u.allyId));
    const fits = team.filter((a) => a.family === ally.family).length + team.filter((a) => a.role === ally.role).length;
    return owned(id) * 10 + fits;
  };
  for (let guard = 0; guard < 30; guard++) {
    const options = run.shop
      .map((id, i) => ({ id, i }))
      .filter((o): o is { id: string; i: number } => o.id !== null && run.canAfford(o.i));
    if (options.length === 0) {
      if (run.rerollCost() === 0 && run.reroll()) continue;
      break;
    }
    const pick = strategy === 'clever'
      ? options.sort((a, b) => score(b.id) - score(a.id))[0]
      : options[Math.floor(rng() * options.length)];
    const result = run.buy(pick.i);
    if (!result.ok && result.reason === 'bank-voll') {
      // Bank voll: eine Einheit verkaufen, die (noch) keinen Partner hat
      const lonely = run.bench
        .filter((u): u is Unit => u !== null && u.level === 1)
        .sort((a, b) => owned(a.allyId) - owned(b.allyId));
      const victim = strategy === 'clever' ? lonely[0] : lonely[Math.floor(rng() * lonely.length)];
      if (!victim || owned(victim.allyId) >= owned(pick.id)) break;
      run.sell(victim.uid);
      continue;
    }
    if (!result.ok) break;
    fillBoard(run, strategy, rng);
  }
  fillBoard(run, strategy, rng);
}

/** Held dorthin stellen, wo seine Aura die meisten Verbündeten erreicht. */
function heroSpot(run: Run, radius: number): Point {
  let best: Point = { x: FIRE.x, y: FIRE.y - 140 };
  let bestN = 0;
  for (const c of run.board) {
    const n = run.board.filter((s) => Math.hypot(s.x - c.x, s.y - c.y) <= radius).length;
    if (n > bestN) {
      bestN = n;
      best = { x: c.x, y: c.y };
    }
  }
  return best;
}

/** Wie eine Runde aufgesetzt ist: Nachtlänge, freigeschaltete Verbündete, Zinsen. */
export interface SimSetup {
  night?: NightLength;
  available?: readonly string[];
  interest?: boolean;
  /** Nur zum Ausprobieren: andere Gegner-Zähigkeit als in NIGHT_ENEMY_HP. */
  enemyHp?: number;
}

export function simulateRun(heroId: string, seed: number, strategy: Strategy, base?: Modifiers, setup: SimSetup = {}): SimResult {
  const rng = seededRng(seed);
  const hero = heroById(heroId);
  const night = setup.night ?? 'lang';
  const run = new Run(heroId, rng, {
    base,
    totalWaves: NIGHT_WAVES[night],
    enemyHp: setup.enemyHp ?? NIGHT_ENEMY_HP[night],
    available: setup.available,
    interest: setup.interest,
  });
  while (!run.finished) {
    shopPhase(run, strategy, rng);
    const pos = strategy === 'clever' ? heroSpot(run, auraRadius(hero, run.mods)) : { x: FIRE.x, y: FIRE.y - 140 };
    const battle = new Battle(run, hero, run.wave + 1, pos);
    // Sicherheitsgrenze: höchstens 5 Minuten Spielzeit pro Welle
    while (!battle.done && run.fire > 0 && battle.time < 300000) {
      battle.step(50);
      if (strategy === 'clever' && battle.specialReady && battle.enemiesNear(battle.heroPos, hero.special.effect.radius).length >= 3) battle.useSpecial();
    }
    if (run.fire <= 0) break;
    run.endWave();
  }
  return { wave: run.wave, won: run.won, fire: run.fire };
}

export function summary(heroId: string, strategy: Strategy, runs = 200, base?: Modifiers, setup: SimSetup = {}) {
  const results = Array.from({ length: runs }, (_, i) => simulateRun(heroId, 1000 + i, strategy, base, setup));
  const avgWave = results.reduce((s, r) => s + r.wave, 0) / runs;
  const winRate = results.filter((r) => r.won).length / runs;
  return { heroId, strategy, avgWave: Math.round(avgWave * 10) / 10, winRate: Math.round(winRate * 100), total: NIGHT_WAVES[setup.night ?? 'lang'] };
}

