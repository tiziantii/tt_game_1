import Phaser from 'phaser';
import { allSpriteKeys } from '../game/sprites';

export { FIRE_SPRITE, TREE_SPRITE, allySprite, enemyScale, enemySprite, heroSprite } from '../game/sprites';

// Pixel-Figuren laden und anzeigen. Welche Bilder es gibt, steht in src/game/sprites.ts.
// Fehlt ein Bild, zeigt das Spiel wieder den alten Kreis mit Buchstaben.

/** Im preload() einer Szene aufrufen. Lädt jedes Bild nur einmal. */
export function preloadSprites(scene: Phaser.Scene): void {
  for (const key of allSpriteKeys()) {
    if (!scene.textures.exists(key)) scene.load.image(key, `assets/sprites/${key}.png`);
  }
  // Pixel-Grafik soll beim Vergrößern scharf bleiben, nicht verschwommen.
  scene.load.once(Phaser.Loader.Events.COMPLETE, () => {
    for (const key of allSpriteKeys()) {
      if (scene.textures.exists(key)) scene.textures.get(key).setFilter(Phaser.Textures.FilterMode.NEAREST);
    }
  });
}

/**
 * Zeigt eine Pixel-Figur. Die Füße stehen auf dem Punkt (x, y) + footOffset,
 * damit die Figur auf ihrem Platz „steht“ statt darüber zu schweben.
 * Gibt null zurück, wenn das Bild fehlt.
 */
export function pixelSprite(scene: Phaser.Scene, key: string, x: number, y: number, scale: number, footOffset = 0): Phaser.GameObjects.Image | null {
  if (!scene.textures.exists(key)) return null;
  return scene.add.image(x, y + footOffset, key).setOrigin(0.5, 1).setScale(scale);
}
