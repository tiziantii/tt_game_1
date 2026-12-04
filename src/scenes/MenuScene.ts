import Phaser from 'phaser';
import { HEROES, heroText, perkName, perkText, type Hero } from '../game/heroes';
import { LANG_STORAGE_KEY, getLang, pct, setLang, t } from '../game/i18n';
import {
  HERO_DAMAGE_PER_LEVEL,
  UPGRADES,
  buyUpgrade,
  heroExp,
  heroLevel,
  isHeroUnlocked,
  loadMeta,
  nextPerk,
  saveMeta,
  unlockHero,
  upgradeCost,
  upgradeLevel,
  upgradeName,
  upgradeText,
  type MetaState,
} from '../game/meta';
import { heroSprite, pixelSprite, preloadSprites } from './sprites';
import { music } from '../audio/music';
import { browserStore } from './storage';
import { button, muteButton, roundRect, text } from './ui';

// Startbildschirm: Held auswählen. Neue Helden aus heroes.ts erscheinen hier automatisch.
// Am Anfang ist nur der erste Held frei, die anderen schaltet man mit Mondsteinen frei.
// Dazu der Fortschritt über alle Runden: Heldenstufe mit Talenten und die Werkstatt.
// Oben kann man die Sprache wechseln (Englisch ist Standard).

const STONE = 0x9fd4ff;

export class MenuScene extends Phaser.Scene {
  private meta!: MetaState;
  private modal: Phaser.GameObjects.Container | null = null;

  constructor() {
    super('Menu');
  }

  preload(): void {
    preloadSprites(this);
  }

  create(data: { open?: string } = {}): void {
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

    text(this, width / 2, 112, t('game.title'), 56, '#ffcf6e', true).setOrigin(0.5);
    muteButton(this, width - 44, 44);
    // Sprache wechseln
    button(this, width - 128, 44, 84, 50, t('lang.switch'), 0x5b6aa8, () => this.switchLanguage(), 22);
    // Mondsteine (Währung über alle Runden)
    roundRect(this, 110, 44, 180, 54, 0x232a4a, 1, 20).setStroke(3, STONE);
    const stone = this.add.star(48, 44, 6, 7, 16, STONE).setStrokeStyle(2, 0xffffff);
    this.tweens.add({ targets: stone, angle: 360, duration: 4000, repeat: -1 });
    text(this, 72, 44, `${this.meta.mondsteine}`, 28, '#bfe3ff', true).setOrigin(0, 0.5);

    text(this, width / 2, 170, t('game.tagline'), 26, '#dfe6ff').setOrigin(0.5);
    text(this, width / 2, 222, t('menu.chooseHero'), 32, '#ffffff', true).setOrigin(0.5);

    const cardH = 262;
    HEROES.forEach((hero, i) => this.heroCard(hero, 258 + cardH / 2 + i * (cardH + 16), cardH));

    button(this, width / 2, 1155, 440, 76, t('menu.workshop'), 0x5b6aa8, () => this.showWorkshop(), 32);
    const best = this.meta.stats.bestWave;
    text(this, width / 2, height - 40, best > 0 ? t('menu.best', { n: best }) : t('menu.footer'), 22, '#8f9bc8').setOrigin(0.5);
    if (data.open === 'workshop') this.showWorkshop();
  }

  private switchLanguage(): void {
    const next = getLang() === 'en' ? 'de' : 'en';
    setLang(next);
    try {
      window.localStorage.setItem(LANG_STORAGE_KEY, next);
    } catch {
      // ohne Speicher gilt die Sprache nur bis zum Neuladen
    }
    document.title = t('game.title');
    document.documentElement.lang = next;
    this.scene.restart();
  }

  private start(hero: Hero): void {
    if (this.modal || !isHeroUnlocked(this.meta, hero.id)) return;
    this.scene.start('Battle', { heroId: hero.id });
  }

