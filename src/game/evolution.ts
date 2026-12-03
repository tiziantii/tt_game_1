import type { EvoPath } from './fruits';

// Reine Spiel-Logik, ohne Grafik: so kann sie automatisch getestet werden.
// Das Monster merkt sich, wie viele Früchte welcher Richtung es gegessen hat.
// Ab einer Schwelle entwickelt es sich in die Richtung mit den meisten Punkten.

export const STAGE_THRESHOLDS = [5, 12] as const; // Stufe 1 ab 5 Früchten, Stufe 2 ab 12

export type FruitCounts = Record<EvoPath, number>;

export interface MonsterForm {
  stage: 0 | 1 | 2;
  path: EvoPath | null; // null = Baby, noch keine Richtung
}

export function emptyCounts(): FruitCounts {
  return { feuer: 0, wasser: 0, pflanze: 0 };
}

export function dominantPath(counts: FruitCounts): EvoPath | null {
  const entries = Object.entries(counts) as [EvoPath, number][];
  const max = Math.max(...entries.map(([, n]) => n));
  if (max === 0) return null;
  const leaders = entries.filter(([, n]) => n === max);
  return leaders.length === 1 ? leaders[0][0] : null; // Gleichstand: noch unentschieden
}

export function formFor(counts: FruitCounts, current: MonsterForm = { stage: 0, path: null }): MonsterForm {
  const total = counts.feuer + counts.wasser + counts.pflanze;
  const stage = total >= STAGE_THRESHOLDS[1] ? 2 : total >= STAGE_THRESHOLDS[0] ? 1 : 0;
  if (stage === 0) return { stage: 0, path: null };
  // Einmal gewählte Richtung bleibt bestehen; nur das Baby kann sich frei entscheiden.
  const path = current.path ?? dominantPath(counts);
  if (path === null) return { stage: current.stage, path: null }; // wartet auf klare Mehrheit
  return { stage, path };
}
