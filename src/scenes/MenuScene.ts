import Phaser from 'phaser';
import { HEROES, type Hero } from '../game/heroes';
import {
  HERO_DAMAGE_PER_LEVEL,
  UPGRADES,
  buyUpgrade,
  heroExp,
  heroLevel,
  loadMeta,
  nextPerk,
  saveMeta,
  upgradeCost,
  upgradeLevel,
  type MetaState,
} from '../game/meta';
import { heroSprite, pixelSprite, preloadSprites } from './sprites';
import { music } from '../audio/music';
import { browserStore } from './storage';
import { button, muteButton, roundRect, text } from './ui';

// Startbildschirm: Held auswählen. Neue Helden aus heroes.ts erscheinen hier automatisch.
// Dazu der Fortschritt über alle Runden: Mondsteine, Heldenstufe mit Talenten und die Werkstatt.

const STONE = 0x9fd4ff;

export class MenuScene extends Phaser.Scene {
  private meta!: MetaState;
  private modal: Phaser.GameObjects.Container | null = null;
  private stoneText!: Phaser.GameObjects.Text;

  constructor() {
    super('Menu');
  }

  preload(): void {
    preloadSprites(this);
  }

  create(): void {
    this.meta = loadMeta(browserStore());
    this.modal = null;
    const { width, height } = this.scale;
    this.add.rectangle(width / 2, height / 2, width, height, 0x1d2440);
    music.play('camp');
    // ein paar Sterne
    for (let i = 0; i < 40; i++) {
      const star = this.add.circle(Phaser.Math.Between(0, width), Phaser.Math.Between(0, height * 0.6), Phaser.Math.Between(1, 3), 0xfff6d5, 0.8);
      this.tweens.add({ targets: star, alpha: 0.2, duration: Phaser.Math.Between(800, 2000), yoyo: true, repeat: -1 });
    }

    text(this, width / 2, 110, 'Lagerfeuer-Helden', 58, '#ffcf6e', true).setOrigin(0.5);
    muteButton(this, width - 44, 44);
    // Mondsteine (Währung über alle Runden)
    roundRect(this, 110, 44, 180, 54, 0x232a4a, 1, 20).setStroke(3, STONE);
    const stone = this.add.star(48, 44, 6, 7, 16, STONE).setStrokeStyle(2, 0xffffff);
    this.tweens.add({ targets: stone, angle: 360, duration: 4000, repeat: -1 });
    this.stoneText = text(this, 72, 44, '', 28, '#bfe3ff', true).setOrigin(0, 0.5);
    this.refreshStones();

    text(this, width / 2, 172, 'Beschütze dein Lagerfeuer durch die Nacht!', 28, '#dfe6ff').setOrigin(0.5);
    text(this, width / 2, 232, 'Wähle deinen Helden', 34, '#ffffff', true).setOrigin(0.5);

    const cardH = 390;
    HEROES.forEach((hero, i) => this.heroCard(hero, 280 + cardH / 2 + i * (cardH + 24), cardH));

    button(this, width / 2, 1165, 440, 80, 'Werkstatt', 0x5b6aa8, () => this.showWorkshop(), 32);
    const best = this.meta.stats.bestWave;
    text(this, width / 2, height - 40, best > 0 ? `Beste Runde: ${best} Wellen · weitere Helden folgen` : 'Testversion · weitere Helden folgen', 22, '#8f9bc8').setOrigin(0.5);
  }

  private refreshStones(): void {
    this.stoneText.setText(`${this.meta.mondsteine}`);
  }

