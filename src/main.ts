import Phaser from 'phaser';
import { GameScene } from './scenes/GameScene';

// Startpunkt des Spiels. Hier wird nur eingestellt, WIE das Spiel läuft
// (Größe, Skalierung fürs Handy). WAS passiert, steht in den Szenen.
new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  backgroundColor: '#7ec8a9',
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
    width: 720,
    height: 1280, // Hochformat: passt zum Halten mit einer Hand
  },
  input: { activePointers: 2 },
  scene: [GameScene],
});
