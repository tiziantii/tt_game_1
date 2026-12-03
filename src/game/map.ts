import { shuffle, type Rng } from './rng';

// Die Karte: zwei Wege, auf denen die Gegner zum Lagerfeuer laufen,
// und Felder, auf die man Verbündete stellen kann.
// Jede Runde wird eine neue Karte erzeugt: Wege mit zufälligen Kurven,
// dazu passend verteilte Felder. Spielfeld ist 720 × 1280 (Hochformat).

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
export const PATH_MIN_LENGTH = 1100; // Wege dürfen nicht zu kurz sein

const FIELD = { left: 60, right: 660, top: 170, bottom: 1080 };

const between = (rng: Rng, a: number, b: number) => a + rng() * (b - a);
const snap = (v: number) => Math.round(v / 10) * 10;

/**
 * Erzeugt einen Weg für eine Spielfeldhälfte (0 = links, 1 = rechts).
 * Der Weg schlängelt sich von oben bzw. vom Rand nach unten zum Feuer:
 * immer abwechselnd ein Stück waagerecht und ein Stück nach unten.
 */
function makePath(side: 0 | 1, rng: Rng): Point[] {
  const minX = side === 0 ? 70 : 420;
  const maxX = side === 0 ? 300 : 650;
  const pts: Point[] = [];
  let x: number;
  let y: number;
  let horizontal: boolean;
  if (rng() < 0.5) {
    // Start oben
    x = snap(between(rng, minX, maxX));
    y = 100;
    horizontal = false;
  } else {
    // Start am Rand
    x = side === 0 ? -30 : WIDTH + 30;
    y = snap(between(rng, 200, 480));
    horizontal = true;
  }
  pts.push({ x, y });
  const endY = snap(between(rng, 760, 860));
  for (let guard = 0; guard < 12 && y < endY - 100; guard++) {
    if (horizontal) {
      let nx = x;
      for (let k = 0; k < 10 && Math.abs(nx - x) < 110; k++) nx = snap(between(rng, minX, maxX));
      x = nx;
    } else {
      y = Math.min(endY, snap(y + between(rng, 130, 260)));
    }
    pts.push({ x, y });
    horizontal = !horizontal;
  }
  pts.push({ x: pts[pts.length - 1].x, y: endY });
  pts.push({ x: side === 0 ? 290 : 430, y: 930 });
  pts.push({ ...FIRE });
  // doppelte Punkte entfernen
  return pts.filter((p, i) => i === 0 || p.x !== pts[i - 1].x || p.y !== pts[i - 1].y);
}

function makeSlots(paths: Point[][], rng: Rng): Point[] {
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
  return slots.sort((a, b) => a.y - b.y || a.x - b.x);
}

/** Neue zufällige Karte. Versucht es so lange, bis alles passt. */
export function generateLayout(rng: Rng): Layout {
  for (let attempt = 0; attempt < 50; attempt++) {
    const paths = [makePath(0, rng), makePath(1, rng)];
    if (paths.some((p) => pathLength(p) < PATH_MIN_LENGTH)) continue;
    const slots = makeSlots(paths, rng);
    if (slots.length < SLOT_COUNT) continue;
    return { paths, slots };
  }
  // Sicherheitsnetz: feste Karte
  const paths = [
    [{ x: -30, y: 250 }, { x: 200, y: 250 }, { x: 200, y: 560 }, { x: 90, y: 560 }, { x: 90, y: 790 }, { x: 290, y: 930 }, { ...FIRE }],
    [{ x: 750, y: 370 }, { x: 520, y: 370 }, { x: 520, y: 670 }, { x: 630, y: 670 }, { x: 630, y: 850 }, { x: 430, y: 930 }, { ...FIRE }],
  ];
  return { paths, slots: makeSlots(paths, rng) };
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
