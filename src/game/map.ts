import type { Rng } from './rng';

// Die Karte: ein Weg, auf dem die Gegner zum Lagerfeuer laufen.
// Verbündete dürfen überall auf der Wiese stehen, nur nicht auf dem Weg,
// nicht im Feuer und nicht zu dicht an anderen Verbündeten.
// Jede Runde wird ein neuer Weg erzeugt. Spielfeld ist 720 × 1280 (Hochformat).

export interface Point {
  x: number;
  y: number;
}

export interface Layout {
  paths: Point[][]; // im Moment immer genau ein Weg; später können es mehr werden
}

export const WIDTH = 720;
export const FIELD = { left: 40, right: 680, top: 150, bottom: 980 };
export const FIRE: Point = { x: 360, y: 890 };
export const PLACE_MIN_PATH_DIST = 52; // so weit weg vom Weg muss ein Verbündeter stehen
export const PLACE_MIN_FIRE_DIST = 80;
export const PLACE_MIN_GAP = 64; // Mindestabstand zwischen zwei Verbündeten
export const PATH_MIN_LENGTH = 1300; // Wege dürfen nicht zu kurz sein

const between = (rng: Rng, a: number, b: number) => a + rng() * (b - a);
const snap = (v: number) => Math.round(v / 10) * 10;

/**
 * Erzeugt einen Weg, der sich von oben bzw. vom Rand nach unten zum Feuer schlängelt:
 * immer abwechselnd ein Stück waagerecht und ein Stück nach unten.
 */
function makePath(rng: Rng): Point[] {
  const minX = 80;
  const maxX = 640;
  const pts: Point[] = [];
  let x: number;
  let y: number;
  let horizontal: boolean;
  if (rng() < 0.5) {
    x = snap(between(rng, 120, 600));
    y = FIELD.top - 30;
    horizontal = false;
  } else {
    x = rng() < 0.5 ? -30 : WIDTH + 30;
    y = snap(between(rng, 220, 380));
    horizontal = true;
  }
  pts.push({ x, y });
  const endY = snap(between(rng, 680, 760));
  for (let guard = 0; guard < 14 && y < endY - 60; guard++) {
    if (horizontal) {
      let nx = x;
      for (let k = 0; k < 12 && Math.abs(nx - x) < 180; k++) nx = snap(between(rng, minX, maxX));
      x = nx;
    } else {
      y = Math.min(endY, snap(y + between(rng, 120, 200)));
    }
    pts.push({ x, y });
    horizontal = !horizontal;
  }
  if (horizontal && x !== FIRE.x) pts.push({ x: FIRE.x, y });
  pts.push({ ...FIRE });
  return pts.filter((p, i) => i === 0 || p.x !== pts[i - 1].x || p.y !== pts[i - 1].y);
}

/** Neue zufällige Karte. Versucht es so lange, bis der Weg lang genug ist. */
export function generateLayout(rng: Rng): Layout {
  for (let attempt = 0; attempt < 60; attempt++) {
    const path = makePath(rng);
    if (pathLength(path) >= PATH_MIN_LENGTH) return { paths: [path] };
  }
  // Sicherheitsnetz: fester Weg
  return {
    paths: [[{ x: -30, y: 250 }, { x: 560, y: 250 }, { x: 560, y: 430 }, { x: 140, y: 430 }, { x: 140, y: 610 }, { x: 580, y: 610 }, { x: 580, y: 760 }, { x: 360, y: 760 }, { ...FIRE }]],
  };
}

/** Darf hier ein Verbündeter stehen? `others` sind die Positionen der anderen. */
export function canPlace(layout: Layout, p: Point, others: readonly Point[]): boolean {
  if (p.x < FIELD.left || p.x > FIELD.right || p.y < FIELD.top + 20 || p.y > FIELD.bottom - 20) return false;
  if (Math.hypot(p.x - FIRE.x, p.y - FIRE.y) < PLACE_MIN_FIRE_DIST) return false;
  if (layout.paths.some((path) => distanceToPath(p, path) < PLACE_MIN_PATH_DIST)) return false;
  return others.every((o) => Math.hypot(o.x - p.x, o.y - p.y) >= PLACE_MIN_GAP);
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