  private heroCard(hero: Hero, y: number, cardH: number): void {
    const { width } = this.scale;
    const top = y - cardH / 2;
    const card = roundRect(this, width / 2, y, 640, cardH, 0x2c3560, 1, 30).setStroke(4, hero.color);
    this.add.circle(130, top + 85, 46, hero.color).setStrokeStyle(5, 0xffffff);
    // Pixel-Figur des Helden; ohne Bild bleibt der Anfangsbuchstabe. Sie wippt fröhlich.
    const img = pixelSprite(this, heroSprite(hero.id), 130, top + 85, 5, 44);
    if (img) this.tweens.add({ targets: img, y: img.y - 6, duration: 600, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
    else text(this, 130, top + 85, hero.name[0], 44, '#1d2440', true).setOrigin(0.5);
    text(this, 200, top + 28, hero.name, 34, '#ffffff', true);
    text(this, 200, top + 70, hero.title, 22, '#c9d2f5');

    // Heldenstufe mit EXP-Balken
    const info = heroLevel(heroExp(this.meta, hero.id));
    text(this, 200, top + 106, `Stufe ${info.level}`, 22, '#9dffb0', true).setOrigin(0, 0.5);
    roundRect(this, 300, top + 106, 300, 20, 0x232a4a, 1, 10).setBoxOrigin(0, 0.5).setStroke(2, 0x9dffb0);
    const fill = info.needed === 0 ? 1 : info.exp / info.needed;
    if (fill > 0) roundRect(this, 301, top + 106, 298 * fill, 16, 0x2f9e5a, 1, 8).setBoxOrigin(0, 0.5);
    text(this, 450, top + 106, info.needed === 0 ? 'max' : `${info.exp}/${info.needed}`, 15, '#ffffff', true).setOrigin(0.5);

    const desc = text(
      this,
      80,
      top + 140,
      `Aura – ${hero.aura.name}: ${hero.aura.text}\nFähigkeit – ${hero.special.name}: ${hero.special.text}`,
      21,
      '#ffffff',
    );
    desc.setAlign('left').setWordWrapWidth(560).setLineSpacing(6);
    const next = nextPerk(hero, info.level);
    const nextLine = next ? `Nächstes Talent auf Stufe ${next.level}: ${next.name}` : 'Alle Talente gelernt!';
    text(this, 80, top + 278, nextLine, 19, '#ffe7a8').setWordWrapWidth(560).setAlign('left');

    card.makeInteractive().on('pointerdown', () => !this.modal && this.scene.start('Battle', { heroId: hero.id }));
    button(this, 220, y + cardH / 2 - 44, 220, 60, 'Talente', 0x5b6aa8, () => this.showPerks(hero), 26);
    button(this, width / 2 + 160, y + cardH / 2 - 44, 240, 60, 'Spielen', 0xe0763a, () => !this.modal && this.scene.start('Battle', { heroId: hero.id }), 30);
  }

  // ---------- Fenster ----------

  private closeModal(): void {
    this.modal?.destroy();
    this.modal = null;
  }

  private openModal(title: string, subtitle: string): Phaser.GameObjects.Container {
    this.closeModal();
    const m = this.add.container(0, 0).setDepth(40);
    m.add(this.add.rectangle(360, 640, 720, 1280, 0x0b0e1c, 0.9).setInteractive());
    m.add(text(this, 360, 180, title, 44, '#ffcf6e', true).setOrigin(0.5));
    m.add(text(this, 360, 215, subtitle, 22, '#dfe6ff').setOrigin(0.5, 0).setWordWrapWidth(640));
    this.modal = m;
    return m;
  }

  /** Alle Talente des Helden: gelernte leuchten, die anderen sind noch verschlossen. */
  private showPerks(hero: Hero): void {
    const { level } = heroLevel(heroExp(this.meta, hero.id));
    const bonus = Math.round(HERO_DAMAGE_PER_LEVEL * (level - 1) * 100);
    const m = this.openModal(`${hero.name} · Stufe ${level}`, `Jede Stufe: +${Math.round(HERO_DAMAGE_PER_LEVEL * 100)} % Schaden für den Helden (jetzt +${bonus} %).\nHelden-EXP gibt es nach jeder Runde mit diesem Helden.`);
    hero.perks.forEach((perk, i) => {
      const learned = perk.level <= level;
      const y = 380 + i * 140;
      m.add(roundRect(this, 360, y, 640, 124, learned ? 0x3a4a2a : 0x232a4a, 1, 22).setStroke(4, learned ? 0x9dffb0 : 0x3a4470));
      m.add(text(this, 70, y - 42, `Stufe ${perk.level}`, 20, learned ? '#9dffb0' : '#6d78a8', true));
      m.add(text(this, 190, y - 42, perk.name, 26, learned ? '#ffffff' : '#8e98c8', true));
      m.add(text(this, 70, y - 4, learned ? perk.text : `Noch verschlossen: ${perk.text}`, 20, learned ? '#ffe7a8' : '#6d78a8').setWordWrapWidth(580).setAlign('left'));
    });
    m.add(button(this, 360, 1130, 300, 80, 'Zurück', 0x5b6aa8, () => this.closeModal(), 30).container);
  }

  /** Werkstatt: Mondsteine für dauerhafte Verbesserungen des Lagers ausgeben. */
  private showWorkshop(): void {
    const m = this.openModal('Werkstatt', `Mondsteine verdienst du in jeder Runde. Verbesserungen gelten für alle Helden.\nDu hast ${this.meta.mondsteine} Mondsteine.`);
    UPGRADES.forEach((up, i) => {
      const level = upgradeLevel(this.meta, up.id);
      const cost = upgradeCost(this.meta, up);
      const y = 400 + i * 160;
      m.add(roundRect(this, 360, y, 640, 140, 0x2c3560, 1, 22).setStroke(4, level > 0 ? STONE : 0x3a4470));
      m.add(text(this, 60, y - 50, up.name, 26, '#ffffff', true));
      m.add(text(this, 60, y - 12, `Stufe ${level}/${up.costs.length}`, 18, '#bfe3ff', true));
      m.add(text(this, 60, y + 16, level > 0 ? up.text(level) : `Nächste Stufe: ${up.text(1)}`, 19, '#dfe6ff').setWordWrapWidth(380).setAlign('left'));
      if (cost === null) {
        m.add(text(this, 560, y, 'Fertig!', 26, '#9dffb0', true).setOrigin(0.5));
        return;
      }
      const btn = button(this, 560, y, 190, 70, `${cost} ◆`, 0x2f9e5a, () => {
        if (buyUpgrade(this.meta, up.id)) {
          saveMeta(browserStore(), this.meta);
          this.refreshStones();
          this.showWorkshop();
        }
      }, 28);
      btn.setEnabled(this.meta.mondsteine >= cost);
      m.add(btn.container);
    });
    m.add(text(this, 360, 1040, 'Später gibt es hier auch neue Kleidung (Skins) für die Helden.', 19, '#8f9bc8').setOrigin(0.5));
    m.add(button(this, 360, 1130, 300, 80, 'Zurück', 0x5b6aa8, () => this.closeModal(), 30).container);
  }
}
