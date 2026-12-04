import { allyById, canHitFlying, piercesArmor, type AllyType } from './allies';
import { ENEMIES, FIRE_BITE_MS, GLUT_DROP_CHANCE, type EnemyId, type EnemyType } from './enemies';
import { RALLY_SECONDS, RALLY_SPEED, type Hero } from './heroes';
import { CHEST_CHANCE, type ChestKind, type Modifiers } from './items';
import { FIRE, SPAWN_Y, type Point } from './map';
import type { Run } from './run';
import { allyStats, auraRadius, heroAttack, specialCooldown, type UnitLevel } from './stats';
import { roleBonus, type TraitCounts } from './traits';
import { waveSpawns, type Spawn } from './waves';

// Der Kampf einer Welle, ganz ohne Grafik. Die Szene ruft step() ca. 60-mal pro
// Sekunde auf und zeichnet, was hier passiert. Die Balancing-Simulation nutzt
// genau denselben Code, nur ohne Bildschirm.
//
// So läuft eine Welle:
//  - Die Gegner kommen als Masse oben aus dem Wald und laufen direkt zum Feuer.
//    Sie weichen Hindernissen und Verbündeten aus und drängeln sich aneinander vorbei.
//  - Am Feuer angekommen pusten sie (einmal pro Sekunde), bis sie geplatzt sind.
//  - Das Lagerfeuer wehrt sich mit seiner Funkenschleuder.
//  - Die Welle endet, sobald der letzte Gegner geplatzt ist. Wer am Feuer steht,
//    pustet so lange weiter, bis ihn jemand erwischt.

/** So nah muss ein Gegner ans Feuer, um zu pusten (plus seine halbe Größe). */
export const FIRE_REACH = 58;
/** Die Funkenschleuder des Lagerfeuers. */
export const TURRET = { range: 240, damage: 8, cooldownMs: 1100 };
/**
 * Sicherheitsnetz: Sind alle Gegner draußen und die Welle läuft schon so lange (ms),
 * laufen übrige Gegner direkt zum Feuer (ohne auszuweichen). So kann sich keiner
 * irgendwo festlaufen und die Welle endet immer.
 */
