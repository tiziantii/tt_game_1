import { allyById } from './allies';
import { ENEMIES, FIRE_BITE_MS, GLUT_DROP_CHANCE, type EnemyId, type EnemyType } from './enemies';
import type { Hero } from './heroes';
import { CHEST_CHANCE, type ChestKind, type Modifiers } from './items';
import { FIRE, SPAWN_Y, type Point } from './map';
import type { Run } from './run';
import { allyStats, auraRadius, heroAttack, specialCooldown } from './stats';
import { WAVE_SECONDS, waveSpawns, type Spawn } from './waves';

// Der Kampf einer Welle, ganz ohne Grafik. Die Szene ruft step() ca. 60-mal pro
// Sekunde auf und zeichnet, was hier passiert. Die Balancing-Simulation nutzt
// genau denselben Code, nur ohne Bildschirm.
//
// So läuft eine Welle:
//  - Die Gegner kommen als Masse oben aus dem Wald und laufen direkt zum Feuer.
//    Sie weichen Hindernissen und Verbündeten aus und drängeln sich aneinander vorbei.
//  - Am Feuer angekommen pusten sie (einmal pro Sekunde), bis sie geplatzt sind.
//  - Das Lagerfeuer wehrt sich mit seiner Funkenschleuder.
//  - Nach WAVE_SECONDS Sekunden schlafen alle übrigen Gegner ein. Ein Boss muss
//    aber besiegt werden, bevor die Welle endet.

/** So nah muss ein Gegner ans Feuer, um zu pusten (plus seine halbe Größe). */
export const FIRE_REACH = 58;
/** Die Funkenschleuder des Lagerfeuers. */
export const TURRET = { range: 240, damage: 8, cooldownMs: 1100 };
/** Verbündete sind für Gegner ein Hindernis mit diesem Radius. */
export const ALLY_BLOCK_RADIUS = 24;

export interface EnemyState {
  id: number;
  type: EnemyType;
  hp: number;
  maxHp: number;
  sleepUntil: number;
  slowUntil: number;
  slowFactor: number;
  x: number;
  y: number;
  atFire: boolean;
  biteAt: number; // wann er das nächste Mal pusten darf
  facing: -1 | 1; // läuft gerade nach links (-1) oder rechts (1), für die Grafik
}

export type ShotSource = 'ally' | 'hero' | 'fire';

export type CombatEvent =
  | { kind: 'spawn'; enemy: EnemyState }
  | { kind: 'shot'; from: Point; to: Point; uid: number | null; source: ShotSource }
  | { kind: 'hit'; enemy: EnemyState }
  | { kind: 'splash'; at: Point; radius: number }
  | { kind: 'popped'; enemy: EnemyState; glut: number }
  | { kind: 'bite'; enemy: EnemyState; revived: boolean }
  | { kind: 'asleep'; enemy: EnemyState }
  | { kind: 'chest'; at: Point; chest: ChestKind }
  | { kind: 'special'; at: Point; radius: number; healed: number };

interface Blocker extends Point {
  r: number;
}

const CELL = 48;

export class Battle {
  time = 0;
  enemies: EnemyState[] = [];
  heroPos: Point;
  specialReadyAt = 0;
  /** Ist die Welle vorbei (Zeit um und kein Boss mehr da, oder alle Gegner weg)? */
  done = false;
  private queue: Spawn[];
  private cooldowns = new Map<number, number>();
  private heroCooldown = 0;
  private turretCooldown = 0;
  private nextId = 1;
  private mods: Modifiers;
  private aura: number;
  private blockers: Blocker[];

