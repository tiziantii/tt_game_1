import Phaser from 'phaser';
import { randomFruit, type EvoPath, type Fruit } from '../game/fruits';
import { emptyCounts, formFor, type MonsterForm } from '../game/evolution';

// Erste Mini-Szene: Das Monster folgt dem Finger (oder der Maus) und frisst
// Früchte. Je nachdem, was es frisst, entwickelt es sich. Alles ist noch mit
// einfachen Formen gezeichnet; echte Grafiken kommen später vom Art-Team.

const PATH_COLORS: Record<EvoPath, number> = {
  feuer: 0xff7a59,
  wasser: 0x5aa9e6,
  pflanze: 0x8bd450,
};
const PATH_NAMES: Record<EvoPath, string> = {
  feuer: 'Feuer',
  wasser: 'Wasser',
  pflanze: 'Pflanze',
};

const MAX_FRUITS = 6;
const SPEED = 520; // Pixel pro Sekunde

export class GameScene extends Phaser.Scene {
  private monster!: Phaser.GameObjects.Container;
  private body!: Phaser.GameObjects.Arc;
  private target = new Phaser.Math.Vector2(360, 800);
  private fruits: { sprite: Phaser.GameObjects.Arc; fruit: Fruit }[] = [];
  private counts = emptyCounts();
  private form: MonsterForm = { stage: 0, path: null };
  private hud!: Phaser.GameObjects.Text;

  constructor() {
    super('Game');
  }

  create(): void {
    const { width, height } = this.scale;

    // Wiese
    this.add.rectangle(width / 2, height / 2 + 10, width - 40, height - 260, 0x9ad9b8).setStrokeStyle(6, 0x5fae8a);

    this.add
      .text(width / 2, 50, 'Monster-Hüter', { fontFamily: 'sans-serif', fontSize: '48px', color: '#ffffff', fontStyle: 'bold' })
      .setOrigin(0.5, 0)
      .setShadow(0, 3, '#3c7a5e', 0, false, true);
    this.hud = this.add
      .text(width / 2, height - 70, '', { fontFamily: 'sans-serif', fontSize: '30px', color: '#21483a', align: 'center' })
      .setOrigin(0.5);

    this.monster = this.createMonster(width / 2, height / 2 + 100);
    this.target.set(this.monster.x, this.monster.y);

    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => this.target.set(p.worldX, p.worldY));
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (p.isDown || !p.wasTouch) this.target.set(p.worldX, p.worldY);
    });

    this.time.addEvent({ delay: 900, loop: true, callback: () => this.spawnFruit() });
    for (let i = 0; i < 3; i++) this.spawnFruit();
    this.updateHud();
  }

  update(_time: number, delta: number): void {
    // Monster bewegt sich sanft zum Ziel
    const dx = this.target.x - this.monster.x;
    const dy = this.target.y - this.monster.y;
    const dist = Math.hypot(dx, dy);
    const step = (SPEED * delta) / 1000;
    if (dist > 2) {
      const f = Math.min(1, step / dist);
      this.monster.x += dx * f;
      this.monster.y += dy * f;
      this.monster.scaleX = (dx < 0 ? -1 : 1) * Math.abs(this.monster.scaleX);
    }

    // Fressen
    const reach = 50 + this.form.stage * 15;
    this.fruits = this.fruits.filter(({ sprite, fruit }) => {
      if (Phaser.Math.Distance.Between(sprite.x, sprite.y, this.monster.x, this.monster.y) > reach) return true;
      this.eat(fruit, sprite);
      return false;
    });
  }

  private createMonster(x: number, y: number): Phaser.GameObjects.Container {
    this.body = this.add.circle(0, 0, 50, 0xc9a7f0).setStrokeStyle(5, 0x5b3f7a);
    const eyeL = this.add.circle(-18, -12, 12, 0xffffff);
    const eyeR = this.add.circle(18, -12, 12, 0xffffff);
    const pupilL = this.add.circle(-15, -10, 6, 0x222222);
    const pupilR = this.add.circle(21, -10, 6, 0x222222);
    const mouth = this.add.arc(0, 12, 14, 20, 160, false, 0x5b3f7a);
    const c = this.add.container(x, y, [this.body, eyeL, eyeR, pupilL, pupilR, mouth]);
    this.tweens.add({ targets: c, scaleY: { from: 1, to: 0.92 }, duration: 450, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
    return c;
  }

  private spawnFruit(): void {
    if (this.fruits.length >= MAX_FRUITS) return;
    const { width, height } = this.scale;
    const fruit = randomFruit();
    const x = Phaser.Math.Between(80, width - 80);
    const y = Phaser.Math.Between(220, height - 200);
    const sprite = this.add.circle(x, y, 22, fruit.color).setStrokeStyle(4, 0xffffff).setScale(0);
    this.tweens.add({ targets: sprite, scale: 1, duration: 300, ease: 'Back.out' });
    this.fruits.push({ sprite, fruit });
  }

  private eat(fruit: Fruit, sprite: Phaser.GameObjects.Arc): void {
    this.tweens.add({ targets: sprite, scale: 0, alpha: 0, duration: 150, onComplete: () => sprite.destroy() });
    this.counts[fruit.path] += 1;
    const before = this.form;
    this.form = formFor(this.counts, this.form);
    if (this.form.stage !== before.stage || this.form.path !== before.path) this.evolve();
    this.updateHud();
  }

  private evolve(): void {
    const color = this.form.path ? PATH_COLORS[this.form.path] : 0xc9a7f0;
    this.body.setFillStyle(color);
    const size = 1 + this.form.stage * 0.3;
    this.tweens.add({ targets: this.monster, scaleX: size * Math.sign(this.monster.scaleX || 1), duration: 400, ease: 'Back.out' });
    this.cameras.main.flash(200, 255, 255, 255);
  }

  private updateHud(): void {
    const { feuer, wasser, pflanze } = this.counts;
    const formText = this.form.path ? `${PATH_NAMES[this.form.path]}-Monster, Stufe ${this.form.stage}` : 'Baby-Monster';
    this.hud.setText(`${formText}\nFeuer ${feuer} · Wasser ${wasser} · Pflanze ${pflanze}`);
  }
}