export const RUSH_AFTER_MS = 45000;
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
  markedUntil: number; // markiert (Fuchs): bekommt von allen mehr Schaden
  markBonus: number;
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
  | { kind: 'pulse'; at: Point; radius: number; uid: number; stun: boolean }
  | { kind: 'rally'; uids: number[] }
  | { kind: 'hit'; enemy: EnemyState }
  | { kind: 'splash'; at: Point; radius: number }
  | { kind: 'popped'; enemy: EnemyState; glut: number }
  | { kind: 'bite'; enemy: EnemyState; revived: boolean }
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
  /** Bis wann die Spezialfähigkeit die passenden Verbündeten anfeuert. */
  rallyUntil = 0;
  /** Ist die Welle vorbei (alle Gegner geplatzt)? */
  done = false;
  /** Wie viele Gegner diese Welle insgesamt hat (ohne Schneebälle aus dem Troll). */
  readonly total: number;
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
    this.total = this.queue.length;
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

  /** Wie viele Gegner noch kommen oder noch da sind. */
  get remaining(): number {
    return this.queue.length + this.enemies.length;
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

    while (this.queue.length > 0 && this.queue[0].delayMs <= this.time) {
      events.push(this.spawn(this.queue.shift()!));
    }

    this.moveEnemies(dtMs, events);
    this.alliesAttack(dtMs, events);
    this.heroAttacks(dtMs, events);
    this.turretShoots(dtMs, events);

    // Ende der Welle: erst wenn der letzte Gegner geplatzt ist
    if (this.enemies.length === 0 && this.queue.length === 0) this.done = true;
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
      const rush = this.queue.length === 0 && this.time > RUSH_AFTER_MS;
      if (!e.type.flying && !rush) {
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
      if (!e.type.flying && !rush) this.pushOutOfBlockers(e);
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

  /** Trommler in der Nähe machen schneller (der beste zählt, nicht alle zusammen). */
  private drumBonus(pos: Point, counts: TraitCounts): number {
    let best = 0;
    for (const d of this.run.board) {
      const ally = allyById(d.allyId);
      if (ally.ability.kind !== 'buff') continue;
      const range = allyStats(ally, d.level, counts, this.hero, false, this.mods).range;
      if (Math.hypot(d.x - pos.x, d.y - pos.y) > range) continue;
      best = Math.max(best, ally.ability.speed * (1 + 0.6 * (d.level - 1)));
    }
    return best;
  }

  /** Ist dieser Verbündete gerade vom Helden angefeuert? */
  private rallied(ally: AllyType, pos: Point): boolean {
    return this.time < this.rallyUntil && ally.role === this.hero.leads && this.inAura(pos);
  }

  private alliesAttack(dtMs: number, events: CombatEvent[]): void {
    const counts = this.run.familyCounts();
    const magic = 1 + roleBonus('zauber', counts);
    const second = roleBonus('schuetzen', counts);
    for (const placed of this.run.board) {
      const ally = allyById(placed.allyId);
      if (ally.damage <= 0) continue;
      const cd = (this.cooldowns.get(placed.uid) ?? 0) - dtMs;
      this.cooldowns.set(placed.uid, cd);
      if (cd > 0) continue;
      const pos = { x: placed.x, y: placed.y };
      const speed = this.drumBonus(pos, counts) + (this.rallied(ally, pos) ? RALLY_SPEED : 0);
      const stats = allyStats(ally, placed.level, counts, this.hero, this.inAura(pos), this.mods, { speed });
      const air = canHitFlying(ally);
      const pierce = piercesArmor(ally);
      const ab = ally.ability;

      // Flächen-Wellen (Igel, Glocke): treffen alle in Reichweite auf einmal
      if (ab.kind === 'pulse' || ab.kind === 'stun') {
        const radius = ab.kind === 'stun' ? Math.round(stats.range * (1 + (magic - 1) / 2)) : stats.range;
        const targets = this.enemiesNear(pos, radius).filter((e) => air || !e.type.flying);
        if (targets.length === 0) continue;
        this.cooldowns.set(placed.uid, stats.cooldownMs);
        events.push({ kind: 'pulse', at: pos, radius, uid: placed.uid, stun: ab.kind === 'stun' });
        for (const e of targets) {
          if (ab.kind === 'stun') {
            const ms = ab.seconds * 1000 * magic * (1 + 0.5 * (placed.level - 1)) * (e.type.boss ? 0.3 : 1);
            e.sleepUntil = Math.max(e.sleepUntil, this.time + ms);
          }
          this.hit(e, stats.damage, events, pierce);
        }
        continue;
      }

      const target = this.findTarget(pos, stats.range, air);
      if (!target) continue;
      this.cooldowns.set(placed.uid, stats.cooldownMs);
      this.shoot(placed.uid, placed.level, pos, target, stats.damage, ally, magic, pierce, events);
      // Schützen-Bonus: Chance auf einen zweiten Schuss auf einen anderen Gegner
      if (ally.role === 'schuetzen' && second > 0 && this.run.rng() < second) {
        const other = this.findTarget(pos, stats.range, air, target);
        if (other) this.shoot(placed.uid, placed.level, pos, other, stats.damage, ally, magic, pierce, events);
      }
    }
  }

  /** Ein Schuss eines Verbündeten mit seiner Fähigkeit (Fläche, Kette, Verlangsamen, Markieren). */
  private shoot(
    uid: number,
    level: UnitLevel,
    pos: Point,
    target: EnemyState,
    damage: number,
    ally: AllyType,
    magic: number,
    pierce: boolean,
    events: CombatEvent[],
  ): void {
    events.push({ kind: 'shot', from: pos, to: { x: target.x, y: target.y }, uid, source: 'ally' });
    const ab = ally.ability;
    if (ab.kind === 'splash') {
      const radius = Math.round(ab.radius * (1 + (magic - 1) / 2));
      events.push({ kind: 'splash', at: { x: target.x, y: target.y }, radius });
      const air = canHitFlying(ally);
      for (const e of this.enemiesNear(target, radius)) if (air || !e.type.flying) this.hit(e, damage, events, pierce);
      return;
    }
    if (ab.kind === 'slow') {
      const alreadySlow = this.time < target.slowUntil;
      target.slowFactor = alreadySlow ? Math.min(target.slowFactor, ab.factor) : ab.factor;
      target.slowUntil = Math.max(target.slowUntil, this.time + ab.seconds * 1000 * magic * (1 + 0.5 * (level - 1)));
    }
    if (ab.kind === 'mark') {
      if (this.time >= target.markedUntil) target.markBonus = 0;
      target.markedUntil = Math.max(target.markedUntil, this.time + ab.seconds * 1000);
      target.markBonus = Math.max(target.markBonus, ab.bonus * (1 + 0.5 * (level - 1)));
    }
    if (ab.kind === 'chain') {
      // Springt vom Ziel zum nächsten Gegner, der noch nicht getroffen wurde (jeder Sprung etwas schwächer)
      const jumps = ab.jumps + Math.round((magic - 1) * 2);
      const hitList = [target];
      let from: EnemyState = target;
      let dmg = damage;
      this.hit(target, dmg, events, pierce);
      for (let j = 0; j < jumps; j++) {
        const next = this.enemies
          .filter((e) => !hitList.includes(e) && Math.hypot(e.x - from.x, e.y - from.y) <= ab.range)
          .sort((a, b) => Math.hypot(a.x - from.x, a.y - from.y) - Math.hypot(b.x - from.x, b.y - from.y))[0];
        if (!next) break;
        events.push({ kind: 'shot', from: { x: from.x, y: from.y }, to: { x: next.x, y: next.y }, uid, source: 'ally' });
        dmg = Math.round(dmg * 0.75);
        hitList.push(next);
        this.hit(next, dmg, events, pierce);
        from = next;
      }
      return;
    }
    this.hit(target, damage, events, pierce);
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
    // Zusammenspiel: Die Spezialfähigkeit feuert Verbündete der Lieblingsrolle in der Aura an.
    this.rallyUntil = this.time + RALLY_SECONDS * 1000;
    const rallied = this.run.board
      .filter((u) => allyById(u.allyId).role === this.hero.leads && this.inAura(u))
      .map((u) => u.uid);
    const healed = Math.min(this.mods.specialHeal, this.run.fireMax - this.run.fire);
    this.run.fire += Math.max(0, healed);
    const events: CombatEvent[] = [{ kind: 'special', at: { ...this.heroPos }, radius: effect.radius, healed: Math.max(0, healed) }];
    if (rallied.length > 0) events.push({ kind: 'rally', uids: rallied });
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

  /** Gegner in Reichweite, der dem Feuer am nächsten ist (ohne Flieger, wenn air = false). */
  private findTarget(from: Point, range: number, air = true, not?: EnemyState): EnemyState | null {
    let best: EnemyState | null = null;
    let bestD = Infinity;
    for (const e of this.enemies) {
      if (e === not || (!air && e.type.flying)) continue;
      if (Math.hypot(e.x - from.x, e.y - from.y) > range) continue;
      const d = Math.hypot(e.x - FIRE.x, e.y - FIRE.y);
      if (d < bestD) {
        best = e;
        bestD = d;
      }
    }
    return best;
  }

  /** Treffer. pierce = Panzer zählt nicht (Kämpfer). Markierte Gegner bekommen mehr Schaden. */
  private hit(e: EnemyState, damage: number, events: CombatEvent[], pierce = false): void {
    if (!this.enemies.includes(e)) return;
    const marked = this.time < e.markedUntil ? 1 + e.markBonus : 1;
    e.hp -= Math.max(1, Math.round(damage * marked) - (pierce ? 0 : e.type.armor));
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
      markedUntil: 0,
      markBonus: 0,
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
