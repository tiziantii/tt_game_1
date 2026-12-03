import Phaser from 'phaser';

// Kleine Bausteine für Knöpfe und Texte, damit alle Szenen gleich aussehen.

export const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

export function text(
  scene: Phaser.Scene,
  x: number,
  y: number,
  value: string,
  size: number,
  color = '#ffffff',
  bold = false,
): Phaser.GameObjects.Text {
  return scene.add.text(x, y, value, {
    fontFamily: FONT,
    fontSize: `${size}px`,
    color,
    fontStyle: bold ? 'bold' : 'normal',
    align: 'center',
  });
}

export interface Button {
  container: Phaser.GameObjects.Container;
  bg: Phaser.GameObjects.Rectangle;
  label: Phaser.GameObjects.Text;
  setEnabled(enabled: boolean): void;
  setLabel(value: string): void;
}

export function button(
  scene: Phaser.Scene,
  x: number,
  y: number,
  w: number,
  h: number,
  value: string,
  color: number,
  onClick: () => void,
  size = 30,
): Button {
  const bg = scene.add.rectangle(0, 0, w, h, color).setStrokeStyle(4, 0xffffff, 0.8);
  const label = text(scene, 0, 0, value, size, '#ffffff', true).setOrigin(0.5);
  const container = scene.add.container(x, y, [bg, label]);
  let enabled = true;
  bg.setInteractive({ useHandCursor: true });
  bg.on('pointerdown', () => {
    if (!enabled) return;
    scene.tweens.add({ targets: container, scale: 0.94, duration: 70, yoyo: true });
    onClick();
  });
  return {
    container,
    bg,
    label,
    setEnabled(value: boolean) {
      enabled = value;
      container.setAlpha(value ? 1 : 0.45);
    },
    setLabel(value: string) {
      label.setText(value);
    },
  };
}

/** Kleine gezeichnete Flamme, z. B. als Symbol für Glut. */
export function flame(scene: Phaser.Scene, x: number, y: number, scale = 1): Phaser.GameObjects.Container {
  // Formen werden um ihre Mitte gezeichnet: Spitze oben, runder Bauch unten.
  const outer = scene.add.triangle(0, -8, 13, 0, 0, 26, 26, 26, 0xe8553d);
  const base = scene.add.circle(0, 6, 13, 0xe8553d);
  const tip = scene.add.triangle(0, 2, 7, 0, 0, 14, 14, 14, 0xffd35a);
  const inner = scene.add.circle(0, 9, 7, 0xffd35a);
  return scene.add.container(x, y, [outer, base, tip, inner]).setScale(scale);
}
