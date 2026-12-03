import Phaser from 'phaser';
import { BattleScene } from './scenes/BattleScene';
import { MenuScene } from './scenes/MenuScene';
import { music } from './audio/music';

// Startpunkt des Spiels. Hier wird nur eingestellt, WIE das Spiel läuft
// (Größe, Skalierung fürs Handy). WAS passiert, steht in den Szenen.
const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  backgroundColor: '#1d2440',
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
    width: 720,
    height: 1280, // Hochformat: passt zum Halten mit einer Hand
  },
  input: { activePointers: 2 },
  scene: [MenuScene, BattleScene],
});

// Browser erlauben Ton erst nach dem ersten Antippen: dann die Musik starten.
window.addEventListener('pointerdown', () => music.unlock(), { capture: true });
window.addEventListener('keydown', () => music.unlock(), { capture: true });

// Nur beim Entwickeln: Zugriff für automatische Tests im Browser.
if (import.meta.env.DEV) (window as unknown as { game: Phaser.Game }).game = game;
