import { describe, expect, it } from 'vitest';
import { SONGS, SONG_SOURCES, STEPS_PER_BAR, noteToMidi, parseNotes } from '../songs';

describe('Musik', () => {
  it('liest Noten richtig', () => {
    expect(noteToMidi('C4')).toBe(60);
    expect(noteToMidi('A4')).toBe(69);
    expect(noteToMidi('Bb3')).toBe(58);
    expect(noteToMidi('C#5')).toBe(73);
    expect(parseNotes('C5/4 ./2 A4/2')).toEqual({ notes: [{ step: 0, len: 4, midi: 72 }, { step: 6, len: 2, midi: 69 }], length: 8 });
  });

  it('jeder Takt ist genau voll (16 Schritte)', () => {
    for (const lines of Object.values(SONG_SOURCES)) for (const track of lines) for (const bar of track) expect(parseNotes(bar).length).toBe(STEPS_PER_BAR);
  });

  it('alle Stimmen sind gleich lang und bleiben im Takt', () => {
    for (const song of Object.values(SONGS)) {
      const total = song.bars * STEPS_PER_BAR;
      for (const t of song.tracks) {
        const end = Math.max(...t.notes.map((n) => n.step + n.len));
        expect(end).toBe(total);
        for (const n of t.notes) expect(n.midi).toBeGreaterThan(20);
      }
      for (const h of song.drums.hits) expect(h.step).toBeLessThan(total);
    }
  });

  it('Lager ist ruhiger als die Welle', () => {
    expect(SONGS.camp.bpm).toBeLessThan(SONGS.wave.bpm);
  });
});
