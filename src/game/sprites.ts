import { ALLIES } from './allies';
import { ENEMIES } from './enemies';
import { HEROES } from './heroes';

// Namen der Pixel-Bilder. Jede Figur ist ein kleines PNG (16 × 16 Pixel, Bosse 24 × 24)
// in public/assets/sprites/. Der Dateiname ergibt sich aus der id in den Spieldaten:
//   Held        → held-<id>.png          (z. B. held-ritterin.png)
//   Verbündeter → verbuendeter-<id>.png  (z. B. verbuendeter-wolf.png)
//   Gegner/Boss → gegner-<id>.png        (z. B. gegner-kroete.png)
// Neue Figur = Eintrag in den Spieldaten + passendes PNG.

export const heroSprite = (id: string) => `held-${id}`;
export const allySprite = (id: string) => `verbuendeter-${id}`;
export const enemySprite = (id: string) => `gegner-${id}`;
export const FIRE_SPRITE = 'feuer';
export const TREE_SPRITE = 'baum';

/** Alle Bildnamen, die das Spiel braucht. */
export function allSpriteKeys(): string[] {
  return [
    ...HEROES.map((h) => heroSprite(h.id)),
    ...ALLIES.map((a) => allySprite(a.id)),
    ...Object.keys(ENEMIES).map(enemySprite),
    FIRE_SPRITE,
    TREE_SPRITE,
  ];
}

/** Ganzzahliger Vergrößerungsfaktor für Gegner, damit alle Pixel gleich groß bleiben (mindestens 3). */
export function enemyScale(size: number, spritePx: number): number {
  return Math.max(3, Math.round((size * 2.6) / spritePx));
}
