import type { Rng } from './rng';

// Die Karte: eine Wiese, oben der dunkle Waldrand, unten das Lagerfeuer.
// Die Gegner kommen als Masse von vorne (oben) aus dem Wald und laufen
// direkt auf das Feuer zu. Es gibt keinen festen Weg mehr.
// Auf der Wiese liegen pro Runde ein paar zufällige Hindernisse (Steine, Büsche).
// Gegner laufen um Hindernisse und um Verbündete herum: Wer geschickt aufstellt,
// lenkt die Masse in eine Richtung.
// Spielfeld ist 720 × 1280 (Hochformat).

export interface Point {
  x: number;
  y: number;
}

export interface Obstacle extends Point {
  r: number; // Radius
}

export interface Layout {
  obstacles: Obstacle[];
}

export const WIDTH = 720;
export const FIELD = { left: 40, right: 680, top: 150, bottom: 980 };
export const FIRE: Point = { x: 360, y: 890 };
/** Hier tauchen die Gegner auf (knapp über der Wiese, im Waldrand). */
export const SPAWN_Y = FIELD.top - 20;
/** Oberster Streifen der Wiese: Hier kommen die Gegner heraus, hier darf niemand stehen. */
export const FOREST_EDGE = FIELD.top + 90;
export const PLACE_MIN_FIRE_DIST = 80;
export const PLACE_MIN_GAP = 64; // Mindestabstand zwischen zwei Verbündeten
export const PLACE_MIN_OBSTACLE_GAP = 20;
export const OBSTACLE_COUNT = { min: 2, max: 4 };

const between = (rng: Rng, a: number, b: number) => a + rng() * (b - a);

/** Neue zufällige Karte: ein paar Steine und Büsche, nicht zu nah am Feuer oder am Waldrand. */
export function generateLayout(rng: Rng): Layout {
  const count = OBSTACLE_COUNT.min + Math.floor(rng() * (OBSTACLE_COUNT.max - OBSTACLE_COUNT.min + 1));
  const obstacles: Obstacle[] = [];
  for (let guard = 0; guard < 200 && obstacles.length < count; guard++) {
    const o: Obstacle = {
      x: Math.round(between(rng, 90, 630)),
      y: Math.round(between(rng, FOREST_EDGE + 60, FIRE.y - 200)),
      r: Math.round(between(rng, 26, 40)),
    };
    const tooClose = obstacles.some((p) => Math.hypot(p.x - o.x, p.y - o.y) < p.r + o.r + 120);
    if (!tooClose) obstacles.push(o);
  }
  return { obstacles };
}

/** Darf hier ein Verbündeter stehen? `others` sind die Positionen der anderen. */
export function canPlace(layout: Layout, p: Point, others: readonly Point[]): boolean {
  if (p.x < FIELD.left || p.x > FIELD.right || p.y < FOREST_EDGE || p.y > FIELD.bottom - 20) return false;
  if (Math.hypot(p.x - FIRE.x, p.y - FIRE.y) < PLACE_MIN_FIRE_DIST) return false;
  if (layout.obstacles.some((o) => Math.hypot(p.x - o.x, p.y - o.y) < o.r + PLACE_MIN_OBSTACLE_GAP)) return false;
  return others.every((o) => Math.hypot(o.x - p.x, o.y - p.y) >= PLACE_MIN_GAP);
}
