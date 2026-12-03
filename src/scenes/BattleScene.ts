import Phaser from 'phaser';
import { FAMILY_COLORS, FAMILY_NAMES, allyById } from '../game/allies';
import { Battle, type CombatEvent, type EnemyState } from '../game/combat';
import { heroById, type Hero } from '../game/heroes';
import {
  BACKPACK_SIZE,
  CHEST_NAMES,
  RARITY_COLORS,
  RARITY_NAMES,
  SELL_ITEM_GLUT,
  itemById,
  itemText,
  type ChestKind,
  type OwnedItem,
} from '../game/items';
import { FIRE, type Point } from '../game/map';
import { Run } from '../game/run';
import { auraRadius, specialCooldown } from '../game/stats';
import { TRAITS, nextTier, traitBonus } from '../game/traits';
import { TOTAL_WAVES, isBossWave } from '../game/waves';
import { BOSSES, ENEMIES } from '../game/enemies';
import { FONT, button, flame, text, type Button } from './ui';

// Die eigentliche Spielszene.
// Zwei Phasen wechseln sich ab:
//  - Lager: Verbündete aus dem Laden auf Felder ziehen (oder tippen), umstellen, verkaufen,
//           Kisten öffnen, den Helden hinstellen.
//  - Welle: Gegner laufen zum Feuer, Verbündete greifen automatisch an,
//           du bewegst den Helden (Aura!) und setzt seine Fähigkeit ein.
// Grundregel für die Bedienung: Alles lässt sich abbrechen. Bezahlt wird erst,
// wenn ein Verbündeter wirklich auf einem Feld steht.

const FIELD_TOP = 120;
const FIELD_BOTTOM = 1110;
const SLOT_RADIUS = 38;
const DRAG_THRESHOLD = 14;
const CARD_W = 166;
const CARD_H = 150;
const CARD_Y = 1195;
const cardX = (i: number) => 100 + i * 180;

interface EnemyView {
  view: Phaser.GameObjects.Container;
  hpBar: Phaser.GameObjects.Rectangle;
  zzz: Phaser.GameObjects.Text;
  size: number;
}

interface AllyView {
  view: Phaser.GameObjects.Container;
  buffRing: Phaser.GameObjects.Arc;
}

type Phase = 'camp' | 'wave' | 'chest' | 'over';

type Drag =
  | { kind: 'card'; index: number; start: Point; moved: boolean }
  | { kind: 'ally'; from: number; start: Point; moved: boolean }
  | { kind: 'hero'; start: Point; moved: boolean };

export class BattleScene extends Phaser.Scene {
  private hero!: Hero;
  private run!: Run;
  private phase: Phase = 'camp';

  private heroView!: Phaser.GameObjects.Container;
  private auraRing!: Phaser.GameObjects.Arc;
  private heroTarget = new Phaser.Math.Vector2();
  private battle: Battle | null = null;
  private specialReadyAt = 0;

  private slotViews: Phaser.GameObjects.Arc[] = [];
  private allyViews: (AllyView | null)[] = [];
  private enemyViews = new Map<number, EnemyView>();

  private drag: Drag | null = null;
  private ghost: Phaser.GameObjects.Container | null = null;
  private selectedCard: number | null = null;
  private selectedSlot: number | null = null;

  private hudWave!: Phaser.GameObjects.Text;
  private hudFire!: Phaser.GameObjects.Text;
  private hudGlut!: Phaser.GameObjects.Text;
  private glutBox!: Phaser.GameObjects.Container;
  private hudTraits!: Phaser.GameObjects.Text;
  private backpackViews: Phaser.GameObjects.Container[] = [];
  private hint!: Phaser.GameObjects.Text;
  private fireFlames: Phaser.GameObjects.Arc[] = [];

  private campPanel!: Phaser.GameObjects.Container;
  private sellZone!: Phaser.GameObjects.Container;
  private sellText!: Phaser.GameObjects.Text;
  private cards: Phaser.GameObjects.Container[] = [];
  private rerollBtn!: Button;
  private startBtn!: Button;
  private wavePanel!: Phaser.GameObjects.Container;
  private specialBtn!: Button;
  private specialFill!: Phaser.GameObjects.Rectangle;
  private modal: Phaser.GameObjects.Container | null = null;

  constructor() {
    super('Battle');
  }

  init(data: { heroId?: string }): void {
    this.hero = heroById(data.heroId ?? 'ritterin');
    this.run = new Run(this.hero.id);
    this.phase = 'camp';
    this.battle = null;
    this.enemyViews = new Map();
    this.slotViews = [];
    this.allyViews = this.run.layout.slots.map(() => null);
    this.cards = [];
    this.backpackViews = [];
    this.fireFlames = [];
    this.drag = null;
    this.ghost = null;
    this.selectedCard = null;
    this.selectedSlot = null;
    this.specialReadyAt = 0;
    this.modal = null;
  }