  constructor(
    private run: Run,
    private hero: Hero,
    wave: number,
    heroPos: Point,
    specialReadyAt = 0,
  ) {
    this.queue = waveSpawns(wave, run.roster, run.rng).map((s) => ({ ...s, hpMul: s.hpMul * run.enemyHp }));
    this.mods = run.mods;
    this.aura = auraRadius(hero, this.mods);
    this.heroPos = { ...heroPos };
    this.specialReadyAt = specialReadyAt;
    this.blockers = [
      ...run.layout.obstacles,
      ...run.board.map((u) => ({ x: u.x, y: u.y, r: ALLY_BLOCK_RADIUS })),
    ];
  }

  /** Welche Gegnerarten in dieser Welle noch kommen (für die „Neu!“-Karten). */
  upcomingTypes(): EnemyId[] {
    return [...new Set(this.queue.map((s) => s.enemy))];
  }

  /** Restzeit der Welle in Sekunden (0 = vorbei, Boss muss aber noch weg). */
  get timeLeft(): number {
    return Math.max(0, WAVE_SECONDS - this.time / 1000);
  }

  get bossAlive(): boolean {
    return this.enemies.some((e) => e.type.boss) || this.queue.some((s) => ENEMIES[s.enemy].boss);
  }

  get specialReady(): boolean {
    return this.time >= this.specialReadyAt;
  }

  inAura(p: Point): boolean {
    return Math.hypot(p.x - this.heroPos.x, p.y - this.heroPos.y) <= this.aura;
  }

  step(dtMs: number): CombatEvent[] {
    const events: CombatEvent[] = [];
    if (this.done) return events;
    this.time += dtMs;

    const spawnUntil = WAVE_SECONDS * 1000;
    while (this.queue.length > 0 && this.queue[0].delayMs <= this.time && this.time < spawnUntil) {
      events.push(this.spawn(this.queue.shift()!));
    }

    this.moveEnemies(dtMs, events);
    this.alliesAttack(dtMs, events);
    this.heroAttacks(dtMs, events);
    this.turretShoots(dtMs, events);

    // Ende der Welle
    const timeUp = this.time >= spawnUntil;
    if (timeUp && !this.bossAlive) {
      for (const e of this.enemies) events.push({ kind: 'asleep', enemy: e });
      this.enemies = [];
      this.queue = [];
      this.done = true;
    } else if (this.enemies.length === 0 && this.queue.length === 0) {
      this.done = true; // alle Gegner früh besiegt: gut gemacht!
    }
    return events;
  }

  // ---------- Bewegung der Gegner ----------

  private moveEnemies(dtMs: number, events: CombatEvent[]): void {
    for (const e of [...this.enemies]) {
      if (this.time < e.sleepUntil) continue;
      const dx = FIRE.x - e.x;
      const dy = FIRE.y - e.y;
      const d = Math.hypot(dx, dy) || 1;
      if (d <= FIRE_REACH + e.type.size * 0.5) {
        e.atFire = true;
        if (this.time >= e.biteAt) {
          e.biteAt = this.time + FIRE_BITE_MS;
          const revived = this.run.hitFire(e.type.fireDamage);
          events.push({ kind: 'bite', enemy: e, revived });
        }
        continue;
      }
      e.atFire = false;
      let sx = dx / d;
      let sy = dy / d;
      if (!e.type.flying) {
        // Um Hindernisse und Verbündete herumlaufen: seitlich ausweichen, wenn etwas im Weg ist.
        for (const b of this.blockers) {
          const ox = e.x - b.x;
          const oy = e.y - b.y;
          const od = Math.hypot(ox, oy) || 1;
          const clear = b.r + e.type.size * 0.6 + 36;
          if (od >= clear) continue;
          const w = (clear - od) / 36;
          const ahead = -(ox * sx + oy * sy) / od > 0;
          let tx = -oy / od;
          let ty = ox / od;
          if (tx * sx + ty * sy < 0 || (Math.abs(tx * sx + ty * sy) < 0.05 && e.id % 2 === 0)) {
            tx = -tx;
            ty = -ty;
          }
          const side = ahead ? 1.6 : 0.4;
          sx += tx * w * side + (ox / od) * w * 0.5;
          sy += ty * w * side + (oy / od) * w * 0.5;
        }
        const len = Math.hypot(sx, sy) || 1;
        sx /= len;
        sy /= len;
      }
      const slow = this.time < e.slowUntil ? e.slowFactor : 1;
      const step = (e.type.speed * slow * dtMs) / 1000;
      e.x += sx * step;
      e.y += sy * step;
      if (Math.abs(sx) > 0.2) e.facing = sx < 0 ? -1 : 1;
      if (!e.type.flying) this.pushOutOfBlockers(e);
    }
    this.separate();
  }

