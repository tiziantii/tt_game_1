import Phaser from 'phaser';
import { FAMILY_COLORS, FAMILY_NAMES, allyById } from '../game/allies';
import { ENEMIES, type EnemyType } from '../game/enemies';
import { heroById, type Hero } from '../game/heroes';
import { FIRE, PATHS, SLOTS, pathLength, pointAt, type Point } from '../game/map';
import { Run, START_FIRE } from '../game/run';
import { allyStats } from '../game/stats';
import { TRAITS, nextTier, traitBonus } from '../game/traits';
import { TOTAL_WAVES, waveSpawns, type Spawn } from '../game/waves';
import { FONT, button, text, type Button } from './ui';

// Die eigentliche Spielszene.
// Zwei Phasen wechseln sich ab:
//  - Lager: Verbündete im Laden kaufen und auf Felder stellen, Held hinstellen.
//  - Welle: Gegner laufen zum Feuer, Verbündete greifen automatisch an,
//           du bewegst den Helden (Aura!) und setzt seine Fähigkeit ein.

const FIELD_TOP = 120;
const FIELD_BOTTOM = 1110;
const SLOT_RADIUS = 38;

interface EnemyObj {
  type: EnemyType;
  path: number;
  dist: number;
  length: number;
  hp: number;
  maxHp: number;
  sleepUntil: number;
  view: Phaser.GameObjects.Container;
  hpBar: Phaser.GameObjects.Rectangle;
  zzz: Phaser.GameObjects.Text;
}

interface AllyView {
  view: Phaser.GameObjects.Container;
  buffRing: Phaser.GameObjects.Arc;
  cooldown: number;
}

type Phase = 'camp' | 'wave' | 'over';

export class BattleScene extends Phaser.Scene {
  private hero!: Hero;
  private run!: Run;
  private phase: Phase = 'camp';

  private heroView!: Phaser.GameObjects.Container;
  private auraRing!: Phaser.GameObjects.Arc;
  private heroTarget = new Phaser.Math.Vector2();
  private heroCooldown = 0;
  private specialReadyAt = 0;

  private slotViews: Phaser.GameObjects.Arc[] = [];
  private allyViews: (AllyView | null)[] = [];
  private enemies: EnemyObj[] = [];
  private spawnQueue: Spawn[] = [];
  private waveTime = 0;

  private pendingAlly: string | null = null;
  private selectedSlot: number | null = null;

  private hudTop!: Phaser.GameObjects.Text;
  private hudTraits!: Phaser.GameObjects.Text;
  private hint!: Phaser.GameObjects.Text;
  private fireFlames: Phaser.GameObjects.Arc[] = [];

  private campPanel!: Phaser.GameObjects.Container;
  private cards: Phaser.GameObjects.Container[] = [];
  private rerollBtn!: Button;
  private startBtn!: Button;
  private wavePanel!: Phaser.GameObjects.Container;
  private specialBtn!: Button;
  private specialFill!: Phaser.GameObjects.Rectangle;

  constructor() {
    super('Battle');
  }

  init(data: { heroId?: string }): void {
    this.hero = heroById(data.heroId ?? 'ritterin');
    this.run = new Run(this.hero.id);
    this.phase = 'camp';
    this.enemies = [];
    this.spawnQueue = [];
    this.slotViews = [];
    this.allyViews = SLOTS.map(() => null);
    this.cards = [];
    this.fireFlames = [];
    this.pendingAlly = null;
    this.selectedSlot = null;
    this.specialReadyAt = 0;
  }

