import { allyById } from './allies';
import { ENEMIES, type EnemyType } from './enemies';
import type { Hero } from './heroes';
import { pathLength, pointAt, type Point } from './map';
import type { Run } from './run';
import { allyStats } from './stats';
import { waveSpawns, type Spawn } from './waves';

// Der Kampf einer Welle, ganz ohne Grafik. Die Szene ruft step() ca. 60-mal pro
// Sekunde auf und zeichnet, was hier passiert. Die Balancing-Simulation nutzt
// genau denselben Code, nur ohne Bildschirm.

export interface EnemyState {
  id: number;
  type: EnemyType;
  path: number;
  dist: number;
  length: number;
  hp: number;
  maxHp: number;
  sleepUntil: number;
  slowUntil: number;
  slowFactor: number;
  x: number;
  y: number;
}

export type CombatEvent =
  | { kind: 'spawn'; enemy: EnemyState }
  | { kind: 'shot'; from: Point; to: Point; slot: number | null }
  | { kind: 'splash'; at: Point; radius: number }
  | { kind: 'popped'; enemy: EnemyState }
  | { kind: 'leaked'; enemy: EnemyState }
  | { kind: 'special'; at: Point; radius: number };

export class Battle {
  time = 0;
  enemies: EnemyState[] = [];
  heroPos: Point;
  specialReadyAt = 0;
  private queue: Spawn[];
  private cooldowns: number[];
  private heroCooldown = 0;
  private nextId = 1;

  constructor(
    private run: Run,
    private hero: Hero,
    wave: number,
    heroPos: Point,
    specialReadyAt = 0,
  ) {
    this.queue = waveSpawns(wave);
    this.cooldowns = run.slots.map(() => 0);
    this.heroPos = { ...heroPos };
    this.specialReadyAt = specialReadyAt;
  }

  get done(): boolean {
    return this.queue.length === 0 && this.enemies.length === 0;
  }

  get specialReady(): boolean {
    return this.time >= this.specialReadyAt;
  }

  inAura(p: Point): boolean {
    return Math.hypot(p.x - this.heroPos.x, p.y - this.heroPos.y) <= this.hero.aura.radius;
  }

  step(dtMs: number): CombatEvent[] {
    const events: CombatEvent[] = [];
    this.time += dtMs;

    while (this.queue.length > 0 && this.queue[0].delayMs <= this.time) events.push(this.spawn(this.queue.shift()!));

    // Gegner laufen
    for (const e of [...this.enemies]) {
      if (this.time >= e.sleepUntil) {
        const slow = this.time < e.slowUntil ? e.slowFactor : 1;
        e.dist += (e.type.speed * slow * dtMs) / 1000;
      }
      const p = pointAt(this.run.layout.paths[e.path], e.dist);
      e.x = p.x;
      e.y = p.y;
      if (e.dist >= e.length) {
        this.run.hitFire(e.type.fireDamage);
        this.enemies = this.enemies.filter((x) => x !== e);
        events.push({ kind: 'leaked', enemy: e });
      }
    }

    // Verbündete greifen an
    const counts = this.run.familyCounts();
    this.run.slots.forEach((placed, i) => {
      if (!placed) return;
      const ally = allyById(placed.allyId);
      if (ally.damage <= 0) return;
      this.cooldowns[i] -= dtMs;
      if (this.cooldowns[i] > 0) return;
      const pos = this.run.layout.slots[i];
      const stats = allyStats(ally, placed.level, counts, this.hero, this.inAura(pos));
      const target = this.findTarget(pos, stats.range);
      if (!target) return;
      this.cooldowns[i] = stats.cooldownMs;
      events.push({ kind: 'shot', from: pos, to: { x: target.x, y: target.y }, slot: i });
      const ab = ally.ability;
      if (ab.kind === 'splash') {
        events.push({ kind: 'splash', at: { x: target.x, y: target.y }, radius: ab.radius });
        for (const e of this.enemiesNear(target, ab.radius)) this.hit(e, stats.damage, events);
      } else {
        if (ab.kind === 'slow') {
          const alreadySlow = this.time < target.slowUntil;
          target.slowFactor = alreadySlow ? Math.min(target.slowFactor, ab.factor) : ab.factor;
          target.slowUntil = Math.max(target.slowUntil, this.time + ab.seconds * 1000 * (placed.level === 2 ? 1.5 : 1));
        }
        this.hit(target, stats.damage, events);
      }
    });

    // Held greift an
    this.heroCooldown -= dtMs;
    if (this.heroCooldown <= 0) {
      const target = this.findTarget(this.heroPos, this.hero.attack.range);
      if (target) {
        this.heroCooldown = this.hero.attack.cooldownMs;
        events.push({ kind: 'shot', from: { ...this.heroPos }, to: { x: target.x, y: target.y }, slot: null });
        this.hit(target, this.hero.attack.damage, events);
      }
    }
    return events;
  }

  useSpecial(): CombatEvent[] {
    if (!this.specialReady) return [];
    this.specialReadyAt = this.time + this.hero.special.cooldownMs;
    const effect = this.hero.special.effect;
    const events: CombatEvent[] = [{ kind: 'special', at: { ...this.heroPos }, radius: effect.radius }];
    for (const e of this.enemiesNear(this.heroPos, effect.radius)) {
      if (effect.kind === 'shockwave') {
        e.dist = Math.max(0, e.dist - effect.pushBack);
        this.hit(e, effect.damage, events);
      } else {
        e.sleepUntil = this.time + effect.seconds * 1000;
      }
    }
    return events;
  }

  enemiesNear(p: Point, radius: number): EnemyState[] {
    return this.enemies.filter((e) => Math.hypot(e.x - p.x, e.y - p.y) <= radius);
  }

  /** Gegner in Reichweite, der dem Feuer am nächsten ist. */
  private findTarget(from: Point, range: number): EnemyState | null {
    let best: EnemyState | null = null;
    for (const e of this.enemies) {
      if (Math.hypot(e.x - from.x, e.y - from.y) > range) continue;
      if (!best || e.dist / e.length > best.dist / best.length) best = e;
    }
    return best;
  }

  private hit(e: EnemyState, damage: number, events: CombatEvent[]): void {
    if (!this.enemies.includes(e)) return;
    e.hp -= damage;
    if (e.hp <= 0) {
      this.run.glut += e.type.reward;
      this.enemies = this.enemies.filter((x) => x !== e);
      events.push({ kind: 'popped', enemy: e });
    }
  }

  private spawn(s: Spawn): CombatEvent {
    const type = ENEMIES[s.enemy];
    const path = this.run.layout.paths[s.path];
    const start = pointAt(path, 0);
    const hp = Math.round(type.hp * s.hpMul);
    const enemy: EnemyState = {
      id: this.nextId++,
      type,
      path: s.path,
      dist: 0,
      length: pathLength(path),
      hp,
      maxHp: hp,
      sleepUntil: 0,
      slowUntil: 0,
      slowFactor: 1,
      x: start.x,
      y: start.y,
    };
    this.enemies.push(enemy);
    return { kind: 'spawn', enemy };
  }
}