  create(): void {
    this.drawMap();
    this.createHero();
    this.createHud();
    this.createCampPanel();
    this.createWavePanel();

    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => this.onDown(p));
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => this.onMove(p));
    this.input.on('pointerup', (p: Phaser.Input.Pointer) => this.onUp(p));
    this.input.on('pointerupoutside', (p: Phaser.Input.Pointer) => this.onUp(p));

    this.enterCamp();
  }

  // ---------- Aufbau ----------

  private drawMap(): void {
    const { width, height } = this.scale;
    this.add.rectangle(width / 2, height / 2, width, height, 0x1d2440);
    this.add.rectangle(width / 2, (FIELD_TOP + FIELD_BOTTOM) / 2, width, FIELD_BOTTOM - FIELD_TOP, 0x2e4a3c);

    for (let i = 0; i < 18; i++) {
      const bug = this.add.circle(Phaser.Math.Between(20, width - 20), Phaser.Math.Between(FIELD_TOP + 20, FIELD_BOTTOM - 20), 3, 0xf6f3a0, 0.6);
      this.tweens.add({ targets: bug, x: bug.x + Phaser.Math.Between(-40, 40), y: bug.y + Phaser.Math.Between(-40, 40), alpha: 0.1, duration: Phaser.Math.Between(1500, 3000), yoyo: true, repeat: -1 });
    }

    const g = this.add.graphics();
    for (const path of this.run.layout.paths) {
      g.lineStyle(58, 0x7a6448, 1);
      g.beginPath();
      g.moveTo(path[0].x, path[0].y);
      for (const p of path.slice(1)) g.lineTo(p.x, p.y);
      g.strokePath();
      g.fillStyle(0x7a6448, 1);
      for (const p of path) g.fillCircle(p.x, p.y, 29);
    }

    this.add.circle(FIRE.x, FIRE.y, 70, 0xffa040, 0.12);
    this.add.rectangle(FIRE.x, FIRE.y + 22, 90, 18, 0x5a3a22).setAngle(18);
    this.add.rectangle(FIRE.x, FIRE.y + 22, 90, 18, 0x6b4428).setAngle(-18);
    [0xe8553d, 0xf59a2c, 0xffd35a].forEach((c, i) => {
      const f = this.add.circle(FIRE.x, FIRE.y - i * 10, 34 - i * 9, c);
      this.tweens.add({ targets: f, scaleY: 1.25, scaleX: 0.9, duration: 260 + i * 90, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
      this.fireFlames.push(f);
    });

    this.run.layout.slots.forEach((slot) => {
      this.slotViews.push(this.add.circle(slot.x, slot.y, SLOT_RADIUS, 0xffffff, 0.08).setStrokeStyle(3, 0xffffff, 0.35));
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
    this.add.rectangle(360, FIELD_TOP / 2, 720, FIELD_TOP, 0x151a30).setDepth(9);
    this.hudWave = text(this, 20, 12, '', 30, '#ffffff', true).setDepth(10);
    this.hudFire = text(this, 250, 16, '', 26, '#ffb08a', true).setDepth(10);
    this.hudTraits = text(this, 20, 64, '', 19, '#c9d2f5').setAlign('left').setDepth(10);

    // Glut-Anzeige oben rechts, gut sichtbar, mit kleiner Flamme
    const bg = this.add.rectangle(0, 0, 170, 64, 0x3a2414).setStrokeStyle(4, 0xffa040);
    this.hudGlut = text(this, -15, 0, '0', 38, '#ffcf6e', true).setOrigin(0, 0.5);
    this.glutBox = this.add.container(625, 40, [bg, flame(this, -45, 0, 1.1), this.hudGlut]).setDepth(10);

    // Rucksack: 6 Plätze für Gegenstände, rechts unter der Glut
    for (let i = 0; i < BACKPACK_SIZE; i++) {
      const c = this.add.container(470 + i * 40, 98).setDepth(10);
      this.backpackViews.push(c);
    }

    this.hint = text(this, 360, FIELD_BOTTOM - 36, '', 26, '#fff6d5', true).setOrigin(0.5).setDepth(12).setWordWrapWidth(660);
    this.hint.setShadow(0, 2, '#000000', 4, false, true);
  }

  private createCampPanel(): void {
    this.campPanel = this.add.container(0, 0).setDepth(8);
    this.campPanel.add(this.add.rectangle(360, (FIELD_BOTTOM + 1280) / 2, 720, 1280 - FIELD_BOTTOM, 0x151a30));
    this.rerollBtn = button(this, 632, 1160, 150, 80, '', 0x5b6aa8, () => this.onReroll(), 22);
    this.startBtn = button(this, 632, 1240, 150, 64, 'Los!', 0xe0763a, () => this.startWave(), 30);
    this.campPanel.add([this.rerollBtn.container, this.startBtn.container]);

    // Verkaufen-Feld erscheint, wenn man einen Verbündeten zieht
    const zoneBg = this.add.rectangle(360, (FIELD_BOTTOM + 1280) / 2, 720, 1280 - FIELD_BOTTOM, 0x5a2a2a, 0.95).setStrokeStyle(4, 0xff8a8a);
    this.sellText = text(this, 360, (FIELD_BOTTOM + 1280) / 2, '', 30, '#ffffff', true).setOrigin(0.5);
    this.sellZone = this.add.container(0, 0, [zoneBg, this.sellText]).setDepth(20).setVisible(false);
  }

  private createWavePanel(): void {
    this.wavePanel = this.add.container(0, 0).setDepth(8);
    this.wavePanel.add(this.add.rectangle(360, (FIELD_BOTTOM + 1280) / 2, 720, 1280 - FIELD_BOTTOM, 0x151a30));
    this.specialFill = this.add.rectangle(360 - 210, 1195, 420, 110, 0xffffff, 0.25).setOrigin(0, 0.5);
    this.specialBtn = button(this, 360, 1195, 420, 110, this.hero.special.name, this.hero.color, () => this.useSpecial(), 36);
    this.wavePanel.add([this.specialBtn.container, this.specialFill]);
  }

  // ---------- Eingabe (Tippen und Ziehen) ----------

  private inField(p: Point): boolean {
    return p.y > FIELD_TOP && p.y < FIELD_BOTTOM;
  }

  private slotAt(p: Point): number | null {
    let best: number | null = null;
    let bestD = SLOT_RADIUS + 18;
    this.run.layout.slots.forEach((s, i) => {
      const d = Math.hypot(s.x - p.x, s.y - p.y);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    return best;
  }

  private cardAt(p: Point): number | null {
    for (let i = 0; i < this.cards.length; i++) {
      if (Math.abs(p.x - cardX(i)) <= CARD_W / 2 && Math.abs(p.y - CARD_Y) <= CARD_H / 2) return i;
    }
    return null;
  }

  private onDown(p: Phaser.Input.Pointer): void {
    const pt = { x: p.worldX, y: p.worldY };
    if (this.phase === 'wave') {
      if (this.inField(pt)) this.heroTarget.set(pt.x, pt.y);
      return;
    }
    if (this.phase !== 'camp') return;

    const card = this.cardAt(pt);
    if (card !== null && this.run.shop[card]) {
      this.drag = { kind: 'card', index: card, start: pt, moved: false };
      return;
    }
    if (!this.inField(pt)) return;
    const slot = this.slotAt(pt);
    if (slot !== null && this.run.slots[slot]) {
      this.drag = { kind: 'ally', from: slot, start: pt, moved: false };
      return;
    }
    if (Math.hypot(pt.x - this.heroView.x, pt.y - this.heroView.y) < 50) {
      this.drag = { kind: 'hero', start: pt, moved: false };
      return;
    }
    // Tippen auf ein freies Feld oder ins Leere wird beim Loslassen ausgewertet.
    this.drag = null;
  }

  private onMove(p: Phaser.Input.Pointer): void {
    const pt = { x: p.worldX, y: p.worldY };
    if (this.phase === 'wave') {
      if (p.isDown && this.inField(pt)) this.heroTarget.set(pt.x, pt.y);
      return;
    }
    const d = this.drag;
    if (!d || this.phase !== 'camp') return;
    if (!d.moved && Math.hypot(pt.x - d.start.x, pt.y - d.start.y) > DRAG_THRESHOLD) {
      d.moved = true;
      this.startDrag(d);
    }
    if (!d.moved) return;
    if (d.kind === 'hero') {
      if (this.inField(pt)) {
        this.heroView.setPosition(pt.x, pt.y);
        this.heroTarget.set(pt.x, pt.y);
      }
    } else if (this.ghost) {
      this.ghost.setPosition(pt.x, pt.y - 30); // etwas über dem Finger, damit man es sieht
    }
    if (d.kind === 'ally') this.sellZone.setAlpha(pt.y > FIELD_BOTTOM ? 1 : 0.8);
    this.refreshSlots(this.slotAt({ x: pt.x, y: pt.y - 30 }));
  }

  private onUp(p: Phaser.Input.Pointer): void {
    const pt = { x: p.worldX, y: p.worldY };
    if (this.phase !== 'camp') return;
    const d = this.drag;
    this.drag = null;
    this.ghost?.destroy();
    this.ghost = null;
    this.sellZone.setVisible(false);

    if (d?.moved) {
      const target = this.slotAt({ x: pt.x, y: pt.y - 30 });
      if (d.kind === 'card') {
        if (this.run.wouldMerge(d.index) && (target !== null || this.inField(pt))) this.buyCard(d.index, target);
        else if (target !== null) this.buyCard(d.index, target);
        else this.setHint('Abgebrochen. Es wurde nichts bezahlt.');
      } else if (d.kind === 'ally') {
        if (pt.y > FIELD_BOTTOM) this.sellAlly(d.from);
        else if (target !== null && target !== d.from) this.moveAlly(d.from, target);
        else this.setHint('');
      }
      this.selectedCard = null;
      this.selectedSlot = null;
      this.refreshAll();
      return;
    }

    // Kein Ziehen, sondern Tippen
    if (d?.kind === 'card') return this.tapCard(d.index);
    if (d?.kind === 'ally') return this.tapSlot(d.from);
    if (d?.kind === 'hero') return;
    if (!this.inField(pt)) return;
    const slot = this.slotAt(pt);
    if (slot !== null) return this.tapSlot(slot);
    // Tippen ins Leere: Auswahl aufheben, sonst Held dorthin schicken
    if (this.selectedCard !== null || this.selectedSlot !== null) {
      this.selectedCard = null;
      this.selectedSlot = null;
      this.setHint('Abgebrochen.');
      this.refreshAll();
    } else {
      this.heroTarget.set(pt.x, pt.y);
    }
  }

  private startDrag(d: Drag): void {
    this.selectedCard = null;
    this.selectedSlot = null;
    if (d.kind === 'card') {
      const ally = allyById(this.run.shop[d.index]!);
      this.ghost = this.allyToken(ally.id, 1).setDepth(30).setAlpha(0.9);
      this.setHint(this.run.wouldMerge(d.index) ? 'Loslassen zum Verschmelzen!' : 'Auf ein Feld ziehen. Woanders loslassen = abbrechen.');
    } else if (d.kind === 'ally') {
      const placed = this.run.slots[d.from]!;
      this.ghost = this.allyToken(placed.allyId, placed.level).setDepth(30).setAlpha(0.9);
      this.allyViews[d.from]?.view.setAlpha(0.3);
      this.sellText.setText(`Hier loslassen = verkaufen (+${this.run.sellValue(d.from)} Glut)`);
      this.sellZone.setVisible(true).setAlpha(0.8);
      this.setHint('Auf ein anderes Feld ziehen (tauscht, wenn besetzt)');
    }
  }

  private tapCard(index: number): void {
    if (!this.run.canAfford(index)) {
      this.setHint('Nicht genug Glut!');
      return;
    }
    if (this.run.wouldMerge(index)) {
      this.buyCard(index, null);
      return;
    }
    this.selectedSlot = null;
    if (this.selectedCard === index) {
      this.selectedCard = null;
      this.setHint('Abgebrochen.');
    } else {
      this.selectedCard = index;
      this.setHint('Tippe auf ein freies Feld. Nochmal auf die Karte tippen = abbrechen.');
    }
    this.refreshAll();
  }

  private tapSlot(i: number): void {
    if (this.selectedCard !== null) {
      if (this.run.slots[i]) {
        this.setHint('Dieses Feld ist besetzt. Wähle ein freies Feld.');
        return;
      }
      this.buyCard(this.selectedCard, i);
      this.selectedCard = null;
    } else if (this.selectedSlot !== null) {
      if (this.selectedSlot !== i) this.moveAlly(this.selectedSlot, i);
      else this.setHint('');
      this.selectedSlot = null;
    } else if (this.run.slots[i]) {
      this.selectedSlot = i;
      const placed = this.run.slots[i]!;
      const ally = allyById(placed.allyId);
      this.setHint(`${ally.name} (Stufe ${placed.level}): ${ally.text}\nTippe ein anderes Feld zum Umstellen oder ziehe nach unten zum Verkaufen.`);
    }
    this.refreshAll();
  }

  private buyCard(index: number, slot: number | null): void {
    const result = this.run.buy(index, slot);
    if (!result.ok) {
      this.setHint(result.reason === 'zu-teuer' ? 'Nicht genug Glut!' : 'Dieses Feld ist besetzt.');
      return;
    }
    this.allyViews.forEach((_, i) => this.renderAlly(i));
    const v = this.allyViews[result.slot]?.view;
    if (v) this.tweens.add({ targets: v, scale: { from: result.merged ? 1.8 : 1.3, to: 1 }, duration: 400, ease: 'Back.out' });
    this.setHint(result.merged ? 'Verschmolzen: Stufe 2!' : '');
    this.refreshAll();
  }

  private moveAlly(from: number, to: number): void {
    if (this.run.move(from, to)) {
      this.renderAlly(from);
      this.renderAlly(to);
      this.setHint('');
    }
  }

  private sellAlly(slot: number): void {
    const value = this.run.sell(slot);
    this.renderAlly(slot);
    this.setHint(`Verkauft: +${value} Glut`);
    this.refreshAll();
  }

  private onReroll(): void {
    if (this.phase !== 'camp') return;
    if (this.run.reroll()) {
      this.selectedCard = null;
      this.refreshAll();
    } else {
      this.setHint('Nicht genug Glut zum Neu-Würfeln.');
    }
  }

  // ---------- Lager-Phase ----------

  private enterCamp(): void {
    this.phase = 'camp';
    this.campPanel.setVisible(true);
    this.wavePanel.setVisible(false);
    this.refreshAll();
    if (this.run.wave === 0) {
      const names = this.run.pool.map((id) => allyById(id).name).join(', ');
      this.setHint(`Ziehe Verbündete aus dem Laden auf die Felder!\nHeute im Lager: ${names}`);
    }
    if (this.run.chests.length > 0) this.showChest();
  }

  private refreshAll(): void {
    this.refreshShop();
    this.refreshHud();
    this.refreshSlots(null);
  }

  private refreshShop(): void {
    this.cards.forEach((c) => c.destroy());
    this.cards = [];
    this.run.shop.forEach((allyId, i) => {
      const card = this.add.container(cardX(i), CARD_Y);
      if (allyId === null) {
        card.add(this.add.rectangle(0, 0, CARD_W, CARD_H, 0x232a4a).setStrokeStyle(3, 0x3a4470));
        card.add(text(this, 0, 0, 'gekauft', 22, '#6d78a8').setOrigin(0.5));
      } else {
        const ally = allyById(allyId);
        const affordable = this.run.canAfford(i);
        const selected = this.selectedCard === i;
        const merge = this.run.wouldMerge(i);
        card.add(this.add.rectangle(0, 0, CARD_W, CARD_H, selected ? 0x3d4a85 : 0x2c3560).setStrokeStyle(selected ? 6 : 4, selected ? 0xffcf6e : FAMILY_COLORS[ally.family]));
        card.add(this.allyToken(allyId, 1).setPosition(0, -40).setScale(0.8));
        card.add(text(this, 0, -2, ally.name, 20, '#ffffff', true).setOrigin(0.5));
        card.add(text(this, 0, 22, merge ? '★ verschmilzt!' : FAMILY_NAMES[ally.family], 17, merge ? '#ffcf6e' : '#c9d2f5', merge).setOrigin(0.5));
        card.add(flame(this, -28, 52, 0.55));
        card.add(text(this, -14, 52, `${ally.cost}`, 24, affordable ? '#ffcf6e' : '#a05a5a', true).setOrigin(0, 0.5));
        card.setAlpha(affordable ? 1 : 0.55);
      }
      this.campPanel.add(card);
      this.cards.push(card);
    });
    const cost = this.run.rerollCost();
    this.rerollBtn.setLabel(cost === 0 ? 'Neu würfeln\ngratis' : `Neu würfeln\n${cost} Glut`);
    this.rerollBtn.setEnabled(this.run.glut >= cost);
  }

  /** Leuchtende Felder zeigen, wo man gerade etwas hinstellen kann. */
  private refreshSlots(hover: number | null): void {
    const placingCard = this.selectedCard !== null || this.drag?.kind === 'card';
    const movingAlly = this.selectedSlot !== null || (this.drag?.kind === 'ally' && this.drag.moved);
    this.slotViews.forEach((circle, i) => {
      const free = this.run.slots[i] === null;
      const target = this.phase === 'camp' && ((placingCard && free) || (movingAlly && i !== this.selectedSlot));
      const selected = this.selectedSlot === i;
      const isHover = hover === i && target;
      const color = selected ? 0xffcf6e : isHover ? 0xffffff : target ? 0x9dffb0 : 0xffffff;
      circle.setStrokeStyle(target || selected ? 5 : 3, color, target || selected ? 1 : 0.35);
      circle.setFillStyle(target ? 0x9dffb0 : 0xffffff, isHover ? 0.45 : target ? 0.2 : 0.08);
    });
  }

  private allyToken(allyId: string, level: 1 | 2): Phaser.GameObjects.Container {
    const ally = allyById(allyId);
    const body = this.add.circle(0, 0, level === 2 ? 34 : 30, FAMILY_COLORS[ally.family]).setStrokeStyle(4, 0xffffff);
    const letter = text(this, 0, 0, ally.letter, 28, '#ffffff', true).setOrigin(0.5);
    const parts: Phaser.GameObjects.GameObject[] = [body, letter];
    if (level === 2) parts.push(text(this, 0, -46, '★★', 24, '#ffcf6e', true).setOrigin(0.5));
    return this.add.container(0, 0, parts);
  }

  private renderAlly(i: number): void {
    this.allyViews[i]?.view.destroy();
    this.allyViews[i] = null;
    const placed = this.run.slots[i];
    if (!placed) return;
    const slot = this.run.layout.slots[i];
    const buffRing = this.add.circle(0, 0, 38, 0xffffff, 0).setStrokeStyle(5, this.hero.color, 0.9).setVisible(false);
    const token = this.allyToken(placed.allyId, placed.level);
    const view = this.add.container(slot.x, slot.y, [buffRing, token]).setDepth(3);
    this.allyViews[i] = { view, buffRing };
  }

  // ---------- Kisten ----------

  private showChest(): void {
    const chest = this.run.openChest();
    if (!chest) {
      this.phase = 'camp';
      this.refreshAll();
      return;
    }
    this.phase = 'chest';
    this.showChestChoices(chest.kind, chest.choices);
  }

  private closeModal(): void {
    this.modal?.destroy();
    this.modal = null;
  }

  private openModal(title: string, subtitle: string): Phaser.GameObjects.Container {
    this.closeModal();
    const m = this.add.container(0, 0).setDepth(40);
    m.add(this.add.rectangle(360, 640, 720, 1280, 0x0b0e1c, 0.85).setInteractive());
    m.add(text(this, 360, 250, title, 44, '#ffcf6e', true).setOrigin(0.5));
    m.add(text(this, 360, 310, subtitle, 24, '#dfe6ff').setOrigin(0.5).setWordWrapWidth(640));
    this.modal = m;
    return m;
  }

  private itemCard(item: OwnedItem, x: number, y: number, w: number, h: number, onPick: () => void): Phaser.GameObjects.Container {
    const def = itemById(item.itemId);
    const color = RARITY_COLORS[item.rarity];
    const bg = this.add.rectangle(0, 0, w, h, 0x2c3560).setStrokeStyle(5, color);
    const icon = this.add.rectangle(-w / 2 + 50, 0, 64, 64, color).setStrokeStyle(3, 0xffffff);
    const letter = text(this, -w / 2 + 50, 0, def.letter, 34, '#1d2440', true).setOrigin(0.5);
    const name = text(this, -w / 2 + 100, -h / 2 + 14, def.name, 26, '#ffffff', true);
    const rarity = text(this, w / 2 - 14, -h / 2 + 18, RARITY_NAMES[item.rarity], 18, Phaser.Display.Color.IntegerToColor(color).rgba, true).setOrigin(1, 0);
    const desc = text(this, -w / 2 + 100, -h / 2 + 50, itemText(item), 21, '#dfe6ff').setWordWrapWidth(w - 120).setAlign('left');
    const c = this.add.container(x, y, [bg, icon, letter, name, rarity, desc]);
    bg.setInteractive({ useHandCursor: true }).on('pointerdown', () => {
      this.tweens.add({ targets: c, scale: 0.96, duration: 70, yoyo: true });
      onPick();
    });
    return c;
  }

  private showChestChoices(kind: ChestKind, choices: OwnedItem[]): void {
    const more = this.run.chests.length > 0 ? ` (noch ${this.run.chests.length} weitere)` : '';
    const m = this.openModal(`${CHEST_NAMES[kind]}!`, `Wähle einen Gegenstand für deinen Rucksack${more}`);
    choices.forEach((item, i) => {
      m.add(this.itemCard(item, 360, 450 + i * 170, 640, 150, () => this.pickItem(kind, choices, item)));
    });
    m.add(button(this, 360, 980, 360, 80, 'Überspringen (+2 Glut)', 0x5b6aa8, () => {
      this.run.glut += 2;
      this.closeModal();
      this.showChest();
    }, 26).container);
  }

  private pickItem(kind: ChestKind, choices: OwnedItem[], item: OwnedItem): void {
    if (!this.run.backpackFull()) {
      this.run.takeItem(item);
      this.closeModal();
      this.afterItemChange();
      this.showChest();
      return;
    }
    // Rucksack voll: einen alten Gegenstand austauschen
    const m = this.openModal('Rucksack voll', `Tippe auf den Gegenstand, der raus soll (er wird für Glut verkauft).`);
    this.run.items.forEach((owned, i) => {
      m.add(
        this.itemCard(owned, 360, 420 + i * 112, 640, 100, () => {
          this.run.takeItem(item, i);
          this.closeModal();
          this.afterItemChange();
          this.showChest();
        }).add(text(this, 300, 30, `+${SELL_ITEM_GLUT[owned.rarity]}`, 22, '#ffcf6e', true).setOrigin(1, 0.5)),
      );
    });
    m.add(button(this, 360, 1130, 300, 80, 'Zurück', 0x5b6aa8, () => this.showChestChoices(kind, choices), 28).container);
  }

  private afterItemChange(): void {
    this.auraRing.setRadius(auraRadius(this.hero, this.run.mods));
    this.refreshAll();
  }

  // ---------- Wellen-Phase ----------

  private startWave(): void {
    if (this.phase !== 'camp') return;
    this.selectedCard = null;
    this.selectedSlot = null;
    this.phase = 'wave';
    this.campPanel.setVisible(false);
    this.wavePanel.setVisible(true);
    const wave = this.run.wave + 1;
    this.battle = new Battle(this.run, this.hero, wave, { x: this.heroView.x, y: this.heroView.y });
    this.refreshSlots(null);
    this.refreshHud();
    if (isBossWave(wave)) {
      const boss = ENEMIES[BOSSES[Math.min(BOSSES.length - 1, wave / 5 - 1)]];
      this.setHint(`Boss-Welle: ${boss.name} kommt!`);
    } else {
      this.setHint(`Welle ${wave}!`);
    }
    this.time.delayedCall(1800, () => this.phase === 'wave' && this.setHint(''));
  }

  update(_time: number, delta: number): void {
    this.moveHero(delta);
    if (this.phase !== 'wave' || !this.battle) return;

    let rest = Math.min(delta, 100);
    while (rest > 0) {
      const dt = Math.min(rest, 25);
      rest -= dt;
      this.battle.heroPos = { x: this.heroView.x, y: this.heroView.y };
      this.handleEvents(this.battle.step(dt));
    }
    this.syncEnemies();
    this.updateSpecialButton();

    if (this.run.fire <= 0) return this.gameOver(false);
    if (this.battle.done) this.finishWave();
  }

  private moveHero(delta: number): void {
    const dx = this.heroTarget.x - this.heroView.x;
    const dy = this.heroTarget.y - this.heroView.y;
    const dist = Math.hypot(dx, dy);
    const speed = this.hero.moveSpeed * (1 + this.run.mods.heroSpeed);
    if (dist > 2) {
      const f = Math.min(1, (speed * delta) / 1000 / dist);
      this.heroView.x += dx * f;
      this.heroView.y += dy * f;
    }
    this.auraRing.setPosition(this.heroView.x, this.heroView.y);
    const radius = auraRadius(this.hero, this.run.mods);
    this.allyViews.forEach((a, i) => {
      if (!a) return;
      const s = this.run.layout.slots[i];
      a.buffRing.setVisible(Math.hypot(s.x - this.heroView.x, s.y - this.heroView.y) <= radius);
    });
  }

  private handleEvents(events: CombatEvent[]): void {
    for (const ev of events) {
      switch (ev.kind) {
        case 'spawn':
          this.createEnemyView(ev.enemy);
          break;
        case 'shot': {
          const placed = ev.slot === null ? null : this.run.slots[ev.slot];
          const color = placed ? FAMILY_COLORS[allyById(placed.allyId).family] : this.hero.color;
          const dot = this.add.circle(ev.from.x, ev.from.y, 7, color).setStrokeStyle(2, 0xffffff).setDepth(6);
          this.tweens.add({ targets: dot, x: ev.to.x, y: ev.to.y, duration: 110, onComplete: () => dot.destroy() });
          const ally = ev.slot === null ? null : this.allyViews[ev.slot];
          if (ally) this.tweens.add({ targets: ally.view, scale: 1.12, duration: 70, yoyo: true });
          break;
        }
        case 'splash':
        case 'special': {
          const ring = this.add.circle(ev.at.x, ev.at.y, 12, ev.kind === 'special' ? this.hero.color : 0xffb347, 0.25).setStrokeStyle(5, 0xffffff).setDepth(7);
          this.tweens.add({ targets: ring, radius: ev.radius, alpha: 0, duration: ev.kind === 'special' ? 400 : 250, onComplete: () => ring.destroy() });
          break;
        }
        case 'popped':
          this.floatText(ev.enemy.x, ev.enemy.y - 20, ev.enemy.type.boss ? `${ev.enemy.type.name} schläft ein! +${ev.enemy.type.reward}` : `+${ev.enemy.type.reward}`, '#ffcf6e');
          this.sparks(ev.enemy.x, ev.enemy.y, ev.enemy.type.boss ? 16 : 6);
          this.removeEnemyView(ev.enemy.id);
          this.refreshHud();
          break;
        case 'chest':
          this.chestDrop(ev.at, ev.chest);
          break;
        case 'leaked':
          this.removeEnemyView(ev.enemy.id);
          this.cameras.main.shake(150, 0.006);
          this.fireFlames.forEach((f) => this.tweens.add({ targets: f, alpha: 0.3, duration: 120, yoyo: true }));
          if (ev.revived) this.floatText(FIRE.x, FIRE.y - 80, 'Die Ewige Flamme rettet das Feuer!', '#ffcf6e');
          this.refreshHud();
          break;
      }
    }
  }

  private chestDrop(at: Point, kind: ChestKind): void {
    const color = kind === 'gold' ? 0xffb627 : 0x9a6a3a;
    const box = this.add.rectangle(at.x, at.y, 34, 26, color).setStrokeStyle(3, 0x2a1a10).setDepth(15);
    this.floatText(at.x, at.y - 40, kind === 'gold' ? 'Goldkiste!' : 'Kiste!', kind === 'gold' ? '#ffcf6e' : '#e8c49a');
    this.tweens.add({ targets: box, y: at.y - 30, duration: 250, yoyo: true, ease: 'Sine.out', onComplete: () => {
      this.tweens.add({ targets: box, x: 470 + this.run.items.length * 40, y: 98, scale: 0.6, duration: 600, ease: 'Sine.in', onComplete: () => box.destroy() });
    } });
  }

  private createEnemyView(e: EnemyState): void {
    const size = e.type.size;
    const body = this.add.circle(0, 0, size, e.type.color).setStrokeStyle(3, 0x15102a);
    const eyeL = this.add.circle(-size * 0.35, -size * 0.15, size * 0.22, 0xfff27a);
    const eyeR = this.add.circle(size * 0.35, -size * 0.15, size * 0.22, 0xfff27a);
    const barBg = this.add.rectangle(0, -size - 10, size * 2, 6, 0x000000, 0.5);
    const hpBar = this.add.rectangle(-size, -size - 10, size * 2, 6, e.type.boss ? 0xffb627 : 0x8cff8c).setOrigin(0, 0.5);
    const zzz = text(this, size, -size - 20, 'Zzz', 20, '#bfe3ff', true).setVisible(false);
    const parts: Phaser.GameObjects.GameObject[] = [body, eyeL, eyeR, barBg, hpBar, zzz];
    if (e.type.boss) parts.push(text(this, 0, -size - 34, e.type.name, 20, '#ffcf6e', true).setOrigin(0.5));
    if (e.type.armor > 0) parts.push(this.add.circle(0, 0, size + 4, 0xffffff, 0).setStrokeStyle(3, 0xc0c8d8, 0.8));
    const view = this.add.container(e.x, e.y, parts).setDepth(e.type.boss ? 5 : 4);
    this.tweens.add({ targets: body, scaleY: 0.88, duration: 300, yoyo: true, repeat: -1 });
    this.enemyViews.set(e.id, { view, hpBar, zzz, size });
  }

  private syncEnemies(): void {
    if (!this.battle) return;
    const t = this.battle.time;
    for (const e of this.battle.enemies) {
      const v = this.enemyViews.get(e.id);
      if (!v) continue;
      v.view.setPosition(e.x, e.y);
      v.hpBar.setSize(Math.max(0, (e.hp / e.maxHp) * v.size * 2), 6);
      v.zzz.setVisible(t < e.sleepUntil);
      v.view.setAlpha(t < e.slowUntil ? 0.7 : 1);
    }
  }

  private removeEnemyView(id: number): void {
    this.enemyViews.get(id)?.view.destroy();
    this.enemyViews.delete(id);
  }

  private sparks(x: number, y: number, count: number): void {
    for (let i = 0; i < count; i++) {
      const spark = this.add.circle(x, y, 5, i % 2 ? 0xffd35a : 0xb59cff).setDepth(6);
      const angle = (Math.PI * 2 * i) / count;
      const dist = count > 6 ? 70 : 40;
      this.tweens.add({ targets: spark, x: x + Math.cos(angle) * dist, y: y + Math.sin(angle) * dist, alpha: 0, duration: 400, onComplete: () => spark.destroy() });
    }
  }

  private useSpecial(): void {
    if (this.phase !== 'wave' || !this.battle || this.time.now < this.specialReadyAt) return;
    this.battle.heroPos = { x: this.heroView.x, y: this.heroView.y };
    this.battle.specialReadyAt = 0;
    this.handleEvents(this.battle.useSpecial());
    this.specialReadyAt = this.time.now + specialCooldown(this.hero, this.run.mods);
    this.syncEnemies();
  }

  private updateSpecialButton(): void {
    const total = specialCooldown(this.hero, this.run.mods);
    const left = Math.max(0, this.specialReadyAt - this.time.now);
    const ready = left === 0;
    this.specialBtn.setEnabled(ready);
    this.specialBtn.setLabel(ready ? `${this.hero.special.name}!` : `${this.hero.special.name} (${Math.ceil(left / 1000)})`);
    this.specialFill.setSize(420 * (1 - Math.min(1, left / total)), 110);
  }

  private finishWave(): void {
    this.battle = null;
    const { reward, healed, income } = this.run.endWave();
    if (this.run.won) return this.gameOver(true);
    let msg = `Welle geschafft! +${reward + income} Glut`;
    if (healed > 0) msg += ` · Feuer +${healed}`;
    this.enterCamp();
    this.setHint(msg);
  }

  private gameOver(won: boolean): void {
    this.phase = 'over';
    this.enemyViews.forEach((v) => v.view.destroy());
    this.enemyViews.clear();
    this.battle = null;
    this.campPanel.setVisible(false);
    this.wavePanel.setVisible(false);
    this.setHint('');
    const { width, height } = this.scale;
    this.add.rectangle(width / 2, height / 2, width, height, 0x0b0e1c, 0.78).setDepth(50).setInteractive();
    text(this, width / 2, height / 2 - 140, won ? 'Die Nacht ist vorbei!' : 'Das Feuer ist aus …', 50, won ? '#ffcf6e' : '#c9d2f5', true).setOrigin(0.5).setDepth(51);
    text(this, width / 2, height / 2 - 60, won ? `Dein Lager hat alle ${TOTAL_WAVES} Wellen überstanden.` : `Du hast ${this.run.wave} von ${TOTAL_WAVES} Wellen geschafft.`, 28, '#ffffff').setOrigin(0.5).setDepth(51);
    button(this, width / 2, height / 2 + 60, 320, 90, 'Nochmal', 0xe0763a, () => this.scene.start('Menu'), 34).container.setDepth(51);
  }

  // ---------- Anzeige ----------

  private refreshHud(): void {
    const waveNo = this.phase === 'wave' ? this.run.wave + 1 : this.run.wave;
    this.hudWave.setText(`Welle ${waveNo}/${TOTAL_WAVES}`);
    this.hudFire.setText(`Feuer ${this.run.fire}/${this.run.fireMax}`);
    const glut = `${this.run.glut}`;
    if (this.hudGlut.text !== glut) {
      this.hudGlut.setText(glut);
      this.tweens.add({ targets: this.glutBox, scale: 1.12, duration: 90, yoyo: true });
    }
    const counts = this.run.familyCounts();
    this.hudTraits.setText(
      TRAITS.map((t) => {
        const active = traitBonus(t, counts) > 0;
        const next = nextTier(t, counts);
        const goal = next ? next.count : t.tiers[t.tiers.length - 1].count;
        return `${active ? '★' : '·'} ${FAMILY_NAMES[t.family]} ${counts[t.family]}/${goal}`;
      }).join('   '),
    );
    this.backpackViews.forEach((c, i) => {
      c.removeAll(true);
      const owned = this.run.items[i];
      if (!owned) {
        c.add(this.add.rectangle(0, 0, 32, 32, 0x232a4a).setStrokeStyle(2, 0x3a4470));
        return;
      }
      const sq = this.add.rectangle(0, 0, 32, 32, RARITY_COLORS[owned.rarity]).setStrokeStyle(2, 0xffffff);
      c.add([sq, text(this, 0, 0, itemById(owned.itemId).letter, 18, '#1d2440', true).setOrigin(0.5)]);
      sq.setInteractive({ useHandCursor: true }).on('pointerdown', () => this.setHint(`${itemById(owned.itemId).name} (${RARITY_NAMES[owned.rarity]}): ${itemText(owned)}`));
    });
  }

  private setHint(value: string): void {
    this.hint.setText(value);
    this.hint.setY(FIELD_BOTTOM - 20 - this.hint.height / 2);
  }

  private floatText(x: number, y: number, value: string, color: string): void {
    const t = this.add.text(x, y, value, { fontFamily: FONT, fontSize: '24px', color, fontStyle: 'bold' }).setOrigin(0.5).setDepth(16);
    t.setX(Phaser.Math.Clamp(x, t.width / 2 + 10, 710 - t.width / 2));
    this.tweens.add({ targets: t, y: y - 40, alpha: 0, duration: 900, onComplete: () => t.destroy() });
  }
}
