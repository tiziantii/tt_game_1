import { shuffle, type Rng } from './rng';

// Die Karte: zwei Wege, auf denen die Gegner zum Lagerfeuer laufen,
// und Felder, auf die man Verbündete stellen kann.
// Jede Runde ist anders: Die Karte wird zufällig gespiegelt, und die Felder
// werden neu verteilt. Spielfeld ist 720 × 1280 (Hochformat).

export interface Point {
  x: number;
  y: number;
}

export interface Layout {
  paths: Point[][];
  slots: Point[];
}

export const WIDTH = 720;
export const FIRE: Point = { x: 360, y: 1010 };
export const SLOT_COUNT = 12;
export const SLOT_MIN_PATH_DIST = 62; // so weit weg vom Weg muss ein Feld sein
export const SLOT_MAX_PATH_DIST = 200; // aber auch nicht zu weit weg, sonst nutzlos
export const SLOT_MIN_GAP = 92; // Mindestabstand zwischen zwei Feldern

/** Wege-Vorlagen. Jede kann zusätzlich gespiegelt werden. */
export const PATH_TEMPLATES: readonly (readonly (readonly Point[])[])[] = [
  [
    [{ x: -30, y: 250 }, { x: 200, y: 250 }, { x: 200, y: 560 }, { x: 90, y: 560 }, { x: 90, y: 790 }, { x: 290, y: 920 }, FIRE],
    [{ x: 750, y: 370 }, { x: 520, y: 370 }, { x: 520, y: 670 }, { x: 630, y: 670 }, { x: 630, y: 850 }, { x: 430, y: 930 }, FIRE],
  ],
  [
    [{ x: 150, y: 110 }, { x: 150, y: 420 }, { x: 330, y: 420 }, { x: 330, y: 640 }, { x: 120, y: 640 }, { x: 120, y: 860 }, { x: 290, y: 940 }, FIRE],
    [{ x: 600, y: 110 }, { x: 600, y: 300 }, { x: 470, y: 300 }, { x: 470, y: 520 }, { x: 610, y: 520 }, { x: 610, y: 820 }, { x: 430, y: 940 }, FIRE],
  ],
  [
    [{ x: -30, y: 200 }, { x: 560, y: 200 }, { x: 560, y: 420 }, { x: 160, y: 420 }, { x: 160, y: 700 }, { x: 300, y: 900 }, FIRE],
    [{ x: 750, y: 560 }, { x: 420, y: 560 }, { x: 420, y: 760 }, { x: 620, y: 760 }, { x: 620, y: 920 }, { x: 440, y: 980 }, FIRE],
  ],
];

const FIELD = { left: 60, right: 660, top: 170, bottom: 1080 };

export function generateLayout(rng: Rng): Layout {
  const template = PATH_TEMPLATES[Math.floor(rng() * PATH_TEMPLATES.length)];
  const mirror = rng() < 0.5;
  const paths = template.map((path) => path.map((p) => (mirror ? { x: WIDTH - p.x, y: p.y } : { ...p })));

  // Mögliche Felder auf einem Raster, dann zufällig auswählen.
  const candidates: Point[] = [];
  for (let y = FIELD.top; y <= FIELD.bottom; y += 30) {
    for (let x = FIELD.left; x <= FIELD.right; x += 30) {
      const p = { x, y };
      const d = Math.min(...paths.map((path) => distanceToPath(p, path)));
      if (d < SLOT_MIN_PATH_DIST || d > SLOT_MAX_PATH_DIST) continue;
      if (Math.hypot(p.x - FIRE.x, p.y - FIRE.y) < 90) continue;
      candidates.push(p);
    }
  }
  const slots: Point[] = [];
  for (const c of shuffle(candidates, rng)) {
    if (slots.every((s) => Math.hypot(s.x - c.x, s.y - c.y) >= SLOT_MIN_GAP)) slots.push(c);
    if (slots.length === SLOT_COUNT) break;
  }
  slots.sort((a, b) => a.y - b.y || a.x - b.x);
  return { paths, slots };
}

export function pathLength(path: readonly Point[]): number {
  let len = 0;
  for (let i = 1; i < path.length; i++) len += Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y);
  return len;
}

/** Position auf dem Weg nach einer bestimmten Strecke. */
export function pointAt(path: readonly Point[], distance: number): Point {
  let rest = Math.max(0, distance);
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1];
    const b = path[i];
    const seg = Math.hypot(b.x - a.x, b.y - a.y);
    if (rest <= seg) {
      const f = seg === 0 ? 0 : rest / seg;
      return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
    }
    rest -= seg;
  }
  return { ...path[path.length - 1] };
}

/** Kürzester Abstand eines Punktes zu einem Weg. */
export function distanceToPath(p: Point, path: readonly Point[]): number {
  let best = Infinity;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1];
    const b = path[i];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
    best = Math.min(best, Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t)));
  }
  return best;
}
