import Phaser from 'phaser';
import { FAMILY_COLORS, ROLES, ROLE_COLORS, TIER_COLORS, allyById, allyName, allyText, familyName, roleLetter, roleName, roleRule, tierOdds, type Role } from '../game/allies';
import { Battle, TURRET, type CombatEvent, type EnemyState } from '../game/combat';
import { heroById, heroText, perkName, perkText, type Hero } from '../game/heroes';
import { t } from '../game/i18n';
import { weaponLines, weaponName, weaponType, SELL_WEAPON_GLUT, type OwnedWeapon } from '../game/weapons';
import type { Family } from '../game/allies';
import {
  BACKPACK_SIZE,
  RARITY_COLORS,
  SELL_ITEM_GLUT,
  chestName,
  itemById,
  itemName,
  itemText,
  rarityName,
  type ChestKind,
  type OwnedItem,
} from '../game/items';
import { FIELD, FIRE, FOREST_EDGE, type Point } from '../game/map';
import { BENCH_SIZE, MAX_LEVEL, Run, SKIP_CHEST_GLUT, type Loot, type Unit } from '../game/run';
import { LEVEL_RANGE, allyStats, auraRadius, specialCooldown, type UnitLevel } from '../game/stats';
import { TRAITS, nextRoleTier, nextTier, roleBonus, roleChipText, roleDescription, roleEffectText, traitBonus, traitChipText, traitDescription, traitEffectText, type TraitCounts } from '../game/traits';
import { NIGHT_ENEMY_HP, NIGHT_WAVES, bossFor } from '../game/waves';
import { ENEMIES, enemyName, enemyText, type EnemyId } from '../game/enemies';
import {
  applyRunResult,
  availableAllies,
  interestUnlocked,
  loadMeta,
  lockUnlocked,
  longNightUnlocked,
  markSeen,
  metaModifiers,
  storeWeapon,
  takeWeapon,
  nightFor,
  saveMeta,
  type MetaState,
  type RunResultSummary,
} from '../game/meta';
import { browserStore } from './storage';
import { music } from '../audio/music';
import { FONT, button, flame, muteButton, roundRect, text, type Button, type RoundRect } from './ui';
import { FIRE_SPRITE, TREE_SPRITE, allySprite, enemyScale, enemySprite, heroSprite, pixelSprite, preloadSprites } from './sprites';

// Die eigentliche Spielszene.
// Zwei Phasen wechseln sich ab:
//  - Lager: Verbündete kaufen (sie landen auf der Bank), von der Bank frei auf die Wiese ziehen,
//           umstellen, verkaufen, EXP kaufen, Kisten öffnen, den Helden hinstellen.
//  - Welle: 30 Sekunden lang kommen Gegner als Masse aus dem Wald und wollen das Feuer
//           auspusten. Verbündete und die Funkenschleuder am Feuer greifen automatisch an,
//           du bewegst den Helden (Aura!) und setzt seine Fähigkeit ein.
// Grundregel für die Bedienung: Alles lässt sich abbrechen, nichts kann einen festhalten.

const FIELD_TOP = FIELD.top; // darüber: Anzeige (Welle, Feuer, Level, Familien)
const FIELD_BOTTOM = FIELD.bottom; // darunter: Bank und Laden
const BENCH_Y = 1035;
const BENCH_W = 104;
const BENCH_H = 92;
const benchX = (i: number) => 60 + i * 120;
const SHOP_TOP = 1090;
const DRAG_THRESHOLD = 14;
const GHOST_LIFT = 30; // die gezogene Figur schwebt etwas über dem Finger, damit man sie sieht
const CARD_W = 150;
const CARD_H = 172;
const CARD_Y = 1185;
const cardX = (i: number) => 85 + i * 160;
const CHIP_SLOTS = 4; // so viele Familien/Rollen passen oben nebeneinander
const CHIP_STEP = 176;
const LOCK_DX = CARD_W / 2 - 20; // Schloss-Knopf oben rechts auf der Karte
const LOCK_DY = -CARD_H / 2 + 20;
const ICE = 0x7fd4ff; // Farbe für gesperrte Karten
const SIDE_X = 600;
const SIDE_W = 220;
const UNIT_HIT = 40;
const GREEN = 0x2f9e5a;
/** Ab so wenigen Kopien im Beutel zeigt die Karte „Nur noch n“. */
const POOL_LOW = 3;
const SPECIAL_X = 260;
const SPECIAL_W = 440;
const SPEED_KEY = 'lagerfeuer-helden-tempo';

/** Tempo ×1 oder ×2, im Browser gemerkt (ohne Speicher einfach ×1). */
function loadSpeed(): number {
  try {
    return window.localStorage.getItem(SPEED_KEY) === '2' ? 2 : 1;
  } catch {
    return 1;
  }
}

function saveSpeed(speed: number): void {
  try {
    window.localStorage.setItem(SPEED_KEY, String(speed));
  } catch {
    // ohne Speicher gilt das Tempo nur bis zum Neuladen
  }
}
/** So viele Runden lang zeigt der Pfeil die ersten Schritte. */
const COACH_RUNS = 2;

interface EnemyView {
  view: Phaser.GameObjects.Container;
  body: Phaser.GameObjects.Arc | Phaser.GameObjects.Image;
  hpBar: Phaser.GameObjects.Rectangle;
  zzz: Phaser.GameObjects.Text;
  size: number;
}

interface AllyView {
  view: Phaser.GameObjects.Container;
  body: Phaser.GameObjects.Container; // die Figur selbst (wippt, springt beim Angriff)
  buffRing: Phaser.GameObjects.Arc;
}

type Phase = 'camp' | 'wave' | 'chest' | 'over';

type Drag =
  | { kind: 'card'; index: number; start: Point; moved: boolean }
  | { kind: 'unit'; uid: number; start: Point; moved: boolean }
  | { kind: 'hero'; start: Point; moved: boolean };

export class BattleScene extends Phaser.Scene {
  private hero!: Hero;
  private run!: Run;
  private meta!: MetaState;
  private phase: Phase = 'camp';

  private heroView!: Phaser.GameObjects.Container;
  private heroBody!: Phaser.GameObjects.Container; // Figur im heroView (wippt, kippt beim Laufen)
  private heroSpriteImg: Phaser.GameObjects.Image | null = null;
  private timerBar!: RoundRect;
  private timerText!: Phaser.GameObjects.Text;
  private timerBox!: Phaser.GameObjects.Container;
  private auraRing!: Phaser.GameObjects.Arc;
  private heroTarget = new Phaser.Math.Vector2();
  private battle: Battle | null = null;
  private specialReadyAt = 0;
  /** Spielzeit in ms: läuft nur in der Welle, mit Tempo ×2 doppelt so schnell, steht bei „Neu!“-Karten. */
  private clock = 0;
  private ignoreTapsUntil = 0;
  private speed = 1;
  private speedBtn!: Button;

  private allyViews = new Map<number, AllyView>();
  private benchViews: Phaser.GameObjects.Container[] = [];
  private benchSlots: RoundRect[] = [];
  private enemyViews = new Map<number, EnemyView>();

  private drag: Drag | null = null;
  /**
   * Steuern in der Welle: Der Finger muss nicht auf dem Helden liegen. Man wischt irgendwo
   * auf der Wiese, und der Held bewegt sich genau so weit in dieselbe Richtung (wie ein
   * unsichtbarer Joystick). So verdeckt der Finger den Helden nicht und es gibt keine Verzögerung.
   */
  private steer: { start: Point; hero: Point; moved: boolean } | null = null;
  private ghost: Phaser.GameObjects.Container | null = null;
  private ghostRing: Phaser.GameObjects.Arc | null = null;
  private selected: number | null = null; // uid der ausgewählten Einheit (Tippen statt Ziehen)

  private hudWave!: Phaser.GameObjects.Text;
  private hudFire!: Phaser.GameObjects.Text;
  private hudGlut!: Phaser.GameObjects.Text;
  private glutBox!: Phaser.GameObjects.Container;
  private hudLevel!: Phaser.GameObjects.Text;
  private hudTeam!: Phaser.GameObjects.Text;
  private expFill!: RoundRect;
  private expText!: Phaser.GameObjects.Text;
  /** Felder oben: Familien und Rollen, die gerade auf der Wiese sind (höchstens CHIP_SLOTS). */
  private traitViews: { title: Phaser.GameObjects.Text; effect: Phaser.GameObjects.Text; bg: RoundRect; key: Family | Role | null }[] = [];
  private backpackViews: Phaser.GameObjects.Container[] = [];
  private weaponSlot!: Phaser.GameObjects.Container;
  private hint!: Phaser.GameObjects.Text;
  private coachArrow!: Phaser.GameObjects.Text; // hüpfender Pfeil, der Neulingen den nächsten Schritt zeigt
  private familiesEmpty!: Phaser.GameObjects.Text;
  private infoPanel!: Phaser.GameObjects.Container; // Info-Karte der angetippten Einheit
  private activeFamilies = new Set<Family | Role>(); // Familien mit Bonus (für die kleine Feier beim Einschalten)
  private fireBar!: RoundRect;
  private fireBarBg!: RoundRect;
  private hurtEdge!: Phaser.GameObjects.Graphics; // roter Rand, wenn das Feuer getroffen wird
  private fireFlames: (Phaser.GameObjects.Arc | Phaser.GameObjects.Image)[] = [];

  private campPanel!: Phaser.GameObjects.Container;
  private sellZone!: Phaser.GameObjects.Container;
  private sellText!: Phaser.GameObjects.Text;
  private cards: Phaser.GameObjects.Container[] = [];
  private rerollBtn!: Button;
  private rerollPulse: Phaser.Tweens.Tween | null = null;
  private freeBadge!: Phaser.GameObjects.Container;
  private startBtn!: Button;
  private wavePanel!: Phaser.GameObjects.Container;
  private specialBtn!: Button;
  private specialFill!: RoundRect;
  private modal: Phaser.GameObjects.Container | null = null;

  constructor() {
    super('Battle');
  }

  init(data: { heroId?: string }): void {
    this.hero = heroById(data.heroId ?? 'waldlaeuferin');
    // Rundenübergreifender Fortschritt: Heldenstufe, Talente und Werkstatt machen den Start stärker.
    this.meta = loadMeta(browserStore());
    // Was diese Runde gilt, hängt vom Fortschritt ab: Nachtlänge, Zinsen (ab Runde 3), freigeschaltete Verbündete.
    this.run = new Run(this.hero.id, Math.random, {
      base: metaModifiers(this.meta, this.hero.id),
      totalWaves: NIGHT_WAVES[nightFor(this.meta)],
      enemyHp: NIGHT_ENEMY_HP[nightFor(this.meta)],
      interest: interestUnlocked(this.meta),
      available: availableAllies(this.meta),
    });
    this.phase = 'camp';
    this.battle = null;
    this.enemyViews = new Map();
    this.allyViews = new Map();
    this.benchViews = [];
    this.benchSlots = [];
    this.cards = [];
    this.traitViews = [];
    this.backpackViews = [];
    this.fireFlames = [];
    this.drag = null;
    this.ghost = null;
    this.ghostRing = null;
    this.selected = null;
    this.specialReadyAt = 0;
    this.clock = 0;
    this.speed = loadSpeed();
    this.activeFamilies = new Set();
    this.modal = null;
    this.rerollPulse = null;
  }

  preload(): void {
    preloadSprites(this);
  }

