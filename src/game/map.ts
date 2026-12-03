// Die Karte: zwei Wege, auf denen die Gegner zum Lagerfeuer laufen,
// und feste Felder, auf die man Verbündete stellen kann.
// Spielfeld ist 720 × 1280 (Hochformat).

export interface Point {
  x: number;
  y: number;
}

export const FIRE: Point = { x: 360, y: 1010 };

export const PATHS: readonly (readonly Point[])[] = [
  [{ x: -30, y: 250 }, { x: 200, y: 250 }, { x: 200, y: 560 }, { x: 90, y: 560 }, { x: 90, y: 790 }, { x: 290, y: 920 }, FIRE],
  [{ x: 750, y: 370 }, { x: 520, y: 370 }, { x: 520, y: 670 }, { x: 630, y: 670 }, { x: 630, y: 850 }, { x: 430, y: 930 }, FIRE],
];

export const SLOTS: readonly Point[] = [
  { x: 330, y: 240 },
  { x: 100, y: 410 },
  { x: 320, y: 430 },
  { x: 620, y: 230 },
  { x: 620, y: 520 },
  { x: 400, y: 560 },
  { x: 300, y: 700 },
  { x: 195, y: 700 },
  { x: 420, y: 760 },
  { x: 520, y: 810 },
  { x: 360, y: 860 },
  { x: 220, y: 1060 },
  { x: 500, y: 1060 },
];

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

/** Kürzester Abstand eines Punktes zu einem Weg (für Tests: Felder dürfen nicht auf dem Weg liegen). */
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
