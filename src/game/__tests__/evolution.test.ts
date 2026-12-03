import { describe, expect, it } from 'vitest';
import { dominantPath, emptyCounts, formFor } from '../evolution';

describe('Entwicklung des Monsters', () => {
  it('bleibt ein Baby, solange es wenig gegessen hat', () => {
    expect(formFor({ feuer: 2, wasser: 1, pflanze: 1 })).toEqual({ stage: 0, path: null });
  });

  it('entwickelt sich in die Richtung der meistgegessenen Früchte', () => {
    expect(formFor({ feuer: 4, wasser: 1, pflanze: 0 })).toEqual({ stage: 1, path: 'feuer' });
  });

  it('wartet bei Gleichstand auf eine klare Mehrheit', () => {
    expect(formFor({ feuer: 2, wasser: 2, pflanze: 1 })).toEqual({ stage: 0, path: null });
  });

  it('behält die gewählte Richtung bei der zweiten Stufe', () => {
    const first = formFor({ feuer: 0, wasser: 5, pflanze: 0 });
    expect(formFor({ feuer: 8, wasser: 5, pflanze: 0 }, first)).toEqual({ stage: 2, path: 'wasser' });
  });

  it('hat am Anfang keine Richtung', () => {
    expect(dominantPath(emptyCounts())).toBeNull();
  });
});