  create(): void {
    this.drawMap();
    this.createHero();
    this.createHud();
    this.createBench();
    this.createCampPanel();
    this.createWavePanel();
    this.createInfoPanel();
    this.createFireBar();

    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => this.onDown(p));
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => this.onMove(p));
    this.input.on('pointerup', (p: Phaser.Input.Pointer) => this.onUp(p));
    this.input.on('pointerupoutside', (p: Phaser.Input.Pointer) => this.onUp(p));

    this.enterCamp();
    // Waffe aus der Waffenkammer mitnehmen (nur am Anfang einer Runde, nur wenn dort etwas liegt),
    // danach ggf. eine „Neu!“-Karte für eine Spielregel, die es ab dieser Runde gibt.
    if (this.meta.armory.length > 0) this.showArmoryPick(() => this.startOfRunCards());
    else this.startOfRunCards();
  }

  private startOfRunCards(): void {
    const cards = [...(lockUnlocked(this.meta) ? this.newRuleCard('lock') : []), ...(interestUnlocked(this.meta) ? this.newRuleCard('interest') : [])];
    if (cards.length > 0) this.showNewCards(cards);
  }

  // ---------- Aufbau ----------

  private drawMap(): void {
    const { width, height } = this.scale;
    this.add.rectangle(width / 2, height / 2, width, height, 0x1d2440);
    this.add.rectangle(width / 2, (FIELD_TOP + FIELD_BOTTOM) / 2, width, FIELD_BOTTOM - FIELD_TOP, 0x2e4a3c);
    // Etwas Licht vom Feuer auf der Wiese
    for (let i = 0; i < 4; i++) this.add.circle(FIRE.x, FIRE.y, 380 - i * 80, 0x5a7a4a, 0.08);

    // Grashalme, damit die Wiese lebendig wirkt
    const grass = this.add.graphics();
    grass.lineStyle(3, 0x3d6150, 1);
    for (let i = 0; i < 90; i++) {
      const x = Phaser.Math.Between(20, width - 20);
      const y = Phaser.Math.Between(FOREST_EDGE, FIELD_BOTTOM - 10);
      grass.lineBetween(x, y, x - 3, y - 8);
      grass.lineBetween(x + 4, y, x + 6, y - 9);
    }

    for (let i = 0; i < 18; i++) {
      const bug = this.add.circle(Phaser.Math.Between(20, width - 20), Phaser.Math.Between(FIELD_TOP + 20, FIELD_BOTTOM - 20), 3, 0xf6f3a0, 0.6);
      this.tweens.add({ targets: bug, x: bug.x + Phaser.Math.Between(-40, 40), y: bug.y + Phaser.Math.Between(-40, 40), alpha: 0.1, duration: Phaser.Math.Between(1500, 3000), yoyo: true, repeat: -1 });
    }

    // Waldrand oben: Von hier kommen die Gegner. Dunkle Bäume und Nebel, der sich bewegt.
    this.add.rectangle(width / 2, (FIELD_TOP + FOREST_EDGE) / 2, width, FOREST_EDGE - FIELD_TOP, 0x1a2a2a, 0.75);
    for (let x = 10; x < width; x += 46) {
      const y = FIELD_TOP + 52 + ((x * 37) % 24);
      const tree = pixelSprite(this, TREE_SPRITE, x, y, 4, 20);
      if (tree) tree.setTint(0x6a7a9a);
      else this.add.triangle(x, y, 0, 40, 20, 0, 40, 40, 0x1e3a32);
    }
    for (let i = 0; i < 5; i++) {
      const fog = this.add.ellipse(i * 170, FOREST_EDGE - 10, 260, 50, 0x9fb4d8, 0.12);
      this.tweens.add({ targets: fog, x: fog.x + 80, alpha: 0.04, duration: 3000 + i * 500, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
    }
    text(this, width / 2, FOREST_EDGE - 14, t('hud.forest'), 16, '#7f8fb8').setOrigin(0.5).setAlpha(0.8);

    // Hindernisse (Steine): Gegner laufen außen herum.
    for (const o of this.run.layout.obstacles) {
      this.add.ellipse(o.x, o.y + o.r * 0.55, o.r * 2.1, o.r * 0.7, 0x0b0e1c, 0.3);
      this.add.circle(o.x, o.y, o.r, 0x7d8597).setStrokeStyle(4, 0x3a3f50);
      this.add.circle(o.x - o.r * 0.3, o.y - o.r * 0.35, o.r * 0.35, 0xa4acbd);
      this.add.circle(o.x + o.r * 0.35, o.y + o.r * 0.2, o.r * 0.18, 0x5f6678);
    }

    // Das Lagerfeuer ist jetzt ein kleiner Posten: Steinring und Funkenschleuder.
    this.add.circle(FIRE.x, FIRE.y, TURRET.range, 0xffa040, 0.04).setStrokeStyle(2, 0xffa040, 0.15);
    this.add.circle(FIRE.x, FIRE.y, 70, 0xffa040, 0.12);
    for (let i = 0; i < 10; i++) {
      const a = (Math.PI * 2 * i) / 10;
      this.add.ellipse(FIRE.x + Math.cos(a) * 52, FIRE.y + 10 + Math.sin(a) * 26, 22, 16, 0x8a8f9e).setStrokeStyle(3, 0x3a3f50);
    }
    this.embers();
    // Pixel-Lagerfeuer (Bild). Fehlt das Bild, wird das alte Feuer aus Kreisen gezeichnet.
    const fireImg = pixelSprite(this, FIRE_SPRITE, FIRE.x, FIRE.y, 6, 48);
    if (fireImg) {
      this.add.circle(FIRE.x, FIRE.y, 120, 0xffa040, 0.06);
      this.tweens.add({ targets: fireImg, scaleY: 6.5, scaleX: 5.8, duration: 320, yoyo: true, repeat: -1, ease: 'Stepped', easeParams: [3] });
      this.fireFlames.push(fireImg);
      return;
    }
    this.add.rectangle(FIRE.x, FIRE.y + 22, 90, 18, 0x5a3a22).setAngle(18);
    this.add.rectangle(FIRE.x, FIRE.y + 22, 90, 18, 0x6b4428).setAngle(-18);
    [0xe8553d, 0xf59a2c, 0xffd35a].forEach((c, i) => {
      const f = this.add.circle(FIRE.x, FIRE.y - i * 10, 34 - i * 9, c);
      this.tweens.add({ targets: f, scaleY: 1.25, scaleX: 0.9, duration: 260 + i * 90, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
      this.fireFlames.push(f);
    });
  }

  /** Funken steigen ständig aus dem Feuer auf. */
  private embers(): void {
    this.time.addEvent({
      delay: 180,
      loop: true,
      callback: () => {
        const e = this.add.circle(FIRE.x + Phaser.Math.Between(-18, 18), FIRE.y - 20, Phaser.Math.Between(2, 4), Phaser.Math.RND.pick([0xffd35a, 0xff9a3c, 0xfff2a0])).setDepth(2);
        this.tweens.add({
          targets: e,
          x: e.x + Phaser.Math.Between(-30, 30),
          y: e.y - Phaser.Math.Between(60, 130),
          alpha: 0,
          duration: Phaser.Math.Between(700, 1300),
          onComplete: () => e.destroy(),
        });
      },
    });
  }

  private createHero(): void {
    const start = { x: FIRE.x, y: FIRE.y - 140 };
    const radius = auraRadius(this.hero, this.run.mods);
    this.auraRing = this.add.circle(start.x, start.y, radius, this.hero.color, 0.08).setStrokeStyle(3, this.hero.color, 0.6);
    // Pixel-Figur des Helden; darunter ein Sockel in der Heldenfarbe.
    const base = this.add.ellipse(0, 26, 56, 18, this.hero.color, 0.9).setStrokeStyle(3, 0xffffff);
    const sprite = pixelSprite(this, heroSprite(this.hero.id), 0, 0, 4, 32);
    this.heroSpriteImg = sprite;
    const parts: Phaser.GameObjects.GameObject[] = sprite
      ? [sprite]
      : [this.add.circle(0, 0, 30, this.hero.color).setStrokeStyle(5, 0xffffff), text(this, 0, 0, heroText(this.hero, 'name')[0], 30, '#1d2440', true).setOrigin(0.5)];
    this.heroBody = this.add.container(0, 0, parts);
    this.heroView = this.add.container(start.x, start.y, [base, this.heroBody]).setDepth(5);
    this.heroTarget.set(start.x, start.y);
    this.tweens.add({ targets: this.auraRing, alpha: 0.6, duration: 900, yoyo: true, repeat: -1 });
    // Atmen: die Figur wippt leicht auf und ab
    this.tweens.add({ targets: this.heroBody, scaleY: 1.06, y: -2, duration: 650, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
  }

  private createHud(): void {
    this.add.rectangle(360, FIELD_TOP / 2, 720, FIELD_TOP, 0x151a30).setDepth(9);
    // Zeile 1: Welle, Feuer, Glut
    this.hudWave = text(this, 20, 12, '', 30, '#ffffff', true).setDepth(10);
    this.hudFire = text(this, 250, 16, '', 26, '#ffb08a', true).setDepth(10);
    muteButton(this, 500, 36).setDepth(10);
    const bg = roundRect(this, 0, 0, 170, 64, 0x3a2414, 1, 22).setStroke(4, 0xffa040);
    this.hudGlut = text(this, -15, 0, '0', 38, '#ffcf6e', true).setOrigin(0, 0.5);
    this.glutBox = this.add.container(625, 40, [bg, flame(this, -45, 0, 1.1), this.hudGlut]).setDepth(10);

    // Zeile 2: Level, EXP-Balken, Teamgröße
    this.hudLevel = text(this, 20, 62, '', 24, '#9dffb0', true).setDepth(10);
    // Antippen: zeigt, wie selten die Karten im Laden auf diesem Level sind
    this.hudLevel.setInteractive({ useHandCursor: true }).on('pointerdown', () => {
      const [a, b, c] = tierOdds(this.run.level);
      this.setHint(t('hud.odds', { level: this.run.level, a, b, c }));
    });
    roundRect(this, 130, 75, 170, 22, 0x232a4a, 1, 11).setBoxOrigin(0, 0.5).setStroke(2, 0x9dffb0).setDepth(10);
    this.expFill = roundRect(this, 131, 75, 0, 18, GREEN, 1, 9).setBoxOrigin(0, 0.5).setDepth(10);
    this.expText = text(this, 215, 75, '', 16, '#ffffff', true).setOrigin(0.5).setDepth(11);
    this.hudTeam = text(this, 312, 62, '', 24, '#ffffff', true).setDepth(10);

    // Waffe des Helden (antippen = Werte ansehen)
    this.weaponSlot = this.add.container(440, 36).setDepth(10);

    // Rucksack: 6 Plätze für Gegenstände, rechts
    for (let i = 0; i < BACKPACK_SIZE; i++) {
      this.backpackViews.push(this.add.container(470 + i * 40, 92).setDepth(10));
    }

    // Zeile 3: Familien und Rollen auf der Wiese und was sie bewirken (antippen = Erklärung)
    for (let i = 0; i < CHIP_SLOTS; i++) {
      const x = 12 + i * CHIP_STEP;
      const chip = roundRect(this, x, 129, CHIP_STEP - 6, 38, 0x232a4a, 1, 12).setBoxOrigin(0, 0.5).setDepth(10);
      const title = text(this, x + 8, 112, '', 15, '#ffffff', true).setDepth(11);
      const effect = text(this, x + 8, 129, '', 14, '#c9d2f5').setDepth(11);
      const view = { title, effect, bg: chip, key: null as Family | Role | null };
      chip.makeInteractive().on('pointerdown', () => view.key && this.setHint(this.traitHint(view.key)));
      this.traitViews.push(view);
    }
    // Solange noch keine Familie auf der Wiese steht, nur ein kurzer Hinweis statt drei leerer Felder
    this.familiesEmpty = text(this, 20, 129, t('hud.familiesEmpty'), 16, '#8e98c8').setOrigin(0, 0.5).setDepth(10);

    // Wellen-Uhr: zeigt, wie lange die Welle noch dauert
    const timerBg = roundRect(this, 0, 0, 420, 30, 0x151a30, 0.85, 15).setStroke(3, 0xffcf6e);
    this.timerBar = roundRect(this, -208, 0, 416, 24, 0xffa040, 1, 12).setBoxOrigin(0, 0.5);
    this.timerText = text(this, 0, 0, '', 20, '#ffffff', true).setOrigin(0.5).setShadow(0, 1, '#000000', 3, false, true);
    this.timerBox = this.add.container(360, FIELD_TOP + 22, [timerBg, this.timerBar, this.timerText]).setDepth(12).setVisible(false);

    this.hint = text(this, 360, FIELD_BOTTOM - 36, '', 26, '#fff6d5', true).setOrigin(0.5).setDepth(12).setWordWrapWidth(660);
    this.hint.setShadow(0, 2, '#000000', 4, false, true);

    // Pfeil für die ersten Schritte (nur in den ersten Runden, siehe coachStep)
    this.coachArrow = text(this, 0, 0, '▼', 48, '#ffcf6e', true).setOrigin(0.5, 1).setDepth(36).setVisible(false);
    this.coachArrow.setShadow(0, 3, '#000000', 4, false, true);
    this.tweens.add({ targets: this.coachArrow, scale: 1.25, duration: 450, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
  }

  private createBench(): void {
    this.add.rectangle(360, (FIELD_BOTTOM + SHOP_TOP) / 2, 720, SHOP_TOP - FIELD_BOTTOM, 0x232a3f).setDepth(1);
    for (let i = 0; i < BENCH_SIZE; i++) {
      this.benchSlots.push(roundRect(this, benchX(i), BENCH_Y, BENCH_W, BENCH_H, 0x2c3560, 0.6, 18).setStroke(3, 0x4a5590).setDepth(1));
    }
    for (let i = 0; i < BENCH_SIZE; i++) text(this, benchX(i), BENCH_Y, t('hud.bench'), 16, '#4a5590', true).setOrigin(0.5).setDepth(1);
  }

  private createCampPanel(): void {
    this.campPanel = this.add.container(0, 0).setDepth(8);
    this.campPanel.add(this.add.rectangle(360, (SHOP_TOP + 1280) / 2, 720, 1280 - SHOP_TOP, 0x151a30));
    // Nur zwei Knöpfe neben dem Laden: Neu würfeln und Los. (EXP kann man nicht kaufen, das Level steigt von selbst.)
    this.rerollBtn = button(this, SIDE_X, 1140, SIDE_W, 76, '', 0x5b6aa8, () => this.onReroll(), 22);
    this.startBtn = button(this, SIDE_X, 1232, SIDE_W, 80, t('shop.go'), 0xe0763a, () => this.startWave(), 34);
    // Gut sichtbares „GRATIS“-Schild am Würfel-Knopf
    const badgeBg = roundRect(this, 0, 0, 92, 30, 0xffcf6e, 1, 15).setStroke(3, 0xffffff);
    const badgeText = text(this, 0, 0, t('shop.free'), 18, '#1d2440', true).setOrigin(0.5);
    this.freeBadge = this.add.container(SIDE_X + 70, 1094, [badgeBg, badgeText]).setAngle(8);
    this.campPanel.add([this.rerollBtn.container, this.startBtn.container, this.freeBadge]);

    // Verkaufen-Feld erscheint über dem Laden, wenn man eine Einheit zieht
    const zoneBg = this.add.rectangle(360, (SHOP_TOP + 1280) / 2, 720, 1280 - SHOP_TOP, 0x5a2a2a, 0.95).setStrokeStyle(4, 0xff8a8a);
    this.sellText = text(this, 360, (SHOP_TOP + 1280) / 2, '', 30, '#ffffff', true).setOrigin(0.5);
    this.sellZone = this.add.container(0, 0, [zoneBg, this.sellText]).setDepth(20).setVisible(false);
  }

  private createWavePanel(): void {
    this.wavePanel = this.add.container(0, 0).setDepth(8);
    this.wavePanel.add(this.add.rectangle(360, (SHOP_TOP + 1280) / 2, 720, 1280 - SHOP_TOP, 0x151a30));
    this.specialFill = roundRect(this, SPECIAL_X - SPECIAL_W / 2, 1185, SPECIAL_W, 110, 0xffffff, 0.25, 26).setBoxOrigin(0, 0.5);
    this.specialBtn = button(this, SPECIAL_X, 1185, SPECIAL_W, 110, heroText(this.hero, 'special'), this.hero.color, () => this.useSpecial(), 34);
    // Tempo-Knopf: ×1 / ×2, merkt sich die Wahl
    this.speedBtn = button(this, 600, 1185, 170, 110, '', 0x5b6aa8, () => this.toggleSpeed(), 34);
    this.wavePanel.add([this.specialBtn.container, this.specialFill, this.speedBtn.container]);
    this.refreshSpeed();
  }

  /** Info-Karte: erscheint unten auf der Wiese, wenn man eine Einheit antippt. */
  private createInfoPanel(): void {
    this.infoPanel = this.add.container(360, FIELD_BOTTOM - 92).setDepth(13).setVisible(false);
  }

  private refreshInfo(): void {
    this.infoPanel.removeAll(true);
    const unit = this.selected === null || this.phase !== 'camp' ? undefined : this.run.findUnit(this.selected);
    this.infoPanel.setVisible(!!unit);
    if (!unit) return;
    const ally = allyById(unit.allyId);
    const stats = allyStats(ally, unit.level, this.run.familyCounts(), this.hero, false, this.run.mods);
    this.infoPanel.add(roundRect(this, 0, 0, 690, 168, 0x151a30, 0.94, 22).setStroke(4, FAMILY_COLORS[ally.family]));
    this.infoPanel.add(this.allyToken(unit.allyId, unit.level, false).setPosition(-290, 8).setScale(1.1));
    this.infoPanel.add(text(this, -225, -70, `${allyName(ally.id)} ${'★'.repeat(unit.level)}`, 26, '#ffffff', true));
    this.infoPanel.add(text(this, 330, -68, `${familyName(ally.family)} · ${roleName(ally.role)}`, 20, '#c9d2f5', true).setOrigin(1, 0));
    const line = ally.damage > 0
      ? t('info.stats', { d: stats.damage, r: stats.range, s: (1000 / stats.cooldownMs).toFixed(1) })
      : t('info.support');
    this.infoPanel.add(text(this, -225, -36, line, 19, '#ffe7a8', true));
    this.infoPanel.add(text(this, -225, -8, `${allyText(ally.id)} ${roleRule(ally.role)}`, 18, '#dfe6ff').setWordWrapWidth(550).setAlign('left'));
    const where = this.run.isOnBoard(unit.uid) ? t('hint.tapMove') : t('hint.tapPlace');
    this.infoPanel.add(text(this, -225, 26, `${where}\n${t('info.sell', { n: this.run.sellValue(unit.uid) })}`, 16, '#8e98c8').setAlign('left').setLineSpacing(4));
  }

  /** Feuer-Leben als Balken direkt am Feuer (oben steht es zusätzlich als Zahl). */
  private createFireBar(): void {
    this.fireBarBg = roundRect(this, FIRE.x, FIRE.y + 62, 124, 16, 0x151a30, 0.85, 8).setStroke(2, 0xffffff, 0.8).setDepth(6);
    this.fireBar = roundRect(this, FIRE.x - 60, FIRE.y + 62, 120, 12, 0xffa040, 1, 6).setBoxOrigin(0, 0.5).setDepth(6);
    this.hurtEdge = this.add.graphics().setDepth(45).setAlpha(0);
    this.hurtEdge.lineStyle(36, 0xff3a3a, 0.55);
    this.hurtEdge.strokeRect(0, 0, 720, 1280);
  }

  private refreshFireBar(): void {
    const share = Math.max(0, this.run.fire / this.run.fireMax);
    // Den Balken am Feuer gibt es nur in der Welle (im Lager steht das Feuer oben als Zahl).
    const show = this.phase === 'wave';
    this.fireBar.setVisible(show);
    this.fireBarBg.setVisible(show);
    this.fireBar.setBoxSize(120 * share, 12);
    this.fireBar.setFill(share > 0.5 ? 0xffa040 : share > 0.25 ? 0xffd35a : 0xff5a4a);
    // Wenig Feuer = kleinere Flammen
    this.fireFlames.forEach((f) => f.setAlpha(0.45 + 0.55 * share));
  }

  /** Das Feuer wurde getroffen: der Bildschirmrand blinkt rot. */
  private flashHurt(): void {
    this.tweens.killTweensOf(this.hurtEdge);
    this.hurtEdge.setAlpha(1);
    this.tweens.add({ targets: this.hurtEdge, alpha: 0, duration: 450 });
  }

  // ---------- „Neu!“-Karten ----------
  // Etwas Neues (ein Gegner, ein Boss, eine Spielregel) wird beim ersten Mal mit einer kleinen Karte
  // erklärt. Jede Karte kommt nur ein einziges Mal (gemerkt im Fortschritt). Während sie offen ist,
  // steht die Welle still.

  private showNewCards(cards: { title: string; text: string; sprite?: string; color?: number }[], done: () => void = () => {}): void {
    const card = cards[0];
    if (!card) {
      this.closeModal();
      this.refreshAll();
      done();
      return;
    }
    saveMeta(browserStore(), this.meta);
    this.closeModal();
    const m = this.add.container(0, 0).setDepth(42);
    m.add(this.add.rectangle(360, 640, 720, 1280, 0x0b0e1c, 0.75).setInteractive());
    const color = card.color ?? 0xffcf6e;
    m.add(roundRect(this, 360, 620, 600, 520, 0x2c3560, 1, 30).setStroke(6, color));
    const badge = this.add.container(360, 370, [
      roundRect(this, 0, 0, 150, 48, color, 1, 24).setStroke(3, 0xffffff),
      text(this, 0, 0, t('new.badge'), 26, '#1d2440', true).setOrigin(0.5),
    ]).setAngle(-4);
    m.add(badge);
    this.tweens.add({ targets: badge, scale: 1.12, duration: 450, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
    const hasSprite = !!card.sprite && this.textures.exists(card.sprite);
    if (hasSprite) {
      const img = this.add.image(360, 500, card.sprite!).setScale(6);
      m.add(img);
      this.tweens.add({ targets: img, y: 490, duration: 600, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
    }
    // Ohne Bild rutscht der Text nach oben, damit kein leeres Loch bleibt.
    const top = hasSprite ? 590 : 470;
    m.add(text(this, 360, top, card.title, 38, '#ffcf6e', true).setOrigin(0.5));
    m.add(text(this, 360, top + 50, card.text, 25, '#ffffff').setOrigin(0.5, 0).setWordWrapWidth(520));
    m.add(button(this, 360, 820, 300, 80, t('new.ok'), GREEN, () => this.showNewCards(cards.slice(1), done), 30).container);
    m.setAlpha(0);
    this.tweens.add({ targets: m, alpha: 1, duration: 200 });
    this.modal = m;
  }

  /** Karte für eine Spielregel, nur beim ersten Mal. */
  private newRuleCard(key: string): { title: string; text: string }[] {
    return markSeen(this.meta, `sys.${key}`) ? [{ title: t(`new.${key}.title`), text: t(`new.${key}.text`) }] : [];
  }

  /** Karten für Gegnerarten, die man noch nie gesehen hat. */
  private newEnemyCards(types: EnemyId[]): { title: string; text: string; sprite: string; color: number }[] {
    return types
      .filter((id) => markSeen(this.meta, `enemy.${id}`))
      .map((id) => ({ title: enemyName(id), text: enemyText(id), sprite: enemySprite(id), color: ENEMIES[id].boss ? 0xffb627 : 0xb59cff }));
  }

  // ---------- Waffenkammer ----------

  /** Am Anfang der Runde: eine Waffe aus der Kammer mitnehmen (oder ohne Waffe los). */
  private showArmoryPick(done: () => void): void {
    const m = this.openModal(t('armory.title'), t('armory.pick'));
    this.meta.armory.forEach((w, i) => {
      m.add(this.lootCard(this.weaponLook(w), 360, 450 + i * 175, 660, 160, () => {
        const taken = takeWeapon(this.meta, i);
        saveMeta(browserStore(), this.meta);
        if (taken) this.run.weapon = taken;
        this.closeModal();
        this.afterItemChange();
        done();
      }));
    });
    m.add(button(this, 360, 990, 360, 80, t('armory.none'), 0x5b6aa8, () => {
      this.closeModal();
      this.refreshAll();
      done();
    }, 26).container);
  }

  private weaponLook(w: OwnedWeapon): { letter: string; name: string; rarity: OwnedWeapon['rarity']; desc: string } {
    const [base, ...bonuses] = weaponLines(w);
    return { letter: weaponType(w.typeId).letter, name: weaponName(w), rarity: w.rarity, desc: `${base}\n${bonuses.join(' · ')}` };
  }

  /** Nach der Runde: die Waffe dieser Runde in der Kammer aufheben. */
  private armoryButton(y: number): void {
    const w = this.run.weapon;
    if (!w) return;
    const btn = button(this, 360, y, 600, 70, t('armory.store', { name: weaponName(w) }), 0x5b6aa8, () => {
      if (this.meta.armory.length < 3) {
        storeWeapon(this.meta, w);
        saveMeta(browserStore(), this.meta);
        btn.setLabel(t('armory.stored'));
        btn.setEnabled(false);
        return;
      }
      // Kammer voll: eine Waffe zum Austauschen wählen
      const m = this.openModal(t('armory.title'), t('armory.full'));
      m.setDepth(60);
      this.meta.armory.forEach((old, i) => {
        m.add(this.lootCard(this.weaponLook(old), 360, 450 + i * 175, 660, 160, () => {
          storeWeapon(this.meta, w, i);
          saveMeta(browserStore(), this.meta);
          btn.setLabel(t('armory.stored'));
          btn.setEnabled(false);
          this.closeModal();
        }));
      });
      m.add(button(this, 360, 990, 300, 80, t('common.back'), 0x5b6aa8, () => this.closeModal(), 28).container);
    }, 22);
    btn.container.setDepth(51);
  }

  // ---------- Wo ist was? ----------

  /** Hält einen Punkt auf der Wiese (für die Helden-Steuerung). */
  private clampToField(p: Point): Point {
    return {
      x: Phaser.Math.Clamp(p.x, FIELD.left + 20, FIELD.right - 20),
      y: Phaser.Math.Clamp(p.y, FIELD_TOP + 20, FIELD_BOTTOM - 20),
    };
  }

  private inField(p: Point): boolean {
    return p.y > FIELD_TOP && p.y < FIELD_BOTTOM;
  }

  private inShop(p: Point): boolean {
    return p.y >= SHOP_TOP;
  }

  private benchAt(p: Point): number | null {
    for (let i = 0; i < BENCH_SIZE; i++) {
      if (Math.abs(p.x - benchX(i)) <= BENCH_W / 2 + 6 && Math.abs(p.y - BENCH_Y) <= BENCH_H / 2 + 6) return i;
    }
    return null;
  }

  private boardUnitAt(p: Point): number | null {
    let best: number | null = null;
    let bestD = UNIT_HIT;
    for (const u of this.run.board) {
      const d = Math.hypot(u.x - p.x, u.y - p.y);
      if (d < bestD) {
        bestD = d;
        best = u.uid;
      }
    }
    return best;
  }

  /** Schloss oben rechts auf einer Karte (etwas größer zum Antippen als gezeichnet). */
  private lockAt(p: Point): number | null {
    if (!lockUnlocked(this.meta)) return null; // das Schloss gibt es erst ab der zweiten Runde
    for (let i = 0; i < this.cards.length; i++) {
      if (!this.run.shop[i]) continue;
      const lx = cardX(i) + LOCK_DX;
      const ly = CARD_Y + LOCK_DY;
      if (Math.abs(p.x - lx) <= 28 && Math.abs(p.y - ly) <= 28) return i;
    }
    return null;
  }

  private cardAt(p: Point): number | null {
    for (let i = 0; i < this.cards.length; i++) {
      if (Math.abs(p.x - cardX(i)) <= CARD_W / 2 && Math.abs(p.y - CARD_Y) <= CARD_H / 2) return i;
    }
    return null;
  }

  /** Darf Einheit `uid` (oder eine neue Karte, uid = -1) hier auf der Wiese stehen? */
  private placeCheck(uid: number, p: Point): 'ok' | 'team-voll' | 'kein-platz' {
    if (!this.inField(p) || !this.run.canPlaceAt(uid, p)) return 'kein-platz';
    if (!this.run.isOnBoard(uid) && this.run.board.length >= this.run.teamSize) return 'team-voll';
    return 'ok';
  }

  // ---------- Eingabe (Tippen und Ziehen) ----------

  private onDown(p: Phaser.Input.Pointer): void {
    if (this.modal || this.time.now < this.ignoreTapsUntil) return; // ein offenes Fenster (z. B. „Neu!“-Karte) hat Vorrang
    const pt = { x: p.worldX, y: p.worldY };
    if (this.phase === 'wave') {
      if (this.inField(pt)) this.steer = { start: pt, hero: { x: this.heroView.x, y: this.heroView.y }, moved: false };
      return;
    }
    if (this.phase !== 'camp') return;

    const lock = this.lockAt(pt);
    if (lock !== null) {
      const locked = this.run.toggleLock(lock);
      this.setHint(locked ? t('hint.locked') : t('hint.unlocked'));
      this.refreshShop();
      this.drag = null;
      return;
    }
    const card = this.cardAt(pt);
    if (card !== null && this.run.shop[card]) {
      this.drag = { kind: 'card', index: card, start: pt, moved: false };
      return;
    }
    const bench = this.benchAt(pt);
    if (bench !== null && this.run.bench[bench]) {
      this.drag = { kind: 'unit', uid: this.run.bench[bench]!.uid, start: pt, moved: false };
      return;
    }
    if (!this.inField(pt)) {
      this.drag = null;
      return;
    }
    const unit = this.boardUnitAt(pt);
    if (unit !== null) {
      this.drag = { kind: 'unit', uid: unit, start: pt, moved: false };
      return;
    }
    if (Math.hypot(pt.x - this.heroView.x, pt.y - this.heroView.y) < 50) {
      this.drag = { kind: 'hero', start: pt, moved: false };
      return;
    }
    // Tippen auf freie Wiese wird beim Loslassen ausgewertet.
    this.drag = null;
  }

  private onMove(p: Phaser.Input.Pointer): void {
    if (this.modal) return; // ein offenes Fenster (z. B. „Neu!“-Karte) hat Vorrang
    const pt = { x: p.worldX, y: p.worldY };
    if (this.phase === 'wave') {
      const s = this.steer;
      if (!s || !p.isDown) return;
      const dx = pt.x - s.start.x;
      const dy = pt.y - s.start.y;
      if (!s.moved && Math.hypot(dx, dy) < 6) return;
      s.moved = true;
      const target = this.clampToField({ x: s.hero.x + dx, y: s.hero.y + dy });
      this.heroTarget.set(target.x, target.y);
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
      return;
    }
    if (!this.ghost) return;
    const drop = { x: pt.x, y: pt.y - GHOST_LIFT };
    this.ghost.setPosition(drop.x, drop.y);
    // Grün = hier kann er stehen, Rot = hier nicht
    const uid = d.kind === 'unit' ? d.uid : -1;
    const check = this.inField(pt) ? this.placeCheck(uid, drop) : null;
    this.ghostRing?.setVisible(check !== null);
    if (check !== null) this.ghostRing?.setStrokeStyle(4, check === 'ok' ? 0x9dffb0 : 0xff6a6a, 0.9).setFillStyle(check === 'ok' ? 0x9dffb0 : 0xff6a6a, 0.12);
    if (d.kind === 'unit') this.sellZone.setAlpha(this.inShop(pt) ? 1 : 0.8);
    this.highlightBench(this.benchAt(pt));
  }

  private onUp(p: Phaser.Input.Pointer): void {
    if (this.modal || this.time.now < this.ignoreTapsUntil) {
      this.drag = null;
      this.steer = null;
      return; // ein offenes Fenster (z. B. „Neu!“-Karte) hat Vorrang
    }
    const pt = { x: p.worldX, y: p.worldY };
    const steer = this.steer;
    this.steer = null;
    if (this.phase === 'wave') {
      // Kurz tippen (ohne Wischen) = Held läuft dorthin
      if (steer && !steer.moved && this.inField(pt)) this.heroTarget.set(pt.x, pt.y);
      return;
    }
    if (this.phase !== 'camp') return;
    const d = this.drag;
    this.drag = null;
    this.ghost?.destroy();
    this.ghost = null;
    this.ghostRing = null;
    this.sellZone.setVisible(false);
    this.highlightBench(null);

    if (d?.moved) {
      const drop = { x: pt.x, y: pt.y - GHOST_LIFT };
      if (d.kind === 'card') this.dropCard(d.index, pt, drop);
      else if (d.kind === 'unit') this.dropUnit(d.uid, pt, drop);
      this.selected = null;
      this.refreshAll();
      return;
    }

    // Kein Ziehen, sondern Tippen
    if (d?.kind === 'card') return this.tapCard(d.index);
    if (d?.kind === 'unit') return this.tapUnit(d.uid);
    if (d?.kind === 'hero') return;
    const bench = this.benchAt(pt);
    if (bench !== null && this.selected !== null) {
      this.run.toBench(this.selected, bench);
      this.selected = null;
      this.setHint('');
      this.refreshAll();
      return;
    }
    if (!this.inField(pt)) return;
    if (this.selected !== null) {
      // Ausgewählte Einheit an diese Stelle stellen
      const uid = this.selected;
      const check = this.placeCheck(uid, pt);
      if (check === 'ok') {
        this.run.place(uid, pt);
        this.selected = null;
        this.setHint('');
      } else {
        this.setHint(this.placeHint(check));
      }
      this.refreshAll();
      return;
    }
    this.heroTarget.set(pt.x, pt.y);
  }

  private placeHint(check: 'team-voll' | 'kein-platz'): string {
    return check === 'team-voll'
      ? t('hint.teamFull', { n: this.run.board.length, max: this.run.teamSize })
      : t('hint.noRoom');
  }

  private startDrag(d: Drag): void {
    this.selected = null;
    this.coachArrow.setVisible(false);
    if (d.kind === 'card') {
      const ally = allyById(this.run.shop[d.index]!);
      this.makeGhost(ally.id, 1);
      this.setHint(this.run.wouldMerge(d.index) ? t('hint.dropMerge') : t('hint.dragCard'));
    } else if (d.kind === 'unit') {
      const unit = this.run.findUnit(d.uid)!;
      this.makeGhost(unit.allyId, unit.level);
      this.allyViews.get(d.uid)?.view.setAlpha(0.3);
      const bi = this.run.bench.findIndex((u) => u?.uid === d.uid);
      if (bi >= 0) this.benchViews[bi]?.setAlpha(0.3);
      this.sellText.setText(t('hint.sellHere', { n: this.run.sellValue(d.uid) }));
      this.sellZone.setVisible(true).setAlpha(0.8);
      this.setHint(t('hint.dragUnit'));
    }
  }

  private makeGhost(allyId: string, level: UnitLevel): void {
    const ally = allyById(allyId);
    const range = Math.max(40, ally.range * LEVEL_RANGE[level - 1]);
    this.ghostRing = this.add.circle(0, 0, range, 0x9dffb0, 0.12).setStrokeStyle(4, 0x9dffb0, 0.9).setVisible(false);
    this.ghost = this.add.container(0, -1000, [this.ghostRing, this.allyToken(allyId, level)]).setDepth(30).setAlpha(0.9);
  }

  private dropCard(index: number, pt: Point, drop: Point): void {
    if (this.run.wouldMerge(index) && (this.inField(pt) || this.benchAt(pt) !== null)) return this.buyCard(index, null);
    if (this.benchAt(pt) !== null) return this.buyCard(index, null);
    if (this.inField(pt)) {
      const check = this.placeCheck(-1, drop);
      if (check === 'kein-platz') return this.setHint(this.placeHint(check));
      return this.buyCard(index, check === 'ok' ? drop : null, check === 'team-voll');
    }
    this.setHint(t('hint.cancelled'));
  }

  private dropUnit(uid: number, pt: Point, drop: Point): void {
    if (this.inShop(pt)) return this.sellUnit(uid);
    const bench = this.benchAt(pt);
    if (bench !== null) {
      this.run.toBench(uid, bench);
      this.setHint('');
      return;
    }
    if (this.inField(pt)) {
      const check = this.placeCheck(uid, drop);
      if (check === 'ok') {
        this.run.place(uid, drop);
        this.setHint('');
      } else {
        this.setHint(this.placeHint(check));
      }
      return;
    }
    this.setHint('');
  }

  private tapCard(index: number): void {
    if (!this.run.canAfford(index)) {
      this.setHint(t('hint.notEnough'));
      return;
    }
    this.selected = null;
    this.buyCard(index, null);
  }

  private tapUnit(uid: number): void {
    if (this.selected === uid) {
      this.selected = null;
      this.setHint('');
    } else {
      this.selected = uid;
      this.setHint('');
    }
    this.refreshAll();
  }

  /** Kaufen. Mit `spot` wird direkt auf die Wiese gestellt, sonst landet er auf der Bank. */
  private buyCard(index: number, spot: Point | null, teamFull = false): void {
    const result = this.run.buy(index);
    if (!result.ok) {
      this.setHint(result.reason === 'zu-teuer' ? t('hint.notEnough') : t('hint.benchFull'));
      return;
    }
    let msg = '';
    if (result.merged) {
      msg = t('hint.merged', { stars: '★'.repeat(result.merged), name: allyName(this.run.findUnit(result.uid)!.allyId), n: result.merged });
    } else if (spot) {
      this.run.place(result.uid, spot);
    } else if (teamFull) {
      msg = t('hint.waitsOnBench', { n: this.run.board.length, max: this.run.teamSize });
    }
    this.refreshAll();
    const v = this.allyViews.get(result.uid)?.view ?? this.benchViews[this.run.bench.findIndex((u) => u?.uid === result.uid)];
    if (v) this.tweens.add({ targets: v, scale: { from: result.merged ? 1.8 : 1.3, to: 1 }, duration: 400, ease: 'Back.out' });
    if (result.merged) this.sparks(v?.x ?? 360, v?.y ?? BENCH_Y, 10);
    this.setHint(msg);
  }

  private sellUnit(uid: number): void {
    const value = this.run.sell(uid);
    this.setHint(t('hint.sold', { n: value }));
  }

  private onReroll(): void {
    if (this.phase !== 'camp') return;
    if (this.run.reroll()) {
      this.refreshAll();
    } else {
      this.setHint(t('hint.noReroll'));
    }
  }

  private levelUpToast(): void {
    const toast = text(this, 360, 520, t('hint.levelUp', { n: this.run.level, team: this.run.teamSize }), 48, '#9dffb0', true).setOrigin(0.5).setDepth(35);
    toast.setShadow(0, 3, '#000000', 6, false, true);
    this.tweens.add({ targets: toast, scale: { from: 0.4, to: 1 }, duration: 350, ease: 'Back.out' });
    this.tweens.add({ targets: toast, alpha: 0, y: 460, delay: 1300, duration: 500, onComplete: () => toast.destroy() });
  }

  // ---------- Lager-Phase ----------

  private enterCamp(): void {
    music.play('camp');
    this.phase = 'camp';
    this.campPanel.setVisible(true);
    this.wavePanel.setVisible(false);
    this.refreshAll();
    if (this.run.wave === 0) this.setHint(this.coaching() ? '' : t('hint.start'));

    if (this.run.chests.length > 0) this.showChest();
  }

  private refreshAll(): void {
    this.refreshShop();
    this.refreshHud();
    this.refreshUnits();
    this.refreshInfo();
    this.refreshCoach();
  }

  // ---------- Erste Schritte (für Neulinge) ----------
  // In den ersten Runden zeigt ein hüpfender Pfeil vor der ersten Welle immer genau einen Schritt:
  // 1. Karte antippen (kaufen)  2. von der Bank auf die Wiese ziehen  3. „Los!“ drücken.
  // Statt einer langen Textwand gibt es immer nur eine kurze Zeile.

  private coaching(): boolean {
    return this.run.wave === 0 && this.meta.stats.runs < COACH_RUNS;
  }

  private coachStep(): { text: string; x: number; y: number } | null {
    if (!this.coaching() || this.phase !== 'camp' || this.modal || this.selected !== null) return null;
    const run = this.run;
    const hasUnits = run.board.length > 0 || run.bench.some((u) => u !== null);
    const card = run.shop.findIndex((_, i) => run.canAfford(i));
    if (!hasUnits && card >= 0) return { text: t('coach.buy'), x: cardX(card), y: CARD_Y - CARD_H / 2 - 4 };
    const waiting = run.bench.findIndex((u) => u !== null);
    if (waiting >= 0 && run.board.length < run.teamSize) return { text: t('coach.place'), x: benchX(waiting), y: BENCH_Y - BENCH_H / 2 - 4 };
    return { text: t('coach.go', { hero: heroText(this.hero, 'name') }), x: SIDE_X, y: 1250 - 30 };
  }

  private refreshCoach(): void {
    const step = this.coachStep();
    this.coachArrow.setVisible(!!step && !this.drag?.moved);
    if (step) this.coachArrow.setPosition(step.x, step.y);
    this.positionHint();
    if (!step) return;
    // Eine eigene Nachricht (z. B. „Verschmolzen!“) bleibt stehen, sonst zeigt der Hinweis den Schritt.
    const coachTexts = [t('coach.buy'), t('coach.place'), t('coach.go', { hero: heroText(this.hero, 'name') })];
    if (!this.hint.text || coachTexts.includes(this.hint.text)) this.setHint(step.text);
  }


  private refreshShop(): void {
    this.cards.forEach((c) => c.destroy());
    this.cards = [];
    this.run.shop.forEach((allyId, i) => {
      const card = this.add.container(cardX(i), CARD_Y);
      if (allyId === null) {
        card.add(roundRect(this, 0, 0, CARD_W, CARD_H, 0x232a4a, 1, 20).setStroke(3, 0x3a4470));
        card.add(text(this, 0, 0, t('shop.bought'), 22, '#6d78a8').setOrigin(0.5));
      } else {
        const ally = allyById(allyId);
        const affordable = this.run.canAfford(i);
        const merge = this.run.wouldMerge(i);
        const owned = this.run.allUnits().filter((u) => u.allyId === allyId && u.level === 1).length;
        const locked = this.run.locked[i];
        const border = merge ? 0xffcf6e : locked ? ICE : FAMILY_COLORS[ally.family];
        card.add(roundRect(this, 0, 0, CARD_W, CARD_H, merge ? 0x4a4020 : locked ? 0x24405a : 0x2c3560, 1, 20).setStroke(merge || locked ? 6 : 4, border));
        card.add(this.allyToken(allyId, 1, false).setPosition(0, -46).setScale(0.8));
        card.add(text(this, 0, -6, allyName(ally.id), 18, '#ffffff', true).setOrigin(0.5).setWordWrapWidth(CARD_W - 8));
        // Unter dem Namen: Wie weit ist die Familie bis zum nächsten Bonus? (z. B. „Menschen 1/2“)
        const trait = TRAITS.find((tr) => tr.family === ally.family)!;
        const counts = this.run.familyCounts();
        const next = nextTier(trait, counts);
        const sub = merge
          ? t('shop.merges')
          : next
            ? t('shop.family', { family: familyName(ally.family), n: counts[ally.family], next: next.count })
            : familyName(ally.family);
        const close = !merge && next !== null && counts[ally.family] + 1 >= next.count;
        card.add(text(this, 0, 17, sub, 16, merge ? '#ffcf6e' : close ? '#9dffb0' : '#c9d2f5', merge || close).setOrigin(0.5));
        // Darunter die Rolle, ebenfalls mit Fortschritt (z. B. „Kämpfer 1/2“)
        const roleNext = nextRoleTier(ally.role, counts);
        const roleClose = roleNext !== null && counts[ally.role] + 1 >= roleNext.count;
        const roleSub = roleNext ? t('shop.family', { family: roleName(ally.role), n: counts[ally.role], next: roleNext.count }) : roleName(ally.role);
        card.add(text(this, 0, 36, roleSub, 15, roleClose ? '#9dffb0' : Phaser.Display.Color.IntegerToColor(ROLE_COLORS[ally.role]).rgba, roleClose).setOrigin(0.5));
        card.add(flame(this, -46, 58, 0.55));
        card.add(text(this, -32, 58, `${ally.cost}`, 24, affordable ? '#ffcf6e' : '#a05a5a', true).setOrigin(0, 0.5));
        // Wie viele Kopien noch im Beutel sind (begrenzt, wie bei Auto-Battlern)
        // Erst wenn es knapp wird, z. B. „Nur noch 2“, damit die Karte nicht überladen ist.
        const left = this.run.remainingCopies(allyId);
        if (left <= POOL_LOW) card.add(text(this, CARD_W / 2 - 10, 60, t('shop.poolLow', { n: left }), 14, '#ffb08a', true).setOrigin(1, 0.5));
        // Sonst Punkte für gleiche Verbündete: ●●○ = noch einer bis zum Verschmelzen
        else if (owned > 0 && !merge) card.add(text(this, CARD_W / 2 - 12, 60, '●'.repeat(Math.min(owned, 2)) + '○', 15, '#ffcf6e').setOrigin(1, 0.5));
        // Seltenheit: 1 bis 3 Edelsteine oben links
        for (let t = 0; t < ally.tier; t++) {
          card.add(this.add.star(-CARD_W / 2 + 18 + t * 20, -CARD_H / 2 + 18, 4, 4, 9, TIER_COLORS[ally.tier]).setStrokeStyle(2, 0xffffff));
        }
        card.setAlpha(affordable ? 1 : 0.55);
        if (lockUnlocked(this.meta)) card.add(this.lockIcon(LOCK_DX, LOCK_DY, locked));
      }
      this.campPanel.add(card);
      this.cards.push(card);
    });

    const cost = this.run.rerollCost();
    const free = cost === 0;
    this.rerollBtn.setLabel(free ? t('shop.reroll') : t('shop.rerollCost', { n: cost }));
    this.rerollBtn.label.setFontSize(free ? 24 : 20);
    this.rerollBtn.setColor(free ? GREEN : 0x5b6aa8);
    this.rerollBtn.setEnabled(this.run.glut >= cost);
    this.freeBadge.setVisible(free);
    if (free && !this.rerollPulse) {
      this.rerollPulse = this.tweens.add({ targets: this.freeBadge, scale: 1.15, duration: 500, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
    } else if (!free && this.rerollPulse) {
      this.rerollPulse.stop();
      this.rerollPulse = null;
    }
  }

  /** Kleines Schloss: zu = gesperrt (blau), offen = frei. */
  private lockIcon(x: number, y: number, locked: boolean): Phaser.GameObjects.Container {
    const bg = this.add.circle(0, 0, 17, locked ? ICE : 0x1d2440, locked ? 1 : 0.85).setStrokeStyle(2, locked ? 0xffffff : 0x6d78a8);
    const g = this.add.graphics();
    const col = locked ? 0x1d2440 : 0xc9d2f5;
    g.lineStyle(3, col, 1);
    g.beginPath();
    // Bügel: geschlossen sitzt er mittig, offen ist er nach rechts hochgeklappt
    if (locked) g.arc(0, -3, 6, Math.PI, 0, false);
    else g.arc(4, -6, 6, Math.PI * 1.15, Math.PI * 0.05, false);
    g.strokePath();
    g.fillStyle(col, 1);
    g.fillRoundedRect(-8, -2, 16, 12, 3);
    return this.add.container(x, y, [bg, g]);
  }

  /** Zeichnet alle Einheiten neu: auf der Wiese und auf der Bank. */
  private refreshUnits(): void {
    this.allyViews.forEach((v) => {
      this.tweens.killTweensOf(v.body);
      v.view.destroy();
    });
    this.allyViews.clear();
    for (const u of this.run.board) {
      const buffRing = this.add.circle(0, 0, 38, 0xffffff, 0).setStrokeStyle(5, this.hero.color, 0.9).setVisible(false);
      const body = this.allyToken(u.allyId, u.level);
      const parts: Phaser.GameObjects.GameObject[] = [buffRing, body];
      if (this.selected === u.uid) parts.unshift(this.add.circle(0, 0, 44, 0xffcf6e, 0.25).setStrokeStyle(4, 0xffcf6e));
      const view = this.add.container(u.x, u.y, parts).setDepth(3 + u.y / 10000);
      // Lebendig: jede Figur atmet in ihrem eigenen Takt
      this.tweens.add({ targets: body, scaleY: 1.05, scaleX: 0.98, duration: Phaser.Math.Between(550, 800), delay: Phaser.Math.Between(0, 500), yoyo: true, repeat: -1, ease: 'Sine.inOut' });
      this.allyViews.set(u.uid, { view, body, buffRing });
    }
    this.benchViews.forEach((v) => v?.destroy());
    this.benchViews = this.run.bench.map((u: Unit | null, i) => {
      const c = this.add.container(benchX(i), BENCH_Y + 6).setDepth(3);
      if (!u) return c;
      if (this.selected === u.uid) c.add(roundRect(this, 0, -6, BENCH_W, BENCH_H, 0xffcf6e, 0.25, 18).setStroke(4, 0xffcf6e));
      c.add(this.allyToken(u.allyId, u.level).setScale(0.85));
      return c;
    });
    this.benchViews.forEach((v) => v.setAlpha(this.phase === 'wave' ? 0.5 : 1));
  }

  private highlightBench(index: number | null): void {
    this.benchSlots.forEach((s, i) => s.setStroke(index === i ? 5 : 3, index === i ? 0x9dffb0 : 0x4a5590));
  }

  private allyToken(allyId: string, level: UnitLevel, stars = true): Phaser.GameObjects.Container {
    const ally = allyById(allyId);
    const parts: Phaser.GameObjects.GameObject[] = [];
    const sprite = pixelSprite(this, allySprite(ally.id), 0, 0, 4, 32);
    if (sprite) {
      sprite.setName('sprite');
      // Sockel in Familienfarbe (Menschen blau, Tiere orange, Gebäude grau), Stufe 3 mit Goldrand.
      const base = this.add.ellipse(0, 26, 54 + level * 4, 18, FAMILY_COLORS[ally.family]).setStrokeStyle(level === 3 ? 5 : 3, level === 3 ? 0xffcf6e : 0xffffff);
      parts.push(base, sprite);
    } else {
      const body = this.add.circle(0, 0, 28 + level * 2, FAMILY_COLORS[ally.family]).setStrokeStyle(level === 3 ? 5 : 4, level === 3 ? 0xffcf6e : 0xffffff);
      parts.push(body, text(this, 0, 0, ally.letter, 28, '#ffffff', true).setOrigin(0.5));
    }
    // Kleines Abzeichen für die Rolle (S, K, Z, H), unten rechts am Sockel
    const badge = this.add.circle(26, 22, 11, ROLE_COLORS[ally.role]).setStrokeStyle(2, 0x1d2440);
    parts.push(badge, text(this, 26, 22, roleLetter(ally.role), 14, '#1d2440', true).setOrigin(0.5));
    if (stars) parts.push(text(this, 0, -46, '★'.repeat(level), 20, level === 1 ? '#c9d2f5' : '#ffcf6e', true).setOrigin(0.5).setShadow(0, 1, '#000000', 3, false, true));
    return this.add.container(0, 0, parts);
  }

  // ---------- Kisten ----------

  private showChest(): void {
    if (this.run.chests.length > 0) {
      const cards = this.newRuleCard('chest');
      if (cards.length > 0) return this.showNewCards(cards, () => this.showChest());
    }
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
    if (this.modal) this.ignoreTapsUntil = this.time.now + 120; // der Tipp, der das Fenster schließt, zählt nicht fürs Spielfeld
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

  /** Eine Karte zum Antippen: Symbol links, Name, Seltenheit, Beschreibung. */
  private lootCard(
    look: { letter: string; name: string; rarity: OwnedItem['rarity']; desc: string },
    x: number,
    y: number,
    w: number,
    h: number,
    onPick: () => void,
  ): Phaser.GameObjects.Container {
    const color = RARITY_COLORS[look.rarity];
    const bg = roundRect(this, 0, 0, w, h, 0x2c3560, 1, 22).setStroke(5, color);
    const icon = roundRect(this, -w / 2 + 50, 0, 64, 64, color, 1, 14).setStroke(3, 0xffffff);
    const letter = text(this, -w / 2 + 50, 0, look.letter, 34, '#1d2440', true).setOrigin(0.5);
    const name = text(this, -w / 2 + 100, -h / 2 + 14, look.name, 25, '#ffffff', true);
    const rarity = text(this, w / 2 - 14, -h / 2 + 18, rarityName(look.rarity), 18, Phaser.Display.Color.IntegerToColor(color).rgba, true).setOrigin(1, 0);
    const desc = text(this, -w / 2 + 100, -h / 2 + 50, look.desc, 20, '#dfe6ff').setWordWrapWidth(w - 120).setAlign('left');
    const c = this.add.container(x, y, [bg, icon, letter, name, rarity, desc]);
    bg.makeInteractive().on('pointerdown', () => {
      this.tweens.add({ targets: c, scale: 0.96, duration: 70, yoyo: true });
      onPick();
    });
    return c;
  }

  private itemCard(item: OwnedItem, x: number, y: number, w: number, h: number, onPick: () => void): Phaser.GameObjects.Container {
    const def = itemById(item.itemId);
    return this.lootCard({ letter: def.letter, name: itemName(def.id), rarity: item.rarity, desc: itemText(item) }, x, y, w, h, onPick);
  }

  private lootLook(loot: Loot): { letter: string; name: string; rarity: OwnedItem['rarity']; desc: string } {
    if (loot.item) {
      const def = itemById(loot.item.itemId);
      return { letter: def.letter, name: itemName(def.id), rarity: loot.item.rarity, desc: itemText(loot.item) };
    }
    const w = loot.weapon;
    const [base, ...bonuses] = weaponLines(w);
    let desc = `${base}\n${bonuses.join(' · ')}`;
    if (this.run.weapon) desc += `\n${t('chest.weaponNew', { old: weaponName(this.run.weapon), n: SELL_WEAPON_GLUT[this.run.weapon.rarity] })}`;
    return { letter: weaponType(w.typeId).letter, name: `${t('hud.weapon')}: ${weaponName(w)}`, rarity: w.rarity, desc };
  }

  private showChestChoices(kind: ChestKind, choices: Loot[]): void {
    const more = this.run.chests.length > 0 ? t('chest.more', { n: this.run.chests.length }) : '';
    const m = this.openModal(t('chest.title', { name: chestName(kind) }), t('chest.pick') + more);
    choices.forEach((loot, i) => {
      m.add(this.lootCard(this.lootLook(loot), 360, 450 + i * 175, 660, 160, () => this.pickLoot(kind, choices, loot)));
    });
    m.add(button(this, 360, 990, 360, 80, t('chest.skip', { n: SKIP_CHEST_GLUT }), 0x5b6aa8, () => {
      this.run.glut += SKIP_CHEST_GLUT;
      this.closeModal();
      this.showChest();
    }, 26).container);
  }

  private pickLoot(kind: ChestKind, choices: Loot[], loot: Loot): void {
    if (loot.weapon || !this.run.backpackFull()) {
      this.run.takeLoot(loot);
      this.closeModal();
      this.afterItemChange();
      this.showChest();
      return;
    }
    // Rucksack voll: einen alten Gegenstand austauschen
    const m = this.openModal(t('chest.full'), t('chest.fullHint'));
    this.run.items.forEach((owned, i) => {
      m.add(
        this.itemCard(owned, 360, 420 + i * 112, 640, 100, () => {
          this.run.takeLoot(loot, i);
          this.closeModal();
          this.afterItemChange();
          this.showChest();
        }).add(text(this, 300, 30, `+${SELL_ITEM_GLUT[owned.rarity]}`, 22, '#ffcf6e', true).setOrigin(1, 0.5)),
      );
    });
    m.add(button(this, 360, 1130, 300, 80, t('common.back'), 0x5b6aa8, () => this.showChestChoices(kind, choices), 28).container);
  }

  private afterItemChange(): void {
    this.auraRing.setRadius(auraRadius(this.hero, this.run.mods));
    this.refreshAll();
  }

  // ---------- Wellen-Phase ----------

  private startWave(): void {
    if (this.phase !== 'camp') return;
    music.play('wave');
    this.selected = null;
    // Freie Team-Plätze füllen sich mit wartenden Verbündeten von der Bank (wie bei Auto-Battlern),
    // damit niemand aus Versehen allein kämpft.
    const joined = this.run.autoFillTeam([{ x: this.heroView.x, y: this.heroView.y }]);
    const firstWave = this.coaching();
    this.phase = 'wave';
    this.coachArrow.setVisible(false);
    this.positionHint();
    this.campPanel.setVisible(false);
    this.wavePanel.setVisible(true);
    const wave = this.run.wave + 1;
    this.battle = new Battle(this.run, this.hero, wave, { x: this.heroView.x, y: this.heroView.y });
    this.refreshUnits();
    this.refreshHud();
    this.timerBox.setVisible(true);
    this.refreshTimer();
    const boss = bossFor(wave);
    let msg = boss
      ? t('hint.bossWave', { name: enemyName(boss) })
      : firstWave
        ? t('coach.moveHero', { hero: heroText(this.hero, 'name') })
        : t('hint.wave', { n: wave, count: this.battle.total });
    if (joined.length > 0) {
      msg = `${t('hint.autoFill', { names: joined.map((u) => allyName(u.allyId)).join(', ') })}\n${msg}`;
      for (const u of joined) {
        const v = this.allyViews.get(u.uid)?.view;
        if (v) this.tweens.add({ targets: v, scale: { from: 1.4, to: 1 }, duration: 400, ease: 'Back.out' });
      }
    }
    const showMsg = () => {
      this.setHint(msg);
      this.time.delayedCall(firstWave || joined.length > 0 ? 4000 : 1800, () => this.phase === 'wave' && this.hint.text === msg && this.setHint(''));
    };
    // Neue Gegnerarten in dieser Welle? Erst kurz vorstellen (die Welle wartet so lange), dann der Hinweis.
    const cards = this.newEnemyCards(this.battle.upcomingTypes());
    if (cards.length > 0) this.showNewCards(cards, showMsg);
    else showMsg();
  }

  update(_time: number, delta: number): void {
    // Während eine „Neu!“-Karte offen ist, steht die Welle still.
    if (this.phase === 'wave' && this.modal) return;
    const scaled = this.phase === 'wave' ? delta * this.speed : delta;
    this.moveHero(scaled);
    if (this.phase !== 'wave' || !this.battle) return;

    this.clock += Math.min(scaled, 200);
    let rest = Math.min(scaled, 200);
    while (rest > 0) {
      const dt = Math.min(rest, 25);
      rest -= dt;
      this.battle.heroPos = { x: this.heroView.x, y: this.heroView.y };
      this.handleEvents(this.battle.step(dt));
    }
    this.syncEnemies();
    this.updateSpecialButton();
    this.refreshTimer();

    if (this.run.fire <= 0) return this.gameOver(false);
    if (this.battle.done) this.finishWave();
  }

  private refreshTimer(): void {
    if (!this.battle) return;
    // Balken = wie viele Nachtwesen noch übrig sind (kommen noch oder sind schon da)
    const left = this.battle.remaining;
    this.timerBar.setBoxSize(Math.max(0, 416 * Math.min(1, left / Math.max(1, this.battle.total))), 24);
    if (this.battle.bossAlive) {
      this.timerText.setText(t('hud.beatBoss'));
      this.timerBar.setFill(0xe0763a);
    } else {
      this.timerText.setText(t('hud.enemiesLeft', { n: left }));
      this.timerBar.setFill(left <= 5 ? 0x9dffb0 : 0xffa040);
    }
  }

  private moveHero(delta: number): void {
    const dx = this.heroTarget.x - this.heroView.x;
    const dy = this.heroTarget.y - this.heroView.y;
    const dist = Math.hypot(dx, dy);
    const speed = this.hero.moveSpeed * (1 + this.run.mods.heroSpeed);
    if (dist > 2) {
      // Beim Wischen folgt der Held sofort (weich, aber ohne Verzögerung).
      // Beim Tippen läuft er mit seiner normalen Geschwindigkeit hin.
      const follow = this.steer?.moved ? dist * (1 - Math.exp(-delta / 45)) : 0;
      const f = Math.min(1, Math.max(follow, (speed * delta) / 1000) / dist);
      this.heroView.x += dx * f;
      this.heroView.y += dy * f;
      // Beim Laufen kippt die Figur hin und her und schaut in Laufrichtung.
      this.heroBody.setAngle(Math.sin(this.time.now / 70) * 8);
      if (Math.abs(dx) > 4) this.heroSpriteImg?.setFlipX(dx < 0);
    } else {
      this.heroBody.setAngle(0);
    }
    this.auraRing.setPosition(this.heroView.x, this.heroView.y);
    const radius = auraRadius(this.hero, this.run.mods);
    this.allyViews.forEach((a) => {
      a.buffRing.setVisible(Math.hypot(a.view.x - this.heroView.x, a.view.y - this.heroView.y) <= radius);
    });
  }

  private handleEvents(events: CombatEvent[]): void {
    for (const ev of events) {
      switch (ev.kind) {
        case 'spawn':
          this.createEnemyView(ev.enemy);
          break;
        case 'shot':
          this.showShot(ev.from, ev.to, ev.uid, ev.source);
          break;
        case 'hit':
          this.flashEnemy(ev.enemy.id);
          break;
        case 'splash':
        case 'special': {
          const ring = this.add.circle(ev.at.x, ev.at.y, 12, ev.kind === 'special' ? this.hero.color : 0xffb347, 0.25).setStrokeStyle(5, 0xffffff).setDepth(7);
          this.tweens.add({ targets: ring, radius: ev.radius, alpha: 0, duration: ev.kind === 'special' ? 400 : 250, onComplete: () => ring.destroy() });
          if (ev.kind === 'special') {
            this.tweens.add({ targets: this.heroBody, scale: 1.35, duration: 120, yoyo: true, ease: 'Sine.out' });
            if (ev.healed > 0) {
              this.floatText(FIRE.x, FIRE.y - 80, t('fight.fireHeal', { n: ev.healed }), '#9dffb0');
              this.refreshHud();
            }
          }
          break;
        }
        case 'pulse': {
          // Igel und Glocke: ein Ring um die Einheit herum
          const ring = this.add.circle(ev.at.x, ev.at.y, 16, ev.stun ? 0xfff0a0 : 0xd9a37a, 0.18).setStrokeStyle(4, ev.stun ? 0xffe066 : 0xffffff, 0.9).setDepth(7);
          this.tweens.add({ targets: ring, radius: ev.radius, alpha: 0, duration: ev.stun ? 420 : 260, onComplete: () => ring.destroy() });
          const v = this.allyViews.get(ev.uid);
          if (v) this.tweens.add({ targets: v.body, scale: 1.15, duration: 90, yoyo: true });
          break;
        }
        case 'rally':
          // Der Held feuert seine Rolle an: kurzer Sprung und Text über jeder Einheit
          for (const uid of ev.uids) {
            const v = this.allyViews.get(uid);
            if (!v) continue;
            this.tweens.add({ targets: v.body, y: v.body.y - 14, duration: 140, yoyo: true, repeat: 1, ease: 'Sine.out' });
            this.floatText(v.view.x, v.view.y - 60, t('fight.rally'), '#9dffb0');
          }
          break;
        case 'popped':
          if (ev.enemy.type.boss) this.floatText(ev.enemy.x, ev.enemy.y - 20, t('fight.bossAsleep', { name: enemyName(ev.enemy.type.id), n: ev.glut }), '#ffcf6e');
          else if (ev.glut > 0) this.floatText(ev.enemy.x, ev.enemy.y - 20, `+${ev.glut}`, '#ffcf6e');
          this.sparks(ev.enemy.x, ev.enemy.y, ev.enemy.type.boss ? 16 : 6);
          this.removeEnemyView(ev.enemy.id);
          this.refreshHud();
          break;
        case 'chest':
          this.chestDrop(ev.at, ev.chest);
          break;
        case 'bite': {
          // Der Gegner pustet ins Feuer: kleiner Schubser zum Feuer hin, Flammen flackern.
          const v = this.enemyViews.get(ev.enemy.id);
          if (v) {
            const dx = Math.sign(FIRE.x - ev.enemy.x) * 8;
            const dy = Math.sign(FIRE.y - ev.enemy.y) * 8;
            this.tweens.add({ targets: v.body, x: v.body.x + dx, y: v.body.y + dy, duration: 90, yoyo: true });
          }
          const puff = this.add.circle(ev.enemy.x + (FIRE.x - ev.enemy.x) * 0.5, ev.enemy.y + (FIRE.y - ev.enemy.y) * 0.5, 8, 0xdfe8ff, 0.7).setDepth(6);
          this.tweens.add({ targets: puff, radius: 22, alpha: 0, duration: 350, onComplete: () => puff.destroy() });
          this.cameras.main.shake(80, 0.003);
          this.flashHurt();
          this.fireFlames.forEach((f) => this.tweens.add({ targets: f, alpha: 0.4, duration: 100, yoyo: true }));
          if (ev.revived) this.floatText(FIRE.x, FIRE.y - 80, t('fight.revived'), '#ffcf6e');
          this.refreshHud();
          break;
        }
      }
    }
  }

  /** Geschoss fliegt; Verbündete und Held springen beim Angriff kurz nach vorn. */
  private showShot(from: Point, to: Point, uid: number | null, source: 'ally' | 'hero' | 'fire'): void {
    const unit = uid === null ? null : this.run.board.find((u) => u.uid === uid);
    const color = unit ? FAMILY_COLORS[allyById(unit.allyId).family] : source === 'fire' ? 0xffa040 : this.hero.color;
    const dot = this.add.circle(from.x, from.y, source === 'fire' ? 6 : 7, color).setStrokeStyle(2, 0xffffff).setDepth(6);
    this.tweens.add({ targets: dot, x: to.x, y: to.y, duration: source === 'fire' ? 160 : 110, onComplete: () => dot.destroy() });
    const len = Math.hypot(to.x - from.x, to.y - from.y) || 1;
    const nx = ((to.x - from.x) / len) * 10;
    const ny = ((to.y - from.y) / len) * 10;
    if (source === 'ally' && uid !== null) {
      const ally = this.allyViews.get(uid);
      if (!ally) return;
      (ally.body.getByName('sprite') as Phaser.GameObjects.Image | null)?.setFlipX(to.x < from.x);
      this.tweens.add({ targets: ally.body, x: nx, y: ny, duration: 70, yoyo: true, ease: 'Sine.out' });
    } else if (source === 'hero') {
      this.heroSpriteImg?.setFlipX(to.x < from.x);
      this.tweens.add({ targets: this.heroBody, x: nx, duration: 70, yoyo: true, ease: 'Sine.out' });
    } else if (source === 'fire') {
      this.fireFlames.forEach((f) => this.tweens.add({ targets: f, alpha: 0.75, duration: 60, yoyo: true }));
    }
  }

  /** Getroffene Gegner blitzen kurz weiß auf. */
  private flashEnemy(id: number): void {
    const v = this.enemyViews.get(id);
    if (!v || !(v.body instanceof Phaser.GameObjects.Image)) return;
    const img = v.body;
    img.setTint(0xffffff).setTintMode(Phaser.TintModes.FILL);
    this.time.delayedCall(60, () => {
      if (img.active) img.clearTint().setTintMode(Phaser.TintModes.MULTIPLY);
    });
  }

  private chestDrop(at: Point, kind: ChestKind): void {
    const color = kind === 'gold' ? 0xffb627 : 0x9a6a3a;
    const box = roundRect(this, at.x, at.y, 34, 26, color, 1, 6).setStroke(3, 0x2a1a10).setDepth(15);
    this.floatText(at.x, at.y - 40, kind === 'gold' ? 'Goldkiste!' : 'Kiste!', kind === 'gold' ? '#ffcf6e' : '#e8c49a');
    this.tweens.add({ targets: box, y: at.y - 30, duration: 250, yoyo: true, ease: 'Sine.out', onComplete: () => {
      this.tweens.add({ targets: box, x: 470 + this.run.items.length * 40, y: 92, scale: 0.6, duration: 600, ease: 'Sine.in', onComplete: () => box.destroy() });
    } });
  }

  private createEnemyView(e: EnemyState): void {
    const size = e.type.size;
    const key = enemySprite(e.type.id);
    let body: Phaser.GameObjects.Arc | Phaser.GameObjects.Image;
    let top = size; // Abstand von der Mitte bis zur Oberkante der Figur
    const parts: Phaser.GameObjects.GameObject[] = [];
    if (this.textures.exists(key)) {
      // Pixel-Figur: ganzzahlig vergrößert, damit alle Pixel gleich groß bleiben.
      const px = this.textures.get(key).getSourceImage().width;
      const scale = enemyScale(size, px);
      const half = (px * scale) / 2;
      parts.push(this.add.ellipse(0, half - 4, half * 1.4, half * 0.35, 0x0b0e1c, 0.35));
      body = this.add.image(0, half, key).setOrigin(0.5, 1).setScale(scale);
      top = Math.max(size, half - scale * 2);
      parts.push(body);
    } else {
      body = this.add.circle(0, 0, size, e.type.color).setStrokeStyle(3, 0x15102a);
      parts.push(body, this.add.circle(-size * 0.35, -size * 0.15, size * 0.22, 0xfff27a), this.add.circle(size * 0.35, -size * 0.15, size * 0.22, 0xfff27a));
    }
    const barBg = this.add.rectangle(0, -top - 10, size * 2, 6, 0x000000, 0.5);
    const hpBar = this.add.rectangle(-size, -top - 10, size * 2, 6, e.type.boss ? 0xffb627 : 0x8cff8c).setOrigin(0, 0.5);
    const zzz = text(this, size, -top - 20, 'Zzz', 20, '#bfe3ff', true).setVisible(false);
    parts.push(barBg, hpBar, zzz);
    if (e.type.boss) parts.push(text(this, 0, -top - 34, enemyName(e.type.id), 20, '#ffcf6e', true).setOrigin(0.5));
    if (e.type.armor > 0) parts.push(this.add.circle(0, 0, top + 4, 0xffffff, 0).setStrokeStyle(3, 0xc0c8d8, 0.8));
    const view = this.add.container(e.x, e.y, parts).setDepth(e.type.boss ? 5 : 4);
    // Watscheln: hin und her kippen und leicht hüpfen, jeder in seinem eigenen Takt
    const speed = Math.max(160, 9000 / e.type.speed);
    this.tweens.add({ targets: body, angle: { from: -7, to: 7 }, duration: speed, yoyo: true, repeat: -1, ease: 'Sine.inOut', delay: Phaser.Math.Between(0, 200) });
    this.tweens.add({ targets: body, scaleY: body.scaleY * 0.92, scaleX: body.scaleX * 1.05, duration: speed / 2, yoyo: true, repeat: -1 });
    // Aus dem Nebel auftauchen
    view.setAlpha(0);
    this.tweens.add({ targets: view, alpha: 1, duration: 350 });
    this.enemyViews.set(e.id, { view, body, hpBar, zzz, size });
  }

  private syncEnemies(): void {
    if (!this.battle) return;
    const t = this.battle.time;
    for (const e of this.battle.enemies) {
      const v = this.enemyViews.get(e.id);
      if (!v) continue;
      v.view.setPosition(e.x, e.y);
      v.view.setDepth((e.type.boss ? 5 : 4) + e.y / 10000);
      if (v.body instanceof Phaser.GameObjects.Image) v.body.setFlipX(e.facing < 0);
      v.hpBar.setSize(Math.max(0, (e.hp / e.maxHp) * v.size * 2), 6);
      v.zzz.setVisible(t < e.sleepUntil);
      if (v.view.alpha >= 0.69) v.view.setAlpha(t < e.slowUntil ? 0.7 : 1);
    }
  }

  private removeEnemyView(id: number): void {
    const v = this.enemyViews.get(id);
    if (v) this.tweens.killTweensOf([v.body, v.view]);
    v?.view.destroy();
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
    if (this.phase !== 'wave' || !this.battle || this.modal || this.clock < this.specialReadyAt) return;
    this.battle.heroPos = { x: this.heroView.x, y: this.heroView.y };
    this.battle.specialReadyAt = 0;
    this.handleEvents(this.battle.useSpecial());
    this.specialReadyAt = this.clock + specialCooldown(this.hero, this.run.mods);
    this.syncEnemies();
  }

  private toggleSpeed(): void {
    this.speed = this.speed === 1 ? 2 : 1;
    saveSpeed(this.speed);
    this.refreshSpeed();
  }

  private refreshSpeed(): void {
    this.speedBtn.setLabel(this.speed === 2 ? '▶▶ ×2' : '▶ ×1');
    this.speedBtn.setColor(this.speed === 2 ? 0xe0763a : 0x5b6aa8);
  }

  private updateSpecialButton(): void {
    const total = specialCooldown(this.hero, this.run.mods);
    const left = Math.max(0, this.specialReadyAt - this.clock);
    const ready = left === 0;
    this.specialBtn.setEnabled(ready);
    const special = heroText(this.hero, 'special');
    this.specialBtn.setLabel(ready ? `${special}!` : `${special} (${Math.ceil(left / 1000)})`);
    this.specialFill.setBoxSize(SPECIAL_W * (1 - Math.min(1, left / total)), 110);
  }

  private finishWave(): void {
    this.battle = null;
    this.timerBox.setVisible(false);
    const { reward, healed, income, interest, levelUps } = this.run.endWave();
    if (this.run.won) return this.gameOver(true);
    let msg = t('hint.waveDone', { n: reward + income });
    if (interest > 0) msg += t('hint.interest', { n: interest });
    if (healed > 0) msg += t('hint.healed', { n: healed });
    this.enterCamp();
    this.setHint(msg);
    if (levelUps > 0) this.levelUpToast();
  }

  private gameOver(won: boolean): void {
    music.play('camp');
    this.phase = 'over';
    this.enemyViews.forEach((v) => v.view.destroy());
    this.enemyViews.clear();
    this.battle = null;
    this.timerBox.setVisible(false);
    this.campPanel.setVisible(false);
    this.wavePanel.setVisible(false);
    this.setHint('');
    // Fortschritt eintragen und speichern (Mondsteine, Helden-EXP)
    const result = applyRunResult(this.meta, this.hero.id, this.run.wave, won);
    const saved = saveMeta(browserStore(), this.meta);
    const { width, height } = this.scale;
    this.add.rectangle(width / 2, height / 2, width, height, 0x0b0e1c, 0.82).setDepth(50).setInteractive();
    text(this, width / 2, 300, won ? t('over.won') : t('over.lost'), 50, won ? '#ffcf6e' : '#c9d2f5', true).setOrigin(0.5).setDepth(51);
    text(this, width / 2, 370, won ? t('over.wonText', { n: this.run.totalWaves }) : t('over.lostText', { n: this.run.wave, total: this.run.totalWaves }), 28, '#ffffff').setOrigin(0.5).setDepth(51);
    this.showRewards(result, saved);
    if (won && this.meta.stats.wins === 1 && longNightUnlocked(this.meta)) {
      text(this, width / 2, 830, t('over.longNight'), 26, '#9dffb0', true).setOrigin(0.5).setDepth(51);
    }
    this.armoryButton(920);
    button(this, width / 2, 1020, 320, 90, t('over.continue'), 0xe0763a, () => this.scene.start('Menu'), 34).container.setDepth(51);
  }

  /** Belohnungen nach der Runde: Mondsteine, Helden-EXP, neue Heldenstufe und Talente. */
  private showRewards(result: RunResultSummary, saved: boolean): void {
    const panel = this.add.container(360, 0).setDepth(51);
    panel.add(roundRect(this, 0, 610, 620, 380, 0x2c3560, 1, 26).setStroke(4, 0xffcf6e));
    panel.add(text(this, 0, 450, t('over.reward'), 30, '#ffcf6e', true).setOrigin(0.5));
    const stone = this.add.star(-150, 510, 6, 9, 20, 0x9fd4ff).setStrokeStyle(3, 0xffffff);
    panel.add([stone, text(this, -120, 510, t('over.stones', { n: result.mondsteine }), 28, '#bfe3ff', true).setOrigin(0, 0.5)]);
    panel.add(text(this, 0, 565, t('over.heroExp', { name: heroText(this.hero, 'name'), n: result.heroExp }), 26, '#ffffff').setOrigin(0.5));
    let y = 620;
    if (result.levelAfter > result.levelBefore) {
      const up = text(this, 0, y, t('over.levelUp', { n: result.levelAfter }), 32, '#9dffb0', true).setOrigin(0.5);
      panel.add(up);
      this.tweens.add({ targets: up, scale: { from: 0.5, to: 1 }, duration: 500, ease: 'Back.out' });
      y += 50;
      for (const perk of result.newPerks) {
        panel.add(text(this, 0, y, t('over.newPerk', { name: perkName(this.hero, perk), text: perkText(this.hero, perk) }), 22, '#ffe7a8').setOrigin(0.5).setWordWrapWidth(580));
        y += 64;
      }
    } else {
      panel.add(text(this, 0, y, t('over.level', { n: result.levelAfter }), 26, '#c9d2f5').setOrigin(0.5));
      y += 50;
    }
    if (!saved) panel.add(text(this, 0, 770, t('over.noSave'), 18, '#ff9a8a').setOrigin(0.5));
    this.tweens.add({ targets: stone, angle: 360, duration: 2400, repeat: -1 });
  }

  // ---------- Anzeige ----------

  private refreshHud(): void {
    const run = this.run;
    const waveNo = this.phase === 'wave' ? run.wave + 1 : run.wave;
    this.hudWave.setText(t('hud.wave', { n: waveNo, total: run.totalWaves }));
    this.hudFire.setText(t('hud.fire', { n: run.fire, max: run.fireMax }));
    const glut = `${run.glut}`;
    if (this.hudGlut.text !== glut) {
      this.hudGlut.setText(glut);
      this.tweens.add({ targets: this.glutBox, scale: 1.12, duration: 90, yoyo: true });
    }

    this.hudLevel.setText(t('hud.level', { n: run.level }));
    const maxed = run.level >= MAX_LEVEL;
    this.expFill.setBoxSize(maxed ? 168 : 168 * Math.min(1, run.exp / run.expNeeded), 18);
    this.expText.setText(maxed ? t('common.max') : t('hud.exp', { n: run.exp, max: run.expNeeded }));
    const room = run.board.length < run.teamSize && run.bench.some((u) => u !== null);
    this.hudTeam.setText(t('hud.team', { n: run.board.length, max: run.teamSize })).setColor(room && this.phase === 'camp' ? '#ffcf6e' : '#ffffff');

    const counts = run.familyCounts();
    const board = run.board.map((u) => allyById(u.allyId));
    // Was gerade auf der Wiese ist: aktive Boni zuerst, dann die mit den meisten Verbündeten
    const entries = [
      ...TRAITS.filter((tr) => board.some((a) => a.family === tr.family)).map((tr) => ({ key: tr.family as Family | Role, active: traitBonus(tr, counts) > 0, n: counts[tr.family] })),
      ...ROLES.filter((r) => board.some((a) => a.role === r) || this.hero.leads === r).map((r) => ({ key: r as Family | Role, active: roleBonus(r, counts) > 0, n: counts[r] })),
    ].sort((a, b) => Number(b.active) - Number(a.active) || b.n - a.n);
    this.traitViews.forEach((v, i) => {
      const e = entries[i];
      v.key = e?.key ?? null;
      [v.bg, v.title, v.effect].forEach((o) => o.setVisible(!!e));
      if (!e) return;
      const fam = TRAITS.find((tr) => tr.family === e.key);
      const name = fam ? familyName(fam.family) : roleName(e.key as Role);
      const chip = fam ? traitChipText(fam, counts) : roleChipText(e.key as Role, counts);
      v.title.setText(`${e.active ? '★ ' : ''}${name} ${e.n}`).setColor(e.active ? '#ffcf6e' : '#ffffff');
      v.effect.setText(chip).setColor(e.active ? '#ffe7a8' : '#8e98c8');
      v.bg.setFill(e.active ? 0x4a4020 : 0x232a4a).setStroke(2, fam ? FAMILY_COLORS[fam.family] : ROLE_COLORS[e.key as Role]);
    });
    this.familiesEmpty.setVisible(entries.length === 0);
    this.celebrateFamilies(counts);
    this.refreshFireBar();

    this.weaponSlot.removeAll(true);
    const w = run.weapon;
    const slot = roundRect(this, 0, 0, 46, 46, w ? RARITY_COLORS[w.rarity] : 0x232a4a, 1, 12).setStroke(3, w ? 0xffffff : 0x3a4470);
    const symbol = w ? weaponType(w.typeId).letter : weaponType(this.hero.attack.weapon).letter;
    this.weaponSlot.add([slot, text(this, 0, 0, symbol, 26, w ? '#1d2440' : '#6d78a8', true).setOrigin(0.5)]);
    slot.makeInteractive().on('pointerdown', () =>
      this.setHint(w ? `${weaponName(w)}\n${weaponLines(w).join(' · ')}` : t('hud.noWeapon')),
    );

    // Leere Rucksack-Plätze erst zeigen, wenn der erste Gegenstand gefunden wurde
    const hasItems = run.items.length > 0;
    this.backpackViews.forEach((c, i) => {
      c.removeAll(true);
      c.setVisible(hasItems);
      const owned = run.items[i];
      if (!owned) {
        c.add(roundRect(this, 0, 0, 32, 32, 0x232a4a, 1, 8).setStroke(2, 0x3a4470));
        return;
      }
      const sq = roundRect(this, 0, 0, 32, 32, RARITY_COLORS[owned.rarity], 1, 8).setStroke(2, 0xffffff);
      c.add([sq, text(this, 0, 0, itemById(owned.itemId).letter, 18, '#1d2440', true).setOrigin(0.5)]);
      sq.makeInteractive().on('pointerdown', () => this.setHint(`${itemName(owned.itemId)} (${rarityName(owned.rarity)}): ${itemText(owned)}`));
    });
  }

  /** Kleine Feier, wenn ein Familien-Bonus angeht (beim allerersten Mal mit „Neu!“-Karte). */
  private celebrateFamilies(counts: TraitCounts): void {
    const all = [
      ...TRAITS.map((tr) => ({ key: tr.family as Family | Role, on: traitBonus(tr, counts) > 0, label: familyName(tr.family), text: () => traitEffectText(tr, counts), card: 'family' })),
      ...ROLES.map((r) => ({ key: r as Family | Role, on: roleBonus(r, counts) > 0, label: roleName(r), text: () => roleEffectText(r, counts), card: 'roles' })),
    ];
    for (const e of all) {
      const was = this.activeFamilies.has(e.key);
      if (e.on && !was && this.phase === 'camp') {
        const toast = text(this, 360, 470, t('hint.familyOn', { family: e.label, text: e.text() }), 34, '#ffcf6e', true)
          .setOrigin(0.5).setDepth(35).setShadow(0, 3, '#000000', 6, false, true).setWordWrapWidth(660).setAlign('center');
        this.tweens.add({ targets: toast, scale: { from: 0.4, to: 1 }, duration: 350, ease: 'Back.out' });
        this.tweens.add({ targets: toast, alpha: 0, y: 420, delay: 1500, duration: 500, onComplete: () => toast.destroy() });
        this.sparks(360, 470, 12);
        const cards = this.newRuleCard(e.card);
        if (cards.length > 0) this.time.delayedCall(900, () => !this.modal && this.phase === 'camp' && this.showNewCards(cards));
      }
      if (e.on) this.activeFamilies.add(e.key);
      else this.activeFamilies.delete(e.key);
    }
  }

  /** Erklärung zu einem Feld oben (Familie oder Rolle). */
  private traitHint(key: Family | Role): string {
    const fam = TRAITS.find((tr) => tr.family === key);
    if (fam) return t('hud.familyHint', { family: familyName(fam.family), text: traitDescription(fam) });
    const role = key as Role;
    const rule = this.hero.leads === role ? `${roleRule(role)} ${t('hud.heroCounts', { hero: heroText(this.hero, 'name') })}.` : roleRule(role);
    return t('hud.roleHint', { name: roleName(role), text: roleDescription(role), rule });
  }

  private setHint(value: string): void {
    // Ohne eigene Nachricht zeigt der Hinweis den nächsten Schritt für Neulinge (falls aktiv).
    if (!value && this.phase === 'camp') value = this.coachStep()?.text ?? '';
    this.hint.setText(value);
    this.positionHint();
  }

  /** Hinweis unten auf der Wiese; zeigt der Pfeil auf die Bank, rückt er etwas höher. */
  private positionHint(): void {
    this.hint.setVisible(!this.infoPanel?.visible);
    const lift = this.coachArrow.visible && this.coachArrow.y < SHOP_TOP ? 60 : 0;
    this.hint.setY(FIELD_BOTTOM - 20 - lift - this.hint.height / 2);
  }

  private floatText(x: number, y: number, value: string, color: string): void {
    const t = this.add.text(x, y, value, { fontFamily: FONT, fontSize: '24px', color, fontStyle: 'bold' }).setOrigin(0.5).setDepth(16);
    t.setX(Phaser.Math.Clamp(x, t.width / 2 + 10, 710 - t.width / 2));
    this.tweens.add({ targets: t, y: y - 40, alpha: 0, duration: 900, onComplete: () => t.destroy() });
  }
}
