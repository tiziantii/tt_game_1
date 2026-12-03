import Phaser from 'phaser';
import { BattleScene } from './scenes/BattleScene';
import { MenuScene } from './scenes/MenuScene';

// Startpunkt des Spiels. Hier wird nur eingestellt, WIE das Spiel läuft
// (Größe, Skalierung fürs Handy). WAS passiert, steht in den Szenen.
new Phaser.Game({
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
