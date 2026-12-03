import { allyById } from './allies';
import { ENEMIES, type EnemyId, type EnemyType } from './enemies';
import type { Hero } from './heroes';
import { CHEST_CHANCE, type ChestKind, type Modifiers } from './items';
import { FIRE, pathLength, pointAt, type Point } from './map';
import type { Run } from './run';
import { allyStats, auraRadius, specialCooldown } from './stats';
import { waveSpawns, type Spawn } from './waves';

// Der Kampf einer Welle, ganz ohne Grafik. Die Szene ruft step() ca. 60-mal pro
// Sekunde auf und zeichnet, was hier passiert. Die Balancing-Simulation nutzt
// genau denselben Code, nur ohne Bildschirm.

export interface EnemyState {
  id: number;
  type: EnemyType;
  dist: number;
  length: number;
  hp: number;
  maxHp: number;
  sleepUntil: number;
  slowUntil: number;
  slowFactor: number;
  x: number;
  y: number;
  route: Point[]; // der Weg, dem dieser Gegner folgt
}

export type CombatEvent =
  | { kind: 'spawn'; enemy: EnemyState }
  | { kind: 'shot'; from: Point; to: Point; uid: number | null }
  | { kind: 'splash'; at: Point; radius: number }
  | { kind: 'popped'; enemy: EnemyState }
  | { kind: 'leaked'; enemy: EnemyState; revived: boolean }
  | { kind: 'chest'; at: Point; chest: ChestKind }
  | { kind: 'special'; at: Point; radius: number };

export class Battle {
  time = 0;
  enemies: EnemyState[] = [];
  heroPos: Point;
  specialReadyAt = 0;
  private queue: Spawn[];
  private cooldowns = new Map<number, number>();
  private heroCooldown = 0;
  private nextId = 1;
  private mods: Modifiers;
  private aura: number;

  constructor(
    private run: Run,
    private hero: Hero,
    wave: number,
    heroPos: Point,
    specialReadyAt = 0,
  ) {
    this.queue = waveSpawns(wave, run.roster);
    this.mods = run.mods;
    this.aura = auraRadius(hero, this.mods);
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
    return Math.hypot(p.x - this.heroPos.x, p.y - this.heroPos.y) <= this.aura;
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
      const p = pointAt(e.route, e.dist);
      e.x = p.x;
      e.y = p.y;
      if (e.dist >= e.length) {
        const revived = this.run.hitFire(e.type.fireDamage);
        this.enemies = this.enemies.filter((x) => x !== e);
        events.push({ kind: 'leaked', enemy: e, revived });
      }
    }

    // Verbündete greifen an
    const counts = this.run.familyCounts();
    for (const placed of this.run.board) {
      const ally = allyById(placed.allyId);
      if (ally.damage <= 0) continue;
      const cd = (this.cooldowns.get(placed.uid) ?? 0) - dtMs;
      this.cooldowns.set(placed.uid, cd);
      if (cd > 0) continue;
      const pos = { x: placed.x, y: placed.y };
      const stats = allyStats(ally, placed.level, counts, this.hero, this.inAura(pos), this.mods);
      const target = this.findTarget(pos, stats.range);
      if (!target) continue;
      this.cooldowns.set(placed.uid, stats.cooldownMs);
      events.push({ kind: 'shot', from: pos, to: { x: target.x, y: target.y }, uid: placed.uid });
      const ab = ally.ability;
      if (ab.kind === 'splash') {
        events.push({ kind: 'splash', at: { x: target.x, y: target.y }, radius: ab.radius });
        for (const e of this.enemiesNear(target, ab.radius)) this.hit(e, stats.damage, events);
      } else {
        if (ab.kind === 'slow') {
          const alreadySlow = this.time < target.slowUntil;
          target.slowFactor = alreadySlow ? Math.min(target.slowFactor, ab.factor) : ab.factor;
          target.slowUntil = Math.max(target.slowUntil, this.time + ab.seconds * 1000 * (1 + 0.5 * (placed.level - 1)));
        }
        this.hit(target, stats.damage, events);
      }
    }

    // Held greift an
    this.heroCooldown -= dtMs;
    if (this.heroCooldown <= 0) {
      const target = this.findTarget(this.heroPos, this.hero.attack.range);
      if (target) {
        this.heroCooldown = this.hero.attack.cooldownMs;
        events.push({ kind: 'shot', from: { ...this.heroPos }, to: { x: target.x, y: target.y }, uid: null });
        this.hit(target, Math.round(this.hero.attack.damage * (1 + this.mods.damage)), events);
      }
    }
    return events;
  }

  useSpecial(): CombatEvent[] {
    if (!this.specialReady) return [];
    this.specialReadyAt = this.time + specialCooldown(this.hero, this.mods);
    const effect = this.hero.special.effect;
    const events: CombatEvent[] = [{ kind: 'special', at: { ...this.heroPos }, radius: effect.radius }];
    for (const e of this.enemiesNear(this.heroPos, effect.radius)) {
      if (e.type.boss && effect.kind === 'sleep') {
        e.sleepUntil = this.time + effect.seconds * 400; // Bosse sind nur kurz müde
        continue;
      }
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
    e.hp -= Math.max(1, damage - e.type.armor);
    if (e.hp > 0) return;
    this.run.glut += e.type.reward;
    this.enemies = this.enemies.filter((x) => x !== e);
    events.push({ kind: 'popped', enemy: e });
    // Kisten: Bosse immer Gold, normale Gegner manchmal Holz
    if (e.type.boss) {
      this.run.chests.push('gold');
      events.push({ kind: 'chest', at: { x: e.x, y: e.y }, chest: 'gold' });
    } else if (this.run.rng() < CHEST_CHANCE + this.mods.chestChance) {
      this.run.chests.push('holz');
      events.push({ kind: 'chest', at: { x: e.x, y: e.y }, chest: 'holz' });
    }
    // Schneeball-Troll zerfällt in 3 kleine
    if (e.type.splitInto) {
      for (let i = 0; i < 3; i++) {
        events.push(this.spawnAt(e.type.splitInto as EnemyId, e.route, Math.max(0, e.dist - i * 25), e.maxHp / 10 / ENEMIES[e.type.splitInto as EnemyId].hp));
      }
    }
  }

  private spawn(s: Spawn): CombatEvent {
    const type = ENEMIES[s.enemy];
    const path = this.run.layout.paths[s.path];
    // Fliegende Gegner nehmen die Abkürzung direkt zum Feuer.
    const route = type.flying ? [pointAt(path, 0), { ...FIRE }] : path;
    return this.spawnAt(s.enemy, route, 0, s.hpMul);
  }

  private spawnAt(id: EnemyId, route: Point[], dist: number, hpMul: number): CombatEvent {
    const type: EnemyType = ENEMIES[id];
    const start = pointAt(route, dist);
    const hp = Math.max(1, Math.round(type.hp * hpMul));
    const enemy: EnemyState = {
      id: this.nextId++,
      type,
      dist,
      length: pathLength(route),
      hp,
      maxHp: hp,
      sleepUntil: 0,
      slowUntil: 0,
      slowFactor: 1,
      x: start.x,
      y: start.y,
      route,
    };
    this.enemies.push(enemy);
    return { kind: 'spawn', enemy };
  }
}