  create(): void {
    this.drawMap();
    this.createHero();
    this.createHud();
    this.createCampPanel();
    this.createWavePanel();

    this.input.on('pointerdown', (p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
      // In der Welle darf der Held überall hin, auch auf Felder; im Lager sind Felder zum Aufstellen da.
      if (!this.inField(p) || (over.length > 0 && this.phase !== 'wave')) return;
      this.selectedSlot = null;
      this.refreshSlots();
      this.heroTarget.set(p.worldX, p.worldY);
    });
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (p.isDown && this.inField(p) && this.pendingAlly === null) this.heroTarget.set(p.worldX, p.worldY);
    });

    this.enterCamp();
  }

  // ---------- Aufbau ----------

  private inField(p: Phaser.Input.Pointer): boolean {
    return p.worldY > FIELD_TOP && p.worldY < FIELD_BOTTOM;
  }

  private drawMap(): void {
    const { width, height } = this.scale;
    this.add.rectangle(width / 2, height / 2, width, height, 0x1d2440);
    this.add.rectangle(width / 2, (FIELD_TOP + FIELD_BOTTOM) / 2, width, FIELD_BOTTOM - FIELD_TOP, 0x2e4a3c);

    // Glühwürmchen für Stimmung
    for (let i = 0; i < 18; i++) {
      const bug = this.add.circle(Phaser.Math.Between(20, width - 20), Phaser.Math.Between(FIELD_TOP + 20, FIELD_BOTTOM - 20), 3, 0xf6f3a0, 0.6);
      this.tweens.add({ targets: bug, x: bug.x + Phaser.Math.Between(-40, 40), y: bug.y + Phaser.Math.Between(-40, 40), alpha: 0.1, duration: Phaser.Math.Between(1500, 3000), yoyo: true, repeat: -1 });
    }

    // Wege
    const g = this.add.graphics();
    for (const path of PATHS) {
      g.lineStyle(58, 0x7a6448, 1);
      g.beginPath();
      g.moveTo(path[0].x, path[0].y);
      for (const p of path.slice(1)) g.lineTo(p.x, p.y);
      g.strokePath();
      g.fillStyle(0x7a6448, 1);
      for (const p of path) g.fillCircle(p.x, p.y, 29);
    }

    // Lagerfeuer
    this.add.circle(FIRE.x, FIRE.y, 70, 0xffa040, 0.12);
    this.add.rectangle(FIRE.x, FIRE.y + 22, 90, 18, 0x5a3a22).setAngle(18);
    this.add.rectangle(FIRE.x, FIRE.y + 22, 90, 18, 0x6b4428).setAngle(-18);
    const colors = [0xe8553d, 0xf59a2c, 0xffd35a];
    colors.forEach((c, i) => {
      const flame = this.add.circle(FIRE.x, FIRE.y - i * 10, 34 - i * 9, c);
      this.tweens.add({ targets: flame, scaleY: 1.25, scaleX: 0.9, duration: 260 + i * 90, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
      this.fireFlames.push(flame);
    });

    // Aufstellfelder
    SLOTS.forEach((slot, i) => {
      const circle = this.add.circle(slot.x, slot.y, SLOT_RADIUS, 0xffffff, 0.08).setStrokeStyle(3, 0xffffff, 0.35);
      circle.setInteractive({ useHandCursor: true }).on('pointerdown', () => this.onSlot(i));
      this.slotViews.push(circle);
    });
  }

  private createHero(): void {
    const start = { x: FIRE.x, y: FIRE.y - 140 };
    this.auraRing = this.add.circle(start.x, start.y, this.hero.aura.radius, this.hero.color, 0.08).setStrokeStyle(3, this.hero.color, 0.6);
    const body = this.add.circle(0, 0, 30, this.hero.color).setStrokeStyle(5, 0xffffff);
    const letter = text(this, 0, 0, this.hero.name[0], 30, '#1d2440', true).setOrigin(0.5);
    this.heroView = this.add.container(start.x, start.y, [body, letter]).setDepth(5);
    this.heroTarget.set(start.x, start.y);
    this.tweens.add({ targets: this.auraRing, alpha: 0.6, duration: 900, yoyo: true, repeat: -1 });
  }

  private createHud(): void {
    this.add.rectangle(360, FIELD_TOP / 2, 720, FIELD_TOP, 0x151a30);
    this.hudTop = text(this, 20, 14, '', 30, '#ffffff', true).setAlign('left');
    this.hudTraits = text(this, 20, 62, '', 21, '#c9d2f5').setAlign('left').setLineSpacing(4);
    this.hint = text(this, 360, FIELD_BOTTOM - 36, '', 26, '#fff6d5', true).setOrigin(0.5).setDepth(10);
    this.hint.setShadow(0, 2, '#000000', 4, false, true);
  }

  private createCampPanel(): void {
    this.campPanel = this.add.container(0, 0).setDepth(8);
    this.campPanel.add(this.add.rectangle(360, (FIELD_BOTTOM + 1280) / 2, 720, 1280 - FIELD_BOTTOM, 0x151a30));
    this.rerollBtn = button(this, 632, 1160, 150, 80, '', 0x5b6aa8, () => this.onReroll(), 22);
    this.startBtn = button(this, 632, 1240, 150, 64, 'Los!', 0xe0763a, () => this.startWave(), 30);
    this.campPanel.add([this.rerollBtn.container, this.startBtn.container]);
  }

  private createWavePanel(): void {
    this.wavePanel = this.add.container(0, 0).setDepth(8);
    this.wavePanel.add(this.add.rectangle(360, (FIELD_BOTTOM + 1280) / 2, 720, 1280 - FIELD_BOTTOM, 0x151a30));
    this.specialFill = this.add.rectangle(360 - 210, 1195, 420, 110, 0xffffff, 0.25).setOrigin(0, 0.5);
    this.specialBtn = button(this, 360, 1195, 420, 110, this.hero.special.name, this.hero.color, () => this.useSpecial(), 36);
    this.wavePanel.add([this.specialBtn.container, this.specialFill]);
  }

  // ---------- Lager-Phase ----------

  private enterCamp(): void {
    this.phase = 'camp';
    this.campPanel.setVisible(true);
    this.wavePanel.setVisible(false);
    this.refreshShop();
    this.refreshHud();
    this.refreshSlots();
    this.setHint(this.run.wave === 0 ? 'Kaufe Verbündete und stelle sie auf!' : 'Lager: neue Verbündete wählen');
  }

  private refreshShop(): void {
    this.cards.forEach((c) => c.destroy());
    this.cards = [];
    this.run.shop.forEach((allyId, i) => {
      const x = 100 + i * 180;
      const y = 1195;
      const card = this.add.container(x, y);
      if (allyId === null) {
        card.add(this.add.rectangle(0, 0, 166, 150, 0x232a4a).setStrokeStyle(3, 0x3a4470));
        card.add(text(this, 0, 0, 'gekauft', 22, '#6d78a8').setOrigin(0.5));
      } else {
        const ally = allyById(allyId);
        const affordable = this.run.glut >= ally.cost;
        const bg = this.add.rectangle(0, 0, 166, 150, 0x2c3560).setStrokeStyle(4, FAMILY_COLORS[ally.family]);
        card.add(bg);
        card.add(this.add.circle(0, -42, 24, FAMILY_COLORS[ally.family]).setStrokeStyle(3, 0xffffff));
        card.add(text(this, 0, -42, ally.letter, 24, '#ffffff', true).setOrigin(0.5));
        card.add(text(this, 0, -4, ally.name, 20, '#ffffff', true).setOrigin(0.5));
        card.add(text(this, 0, 22, FAMILY_NAMES[ally.family], 17, '#c9d2f5').setOrigin(0.5));
        card.add(text(this, 0, 52, `${ally.cost} Glut`, 22, affordable ? '#ffcf6e' : '#a05a5a', true).setOrigin(0.5));
        card.setAlpha(affordable ? 1 : 0.55);
        bg.setInteractive({ useHandCursor: true }).on('pointerdown', () => this.onBuy(i));
      }
      this.campPanel.add(card);
      this.cards.push(card);
    });
    const cost = this.run.rerollCost();
    this.rerollBtn.setLabel(cost === 0 ? 'Neu würfeln\ngratis' : `Neu würfeln\n${cost} Glut`);
    this.rerollBtn.setEnabled(this.run.glut >= cost && this.pendingAlly === null);
  }

  private onReroll(): void {
    if (this.phase !== 'camp' || this.pendingAlly) return;
    if (this.run.reroll()) {
      this.refreshShop();
      this.refreshHud();
    }
  }

  private onBuy(index: number): void {
    if (this.phase !== 'camp' || this.pendingAlly) return;
    const result = this.run.buy(index);
    if (!result.ok) {
      this.setHint(result.reason === 'zu-teuer' ? 'Nicht genug Glut!' : 'Kein freies Feld mehr!');
      return;
    }
    if (result.merged) {
      this.renderAlly(result.slot);
      this.allyViews.forEach((_, i) => this.renderAlly(i));
      const v = this.allyViews[result.slot]?.view;
      if (v) this.tweens.add({ targets: v, scale: { from: 1.8, to: 1 }, duration: 400, ease: 'Back.out' });
      this.setHint('3 gleiche verschmolzen: Stufe 2!');
    } else {
      this.pendingAlly = result.allyId;
      this.setHint('Tippe auf ein freies Feld');
    }
    this.refreshShop();
    this.refreshHud();
    this.refreshSlots();
  }

  private onSlot(i: number): void {
    if (this.phase !== 'camp') return;
    if (this.pendingAlly) {
      if (this.run.place(this.pendingAlly, i)) {
        this.pendingAlly = null;
        this.renderAlly(i);
        this.setHint('');
        this.refreshShop();
        this.refreshHud();
      }
    } else if (this.selectedSlot !== null) {
      if (this.selectedSlot !== i && this.run.move(this.selectedSlot, i)) {
        this.renderAlly(this.selectedSlot);
        this.renderAlly(i);
      }
      this.selectedSlot = null;
      this.setHint('');
    } else if (this.run.slots[i]) {
      this.selectedSlot = i;
      const placed = this.run.slots[i]!;
      const ally = allyById(placed.allyId);
      this.setHint(`${ally.name} (Stufe ${placed.level}): ${ally.text}\nTippe ein freies Feld zum Umstellen`);
    }
    this.refreshSlots();
  }

  private refreshSlots(): void {
    this.slotViews.forEach((circle, i) => {
      const free = this.run.slots[i] === null;
      const highlight = (this.pendingAlly !== null || this.selectedSlot !== null) && free && this.phase === 'camp';
      const selected = this.selectedSlot === i;
      circle.setStrokeStyle(highlight || selected ? 5 : 3, selected ? 0xffcf6e : highlight ? 0x9dffb0 : 0xffffff, highlight || selected ? 1 : 0.35);
      circle.setFillStyle(highlight ? 0x9dffb0 : 0xffffff, highlight ? 0.2 : 0.08);
    });
  }

  private renderAlly(i: number): void {
    this.allyViews[i]?.view.destroy();
    this.allyViews[i] = null;
    const placed = this.run.slots[i];
    if (!placed) return;
    const ally = allyById(placed.allyId);
    const slot = SLOTS[i];
    const buffRing = this.add.circle(0, 0, 36, 0xffffff, 0).setStrokeStyle(5, this.hero.color, 0.9).setVisible(false);
    const body = this.add.circle(0, 0, 30, FAMILY_COLORS[ally.family]).setStrokeStyle(4, 0xffffff);
    const letter = text(this, 0, 0, ally.letter, 28, '#ffffff', true).setOrigin(0.5);
    const parts: Phaser.GameObjects.GameObject[] = [buffRing, body, letter];
    if (placed.level === 2) {
      body.setRadius(34);
      parts.push(text(this, 0, -46, '★★', 24, '#ffcf6e', true).setOrigin(0.5));
    }
    const view = this.add.container(slot.x, slot.y, parts).setDepth(3);
    this.allyViews[i] = { view, buffRing, cooldown: 0 };
  }

  // ---------- Wellen-Phase ----------

  private startWave(): void {
    if (this.phase !== 'camp') return;
    if (this.pendingAlly) {
      // Noch nicht platzierter Verbündeter kommt automatisch aufs erste freie Feld.
      const free = this.run.freeSlots()[0];
      if (free !== undefined) {
        this.run.place(this.pendingAlly, free);
        this.renderAlly(free);
      }
      this.pendingAlly = null;
    }
    this.selectedSlot = null;
    this.phase = 'wave';
    this.campPanel.setVisible(false);
    this.wavePanel.setVisible(true);
    this.spawnQueue = waveSpawns(this.run.wave + 1);
    this.waveTime = 0;
    this.refreshSlots();
    this.refreshHud();
    this.setHint(this.run.wave + 1 === TOTAL_WAVES ? 'Letzte Welle: der Nachtriese kommt!' : `Welle ${this.run.wave + 1}!`);
    this.time.delayedCall(1500, () => this.phase === 'wave' && this.setHint(''));
  }

  update(time: number, delta: number): void {
    this.moveHero(delta);
    if (this.phase !== 'wave') return;

    this.waveTime += delta;
    while (this.spawnQueue.length > 0 && this.spawnQueue[0].delayMs <= this.waveTime) this.spawnEnemy(this.spawnQueue.shift()!);

    this.moveEnemies(time, delta);
    this.alliesAttack(delta);
    this.heroAttack(delta);
    this.updateSpecialButton(time);

    if (this.run.fire <= 0) return this.gameOver(false);
    if (this.spawnQueue.length === 0 && this.enemies.length === 0) this.finishWave();
  }

  private moveHero(delta: number): void {
    const dx = this.heroTarget.x - this.heroView.x;
    const dy = this.heroTarget.y - this.heroView.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 2) {
      const f = Math.min(1, (this.hero.moveSpeed * delta) / 1000 / dist);
      this.heroView.x += dx * f;
      this.heroView.y += dy * f;
    }
    this.auraRing.setPosition(this.heroView.x, this.heroView.y);
    // Wer in der Aura steht, bekommt einen leuchtenden Ring.
    this.allyViews.forEach((a, i) => {
      if (!a) return;
      a.buffRing.setVisible(this.inAura(SLOTS[i]));
    });
  }

  private inAura(p: Point): boolean {
    return Phaser.Math.Distance.Between(p.x, p.y, this.heroView.x, this.heroView.y) <= this.hero.aura.radius;
  }

  private spawnEnemy(spawn: Spawn): void {
    const type = ENEMIES[spawn.enemy];
    const path = PATHS[spawn.path];
    const start = pointAt(path, 0);
    const body = this.add.circle(0, 0, type.size, type.color).setStrokeStyle(3, 0x15102a);
    const eyeL = this.add.circle(-type.size * 0.35, -type.size * 0.15, type.size * 0.22, 0xfff27a);
    const eyeR = this.add.circle(type.size * 0.35, -type.size * 0.15, type.size * 0.22, 0xfff27a);
    const barBg = this.add.rectangle(0, -type.size - 10, type.size * 2, 6, 0x000000, 0.5);
    const hpBar = this.add.rectangle(-type.size, -type.size - 10, type.size * 2, 6, 0x8cff8c).setOrigin(0, 0.5);
    const zzz = text(this, type.size, -type.size - 20, 'Zzz', 20, '#bfe3ff', true).setVisible(false);
    const view = this.add.container(start.x, start.y, [body, eyeL, eyeR, barBg, hpBar, zzz]).setDepth(4);
    this.tweens.add({ targets: body, scaleY: 0.88, duration: 300, yoyo: true, repeat: -1 });
    const hp = Math.round(type.hp * spawn.hpMul);
    this.enemies.push({ type, path: spawn.path, dist: 0, length: pathLength(path), hp, maxHp: hp, sleepUntil: 0, view, hpBar, zzz });
  }

  private moveEnemies(time: number, delta: number): void {
    for (const e of [...this.enemies]) {
      const asleep = time < e.sleepUntil;
      e.zzz.setVisible(asleep);
      if (!asleep) e.dist += (e.type.speed * delta) / 1000;
      const p = pointAt(PATHS[e.path], e.dist);
      e.view.setPosition(p.x, p.y);
      if (e.dist >= e.length) {
        this.run.hitFire(e.type.fireDamage);
        this.removeEnemy(e, false);
        this.cameras.main.shake(150, 0.006);
        this.fireFlames.forEach((f) => this.tweens.add({ targets: f, alpha: 0.3, duration: 120, yoyo: true }));
        this.refreshHud();
      }
    }
  }

  /** Gegner in Reichweite, der dem Feuer am nächsten ist. */
  private findTarget(from: Point, range: number): EnemyObj | null {
    let best: EnemyObj | null = null;
    for (const e of this.enemies) {
      if (Phaser.Math.Distance.Between(from.x, from.y, e.view.x, e.view.y) > range) continue;
      if (!best || e.dist / e.length > best.dist / best.length) best = e;
    }
    return best;
  }

  private alliesAttack(delta: number): void {
    const counts = this.run.familyCounts();
    this.run.slots.forEach((placed, i) => {
      const view = this.allyViews[i];
      if (!placed || !view) return;
      const ally = allyById(placed.allyId);
      if (ally.damage <= 0) return;
      const stats = allyStats(ally, placed.level, counts, this.hero, this.inAura(SLOTS[i]));
      view.cooldown -= delta;
      if (view.cooldown > 0) return;
      const target = this.findTarget(SLOTS[i], stats.range);
      if (!target) return;
      view.cooldown = stats.cooldownMs;
      this.shoot(SLOTS[i], target, stats.damage, FAMILY_COLORS[ally.family]);
      this.tweens.add({ targets: view.view, scale: 1.12, duration: 70, yoyo: true });
    });
  }

  private heroAttack(delta: number): void {
    this.heroCooldown -= delta;
    if (this.heroCooldown > 0) return;
    const pos = { x: this.heroView.x, y: this.heroView.y };
    const target = this.findTarget(pos, this.hero.attack.range);
    if (!target) return;
    this.heroCooldown = this.hero.attack.cooldownMs;
    this.shoot(pos, target, this.hero.attack.damage, this.hero.color);
  }

  private shoot(from: Point, target: EnemyObj, damage: number, color: number): void {
    const dot = this.add.circle(from.x, from.y, 7, color).setStrokeStyle(2, 0xffffff).setDepth(6);
    this.tweens.add({ targets: dot, x: target.view.x, y: target.view.y, duration: 110, onComplete: () => dot.destroy() });
    this.damage(target, damage);
  }

  private damage(e: EnemyObj, amount: number): void {
    if (!this.enemies.includes(e)) return;
    e.hp -= amount;
    e.hpBar.setSize(Math.max(0, (e.hp / e.maxHp) * e.type.size * 2), 6);
    if (e.hp <= 0) {
      this.run.glut += e.type.reward;
      this.floatText(e.view.x, e.view.y - 20, `+${e.type.reward}`, '#ffcf6e');
      this.removeEnemy(e, true);
      this.refreshHud();
    }
  }

  private removeEnemy(e: EnemyObj, popped: boolean): void {
    this.enemies = this.enemies.filter((x) => x !== e);
    if (popped) {
      // Gegner platzt zu Funken
      for (let i = 0; i < 6; i++) {
        const spark = this.add.circle(e.view.x, e.view.y, 5, i % 2 ? 0xffd35a : 0xb59cff).setDepth(6);
        const angle = (Math.PI * 2 * i) / 6;
        this.tweens.add({
          targets: spark,
          x: spark.x + Math.cos(angle) * 40,
          y: spark.y + Math.sin(angle) * 40,
          alpha: 0,
          duration: 350,
          onComplete: () => spark.destroy(),
        });
      }
    }
    e.view.destroy();
  }

  private useSpecial(): void {
    if (this.phase !== 'wave' || this.time.now < this.specialReadyAt) return;
    this.specialReadyAt = this.time.now + this.hero.special.cooldownMs;
    const effect = this.hero.special.effect;
    const pos = { x: this.heroView.x, y: this.heroView.y };
    const ring = this.add.circle(pos.x, pos.y, 20, this.hero.color, 0.25).setStrokeStyle(6, 0xffffff).setDepth(7);
    this.tweens.add({ targets: ring, radius: effect.radius, alpha: 0, duration: 400, onComplete: () => ring.destroy() });
    for (const e of [...this.enemies]) {
      if (Phaser.Math.Distance.Between(pos.x, pos.y, e.view.x, e.view.y) > effect.radius) continue;
      if (effect.kind === 'shockwave') {
        e.dist = Math.max(0, e.dist - effect.pushBack);
        this.damage(e, effect.damage);
      } else {
        e.sleepUntil = this.time.now + effect.seconds * 1000;
      }
    }
  }

  private updateSpecialButton(time: number): void {
    const left = Math.max(0, this.specialReadyAt - time);
    const ready = left === 0;
    this.specialBtn.setEnabled(ready);
    this.specialBtn.setLabel(ready ? `${this.hero.special.name}!` : `${this.hero.special.name} (${Math.ceil(left / 1000)})`);
    this.specialFill.setSize(420 * (1 - left / this.hero.special.cooldownMs), 110);
  }

  private finishWave(): void {
    const { reward, healed, income } = this.run.endWave();
    if (this.run.won) return this.gameOver(true);
    let msg = `Welle geschafft! +${reward + income} Glut`;
    if (healed > 0) msg += ` · Feuer +${healed}`;
    this.enterCamp();
    this.setHint(msg);
  }

  private gameOver(won: boolean): void {
    this.phase = 'over';
    this.enemies.forEach((e) => e.view.destroy());
    this.enemies = [];
    this.spawnQueue = [];
    this.campPanel.setVisible(false);
    this.wavePanel.setVisible(false);
    this.setHint('');
    const { width, height } = this.scale;
    this.add.rectangle(width / 2, height / 2, width, height, 0x0b0e1c, 0.78).setDepth(20).setInteractive();
    text(this, width / 2, height / 2 - 140, won ? 'Die Nacht ist vorbei!' : 'Das Feuer ist aus …', 50, won ? '#ffcf6e' : '#c9d2f5', true).setOrigin(0.5).setDepth(21);
    text(this, width / 2, height / 2 - 60, won ? 'Dein Lager hat alle 12 Wellen überstanden.' : `Du hast ${this.run.wave} von ${TOTAL_WAVES} Wellen geschafft.`, 28, '#ffffff').setOrigin(0.5).setDepth(21);
    button(this, width / 2, height / 2 + 60, 320, 90, 'Nochmal', 0xe0763a, () => this.scene.start('Menu'), 34).container.setDepth(21);
  }

  // ---------- Anzeige ----------

  private refreshHud(): void {
    const waveNo = this.phase === 'wave' ? this.run.wave + 1 : this.run.wave;
    this.hudTop.setText(`Welle ${waveNo}/${TOTAL_WAVES}   Feuer ${this.run.fire}/${START_FIRE}   Glut ${this.run.glut}`);
    const counts = this.run.familyCounts();
    const parts = TRAITS.map((t) => {
      const active = traitBonus(t, counts) > 0;
      const next = nextTier(t, counts);
      const goal = next ? next.count : t.tiers[t.tiers.length - 1].count;
      return `${active ? '★' : '·'} ${FAMILY_NAMES[t.family]} ${counts[t.family]}/${goal}`;
    });
    this.hudTraits.setText(parts.join('    ') + `\n${this.hero.aura.name}: ${this.hero.aura.text}`);
  }

  private setHint(value: string): void {
    this.hint.setText(value);
    this.hint.setY(FIELD_BOTTOM - 20 - this.hint.height / 2);
  }

  private floatText(x: number, y: number, value: string, color: string): void {
    const t = this.add.text(x, y, value, { fontFamily: FONT, fontSize: '24px', color, fontStyle: 'bold' }).setOrigin(0.5).setDepth(9);
    this.tweens.add({ targets: t, y: y - 40, alpha: 0, duration: 700, onComplete: () => t.destroy() });
  }
}