  /** Niemand läuft durch Steine oder Verbündete hindurch. */
  private pushOutOfBlockers(e: EnemyState): void {
    for (const b of this.blockers) {
      const ox = e.x - b.x;
      const oy = e.y - b.y;
      const od = Math.hypot(ox, oy) || 1;
      const min = b.r + e.type.size * 0.6;
      if (od < min) {
        e.x = b.x + (ox / od) * min;
        e.y = b.y + (oy / od) * min;
      }
    }
  }

  /** Gegner drängeln, aber stehen nicht übereinander (schnelles Raster statt alle-gegen-alle). */
  private separate(): void {
    const grid = new Map<number, EnemyState[]>();
    const key = (cx: number, cy: number) => cx * 4096 + cy;
    for (const e of this.enemies) {
      if (e.type.flying) continue;
      const k = key(Math.floor(e.x / CELL) + 100, Math.floor(e.y / CELL) + 100);
      const list = grid.get(k);
      if (list) list.push(e);
      else grid.set(k, [e]);
    }
    for (const e of this.enemies) {
      if (e.type.flying) continue;
      const cx = Math.floor(e.x / CELL) + 100;
      const cy = Math.floor(e.y / CELL) + 100;
      for (let gx = cx - 1; gx <= cx + 1; gx++)
        for (let gy = cy - 1; gy <= cy + 1; gy++) {
          const list = grid.get(key(gx, gy));
          if (!list) continue;
          for (const o of list) {
            if (o.id <= e.id) continue;
            const ox = o.x - e.x;
            const oy = o.y - e.y;
            const od = Math.hypot(ox, oy) || 0.01;
            const min = (e.type.size + o.type.size) * 0.7;
            if (od >= min) continue;
            const push = (min - od) / 2;
            // Große Gegner (Bosse) lassen sich kaum schieben.
            const we = o.type.size / (e.type.size + o.type.size);
            const wo = 1 - we;
            e.x -= (ox / od) * push * we * 2;
            e.y -= (oy / od) * push * we * 2;
            o.x += (ox / od) * push * wo * 2;
            o.y += (oy / od) * push * wo * 2;
          }
        }
    }
  }

  // ---------- Angriffe ----------

  private alliesAttack(dtMs: number, events: CombatEvent[]): void {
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
      events.push({ kind: 'shot', from: pos, to: { x: target.x, y: target.y }, uid: placed.uid, source: 'ally' });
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
  }

  private heroAttacks(dtMs: number, events: CombatEvent[]): void {
    this.heroCooldown -= dtMs;
    if (this.heroCooldown > 0) return;
    const attack = heroAttack(this.hero, this.run.weapon, this.mods);
    const target = this.findTarget(this.heroPos, attack.range);
    if (!target) return;
    this.heroCooldown = attack.cooldownMs;
    events.push({ kind: 'shot', from: { ...this.heroPos }, to: { x: target.x, y: target.y }, uid: null, source: 'hero' });
    const damage = attack.damage;
    if (attack.splash > 0) {
      events.push({ kind: 'splash', at: { x: target.x, y: target.y }, radius: attack.splash });
      for (const e of this.enemiesNear(target, attack.splash)) this.hit(e, damage, events);
    } else {
      this.hit(target, damage, events);
    }
  }

