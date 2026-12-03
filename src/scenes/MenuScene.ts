import Phaser from 'phaser';
import { HEROES } from '../game/heroes';
import { heroSprite, pixelSprite, preloadSprites } from './sprites';
import { music } from '../audio/music';
import { button, muteButton, roundRect, text } from './ui';

// Startbildschirm: Held auswählen. Neue Helden aus heroes.ts erscheinen hier automatisch.

export class MenuScene extends Phaser.Scene {
  constructor() {
    super('Menu');
  }

  preload(): void {
    preloadSprites(this);
  }

  create(): void {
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
    text(this, width / 2, 180, 'Beschütze dein Lagerfeuer durch die Nacht!', 28, '#dfe6ff').setOrigin(0.5);
    text(this, width / 2, 260, 'Wähle deinen Helden', 34, '#ffffff', true).setOrigin(0.5);

    const cardH = 360;
    HEROES.forEach((hero, i) => {
      const y = 330 + cardH / 2 + i * (cardH + 30);
      const card = roundRect(this, width / 2, y, 640, cardH, 0x2c3560, 1, 30).setStroke(4, hero.color);
      this.add.circle(130, y - 70, 46, hero.color).setStrokeStyle(5, 0xffffff);
      // Pixel-Figur des Helden; ohne Bild bleibt der Anfangsbuchstabe.
      if (!pixelSprite(this, heroSprite(hero.id), 130, y - 70, 5, 44)) text(this, 130, y - 70, hero.name[0], 44, '#1d2440', true).setOrigin(0.5);
      text(this, 200, y - 105, hero.name, 36, '#ffffff', true);
      text(this, 200, y - 60, hero.title, 24, '#c9d2f5');
      const info = text(
        this,
        80,
        y - 20,
        `Aura – ${hero.aura.name}: ${hero.aura.text}\nFähigkeit – ${hero.special.name}: ${hero.special.text}`,
        23,
        '#ffffff',
      );
      info.setAlign('left').setWordWrapWidth(560).setLineSpacing(8);
      card.makeInteractive().on('pointerdown', () => this.scene.start('Battle', { heroId: hero.id }));
      button(this, width / 2 + 180, y + 135, 220, 56, 'Spielen', 0xe0763a, () => this.scene.start('Battle', { heroId: hero.id }), 28);
    });

    text(this, width / 2, height - 60, 'Testversion · weitere Helden folgen', 22, '#8f9bc8').setOrigin(0.5);
  }
}
