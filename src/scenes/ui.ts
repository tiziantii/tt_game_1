import Phaser from 'phaser';
import { music } from '../audio/music';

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

/**
 * Ein Rechteck mit runden Ecken (wirkt gemütlicher als harte Kanten).
 * Funktioniert wie ein normales Rechteck: Farbe, Rand und Größe lassen sich ändern.
 */
export class RoundRect extends Phaser.GameObjects.Graphics {
  private fillColor: number;
  private fillAlpha: number;
  private strokeWidth = 0;
  private strokeColor = 0xffffff;
  private strokeAlpha = 1;
  private ox = 0.5;
  private oy = 0.5;

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    public boxW: number,
    public boxH: number,
    fill: number,
    fillAlpha = 1,
    public radius = 16,
  ) {
    super(scene, { x, y });
    this.fillColor = fill;
    this.fillAlpha = fillAlpha;
    scene.add.existing(this);
    this.redraw();
  }

  setFill(color: number, alpha = this.fillAlpha): this {
    this.fillColor = color;
    this.fillAlpha = alpha;
    return this.redraw();
  }

  setStroke(width: number, color: number, alpha = 1): this {
    this.strokeWidth = width;
    this.strokeColor = color;
    this.strokeAlpha = alpha;
    return this.redraw();
  }

  setBoxOrigin(ox: number, oy: number): this {
    this.ox = ox;
    this.oy = oy;
    return this.redraw();
  }

  setBoxSize(w: number, h: number): this {
    this.boxW = w;
    this.boxH = h;
    return this.redraw();
  }

  /** Antippbar machen (die ganze Fläche). */
  makeInteractive(): this {
    this.setInteractive(new Phaser.Geom.Rectangle(-this.ox * this.boxW, -this.oy * this.boxH, this.boxW, this.boxH), Phaser.Geom.Rectangle.Contains);
    if (this.input) this.input.cursor = 'pointer';
    return this;
  }

  private redraw(): this {
    this.clear();
    const x = -this.ox * this.boxW;
    const y = -this.oy * this.boxH;
    const r = Math.max(0, Math.min(this.radius, this.boxW / 2, this.boxH / 2));
    if (this.boxW <= 0 || this.boxH <= 0) return this;
    this.fillStyle(this.fillColor, this.fillAlpha);
    if (r > 0) this.fillRoundedRect(x, y, this.boxW, this.boxH, r);
    else this.fillRect(x, y, this.boxW, this.boxH);
    if (this.strokeWidth > 0) {
      this.lineStyle(this.strokeWidth, this.strokeColor, this.strokeAlpha);
      if (r > 0) this.strokeRoundedRect(x, y, this.boxW, this.boxH, r);
      else this.strokeRect(x, y, this.boxW, this.boxH);
    }
    return this;
  }
}

export function roundRect(scene: Phaser.Scene, x: number, y: number, w: number, h: number, fill: number, fillAlpha = 1, radius = 16): RoundRect {
  return new RoundRect(scene, x, y, w, h, fill, fillAlpha, radius);
}

/** Etwas dunklere Variante einer Farbe (für Schatten unter Knöpfen). */
function darker(color: number, f = 0.65): number {
  const c = Phaser.Display.Color.IntegerToColor(color);
  return Phaser.Display.Color.GetColor(Math.round(c.red * f), Math.round(c.green * f), Math.round(c.blue * f));
}

export interface Button {
  container: Phaser.GameObjects.Container;
  label: Phaser.GameObjects.Text;
  setEnabled(enabled: boolean): void;
  setLabel(value: string): void;
  setColor(color: number): void;
}

/** Runder, weicher Knopf mit kleinem Schatten. Drücken lässt ihn kurz einsinken. */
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
  const radius = Math.min(h / 2, 26);
  const shadow = roundRect(scene, 0, 5, w, h, darker(color), 1, radius);
  const bg = roundRect(scene, 0, 0, w, h, color, 1, radius).setStroke(3, 0xffffff, 0.55);
  const shine = roundRect(scene, 0, -h / 4, w - 16, h / 2 - 8, 0xffffff, 0.14, radius);
  const label = text(scene, 0, 0, value, size, '#ffffff', true).setOrigin(0.5);
  label.setShadow(0, 2, '#00000066', 2, false, true);
  const container = scene.add.container(x, y, [shadow, bg, shine, label]);
  let enabled = true;
  bg.makeInteractive();
  bg.on('pointerdown', () => {
    if (!enabled) return;
    scene.tweens.add({ targets: container, scale: 0.94, duration: 70, yoyo: true });
    onClick();
  });
  return {
    container,
    label,
    setEnabled(value: boolean) {
      enabled = value;
      container.setAlpha(value ? 1 : 0.45);
    },
    setLabel(value: string) {
      label.setText(value);
    },
    setColor(c: number) {
      bg.setFill(c);
      shadow.setFill(darker(c));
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

/** Runder Knopf für Musik an/aus. Merkt sich die Wahl auch für das nächste Mal. */
export function muteButton(scene: Phaser.Scene, x: number, y: number): Phaser.GameObjects.Container {
  const bg = scene.add.circle(0, 0, 26, 0x2c3560).setStrokeStyle(3, 0xffffff, 0.55);
  const note = text(scene, 0, 0, '♪', 30, '#ffcf6e', true).setOrigin(0.5);
  const slash = scene.add.rectangle(0, 0, 44, 5, 0xff7a7a).setAngle(-45);
  const show = () => {
    slash.setVisible(music.muted);
    note.setAlpha(music.muted ? 0.45 : 1);
  };
  show();
  bg.setInteractive({ useHandCursor: true }).on('pointerdown', () => {
    music.unlock();
    music.toggleMuted();
    show();
  });
  return scene.add.container(x, y, [bg, note, slash]);
}