  private turretShoots(dtMs: number, events: CombatEvent[]): void {
    this.turretCooldown -= dtMs;
    if (this.turretCooldown > 0) return;
    const target = this.findTarget(FIRE, TURRET.range);
    if (!target) return;
    this.turretCooldown = TURRET.cooldownMs;
    events.push({ kind: 'shot', from: { x: FIRE.x, y: FIRE.y - 30 }, to: { x: target.x, y: target.y }, uid: null, source: 'fire' });
    this.hit(target, Math.round(TURRET.damage * (1 + this.mods.turretDamage)), events);
  }

  useSpecial(): CombatEvent[] {
    if (!this.specialReady) return [];
    this.specialReadyAt = this.time + specialCooldown(this.hero, this.mods);
    const effect = this.hero.special.effect;
    const healed = Math.min(this.mods.specialHeal, this.run.fireMax - this.run.fire);
    this.run.fire += Math.max(0, healed);
    const events: CombatEvent[] = [{ kind: 'special', at: { ...this.heroPos }, radius: effect.radius, healed: Math.max(0, healed) }];
    for (const e of this.enemiesNear(this.heroPos, effect.radius)) {
      if (e.type.boss && effect.kind === 'sleep') {
        e.sleepUntil = this.time + effect.seconds * 400; // Bosse sind nur kurz müde
        continue;
      }
      if (effect.kind === 'volley') {
        this.hit(e, Math.round(effect.damage * (1 + this.mods.heroDamage)), events);
      } else if (effect.kind === 'shockwave') {
        // vom Helden weg schubsen (Bosse nur ein bisschen)
        const ox = e.x - this.heroPos.x;
        const oy = e.y - this.heroPos.y;
        const od = Math.hypot(ox, oy) || 1;
        const push = effect.pushBack * (e.type.boss ? 0.3 : 1);
        e.x += (ox / od) * push;
        e.y += (oy / od) * push;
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
    let bestD = Infinity;
    for (const e of this.enemies) {
      if (Math.hypot(e.x - from.x, e.y - from.y) > range) continue;
      const d = Math.hypot(e.x - FIRE.x, e.y - FIRE.y);
      if (d < bestD) {
        best = e;
        bestD = d;
      }
    }
    return best;
  }

  private hit(e: EnemyState, damage: number, events: CombatEvent[]): void {
    if (!this.enemies.includes(e)) return;
    e.hp -= Math.max(1, damage - e.type.armor);
    if (e.hp > 0) {
      events.push({ kind: 'hit', enemy: e });
      return;
    }
    const glut = e.type.reward + (!e.type.boss && this.run.rng() < GLUT_DROP_CHANCE ? 1 : 0);
    this.run.glut += glut;
    this.enemies = this.enemies.filter((x) => x !== e);
    events.push({ kind: 'popped', enemy: e, glut });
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
      const id = e.type.splitInto as EnemyId;
      for (let i = 0; i < 3; i++) {
        events.push(this.spawnAt(id, e.x + (i - 1) * 30, e.y - 10, e.maxHp / 10 / ENEMIES[id].hp));
      }
    }
  }

  private spawn(s: Spawn): CombatEvent {
    return this.spawnAt(s.enemy, s.x, SPAWN_Y, s.hpMul);
  }

  private spawnAt(id: EnemyId, x: number, y: number, hpMul: number): CombatEvent {
    const type: EnemyType = ENEMIES[id];
    const hp = Math.max(1, Math.round(type.hp * hpMul));
    const enemy: EnemyState = {
      id: this.nextId++,
      type,
      hp,
      maxHp: hp,
      sleepUntil: 0,
      slowUntil: 0,
      slowFactor: 1,
      x,
      y,
      atFire: false,
      biteAt: this.time,
      facing: x < FIRE.x ? 1 : -1,
    };
    this.enemies.push(enemy);
    return { kind: 'spawn', enemy };
  }
}