  private heroCard(hero: Hero, y: number, cardH: number): void {
    const { width } = this.scale;
    const top = y - cardH / 2;
    const unlocked = isHeroUnlocked(this.meta, hero.id);
    const card = roundRect(this, width / 2, y, 640, cardH, unlocked ? 0x2c3560 : 0x22284a, 1, 28).setStroke(4, unlocked ? hero.color : 0x4a5590);
    this.add.circle(118, top + 76, 44, unlocked ? hero.color : 0x3a4470).setStrokeStyle(5, 0xffffff);
    // Pixel-Figur des Helden; ohne Bild bleibt der Anfangsbuchstabe. Sie wippt fröhlich.
    const img = pixelSprite(this, heroSprite(hero.id), 118, top + 76, 5, 44);
    if (img && unlocked) this.tweens.add({ targets: img, y: img.y - 6, duration: 600, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
    else if (img) img.setTint(0x555a70);
    else text(this, 118, top + 76, heroText(hero, 'name')[0], 44, '#1d2440', true).setOrigin(0.5);
    text(this, 182, top + 22, heroText(hero, 'name'), 32, unlocked ? '#ffffff' : '#8e98c8', true);
    text(this, 182, top + 62, heroText(hero, 'title'), 21, '#c9d2f5');
    const short = t('menu.short', { aura: heroText(hero, 'aura'), special: heroText(hero, 'special') });
    const btnY = y + cardH / 2 - 36;

    if (unlocked) {
      // Heldenstufe mit EXP-Balken
      const info = heroLevel(heroExp(this.meta, hero.id));
      text(this, 182, top + 104, t('menu.level', { n: info.level }), 21, '#9dffb0', true).setOrigin(0, 0.5);
      roundRect(this, 300, top + 104, 300, 20, 0x232a4a, 1, 10).setBoxOrigin(0, 0.5).setStroke(2, 0x9dffb0);
      const fill = info.needed === 0 ? 1 : info.exp / info.needed;
      if (fill > 0) roundRect(this, 301, top + 104, 298 * fill, 16, 0x2f9e5a, 1, 8).setBoxOrigin(0, 0.5);
      text(this, 450, top + 104, info.needed === 0 ? t('common.max') : `${info.exp}/${info.needed}`, 15, '#ffffff', true).setOrigin(0.5);
      const next = nextPerk(hero, info.level);
      text(this, 70, top + 132, short, 20, '#ffffff').setWordWrapWidth(580).setAlign('left');
      text(this, 70, top + 162, next ? t('menu.nextPerk', { n: next.level, name: perkName(hero, next) }) : t('menu.allPerks'), 18, '#ffe7a8').setWordWrapWidth(580).setAlign('left');
      card.makeInteractive().on('pointerdown', () => this.start(hero));
      button(this, 210, btnY, 200, 54, t('menu.details'), 0x5b6aa8, () => this.showDetails(hero), 24);
      button(this, width / 2 + 160, btnY, 240, 54, t('menu.play'), 0xe0763a, () => this.start(hero), 28);
    } else {
      text(this, 182, top + 104, t('menu.locked'), 21, '#8e98c8', true).setOrigin(0, 0.5);
      text(this, 70, top + 132, short, 20, '#8e98c8').setWordWrapWidth(580).setAlign('left');
      text(this, 70, top + 162, t('menu.lockedHint'), 18, '#8e98c8').setWordWrapWidth(580).setAlign('left');
      button(this, 210, btnY, 200, 54, t('menu.details'), 0x5b6aa8, () => this.showDetails(hero), 24);
      const buy = button(this, width / 2 + 160, btnY, 260, 54, t('menu.unlock', { cost: hero.price }), 0x2f9e5a, () => {
        if (unlockHero(this.meta, hero.id)) {
          saveMeta(browserStore(), this.meta);
          this.scene.restart();
        }
      }, 22);
      buy.setEnabled(this.meta.mondsteine >= hero.price);
    }
  }

  // ---------- Fenster ----------

  private closeModal(): void {
    this.modal?.destroy();
    this.modal = null;
  }

  private openModal(title: string, subtitle: string): Phaser.GameObjects.Container {
    this.closeModal();
    const m = this.add.container(0, 0).setDepth(40);
    m.add(this.add.rectangle(360, 640, 720, 1280, 0x0b0e1c, 0.94).setInteractive());
    m.add(text(this, 360, 110, title, 38, '#ffcf6e', true).setOrigin(0.5));
    m.add(text(this, 360, 150, subtitle, 21, '#dfe6ff').setOrigin(0.5, 0).setWordWrapWidth(640));
    this.modal = m;
    return m;
  }

  /** Held im Detail: Aura, Fähigkeit, Waffe und alle Talente (gelernte leuchten). */
  private showDetails(hero: Hero): void {
    const { level } = heroLevel(heroExp(this.meta, hero.id));
    const info = t('menu.heroInfo', {
      aura: heroText(hero, 'aura'),
      auraText: heroText(hero, 'auraText'),
      special: heroText(hero, 'special'),
      specialText: heroText(hero, 'specialText'),
      weapon: t(`weapon.${hero.attack.weapon}`),
    });
    const m = this.openModal(`${heroText(hero, 'name')} · ${t('menu.level', { n: level })}`, info);
    m.add(text(this, 360, 330, t('menu.perLevel', { p: pct(HERO_DAMAGE_PER_LEVEL), now: pct(HERO_DAMAGE_PER_LEVEL * (level - 1)) }), 19, '#9dffb0').setOrigin(0.5, 0).setWordWrapWidth(640));
    hero.perks.forEach((perk, i) => {
      const learned = perk.level <= level;
      const y = 470 + i * 120;
      m.add(roundRect(this, 360, y, 640, 106, learned ? 0x3a4a2a : 0x232a4a, 1, 22).setStroke(4, learned ? 0x9dffb0 : 0x3a4470));
      m.add(text(this, 64, y - 38, t('menu.level', { n: perk.level }), 19, learned ? '#9dffb0' : '#6d78a8', true));
      m.add(text(this, 200, y - 40, perkName(hero, perk), 24, learned ? '#ffffff' : '#8e98c8', true));
      const desc = learned ? perkText(hero, perk) : t('menu.perkLocked', { text: perkText(hero, perk) });
      m.add(text(this, 64, y - 4, desc, 19, learned ? '#ffe7a8' : '#6d78a8').setWordWrapWidth(590).setAlign('left'));
    });
    m.add(button(this, 360, 1160, 300, 76, t('common.back'), 0x5b6aa8, () => this.closeModal(), 30).container);
  }

  /** Werkstatt: Mondsteine für dauerhafte Verbesserungen des Lagers ausgeben. */
  private showWorkshop(): void {
    const m = this.openModal(t('menu.workshop'), t('menu.workshopInfo', { n: this.meta.mondsteine }));
    UPGRADES.forEach((up, i) => {
      const level = upgradeLevel(this.meta, up.id);
      const cost = upgradeCost(this.meta, up);
      const y = 340 + i * 160;
      m.add(roundRect(this, 360, y, 640, 140, 0x2c3560, 1, 22).setStroke(4, level > 0 ? STONE : 0x3a4470));
      m.add(text(this, 60, y - 50, upgradeName(up), 26, '#ffffff', true));
      m.add(text(this, 60, y - 12, t('menu.upgradeLevel', { n: level, max: up.costs.length }), 18, '#bfe3ff', true));
      m.add(text(this, 60, y + 16, level > 0 ? upgradeText(up, level) : t('menu.nextUpgrade', { text: upgradeText(up, 1) }), 19, '#dfe6ff').setWordWrapWidth(380).setAlign('left'));
      if (cost === null) {
        m.add(text(this, 560, y, t('menu.done'), 26, '#9dffb0', true).setOrigin(0.5));
        return;
      }
      const btn = button(this, 560, y, 190, 70, `${cost} ◆`, 0x2f9e5a, () => {
        if (buyUpgrade(this.meta, up.id)) {
          saveMeta(browserStore(), this.meta);
          this.scene.restart({ open: 'workshop' });
        }
      }, 28);
      btn.setEnabled(this.meta.mondsteine >= cost);
      m.add(btn.container);
    });
    m.add(text(this, 360, 1010, t('menu.skinsSoon'), 19, '#8f9bc8').setOrigin(0.5).setWordWrapWidth(640));
    m.add(button(this, 360, 1140, 300, 76, t('common.back'), 0x5b6aa8, () => this.closeModal(), 30).container);
  }
}
